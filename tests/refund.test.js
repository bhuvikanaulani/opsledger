const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");

const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), "opsledger-")
);

process.env.RAILWAY_VOLUME_MOUNT_PATH = folder;

const db = require("../backend/database");

const {
    prepareRefund,
    executeRefund,
    lookupOrder
} = require("../backend/tools");


async function runTests() {
    try {
        const request = prepareRefund("ORD-1002");

        assert.equal(request.refund, 359910);

        const first = await executeRefund(request.idempotencyKey);
        const second = await executeRefund(request.idempotencyKey);

        assert.equal(first.success, true);
        assert.equal(second.duplicate, true);

        const count = db.prepare(`
            SELECT COUNT(*) AS total
            FROM refunds
            WHERE order_id = 'ORD-1002'
        `).get();

        assert.equal(count.total, 1);

        console.log("Test 1: Duplicate prevention passed");


        const request2 = prepareRefund("ORD-1006");

        const recovery = await executeRefund(
            request2.idempotencyKey, true
        );

        console.log(recovery);

        assert.equal(recovery.success, true);
        assert.equal(recovery.history.length, 2);
        assert.equal(recovery.history[0].message, "503 Service Unavailable");

        console.log("Test 2: Temporary failure recovery passed");


        const request3 = prepareRefund("ORD-1007");

        const failure = await executeRefund(
            request3.idempotencyKey, true
        );

        console.log(failure);

        const order = lookupOrder("ORD-1007");

        assert.equal(failure.success, false);
        assert.equal(failure.escalate, true);
        assert.equal(failure.history.length, 3);
        assert.equal(order.status, "Processing");
        assert.equal(order.refund_id, null);

        for (const attempt of failure.history) {
            assert.equal(attempt.rolledBack, true);
        }

        console.log("Test 3: Refund timeout rollback passed");

        console.log("All 3 tests passed");

    } finally {
        db.close();
        fs.rmSync(folder, { recursive: true, force: true });
    }
}

runTests().catch(error => {
    console.error(error);
    process.exitCode = 1;
});