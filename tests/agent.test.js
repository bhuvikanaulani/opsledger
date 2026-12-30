const { chat } = require("../backend/agent");


async function testAgent() {
    let history = [];

    const messages = [
        "I want to return my order and get a refund.",
        "My order ID is ORD-1002.",
        "Actually, check ORD-1003 instead."
    ];

    for (const message of messages) {
        console.log("\nCustomer:", message);

        const result = await chat(message, history);

        console.log("Agent:", result.reply);

        if (result.approval) {
            console.log("Approval required:", result.approval.orderId);
        }

        history = result.history;
    }
}


testAgent().catch(error => {
    console.log(error.message);
});