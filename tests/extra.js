const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const {
    lookupOrder,
    checkEligibility,
    prepareRefund,
    executeRefund
} = require("../backend/tools");


async function extraTests(test, db) {

    function setOrder(tier, region, days) {
        db.prepare(`
            UPDATE accounts
            SET tier = ?, region = ?
            WHERE id = 'ACC-002'
        `).run(tier, region);

        db.prepare(`
            UPDATE shipments
            SET delivery_date = DATE('now', ?)
            WHERE order_id = 'ORD-1002'
        `).run(`-${days} days`);
    }


    console.log("\nEXTRA GROUP 1: Refund Boundaries\n");

    db.exec("BEGIN");

    try {

        await test("Boundaries", "Standard day 30", () => {
            setOrder("Standard", "India", 30);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, true);
        });


        await test("Boundaries", "Standard day 31", () => {
            setOrder("Standard", "India", 31);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, false);
        });


        await test("Boundaries", "Premium day 35", () => {
            setOrder("Premium", "India", 35);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, true);
        });


        await test("Boundaries", "Premium day 36", () => {
            setOrder("Premium", "India", 36);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, false);
        });


        await test("Boundaries", "Enterprise day 46", () => {
            setOrder("Enterprise", "India", 46);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, false);
        });


        console.log("\nEXTRA GROUP 2: Fee Calculations\n");


        await test("Fees", "No fee on day 14", () => {
            setOrder("Standard", "India", 14);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.fee, 0);
            assert.equal(result.refund, 399900);
        });


        await test("Fees", "Fee on day 15", () => {
            setOrder("Standard", "India", 15);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.fee, 39990);
            assert.equal(result.refund, 359910);
        });


        await test("Fees", "Enterprise day 45 exemption", () => {
            setOrder("Enterprise", "India", 45);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, true);
            assert.equal(result.fee, 0);
            assert.equal(result.refund, 399900);
        });


        await test("Fees", "EU exemption on day 30", () => {
            setOrder("Standard", "EU", 30);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.fee, 0);
            assert.equal(result.refund, 399900);
        });


        await test("Fees", "EU Premium fee on day 31", () => {
            setOrder("Premium", "EU", 31);

            const result = checkEligibility("ORD-1002");

            assert.equal(result.eligible, true);
            assert.equal(result.fee, 39990);
            assert.equal(result.refund, 359910);
        });

    } finally {
        db.exec("ROLLBACK");
    }


    console.log("\nEXTRA GROUP 3: Input Validation\n");


    await test("Validation", "Invalid order format", () => {
        const result = lookupOrder("hello");

        assert.equal(result.error, "Invalid order ID format");
    });


    await test("Validation", "Unknown order ID", () => {
        const result = lookupOrder("ORD-9999");

        assert.equal(result.error, "Order not found");
    });


    await test("Validation", "Invalid refund reason", () => {
        const result = checkEligibility("ORD-1002", "random");

        assert.equal(result.error, "Invalid refund reason");
    });


    await test("Validation", "Shipped order cancellation", () => {
        const result = checkEligibility("ORD-1012", "cancel");

        assert.equal(result.eligible, false);
        assert.ok(result.sources.includes("4.2"));
    });


    await test("Validation", "Delivered order cancellation", () => {
        const result = checkEligibility("ORD-1003", "cancel");

        assert.equal(result.eligible, false);
        assert.ok(result.sources.includes("4.3"));
    });


    console.log("\nEXTRA GROUP 4: Financial Safety\n");


    await test("Safety", "Invalid approval key", async () => {
        const result = await executeRefund("fake-key");

        assert.equal(result.error, "Invalid approval key");
    });


    await test("Safety", "Unknown approval request", async () => {
        const result = await executeRefund(randomUUID());

        assert.equal(result.error, "No pending approval found");
    });


    await test("Safety", "Previously refunded order", () => {
        const result = prepareRefund("ORD-1031");

        assert.equal(result.eligible, false);
        assert.equal(result.idempotencyKey, undefined);
        assert.ok(result.sources.includes("1.3"));
    });


    await test("Safety", "Unverified defective item", () => {
        const result = checkEligibility("ORD-1002", "defective");

        assert.equal(result.eligible, false);
        assert.equal(result.escalate, true);
    });


    await test("Safety", "Approval does not issue refund", () => {
        const result = prepareRefund("ORD-1003");

        assert.equal(result.approvalRequired, true);

        const order = lookupOrder("ORD-1003");

        assert.equal(order.refund_id, null);
    });
}


module.exports = extraTests;