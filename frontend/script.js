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
const searchInput = document.getElementById("searchInput");

const ordersTab = document.getElementById("ordersTab");
const refundsTab = document.getElementById("refundsTab");

const traceContent = document.getElementById("traceContent");

let orders = [];
let refunds = [];

let currentTab = "orders";
let sessionId = null;
let approvalKey = null;
let busy = false;


function money(amount) {
    return (amount / 100).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR"
    });
}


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
}


async function loadData() {
    try {
        const orderResponse = await fetch("/orders");
        const refundResponse = await fetch("/refunds");

        if (!orderResponse.ok || !refundResponse.ok) {
            throw new Error();
        }

        orders = await orderResponse.json();
        refunds = await refundResponse.json();

        document.getElementById("totalOrders").textContent =
            orders.length;

        document.getElementById("totalRefunds").textContent =
            refunds.length;

        let total = 0;

        for (const refund of refunds) {
            total += refund.amount;
        }

        document.getElementById("refundAmount").textContent =
            money(total);

        const pending = orders.filter(order =>
            order.status === "Processing" ||
            order.status === "Shipped"
        );

        document.getElementById("pendingOrders").textContent =
            pending.length;

        renderTable();

    } catch {
        document.getElementById("recordCount").textContent =
            "Unable to load records";
    }
}


function addCell(row, value) {
    const cell = document.createElement("td");

    cell.textContent = value;

    row.appendChild(cell);
}


function addBadge(row, status) {
    const cell = document.createElement("td");
    const badge = document.createElement("span");

    badge.className = "badge " + status.toLowerCase();
    badge.textContent = status;

    cell.appendChild(badge);
    row.appendChild(cell);
}


function renderTable() {
    tableHead.replaceChildren();
    tableBody.replaceChildren();

    const search = searchInput.value.toLowerCase().trim();

    let records;
    let headings;

    if (currentTab === "orders") {
        records = orders;

        headings = [
            "Order ID",
            "Product",
            "Amount",
            "Status",
            "Tier",
            "Customer"
        ];

    } else {
        records = refunds;

        headings = [
            "Order ID",
            "Product",
            "Refund",
            "Reason",
            "Date"
        ];
    }

    const headerRow = document.createElement("tr");

    for (const heading of headings) {
        const th = document.createElement("th");

        th.textContent = heading;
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

        addCell(row, id);
        addCell(row, record.product);
        addCell(row, money(record.amount));

        if (currentTab === "orders") {
            const status = record.refund_id
                ? "Refunded"
                : record.status;

            addBadge(row, status);
            addCell(row, record.tier);
            addCell(row, record.name);

        } else {
            addCell(row, record.reason);
            addCell(row, record.refund_date);
        }

        tableBody.appendChild(row);
        count++;
    }

    document.getElementById("recordCount").textContent =
        count + " records";
}


function addMessage(text, type = "bot") {
    const message = document.createElement("div");
    message.className = "message " + type;

    if (type !== "user") {
        const avatar = document.createElement("div");

        avatar.className = "avatar";
        avatar.textContent = "OL";

        message.appendChild(avatar);
    }

    const bubble = document.createElement("div");

    bubble.className = "bubble";
    bubble.style.whiteSpace = "pre-wrap";

    const parts = text.split(/(\[[^\]]*§[^\]]*\])/g);

    for (const part of parts) {
        if (part.startsWith("[") && part.includes("§")) {
            const citation = document.createElement("span");

            citation.className = "citation";
            citation.textContent = part;

            bubble.appendChild(citation);

        } else {
            bubble.appendChild(document.createTextNode(part));
        }
    }

    message.appendChild(bubble);
    chatBox.appendChild(message);

    chatBox.scrollTop = chatBox.scrollHeight;

    return message;
}


function addTrace(title, data, failed = false) {
    const empty = traceContent.querySelector(".empty-trace");

    if (empty) {
        empty.remove();
    }

    const item = document.createElement("div");

    item.className = failed
        ? "trace-item failed"
        : "trace-item";

    const heading = document.createElement("strong");
    heading.textContent = title;

    const details = document.createElement("pre");
    details.textContent = JSON.stringify(data, null, 2);

    item.appendChild(heading);
    item.appendChild(details);

    traceContent.prepend(item);
}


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


