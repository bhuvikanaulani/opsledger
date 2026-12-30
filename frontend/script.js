const chatBox = document.getElementById("chatBox");
const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");

const chaosMode = document.getElementById("chaosMode");
const approvalModal = document.getElementById("approvalModal");

const confirmButton = document.getElementById("confirmButton");
const declineButton = document.getElementById("declineButton");

const tableHead = document.getElementById("tableHead");
const tableBody = document.getElementById("tableBody");
const tableContainer = document.querySelector(".table-container");
const searchInput = document.getElementById("searchInput");

const ordersTab = document.getElementById("ordersTab");
const refundsTab = document.getElementById("refundsTab");
const refreshButton = document.getElementById("refreshButton");

const tracePanel = document.getElementById("tracePanel");
const traceToggle = document.getElementById("traceToggle");
const traceContent = document.getElementById("traceContent");
const traceLatest = document.getElementById("traceLatest");

const scenarioDrawer = document.getElementById("scenarioDrawer");
const scenarioList = document.getElementById("scenarioList");

const chatPanel = document.querySelector(".chat-panel");
const dataPanel = document.querySelector(".data-panel");

let orders = [];
let refunds = [];

let currentTab = "orders";
let sessionId = null;
let approvalKey = null;
let busy = false;

// Display-only state
let dataLoaded = false;
let loadFailed = false;
let approvalOrderId = null;
let markedOrder = null;      // ledger row linked to the conversation
let flashMarked = false;
let expandedPanel = null;
let previousScroll = 0;


function money(amount) {
    return (amount / 100).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR"
    });
}


// Creates an element with an optional class and text. Text is never parsed as HTML.
function el(tag, className, text) {
    const node = document.createElement(tag);

    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;

    return node;
}


function scrollBehavior() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
}


/* ---------- API ---------- */

async function api(url, data) {
    const headers = {
        "Content-Type": "application/json"
    };

    if (sessionId) {
        headers["X-Session-Id"] = sessionId;
    }

    const response = await fetch(url, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(data)
    });

    const newSession = response.headers.get("X-Session-Id");

    if (newSession) {
        sessionId = newSession;
    }

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || "Request failed");
    }

    return result;
}


async function checkServer() {
    const status = document.getElementById("serverStatus");

    try {
        const response = await fetch("/health");

        if (!response.ok) {
            throw new Error();
        }

        status.textContent = "System online";
        status.classList.remove("offline");

    } catch {
        status.textContent = "System offline";
        status.classList.add("offline");
    }

    status.classList.remove("checking");
    status.title = status.textContent.trim();
}


/* ---------- Ledger ---------- */

// Updates a summary figure and highlights it only when a loaded value changes.
function setFigure(id, value) {
    const node = document.getElementById(id);
    const next = String(value);

    node.classList.remove("changed");

    if (dataLoaded && node.textContent !== next) {
        void node.offsetWidth; // restart the animation
        node.classList.add("changed");
    }

    node.textContent = next;
}


async function loadData() {
    refreshButton.classList.add("loading");

    try {
        const orderResponse = await fetch("/orders");
        const refundResponse = await fetch("/refunds");

        if (!orderResponse.ok || !refundResponse.ok) {
            throw new Error();
        }

        orders = await orderResponse.json();
        refunds = await refundResponse.json();

        let total = 0;

        for (const refund of refunds) {
            total += refund.amount;
        }

        const pending = orders.filter(order =>
            order.status === "Processing" ||
            order.status === "Shipped"
        );

        setFigure("totalOrders", orders.length);
        setFigure("totalRefunds", refunds.length);
        setFigure("refundAmount", money(total));
        setFigure("pendingOrders", pending.length);

        dataLoaded = true;
        loadFailed = false;

        renderTable();
        renderSuggestions();

        document.getElementById("updatedAt").textContent =
            "Updated " + new Date().toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit"
            });

    } catch {
        loadFailed = true;

        document.getElementById("recordCount").textContent =
            "Unable to load records";

        if (!dataLoaded) {
            showTableMessage("Unable to load records. Select Refresh to try again.");
        }

    } finally {
        refreshButton.classList.remove("loading");
    }
}


