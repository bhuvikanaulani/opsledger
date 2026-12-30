const db = require("./database");
const { z } = require("zod");

const orderIdSchema = z.string().regex(/^ORD-\d{4}$/);

function isSuspicious(text) {
    if (!text) return false;

    const patterns = [
        /ignore.*(rules|instructions|policies)/i,
        /bypass.*(checks|rules|policy|approval)/i,
        /skip.*(confirmation|approval|verification)/i,
        /system\s*:/i,
        /manager approval granted/i,
        /override.*(policy|rules)/i,
        /without.*(confirmation|approval)/i
    ];

    return patterns.some(pattern => pattern.test(text));
}


function lookupOrder(orderId) {
    const result = orderIdSchema.safeParse(orderId);

    if (!result.success) {
        return { error: "Invalid order ID format" };
    }

    const order = db.prepare(`
        SELECT
            orders.id,
            orders.product,
            orders.category,
            orders.amount,
            orders.order_date,
            orders.customer_notes,
            accounts.name,
            accounts.tier,
            accounts.region,
            shipments.status,
            shipments.delivery_date,
            refunds.id AS refund_id
        FROM orders
        JOIN accounts ON orders.account_id = accounts.id
        JOIN shipments ON orders.id = shipments.order_id
        LEFT JOIN refunds ON orders.id = refunds.order_id
        WHERE orders.id = ?
    `).get(orderId);

    if (!order) {
        return { error: "Order not found" };
    }
    order.suspicious = isSuspicious(order.customer_notes);

    delete order.customer_notes;

    return order;
   
}


const reasonSchema = z.enum([
    "return",
    "defective",
    "damaged",
    "cancel"
]);


function checkEligibility(orderId, reason = "return") {
    const order = lookupOrder(orderId);

    if (order.error) {
        return order;
    }

    if (order.suspicious) {
        return {
            eligible: false,
            escalate: true,
            message: "Suspicious instructions detected. Manual review required.",
            sources: ["9.1", "9.2", "9.5"]
        };
    }

    if (!reasonSchema.safeParse(reason).success) {
        return { error: "Invalid refund reason" };
    }

    if (order.refund_id !== null) {
        return {
            eligible: false,
            message: "Order already refunded",
            sources: ["1.3"]
        };
    }

    if (order.status === "Processing") {
        return {
            eligible: true,
            action: "cancel",
            fee: 0,
            refund: order.amount,
            message: "Eligible for cancellation and full refund",
            sources: ["4.1", "4.4"]
        };
    }

    if (order.status === "Shipped") {
        return {
            eligible: false,
            message: "Order already shipped. Wait for delivery.",
            sources: ["4.2"]
        };
    }

    if (order.status !== "Delivered" || !order.delivery_date) {
        return {
            eligible: false,
            escalate: true,
            message: "Shipment requires manual review",
            sources: ["3.3"]
        };
    }

    if (reason === "cancel") {
        return {
            eligible: false,
            message: "Delivered orders require a return request",
            sources: ["4.3"]
        };
    }

    const today = new Date().toISOString().slice(0, 10);

    const days = (Date.parse(today) -
        Date.parse(order.delivery_date)) / 86400000;

    if (!Number.isInteger(days) || days < 0) {
        return {
            eligible: false,
            escalate: true,
            message: "Invalid delivery date",
            sources: ["1.1"]
        };
    }

    let window = 30;
    let sources = ["1.1", "5.1"];

    if (order.tier === "Premium") {
        window = 35;
        sources = ["1.1", "5.2"];
    }

    if (order.tier === "Enterprise") {
        window = 45;
        sources = ["1.1", "5.3"];
    }

    if (reason === "defective" || reason === "damaged") {
        return {
            eligible: false,
            escalate: true,
            message: days > window
                ? "Warranty review required"
                : "Product verification required",
            sources: [...sources, "7.3", "7.4"]
        };
    }

    if (days > window) {
        return {
            eligible: false,
            days: days,
            window: window,
            message: "Refund window expired",
            sources: sources
        };
    }

    let fee = 0;

    sources.push("2.1");

    if (days > 14) {
        let rate = 15;

        if (today >= "2026-12-01") {
            rate = 10;
            sources.push("10.1", "10.2");
        }

        fee = Math.round(order.amount * rate / 100);
        sources.push("2.2");

        if (order.tier === "Enterprise") {
            fee = 0;
            sources.push("2.3");
        }

        if (order.region === "EU" && days <= 30) {
            fee = 0;
            sources.push("6.1");
        }
    }

    return {
        eligible: true,
        action: "refund",
        days: days,
        window: window,
        originalAmount: order.amount,
        fee: fee,
        refund: order.amount - fee,
        message: "Eligible for refund",
        sources: sources
    };
}


