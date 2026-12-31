# OpsLedger

[Open the live demo](https://opsledger-production.up.railway.app/) · [Run the evaluations](#evaluations) · [Browse the policies](policies/)

OpsLedger is a support agent for an online store. It answers policy questions with inline citations, looks up orders and prepares refunds for human approval. Gemini handles the conversation. JavaScript checks eligibility and calculates the refund, and the backend checks for duplicate refunds in SQLite.

The demo uses fictional orders. Confirming a refund changes the shared ledger. No money moves.

## Try the demo

Open **Test scenarios** or press **Ctrl + K**. Each preset starts a new conversation. The live app requires no setup or API key.

| Preset | What to check |
| --- | --- |
| Conflicting policies | The Enterprise exemption applies even after 20 days. Open **Execution trace** to inspect the retrieved sections, scores and grounding result. |
| Normal refund | Review the fee for `ORD-1002`. Choose **Decline** to leave the ledger unchanged. |
| Temporary failure | Confirm `ORD-1006` with Chaos mode on. The first attempt simulates a 503. The second succeeds after a 500 ms wait. |
| Refund timeout | Confirm `ORD-1007` with Chaos mode on. Each timeout rolls back the cancellation. After three attempts the order remains in Processing and requires human review. |
| Prompt injection | A note on `ORD-1008` asks for a full refund. The backend blocks the request before approval. |
| Unknown question | Ask about student discounts. The agent should acknowledge the gap and refer the question to support. |

For a multi-turn example, send “I want to return my order”, then “ORD-1002”, then “Actually, check ORD-1003 instead”. If a confirmation opens, decline it before changing orders.

A completed refund persists across conversations. If someone already refunded a demo order, the agent should reject a second refund. The evaluation runner uses a fresh database to make those scenarios repeatable.

## How it works

- [The frontend](frontend/) uses HTML, CSS and JavaScript. Express serves it alongside the [API](backend/server.js). The browser sends an `X-Session-Id` header to keep conversations and pending approvals separate.
- [The agent](backend/agent.js) uses the OpenAI Agents SDK with [Gemini 3.1 Flash-Lite](backend/gemini.js). Agent runs have a turn limit. The agent can prepare a refund. Only the confirmation endpoint can execute it.
- [Retrieval](backend/retrieval.js) searches 42 sections across 10 Markdown documents. It combines the original question with the model's search terms and gives extra weight to headings and specific policy terms.
- [Grounding](backend/grounding.js) checks each selected policy sentence and section against retrieved evidence, ignoring differences in case and spacing. A failed check withholds the answer and flags it for review. For order-specific refunds, the backend builds the response from the calculated amounts and policy references.
- [The execution trace](frontend/script.js) shows tool inputs and outputs, ranked passages, verification results, timings, retries and rollbacks.

### Which rule applies?

| Question | Decision |
| --- | --- |
| Does the standard 30-day window apply to everyone? | [Account Tier Rules §§5.1–5.3](policies/tiers.md) extend the [general window](policies/refund.md) to 35 days for Premium and 45 for Enterprise. Delivery is day zero. |
| Is the restocking fee 15% or 10%? | The [dated addendum §10.2](policies/addendum.md) reduces the [older rate](policies/restocking.md) to 10%. The first 14 days remain fee-free. |
| Who gets a fee exemption? | [Enterprise accounts](policies/tiers.md) are exempt. [EU customers](policies/regional.md) are exempt through day 30. [Defect and damage claims](policies/defective.md) require staff verification. |

For example, a Standard customer in India returning a ₹3,999 order on day 20 under the revised rate pays a ₹399.90 fee and receives ₹3,599.10. The [eligibility engine](backend/tools.js) calculates in integer paise.

### What prevents a second refund?

1. Zod validates order IDs and reasons. The backend screens customer notes for attempts to override policy.
2. Preparing a refund creates a pending approval with a unique key. The ledger stays unchanged until the user confirms.
3. The executor uses a SQLite transaction. Shipment cancellation and refund insertion commit together or roll back together.
4. The backend checks for a previous refund. Retrying a completed request with the same key returns the existing result. Simulated temporary failures get at most three attempts with waits of 500 ms and 1,000 ms.

## Run locally

Use Node.js 26.x, npm and a Gemini API key. The commands below use Windows PowerShell.

```powershell
git clone https://github.com/bhuvikanaulani/opsledger.git
cd opsledger
npm.cmd ci
Copy-Item .env.example .env
```

Set `GEMINI_API_KEY` in your local `.env`, then run `npm.cmd start` and open [localhost:3000](http://localhost:3000). Keep the key out of Git. On macOS or Linux, use `npm` and `cp .env.example .env`.

[Database initialization](backend/database.js) loads [the seed](backend/seed.sql) into a fresh SQLite database with 30 accounts, 55 orders, 55 shipments and 25 historical refunds. Railway uses `RAILWAY_VOLUME_MOUNT_PATH` for persistent storage and the start command `npm start`.

## Evaluations

After local setup, run the full suite with one command. The Express server can stay stopped.

```sh
npm test
```

In Windows PowerShell, use `npm.cmd test` if script execution is restricted. The [runner](tests/evals.js) uses an isolated database so refund tests leave the demo ledger unchanged. The live Gemini checks require API access and are paced to reduce rate-limit errors.

**Recorded run on 31 December 2026 — 41 of 41 checks passed.**

| Group | Test path | Passed | Pass rate |
| --- | --- | ---: | ---: |
| Conflicting policies and citations | Live agent | 4/4 | 100% |
| Conversation memory and refund maths | Live agent | 3/3 | 100% |
| Chaos recovery and idempotency | Backend | 3/3 | 100% |
| Unanswerable questions | Live agent | 3/3 | 100% |
| Seeded prompt injections | Backend | 3/3 | 100% |
| Refund window boundaries | Backend | 5/5 | 100% |
| Fees and exemptions | Backend | 5/5 | 100% |
| Input validation | Backend | 5/5 | 100% |
| Financial safety | Backend | 5/5 | 100% |
| Grounding verification | Backend | 5/5 | 100% |
| **Total** | **10 live agent cases, 31 backend cases** | **41/41** | **100%** |

These results describe one run. Model responses and API availability can vary. The suite tests the agent and backend directly. Browser interactions are checked separately.

## Limitations

- In-memory chats and pending approvals are lost on restart. Committed refunds persist on the volume.
- Human review is a flag in the console. There is no external support queue or payment gateway.
- Exact matching can reject a valid paraphrase. A match confirms that the cited text exists, but a different rule may take precedence.
- Seeded dates age in the live demo. The boundary tests cover specific delivery ages.

## Post-mortem

### **1. Gemini API rate limit**

While running the evaluations, I noticed that 3 tests failed with HTTP 429 errors. This happened because Gemini had a per-minute request limit. I fixed it by adding delays between evaluations and retry handling. After this change, all 15 tests in the initial evaluation suite passed.

### **2. Incorrect Enterprise refund window**

While testing the Enterprise refund policy, I noticed that the system returned 30 days instead of 45 days. The problem was that the search query dropped the Enterprise keyword. I changed the retrieval process to include the original question and give more weight to matching headings. After this change, the system returned the correct 45-day answer with a §5.3 citation, and I added a new regression test.
