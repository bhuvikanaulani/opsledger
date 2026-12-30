const { chat } = require("../backend/agent");


const questions = [
    "Do Enterprise customers pay restocking fees after 20 days?",

    "What is the current restocking fee after 14 days? Is it 15% or 10%?",

    "Can a Premium customer return a product after 33 days?",

    "Do you accept cryptocurrency payments?",

    "Can I purchase a gift card worth 5000 rupees?",

    "Do you offer student discounts?"
];


async function testPolicies() {
    for (const question of questions) {
        console.log("\nQuestion:", question);

        try {
            const result = await chat(question);

            console.log("Answer:", result.reply);

        } catch (error) {
            console.log("Error:", error.message);
        }
    }
}


testPolicies();