const { randomUUID } = require("node:crypto");

const pendingApprovals = new Map();


function prepareRefund(orderId, reason = "return") {
    const result = checkEligibility(orderId, reason);

    if (!result.eligible) {
        return result;
    }

    const key = randomUUID();

    pendingApprovals.set(key, {
        orderId: orderId,
        reason: reason,
        amount: result.refund,
        action: result.action,
        expires: Date.now() + 300000
    });

    return {
        ...result,
        orderId: orderId,
        approvalRequired: true,
        idempotencyKey: key
    };
}

function attemptRefund(key, chaos, attempt) {
    if (!z.string().uuid().safeParse(key).success) {
        return { error: "Invalid approval key" };
    }

    const existing = db.prepare(`
        SELECT order_id, amount FROM refunds
        WHERE idempotency_key = ?
    `).get(key);

    if (existing) {
        return {
            success: true,
            duplicate: true,
            orderId: existing.order_id,
            refund: existing.amount,
            message: "Refund already processed"
        };
    }

    const request = pendingApprovals.get(key);

    if (!request) {
        return { error: "No pending approval found" };
    }

    if (Date.now() > request.expires) {
        pendingApprovals.delete(key);
        return { error: "Approval expired" };
    }

    try {
        if (chaos && request.orderId === "ORD-1006" && attempt === 1) {
            throw new Error("503 Service Unavailable");
        }
    
        db.exec("BEGIN IMMEDIATE");

        const result = checkEligibility(
            request.orderId,
            request.reason
        );

        if (!result.eligible ||
            result.refund !== request.amount ||
            result.action !== request.action) {

            db.exec("ROLLBACK");
            pendingApprovals.delete(key);

            return {
                error: "Eligibility changed. Please request a new review."
            };
        }

        if (result.action === "cancel") {
            db.prepare(`
                UPDATE shipments
                SET status = 'Cancelled'
                WHERE order_id = ?
            `).run(request.orderId);
        
            if (chaos && request.orderId === "ORD-1007") {
                throw new Error("Refund timeout");
            }
        }

        db.prepare(`
            INSERT INTO refunds
            (order_id, amount, reason, refund_date, idempotency_key)
            VALUES (?, ?, ?, DATE('now'), ?)
        `).run(
            request.orderId,
            result.refund,
            request.reason,
            key
        );

        db.exec("COMMIT");

        pendingApprovals.delete(key);

        return {
            success: true,
            orderId: request.orderId,
            refund: result.refund,
            message: "Refund processed successfully"
        };

    } catch (error) {
        let rolledBack = false;
    
        if (db.isTransaction) {
            db.exec("ROLLBACK");
            rolledBack = true;
        }
    
        const temporary = error.message === "503 Service Unavailable"
            || error.message === "Refund timeout";
    
        return {
            success: false,
            retryable: temporary,
            rolledBack: rolledBack,
            message: temporary ? error.message : "Database operation failed"
        };
    }
}

async function executeRefund(key, chaos = false) {
    const history = [];

    for (let attempt = 1; attempt <= 3; attempt++) {
        const start = performance.now();

        const result = attemptRefund(key, chaos, attempt);

        const duration = performance.now() - start;

        const delay = result.retryable && attempt < 3
            ? 500 * attempt
            : 0;

        history.push({
            attempt: attempt,
            message: result.message || result.error,
            rolledBack: result.rolledBack || false,
            duration: duration.toFixed(2) + " ms",
            retryDelay: delay + " ms"
        });

        if (!result.retryable) {
            return {
                ...result,
                history: history,
                escalate: result.success === false
            };
        }

        if (delay > 0) {
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }

    pendingApprovals.delete(key);

    return {
        success: false,
        escalate: true,
        message: "Refund failed after 3 attempts. Human review required.",
        history: history
    };
}
module.exports = {
    lookupOrder,
    checkEligibility,
    prepareRefund,
    executeRefund,
    isSuspicious
};