const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");

const folder = process.env.RAILWAY_VOLUME_MOUNT_PATH || ".";
const db = new DatabaseSync(path.join(folder, "opsledger.db"));

db.exec("PRAGMA foreign_keys = ON");

const table = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='orders'"
).get();

if (!table) {
    const sql = fs.readFileSync(__dirname + "/seed.sql", "utf8");
    db.exec(sql);
    console.log("Database initialized successfully");
}

module.exports = db;