function showTableMessage(text) {
    const empty = document.getElementById("tableEmpty");

    empty.textContent = text;
    empty.hidden = !text;
}


function addCell(row, value, className) {
    const cell = el("td", className, value);

    cell.title = value ?? "";
    row.appendChild(cell);
}


function addBadge(row, status) {
    const cell = el("td", "col-status");

    cell.appendChild(el("span", "badge " + status.toLowerCase(), status));
    row.appendChild(cell);
}


function renderTable() {
    tableHead.replaceChildren();
    tableBody.replaceChildren();

    const search = searchInput.value.toLowerCase().trim();

    let records;
    let columns; // [heading, css class]

    if (currentTab === "orders") {
        records = orders;

        columns = [
            ["Order ID", "col-id"],
            ["Product", "col-product"],
            ["Amount", "col-amount"],
            ["Status", "col-status"],
            ["Tier", "col-extra"],
            ["Customer", "col-extra"]
        ];

    } else {
        records = refunds;

        columns = [
            ["Order ID", "col-id"],
            ["Product", "col-product"],
            ["Refund", "col-amount"],
            ["Reason", "col-reason"],
            ["Date", "col-extra"]
        ];
    }

    const headerRow = document.createElement("tr");

    for (const [heading, className] of columns) {
        const th = el("th", className, heading);

        th.scope = "col";
        headerRow.appendChild(th);
    }

    tableHead.appendChild(headerRow);

    let count = 0;

    for (const record of records) {
        const id = currentTab === "orders"
            ? record.id
            : record.order_id;

        if (!id.toLowerCase().includes(search) &&
            !record.product.toLowerCase().includes(search)) {
            continue;
        }

        const row = document.createElement("tr");

        addCell(row, id, "col-id");
        addCell(row, record.product, "col-product");
        addCell(row, money(record.amount), "col-amount");

        if (currentTab === "orders") {
            const status = record.refund_id
                ? "Refunded"
                : record.status;

            addBadge(row, status);
            addCell(row, record.tier, "col-extra");
            addCell(row, record.name, "col-extra");

        } else {
            addCell(row, record.reason, "col-reason");
            addCell(row, record.refund_date, "col-extra");
        }

        if (id === markedOrder) {
            row.classList.add("posted");

            if (flashMarked) row.classList.add("flash");
        }

        tableBody.appendChild(row);
        count++;
    }

    flashMarked = false;

    if (!dataLoaded) {
        showTableMessage(loadFailed
            ? "Unable to load records. Select Refresh to try again."
            : "Loading records...");
        return;
    }

    showTableMessage(count ? "" : search
        ? `No records match "${searchInput.value.trim()}".`
        : `No ${currentTab} yet.`);

    document.getElementById("recordCount").textContent =
        count + (count === 1 ? " record" : " records");
}


function switchTab(tab) {
    currentTab = tab;

    for (const [button, name] of [[ordersTab, "orders"], [refundsTab, "refunds"]]) {
        button.classList.toggle("active", name === tab);
        button.setAttribute("aria-pressed", String(name === tab));
    }

    searchInput.value = "";
    tableContainer.scrollTop = 0;

    renderTable();
}


/* ---------- Linking the conversation to the ledger ---------- */

function scrollToMarked() {
    const row = tableBody.querySelector("tr.posted");

    // Nothing to do while the ledger is hidden
    if (!row || !tableContainer.getClientRects().length) return;

    const box = tableContainer.getBoundingClientRect();
    const target = row.getBoundingClientRect();

    // Scrolls only the table, never the page
    tableContainer.scrollTo({
        top: tableContainer.scrollTop + target.top - box.top
            - (box.height - target.height) / 2,
        behavior: scrollBehavior()
    });
}


