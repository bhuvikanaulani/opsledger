require("dotenv").config();

const express = require("express");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { z } = require("zod");

const db = require("./database");
const { chat } = require("./agent");
const { executeRefund } = require("./tools");

const app = express();

app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "../frontend")));

const sessions = new Map();


function getSession(req, res) {
    const id = req.get("X-Session-Id");

    if (sessions.has(id)) {
        const session = sessions.get(id);
        session.lastUsed = Date.now();
        return session;
    }

    const newId = randomUUID();

    const session = {
        history: [],
        approval: null,
        busy: false,
        lastUsed: Date.now(),
        lastResult: null
    };

    sessions.set(newId, session);

    res.set("X-Session-Id", newId);

    return session;
}


setInterval(() => {
    for (const [id, session] of sessions) {
        if (!session.busy &&
            Date.now() - session.lastUsed > 1800000) {
            sessions.delete(id);
        }
    }
}, 600000).unref();


app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});


app.get("/orders", (req, res) => {
    const orders = db.prepare(`
        SELECT
            orders.id,
            orders.product,
            orders.amount,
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
        ORDER BY orders.id
    `).all();

    res.json(orders);
});


app.get("/refunds", (req, res) => {
    const refunds = db.prepare(`
        SELECT
            refunds.id,
            refunds.order_id,
            refunds.amount,
            refunds.reason,
            refunds.refund_date,
            orders.product
        FROM refunds
        JOIN orders ON refunds.order_id = orders.id
        ORDER BY refunds.id DESC
    `).all();

    res.json(refunds);
});


app.post("/chat", async (req, res) => {
    const schema = z.object({
        message: z.string().trim().min(1).max(1000)
    });

    const input = schema.safeParse(req.body);

    if (!input.success) {
        return res.status(400).json({
            error: "Please enter a valid message."
        });
    }

    const session = getSession(req, res);

    if (session.busy) {
        return res.status(409).json({
            error: "Please wait for the previous request."
        });
    }

    session.busy = true;
    session.approval = null;

    try {
        const result = await chat(
            input.data.message,
            session.history
        );

        session.history = result.history;

        if (result.approval) {
            session.approval = result.approval;
        }

        res.json({
            reply: result.reply,
            approval: result.approval,
            escalate: result.escalate || false,
            trace: result.trace,
            duration: result.duration
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            error: "Unable to process your request. Please try again."
        });

    } finally {
        session.busy = false;
    }
});


app.post("/confirm", async (req, res) => {
    const schema = z.object({
        key: z.string().uuid(),
        chaos: z.boolean().default(false)
    });

    const input = schema.safeParse(req.body);

    if (!input.success) {
        return res.status(400).json({
            error: "Invalid confirmation request."
        });
    }

    const session = getSession(req, res);
    const { key, chaos } = input.data;

    if (session.lastResult &&
        session.lastResult.key === key) {
        return res.json({
            ...session.lastResult.result,
            duplicate: true
        });
    }

    if (session.busy) {
        return res.status(409).json({
            error: "A request is already being processed."
        });
    }

    if (!session.approval ||
        session.approval.idempotencyKey !== key) {
        return res.status(403).json({
            error: "No matching approval found."
        });
    }

    session.busy = true;

    try {
        const result = await executeRefund(key, chaos);

        session.approval = null;

        if (result.success) {
            session.lastResult = { key, result };
        }

        res.json(result);

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            error: "Refund status requires manual review.",
            escalate: true
        });

    } finally {
        session.busy = false;
    }
});


app.post("/cancel", (req, res) => {
    const session = getSession(req, res);

    if (session.busy) {
        return res.status(409).json({
            error: "Please wait for the current operation."
        });
    }

    session.approval = null;

    res.json({
        message: "Approval cancelled. No refund issued."
    });
});


const port = process.env.PORT || 3000;

app.listen(port, "0.0.0.0", () => {
    console.log(`Server running on port ${port}`);
});