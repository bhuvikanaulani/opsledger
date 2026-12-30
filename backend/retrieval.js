const fs = require("node:fs");
const path = require("node:path");

const folder = path.join(__dirname, "../policies");
const sections = [];

const stopWords = [
    "a", "an", "the", "is", "are", "was", "were",
    "do", "does", "did", "i", "my", "me", "you",
    "what", "how", "can", "could", "will", "would",
    "to", "of", "for", "in", "on", "and", "or",
    "if", "it", "this", "that", "be", "have", "has"
];

const importantWords = [
    "enterprise",
    "premium",
    "standard",
    "defective",
    "damaged",
    "warranty",
    "cancellation"
];


function getWords(text) {
    const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];

    return words.filter(word => !stopWords.includes(word));
}


function loadPolicies() {
    const files = fs.readdirSync(folder);

    for (const file of files) {
        if (!file.endsWith(".md")) continue;

        const text = fs.readFileSync(path.join(folder, file), "utf8");
        const parts = text.split(/^## /m);

        const title = parts[0].replace("#", "").trim();

        for (let i = 1; i < parts.length; i++) {
            const lines = parts[i].trim().split("\n");

            const heading = lines[0].trim();
            const content = lines.slice(1).join("\n").trim();

            sections.push({
                document: title,
                section: heading,
                content: content
            });
        }
    }
}


function searchPolicy(query, originalMessage = "") {
    const question = query + " " + originalMessage;

    const keywords = [...new Set(getWords(question))];

    const results = [];

    for (const section of sections) {
        let score = 0;

        const heading = getWords(section.section);
        const content = getWords(section.content);

        for (const word of keywords) {

            if (heading.includes(word)) {
                score += 3;
            }

            if (content.includes(word)) {
                score += 1;
            }

            if (importantWords.includes(word) &&
                heading.includes(word)) {
                score += 6;
            }

            if (word === "eu" && heading.includes("european")) {
                score += 8;
            }
        }

        if (score > 0) {
            results.push({
                document: section.document,
                section: section.section,
                content: section.content,
                score: score
            });
        }
    }

    results.sort((a, b) => b.score - a.score);

    return results.slice(0, 5);
}


loadPolicies();

module.exports = { searchPolicy, sections };