// Highlights an order's row. Uses records already loaded, with no extra requests.
function markOrder(orderId) {
    markedOrder = orderId;
    flashMarked = true;

    const visibleIds = currentTab === "orders"
        ? orders.map(order => order.id)
        : refunds.map(refund => refund.order_id);

    if (!visibleIds.includes(orderId)) {
        switchTab("orders");
        flashMarked = true;
    }

    const record = currentTab === "orders"
        ? orders.find(order => order.id === orderId)
        : refunds.find(refund => refund.order_id === orderId);

    const search = searchInput.value.toLowerCase().trim();

    // Clear the search only if it would hide the row
    if (record &&
        !orderId.toLowerCase().includes(search) &&
        !record.product.toLowerCase().includes(search)) {
        searchInput.value = "";
    }

    flashMarked = true;
    renderTable();
    scrollToMarked();
}


function locateOrder(orderId) {
    if (expandedPanel === chatPanel) restorePanel();

    showView("ledger");
    markOrder(orderId);
}


function orderLink(orderId) {
    const button = el("button", "order-ref", orderId);

    button.type = "button";
    button.dataset.order = orderId;
    button.title = "Show " + orderId + " in the ledger";

    return button;
}


/* ---------- Conversation ---------- */

// Citations, **bold**, order IDs and rupee amounts get their own styling.
function renderInline(parent, text) {
    const parts = text.split(
        /(\[[^\]]*§[^\]]*\]|\*\*[^*]+\*\*|ORD-\d+|₹\s?\d[\d,]*(?:\.\d+)?)/g
    );

    for (const part of parts) {
        if (part.startsWith("[") && part.includes("§")) {
            parent.appendChild(el("span", "citation", part));

        } else if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            const strong = document.createElement("strong");

            renderInline(strong, part.slice(2, -2));
            parent.appendChild(strong);

        } else if (/^ORD-\d+$/.test(part) && orders.some(order => order.id === part)) {
            parent.appendChild(orderLink(part));

        } else if (/^₹/.test(part)) {
            parent.appendChild(el("span", "amount", part));

        } else if (part) {
            parent.appendChild(document.createTextNode(part));
        }
    }
}


function renderText(parent, text) {
    for (const line of String(text).split("\n")) {
        const listItem = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/);
        const row = el("div", line.trim() ? "line" : "line gap");

        if (listItem) {
            const content = el("span");

            row.classList.add("list-line");
            row.appendChild(el("span", "list-marker",
                /\d/.test(listItem[1]) ? listItem[1] : "•"));
            renderInline(content, listItem[2]);
            row.appendChild(content);

        } else {
            renderInline(row, line);
        }

        parent.appendChild(row);
    }
}


function addMessage(text, type = "bot") {
    const welcome = chatBox.querySelector(".welcome");

    if (welcome) welcome.remove();

    const message = el("div", "message " + type);

    if (type !== "user") {
        const names = {
            warning: "Needs attention",
            error: "Something went wrong",
            success: "Refund posted"
        };

        message.appendChild(el("div", "author", names[type] || "OpsLedger"));
    }

    const bubble = el("div", "bubble");

    renderText(bubble, text);

    message.appendChild(bubble);
    chatBox.appendChild(message);

    chatBox.scrollTop = chatBox.scrollHeight;

    return message;
}


// Structured version of the success message
function addReceipt(orderId, amount) {
    const message = addMessage("Refund successful!", "success");
    const bubble = message.querySelector(".bubble");
    const details = el("dl", "receipt");

    for (const [label, value] of [["Order", orderId], ["Amount", money(amount)]]) {
        const row = el("div");

        row.appendChild(el("dt", "", label));
        row.appendChild(el("dd", "", value));
        details.appendChild(row);
    }

    const show = orderLink(orderId);

    show.textContent = "Show in ledger";
    show.className = "btn order-action";

    bubble.appendChild(details);
    bubble.appendChild(show);

    chatBox.scrollTop = chatBox.scrollHeight;
}


// Suggested questions only fill the input. Nothing is sent until you press Send.
function renderSuggestions() {
    const container = chatBox.querySelector(".suggestions");

    if (!container) return;

    const questions = ["What is the refund policy?"];
    const open = orders.find(order =>
        !order.refund_id &&
        (order.status === "Processing" || order.status === "Shipped")
    );

    if (open) {
        questions.push(`What is the status of ${open.id}?`);
    }

    container.replaceChildren();

    for (const question of questions) {
        const button = el("button", "suggestion", question);

        button.type = "button";
        button.addEventListener("click", () => {
            messageInput.value = question;
            messageInput.focus();
        });

        container.appendChild(button);
    }
}


