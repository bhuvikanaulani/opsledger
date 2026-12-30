const assert = require("node:assert/strict");

const { searchPolicy } = require("../backend/retrieval");

const {
    buildEvidence,
    checkGrounding
} = require("../backend/grounding");


async function groundingTests(test) {
    console.log("\nGROUNDING VERIFICATION\n");

    const results = searchPolicy("Enterprise refund window");

    const evidence = buildEvidence(results);

    const source = evidence.find(item =>
        item.section === "5.3" &&
        item.text.includes("45")
    );


    await test("Grounding", "Correct claim accepted", () => {
        assert.ok(source);

        const result = checkGrounding([
            {
                section: "5.3",
                text: source.text
            }
        ], evidence);

        assert.equal(result.verified, true);
        assert.match(result.answer, /45/);
    });


    await test("Grounding", "Incorrect number blocked", () => {
        assert.ok(source);

        const result = checkGrounding([
            {
                section: "5.3",
                text: source.text.replace("45", "30")
            }
        ], evidence);

        assert.equal(result.verified, false);
    });


    await test("Grounding", "Incorrect citation blocked", () => {
        assert.ok(source);

        const result = checkGrounding([
            {
                section: "1.1",
                text: source.text
            }
        ], evidence);

        assert.equal(result.verified, false);
    });


    await test("Grounding", "Invented policy blocked", () => {
        const result = checkGrounding([
            {
                section: "5.3",
                text: "Enterprise customers receive free international shipping."
            }
        ], evidence);

        assert.equal(result.verified, false);
    });


    await test("Grounding", "Missing evidence blocked", () => {
        const result = checkGrounding([], evidence);

        assert.equal(result.verified, false);
    });
}


module.exports = groundingTests;