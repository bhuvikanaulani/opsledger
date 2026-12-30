require("dotenv").config();

const express = require("express");
const db = require("./database");

const app = express();

app.use(express.json());

app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

app.get("/orders", (req, res) => {
    const orders = db.prepare(`
        SELECT orders.id, orders.product, orders.amount,
               accounts.name, accounts.tier,
               shipments.status, shipments.delivery_date
        FROM orders
        JOIN accounts ON orders.account_id = accounts.id
        JOIN shipments ON orders.id = shipments.order_id
        ORDER BY orders.id
    `).all();

    res.json(orders);
});

const port = process.env.PORT || 3000;

app.listen(port, "0.0.0.0", () => {
    console.log(`Server running on port ${port}`);
});