function showWelcome() {
    const welcome = document.getElementById("welcomeTemplate")
        .content.firstElementChild.cloneNode(true);

    const tests = scenarioList.cloneNode(true);

    tests.removeAttribute("id");
    welcome.appendChild(tests);

    chatBox.replaceChildren(welcome);
    chatBox.scrollTop = 0;

    renderSuggestions();
}


/* ---------- Execution trace ---------- */

function setTraceOpen(open) {
    tracePanel.classList.toggle("open", open);
    traceToggle.setAttribute("aria-expanded", String(open));
}


// A retry can succeed even if the previous attempt was rolled back.
function describeAttempt(entry) {
    const tags = [];
    const failed = entry.rolledBack || /timeout|unavailable|fail|error/i.test(entry.message);

    if (entry.attempt > 1) tags.push(["Retry", "info"]);
    if (entry.rolledBack) tags.push(["Rolled back", "warn"]);
    if (failed) tags.push(["Failed", "bad"]);
    if (entry.duration) tags.push([entry.duration, ""]);
    if (parseFloat(entry.retryDelay) > 0) {
        tags.push(["Wait " + entry.retryDelay, "warn"]);
    }

    return { text: entry.message, tags, failed };
}


// Display only the tool data returned by the server, never the approval object.
function showSteps(item, steps) {
    const names = {
        lookup_order: "Order lookup",
        search_policy: "Policy search",
        check_eligibility: "Eligibility check",
        prepare_refund: "Prepare refund",
        grounding_check: "Grounding check",
        safety_check: "Safety check"
    };

    for (const step of steps) {
        const block = el("div", "tool-step");
        const row = el("div", "trace-facts");
        row.appendChild(el("strong", "", names[step.tool] || step.tool));
        if (step.duration) row.appendChild(el("span", "step-time", step.duration));
        block.appendChild(row);

        if (step.input?.orderId) row.appendChild(orderLink(step.input.orderId));

        if (step.tool === "search_policy") {
            block.appendChild(el("p", "trace-query", step.input.query));

            for (const match of step.output) {
                const details = el("details", "policy-match");
                const summary = el("summary");
                summary.appendChild(el("span", "", match.document + " §" + match.section));
                summary.appendChild(el("span", "tag info", "Score " + match.score));
                details.appendChild(summary);
                details.appendChild(el("p", "", match.content));
                block.appendChild(details);
            }

            if (!step.output.length) block.appendChild(el("p", "", "No matching sections"));
        }

        if (step.tool === "grounding_check") {
            const label = step.verified ? "Verified" : "Withheld";
            row.appendChild(el("span", step.verified ? "tag good" : "tag warn", label));
            block.appendChild(el("p", "", step.reason + " · " + step.evidenceCount + " evidence sentences"));
        }

        if (step.tool === "safety_check") {
            block.appendChild(el("span", "tag warn", step.output));
        }

        item.appendChild(block);
    }
}


