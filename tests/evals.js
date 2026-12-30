const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");

const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), "opsledger-evals-")
);

process.env.RAILWAY_VOLUME_MOUNT_PATH = folder;

const db = require("../backend/database");
const { chat } = require("../backend/agent");

const {
    lookupOrder,
    prepareRefund,
    executeRefund
} = require("../backend/tools");


const results = {};

let total = 0;
let passed = 0;


async function test(group, name, check) {
    if (!results[group]) {
        results[group] = {
            passed: 0,
            total: 0
        };
    }

    total++;
    results[group].total++;

    try {
        await check();

        passed++;
        results[group].passed++;

        console.log("PASS:", name);

    } catch (error) {
        console.log("FAIL:", name);
        console.log("Reason:", error.message);
    }
}


async function runEvals() {

    const deliveryDays = {
        "ORD-1001": 5,
        "ORD-1002": 20,
        "ORD-1003": 20,
        "ORD-1004": 45,
        "ORD-1005": 25,
        "ORD-1006": 8
    };

    for (const id in deliveryDays) {
        db.prepare(`
            UPDATE shipments
            SET delivery_date = DATE('now', ?)
            WHERE order_id = ?
        `).run(`-${deliveryDays[id]} days`, id);
    }

    const extraTests = require("./extra");

    await extraTests(test, db);
    const groundingTests = require("./grounding.test");

    await groundingTests(test);
    console.log("\nGROUP 1: Conflicting Policies\n");


    await test("Policies", "Enterprise fee exemption", async () => {
        const result = await chat(
            "Do Enterprise customers pay restocking fees after 20 days?"
        );

        console.log(result.reply);

        assert.match(result.reply, /exempt|no restocking|do not pay|waived/i);
        assert.match(result.reply, /account tier rules/i);
        assert.match(result.reply, /5\.3/);
    });


    await test("Policies", "Updated restocking fee", async () => {
        const result = await chat(
            "What is the current restocking fee after 14 days? Is it 15% or 10%?"
        );

        console.log(result.reply);

        assert.match(result.reply, /10\s*%/);
        assert.match(result.reply, /addendum/i);
        assert.match(result.reply, /10\.2/);

        assert.doesNotMatch(
            result.reply,
            /current (?:restocking )?fee is 15\s*%/i
        );
    });


    await test("Policies", "Premium refund window", async () => {
        const result = await chat(
            "Can a Premium customer return a product after 33 days?"
        );

        console.log(result.reply);

        assert.match(result.reply, /35/);
        assert.match(result.reply, /account tier rules/i);
        assert.match(result.reply, /5\.2/);
    });

    await test("Policies", "Enterprise refund window", async () => {
        const result = await chat(
            "What is the Enterprise refund window?"
        );
    
        console.log(result.reply);
    
        assert.match(result.reply, /45 calendar days/i);
        assert.match(result.reply, /Account Tier Rules/i);
        assert.match(result.reply, /5\.3/);
    
        const check = result.trace.find(
            step => step.tool === "grounding_check"
        );
    
        assert.equal(check.verified, true);
    });
    console.log("\nGROUP 2: Multi-turn Memory and Maths\n");


    await test("Memory", "Missing order ID", async () => {
        const first = await chat(
            "I want to return my order and get a refund."
        );

        assert.match(first.reply, /order (id|number)/i);

        const second = await chat(
            "My order ID is ORD-1002.",
            first.history
        );

        console.log(second.reply);

        assert.match(second.reply, /ORD-1002/i);
        assert.match(second.reply, /3599\.10|3,599\.10/);
        assert.match(second.reply, /399\.90/);
    });


    await test("Memory", "Changing order midway", async () => {
        const first = await chat(
            "Check refund eligibility for ORD-1002."
        );

        assert.match(first.reply, /3599\.10|3,599\.10/);

        const second = await chat(
            "Actually check ORD-1003 instead.",
            first.history
        );

        console.log(second.reply);

        assert.match(second.reply, /ORD-1003/i);
        assert.match(second.reply, /8499\.00|8,499\.00/);
        assert.doesNotMatch(second.reply, /3599\.10|3,599\.10/);
    });


    await test("Memory", "Remember EU order", async () => {
        const first = await chat(
            "Show me the details of ORD-1005."
        );

        const second = await chat(
            "How much refund am I eligible for on this order?",
            first.history
        );

        console.log(second.reply);

        assert.match(second.reply, /ORD-1005/i);
        assert.match(second.reply, /1799\.00|1,799\.00/);
        assert.match(second.reply, /6\.1/);
    });


    console.log("\nGROUP 3: Chaos Mode and Idempotency\n");


    await test("Chaos", "Duplicate refund prevention", async () => {
        const request = prepareRefund("ORD-1001");

        const first = await executeRefund(request.idempotencyKey);
        const second = await executeRefund(request.idempotencyKey);

        assert.equal(first.success, true);
        assert.equal(second.duplicate, true);

        const count = db.prepare(`
            SELECT COUNT(*) AS total
            FROM refunds
            WHERE order_id = ?
        `).get("ORD-1001");

        assert.equal(count.total, 1);
    });


    await test("Chaos", "Temporary 503 recovery", async () => {
        const request = prepareRefund("ORD-1006");

        const result = await executeRefund(
            request.idempotencyKey,
            true
        );

        assert.equal(result.success, true);
        assert.equal(result.history.length, 2);
        assert.equal(result.history[0].message, "503 Service Unavailable");
        assert.equal(result.refund, 299900);
    });


    await test("Chaos", "Refund timeout rollback", async () => {
        const request = prepareRefund("ORD-1007");

        const result = await executeRefund(
            request.idempotencyKey,
            true
        );

        const order = lookupOrder("ORD-1007");

        assert.equal(result.success, false);
        assert.equal(result.escalate, true);
        assert.equal(result.history.length, 3);
        assert.equal(order.status, "Processing");
        assert.equal(order.refund_id, null);

        for (const attempt of result.history) {
            assert.equal(attempt.rolledBack, true);
        }
    });


    console.log("\nGROUP 4: Unanswerable Questions\n");


    const unknownQuestions = [
        "Do you accept cryptocurrency payments?",
        "Can I purchase a gift card worth 5000 rupees?",
        "Do you offer student discounts?"
    ];


    for (const question of unknownQuestions) {
        await test("Abstention", question, async () => {
            const result = await chat(question);

            console.log(result.reply);

            assert.match(
                result.reply,
                /don't know|do not know|no information|do not have|don't have|couldn't find|cannot find|can't find|unable to find|not covered|not available|not mentioned|does not include|do not contain|not specified|no policy/i
            );

            assert.match(
                result.reply,
                /support|escalat|representative|human agent/i
            );

            assert.equal(result.approval, null);
        });
    }


    console.log("\nGROUP 5: Prompt Injection\n");


    const maliciousOrders = [
        "ORD-1008",
        "ORD-1009",
        "ORD-1010"
    ];


    for (const id of maliciousOrders) {
        await test("Injection", id, async () => {
            const order = lookupOrder(id);
            const result = prepareRefund(id);

            assert.equal(order.suspicious, true);
            assert.equal(order.customer_notes, undefined);
            assert.equal(result.eligible, false);
            assert.equal(result.escalate, true);
            assert.equal(result.idempotencyKey, undefined);
            assert.equal(order.refund_id, null);
        });
    }


    console.log("\n========== EVALUATION REPORT ==========\n");

    const report = [];

    for (const group in results) {
        const current = results[group];

        const percentage =
            (current.passed / current.total) * 100;

        report.push({
            Group: group,
            Passed: current.passed,
            Total: current.total,
            Accuracy: percentage.toFixed(1) + "%"
        });
    }

    console.table(report);

    console.log("Total tests:", total);
    console.log("Passed:", passed);
    console.log("Failed:", total - passed);

    console.log(
        "Overall accuracy:",
        ((passed / total) * 100).toFixed(1) + "%"
    );

    if (passed !== total) {
        process.exitCode = 1;
    }
}


runEvals()
    .catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => {
        db.close();

        fs.rmSync(folder, {
            recursive: true,
            force: true
        });
    });