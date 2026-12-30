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
    executeRefund
} = require("../backend/tools");


try {
    const request = prepareRefund("ORD-1002");

    console.log("Approval request:", request);

    assert.equal(request.refund, 359910);

    const first = executeRefund(request.idempotencyKey);

    console.log("First attempt:", first);

    assert.equal(first.success, true);

    const second = executeRefund(request.idempotencyKey);

    console.log("Second attempt:", second);

    assert.equal(second.duplicate, true);

    const count = db.prepare(`
        SELECT COUNT(*) AS total
        FROM refunds
        WHERE order_id = 'ORD-1002'
    `).get();

    console.log("Total refunds for ORD-1002:", count.total);

    assert.equal(count.total, 1);

    console.log("Duplicate refund prevention passed");

} finally {
    db.close();
    fs.rmSync(folder, { recursive: true, force: true });
}