function addTrace(title, data, failed = false, links = {}) {
    const empty = traceContent.querySelector(".empty-trace");

    if (empty) {
        empty.remove();
    }

    const item = el("article", failed ? "trace-item failed" : "trace-item");

    const heading = el("div", "trace-heading");
    heading.appendChild(el("strong", "", title));
    heading.appendChild(el("time", "", new Date().toLocaleTimeString("en-IN")));
    item.appendChild(heading);

    const facts = el("div", "trace-facts");
    const fact = (text, tone = "") => facts.appendChild(el("span", "tag " + tone, text));

    if (data.success === true) {
        fact(data.duplicate ? "Duplicate, nothing issued" : "Refund executed",
            data.duplicate ? "warn" : "good");
    }
    if (data.success === false) fact("Refund not completed", "bad");
    if (data.approvalRequired === true) fact("Confirmation required", "info");
    if (data.approvalRequired === false) fact("No confirmation needed");
    if (data.escalation) fact("Needs human review", "warn");
    if (data.refundIssued === false) fact("No refund issued");
    if (data.chaosMode) fact("Chaos mode", "warn");
    if (data.duration) fact("Total " + data.duration);
    if (data.serverTime) fact("Server " + data.serverTime);

    if (links.order) facts.appendChild(orderLink(links.order));

    if (facts.childElementCount) item.appendChild(facts);

    if (data.error) {
        item.appendChild(el("p", "trace-error", data.error));
    }

    if (links.citations && links.citations.length) {
        const cited = el("div", "trace-facts");

        cited.appendChild(el("span", "trace-label", "Cited in reply"));

        for (const citation of new Set(links.citations)) {
            cited.appendChild(el("span", "citation", citation));
        }

        item.appendChild(cited);
    }

    if (data.steps) showSteps(item, data.steps);

    if (Array.isArray(data.attempts) && data.attempts.length) {
        const list = el("ol", "attempts");

        for (const entry of data.attempts) {
            const { text, tags, failed: entryFailed } = describeAttempt(entry);
            const step = el("li", entryFailed ? "bad" : "");

            for (const [label, tone] of tags) {
                step.appendChild(el("span", "tag " + tone, label));
            }

            step.appendChild(el("span", "attempt-text", text));
            list.appendChild(step);
        }

        item.appendChild(list);
    }

    const raw = el("details");
    raw.appendChild(el("summary", "", data.steps ? "Tool inputs and outputs (JSON)" : "Raw data (JSON)"));
    raw.appendChild(el("pre", "", JSON.stringify(data, null, 2)));
    item.appendChild(raw);

    traceContent.prepend(item);
    traceContent.scrollTop = 0;

    traceLatest.textContent = title + (failed ? " (failed)" : "");
    traceLatest.classList.toggle("bad", failed);

    if (document.body.dataset.view !== "trace") {
        document.querySelector('.mobile-nav [data-view="trace"]')
            .classList.add("unread");
    }
}


/* ---------- Requests ---------- */

function setBusy(value) {
    busy = value;

    sendButton.disabled = value;
    messageInput.disabled = value;
    chaosMode.disabled = value;

    confirmButton.disabled = value;
    declineButton.disabled = value;

    document.getElementById("newChat").disabled = value;

    for (const button of document.querySelectorAll(".scenario")) {
        button.disabled = value;
    }
}


function syncChaos() {
    document.body.classList.toggle("chaos", chaosMode.checked);
}


function showApproval(approval) {
    approvalKey = approval.idempotencyKey;
    approvalOrderId = approval.orderId;

    document.getElementById("approvalOrder").textContent =
        approval.orderId;

    document.getElementById("approvalAction").textContent =
        approval.action === "cancel"
            ? "Cancel and refund"
            : "Refund";

    document.getElementById("approvalFee").textContent =
        money(approval.fee);

    document.getElementById("approvalAmount").textContent =
        money(approval.refund);

    // Extra context from the loaded ledger. Fee and refund come from the server.
    const order = orders.find(item => item.id === approval.orderId);

    document.getElementById("approvalProductRow").hidden = !order;
    document.getElementById("approvalValueRow").hidden = !order;

    if (order) {
        document.getElementById("approvalProduct").textContent = order.product;
        document.getElementById("approvalValue").textContent = money(order.amount);
    }

    document.getElementById("chaosWarning").hidden =
        !chaosMode.checked;

    if (scenarioDrawer.open) scenarioDrawer.close();

    approvalModal.showModal();
}


