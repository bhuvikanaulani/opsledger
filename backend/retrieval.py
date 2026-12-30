import re
from pathlib import Path
from rank_bm25 import BM25Okapi


folder = Path(__file__).parent.parent / "policies"


def tokenize(text):
    return re.findall(r"\w+", text.lower())


def load_policies():
    sections = []

    for file in sorted(folder.glob("*.md")):
        text = file.read_text(encoding="utf-8-sig")
        parts = text.split("\n## ")

        title = parts[0].strip().removeprefix("# ")

        for part in parts[1:]:
            heading, content = part.split("\n", 1)

            sections.append({
                "document": title,
                "section": heading.strip(),
                "content": content.strip()
            })

    return sections


sections = load_policies()

documents = []

for section in sections:
    text = (
        section["document"] + " " +
        section["section"] + " " +
        section["content"]
    )

    documents.append(tokenize(text))


bm25 = BM25Okapi(documents)


def search_policy(query, limit=5):
    scores = bm25.get_scores(tokenize(query))

    ranked = sorted(
        range(len(scores)),
        key=lambda i: scores[i],
        reverse=True
    )

    results = []

    for i in ranked[:limit]:
        if scores[i] > 0:
            results.append({
                "document": sections[i]["document"],
                "section": sections[i]["section"],
                "content": sections[i]["content"],
                "score": round(float(scores[i]), 2)
            })

    return results