function showApproval(approval) {
    approvalKey = approval.idempotencyKey;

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

    document.getElementById("chaosWarning").hidden =
        !chaosMode.checked;

    approvalModal.showModal();
}


async function sendMessage(text) {
    if (!text.trim() || busy) return;

    addMessage(text, "user");

    messageInput.value = "";

    setBusy(true);

    const loading = addMessage("Checking your request...");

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
            approvalRequired: Boolean(result.approval),
            escalation: result.escalate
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

        if (result.success) {
            if (result.duplicate) {
                addMessage(
                    "This refund was already processed. No additional refund was issued.",
                    "warning"
                );

            } else {
                addMessage(
                    `Refund successful!\n\nOrder: ${result.orderId}\nAmount: ${money(result.refund)}`,
                    "success"
                );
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
        }, !result.success);

        await loadData();

    } catch (error) {
        approvalModal.close();

        addMessage(
            "Unable to verify the refund status. Check the ledger before retrying.",
            "error"
        );

        addTrace("Confirmation error", {
            error: error.message
        }, true);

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

    chatBox.replaceChildren();
    traceContent.replaceChildren();

    chaosMode.checked = false;

    addMessage(
        "Hi! I'm your OpsLedger assistant. How can I help you today?"
    );

    const empty = document.createElement("p");

    empty.className = "empty-trace";
    empty.textContent = "Send a request to view execution details.";

    traceContent.appendChild(empty);

    messageInput.focus();
}


chatForm.addEventListener("submit", event => {
    event.preventDefault();

    sendMessage(messageInput.value.trim());
});


ordersTab.addEventListener("click", () => {
    currentTab = "orders";

    ordersTab.classList.add("active");
    refundsTab.classList.remove("active");

    searchInput.value = "";

    renderTable();
});


refundsTab.addEventListener("click", () => {
    currentTab = "refunds";

    refundsTab.classList.add("active");
    ordersTab.classList.remove("active");

    searchInput.value = "";

    renderTable();
});


searchInput.addEventListener("input", renderTable);

confirmButton.addEventListener("click", confirmRefund);

declineButton.addEventListener("click", declineRefund);


approvalModal.addEventListener("cancel", event => {
    event.preventDefault();

    if (!busy) {
        declineRefund();
    }
});


document.getElementById("refreshButton")
    .addEventListener("click", loadData);

document.getElementById("newChat")
    .addEventListener("click", newConversation);


const scenarios = document.querySelectorAll(".scenario");

for (const button of scenarios) {
    button.addEventListener("click", () => {
        if (busy) return;

        newConversation();

        chaosMode.checked = button.dataset.chaos === "true";

        sendMessage(button.dataset.message);
    });
}


checkServer();
loadData();

const chatPanel = document.querySelector(".chat-panel");
const dataPanel = document.querySelector(".data-panel");

let expandedPanel = null;
let previousScroll = 0;


function expandPanel(panel, button) {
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

    button.textContent = "↙ Restore";
    button.setAttribute("aria-expanded", "true");

    if (panel === chatPanel) {
        messageInput.focus();
    }
}


function restorePanel() {
    if (!expandedPanel) return;

    const button = expandedPanel.querySelector(".expand-button");

    expandedPanel.classList.remove("expanded");
    document.body.classList.remove("panel-open");

    button.textContent = "⛶ Expand";
    button.setAttribute("aria-expanded", "false");

    expandedPanel = null;

    button.focus({ preventScroll: true });

    window.scrollTo(0, previousScroll);
}


function addExpandButton(panel) {
    const header = panel.querySelector(".panel-header");

    const actions = document.createElement("div");
    actions.className = "panel-actions";

    const existingButton = header.lastElementChild;

    actions.appendChild(existingButton);

    const button = document.createElement("button");

    button.className = "expand-button";
    button.textContent = "⛶ Expand";
    button.setAttribute("aria-expanded", "false");

    button.addEventListener("click", () => {
        expandPanel(panel, button);
    });

    actions.appendChild(button);

    header.appendChild(actions);
}


addExpandButton(chatPanel);
addExpandButton(dataPanel);


document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !approvalModal.open) {
        restorePanel();
    }
});