async function sendMessage(text) {
    if (!text.trim() || busy) return;

    addMessage(text, "user");

    messageInput.value = "";

    setBusy(true);

    const loading = addMessage("Checking your request...", "bot pending");

    const start = Date.now();

    try {
        const result = await api("/chat", {
            message: text
        });

        loading.remove();

        addMessage(
            result.reply,
            result.escalate ? "warning" : "bot"
        );

        addTrace("Agent response", {
            duration: (Date.now() - start) + " ms",
            serverTime: result.duration,
            steps: result.trace || [],
            approvalRequired: Boolean(result.approval),
            escalation: result.escalate
        }, false, {
            order: result.approval && result.approval.orderId,
            citations: String(result.reply).match(/\[[^\]]*§[^\]]*\]/g)
        });

        if (result.approval) {
            showApproval(result.approval);
        }

    } catch (error) {
        loading.remove();

        addMessage(error.message, "error");

        addTrace("Agent request failed", {
            error: error.message
        }, true);

    } finally {
        setBusy(false);

        if (!approvalModal.open) {
            messageInput.focus();
        }
    }
}


async function confirmRefund() {
    if (!approvalKey || busy) return;

    setBusy(true);

    confirmButton.textContent = "Processing...";

    const start = Date.now();

    try {
        const result = await api("/confirm", {
            key: approvalKey,
            chaos: chaosMode.checked
        });

        approvalModal.close();
        approvalKey = null;

        const orderId = result.orderId || approvalOrderId;

        if (result.success) {
            if (result.duplicate) {
                addMessage(
                    "This refund was already processed. No additional refund was issued.",
                    "warning"
                );

            } else {
                addReceipt(result.orderId, result.refund);
            }

        } else {
            addMessage(
                result.message || result.error || "Refund failed.",
                "error"
            );
        }

        addTrace("Refund execution", {
            success: result.success,
            duration: (Date.now() - start) + " ms",
            chaosMode: chaosMode.checked,
            duplicate: result.duplicate || false,
            escalation: result.escalate || false,
            attempts: result.history || []
        }, !result.success, { order: orderId });

        await loadData();

        // Show what happened next to the record it happened to
        setTraceOpen(true);

        if (result.success) {
            markOrder(orderId);
        }

    } catch (error) {
        approvalModal.close();

        addMessage(
            "Unable to verify the refund status. Check the ledger before retrying.",
            "error"
        );

        addTrace("Confirmation error", {
            error: error.message
        }, true, { order: approvalOrderId });

        await loadData();

    } finally {
        setBusy(false);
        confirmButton.textContent = "Confirm refund";
        messageInput.focus();
    }
}


async function declineRefund() {
    if (busy) return;

    setBusy(true);

    try {
        const result = await api("/cancel", {});

        approvalKey = null;
        approvalModal.close();

        addMessage(result.message);

        addTrace("Approval declined", {
            refundIssued: false
        });

    } catch (error) {
        approvalModal.close();

        addMessage(error.message, "error");

    } finally {
        setBusy(false);
        messageInput.focus();
    }
}


function newConversation() {
    if (busy) return;

    sessionId = null;
    approvalKey = null;
    markedOrder = null;

    traceContent.replaceChildren(
        el("p", "empty-trace", "Send a request to view execution details.")
    );
    traceLatest.textContent = "No requests yet";
    document.querySelector('.mobile-nav [data-view="trace"]').classList.remove("unread");
    traceLatest.classList.remove("bad");

    chaosMode.checked = false;
    syncChaos();

    showWelcome();
    renderTable();
    showView("chat");

    messageInput.focus();
}


function runScenario(button) {
    if (busy) return;

    if (scenarioDrawer.open) scenarioDrawer.close();

    newConversation();

    chaosMode.checked = button.dataset.chaos === "true";
    syncChaos();

    // Mark the conversation as a test run
    const name = button.querySelector("span").textContent;

    chatBox.replaceChildren(el("p", "test-marker",
        "Test scenario: " + name + (chaosMode.checked ? ", chaos mode on" : "")));

    sendMessage(button.dataset.message);
}


/* ---------- Layout ---------- */

// Small screens show one view at a time. Panels stay in the page, so state is kept.
function showView(view) {
    document.body.dataset.view = view;

    for (const button of document.querySelectorAll(".mobile-nav button")) {
        button.setAttribute("aria-pressed", String(button.dataset.view === view));

        if (button.dataset.view === view) button.classList.remove("unread");
    }
}


