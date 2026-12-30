function buildEvidence(results) {
    const evidence = [];

    for (const result of results) {
        const section = result.section.split(" ")[0];

        const content = result.content
            .replace(/\s+/g, " ")
            .trim();

        const sentences = content.split(/(?<=[.!?])\s+/);

        for (const sentence of sentences) {
            if (!sentence.trim()) continue;

            evidence.push({
                document: result.document,
                section: section,
                text: sentence.trim()
            });
        }
    }

    return evidence;
}


function normalize(text) {
    return text.toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}


function checkGrounding(claims, evidence) {
    if (!Array.isArray(claims) || claims.length === 0) {
        return {
            verified: false,
            reason: "No supporting claims provided"
        };
    }

    const answers = [];

    for (const claim of claims) {
        if (!claim ||
            typeof claim.section !== "string" ||
            typeof claim.text !== "string") {

            return {
                verified: false,
                reason: "Invalid claim format"
            };
        }

        const source = evidence.find(item =>
            item.section === claim.section &&
            normalize(item.text) === normalize(claim.text)
        );

        if (!source) {
            return {
                verified: false,
                reason: "Claim does not match retrieved evidence"
            };
        }

        const citation =
            `[${source.document} §${source.section}]`;

        answers.push(`${source.text} ${citation}`);
    }

    return {
        verified: true,
        answer: answers.join("\n\n")
    };
}


module.exports = {
    buildEvidence,
    checkGrounding
};