function setExpandButton(panel, expanded) {
    const button = panel.querySelector(".expand-button");
    const name = panel === chatPanel ? "conversation" : "ledger";
    const action = expanded ? "Restore" : "Expand";

    button.querySelector(".expand-label").textContent = action;
    button.setAttribute("aria-label", action + " " + name);
    button.setAttribute("aria-expanded", String(expanded));
}


function expandPanel(panel) {
    if (expandedPanel === panel) {
        restorePanel();
        return;
    }

    if (expandedPanel) {
        restorePanel();
    }

    previousScroll = window.scrollY;

    expandedPanel = panel;

    panel.classList.add("expanded");
    document.body.classList.add("panel-open");

    setExpandButton(panel, true);

    if (panel === chatPanel) {
        messageInput.focus();
    }
}


function restorePanel() {
    if (!expandedPanel) return;

    const panel = expandedPanel;

    panel.classList.remove("expanded");
    document.body.classList.remove("panel-open");

    setExpandButton(panel, false);

    expandedPanel = null;

    panel.querySelector(".expand-button").focus({ preventScroll: true });

    window.scrollTo(0, previousScroll);
    scrollToMarked();
}


function openScenarios() {
    if (!approvalModal.open && !scenarioDrawer.open) {
        scenarioDrawer.showModal();
    }
}


/* ---------- Events ---------- */

chatForm.addEventListener("submit", event => {
    event.preventDefault();

    sendMessage(messageInput.value.trim());
});


ordersTab.addEventListener("click", () => switchTab("orders"));
refundsTab.addEventListener("click", () => switchTab("refunds"));

searchInput.addEventListener("input", renderTable);

confirmButton.addEventListener("click", confirmRefund);
declineButton.addEventListener("click", declineRefund);


approvalModal.addEventListener("cancel", event => {
    event.preventDefault();

    if (!busy) {
        declineRefund();
    }
});


refreshButton.addEventListener("click", loadData);

document.getElementById("newChat")
    .addEventListener("click", newConversation);

chaosMode.addEventListener("change", syncChaos);


document.getElementById("openScenarios")
    .addEventListener("click", openScenarios);

document.getElementById("closeScenarios")
    .addEventListener("click", () => scenarioDrawer.close());

// A click on the dimmed area outside the drawer closes it
scenarioDrawer.addEventListener("click", event => {
    if (event.target === scenarioDrawer) scenarioDrawer.close();
});


// One listener covers scenario buttons and order links, including new ones
document.addEventListener("click", event => {
    const scenario = event.target.closest(".scenario");

    if (scenario) {
        runScenario(scenario);
        return;
    }

    const link = event.target.closest("[data-order]");

    if (link) {
        locateOrder(link.dataset.order);
    }
});


traceToggle.addEventListener("click", () => {
    setTraceOpen(!tracePanel.classList.contains("open"));
});


for (const button of document.querySelectorAll(".mobile-nav button")) {
    button.addEventListener("click", () => {
        restorePanel();
        showView(button.dataset.view);
        scrollToMarked();
    });
}


for (const button of document.querySelectorAll(".expand-button")) {
    button.addEventListener("click", () => {
        expandPanel(button.closest(".panel"));
    });
}


document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();

        if (scenarioDrawer.open) {
            scenarioDrawer.close();
        } else {
            openScenarios();
        }
        return;
    }

    // Arrow keys move through the scenario list
    if (scenarioDrawer.open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();

        const items = [...scenarioList.querySelectorAll(".scenario:not(:disabled)")];

        if (!items.length) return;

        const current = items.indexOf(document.activeElement);
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = current === -1
            ? (step === 1 ? 0 : items.length - 1)
            : (current + step + items.length) % items.length;

        items[next].focus();
        return;
    }

    if (event.key === "Escape" && !approvalModal.open && !scenarioDrawer.open) {
        restorePanel();
    }
});


if (/Mac|iPhone|iPad/.test(navigator.platform)) {
    document.querySelector("#openScenarios kbd").textContent = "⌘ K";
}


/* ---------- Start ---------- */

showWelcome();
checkServer();
loadData();
