import {
  computeMonthlySummary,
  createTransaction,
  filterTransactions,
  formatINR,
  formatMonthLabel,
  getCategoriesByType,
  getCategoryById,
  getTodayDateString,
  shiftMonthKey,
  transactionsToCSV,
  validateImportData,
  buildSampleData
} from "./budgetCore.js";

const STORAGE_KEY = "rupeeledger_state_v1";
const INSTALL_DISMISSED_KEY = "rupeeledger_install_dismissed_v1";

const state = {
  transactions: [],
  budgets: { overall: 0, categories: {} },
  currentMonthKey: getTodayDateString().slice(0, 7),
  activeTab: "overview",
  txFilters: { type: "all", categoryId: "all", query: "" },
  modalTxType: "expense",
  modalCategoryId: "food"
};

const els = {
  monthLabel: document.getElementById("current-month-label"),
  prevMonthBtn: document.getElementById("prev-month-btn"),
  nextMonthBtn: document.getElementById("next-month-btn"),
  installBanner: document.getElementById("install-banner"),
  dismissInstallBtn: document.getElementById("dismiss-install-btn"),

  // Overview
  netBalance: document.getElementById("overview-net-balance"),
  savingsRate: document.getElementById("savings-rate-badge"),
  incomeTotal: document.getElementById("overview-income"),
  expenseTotal: document.getElementById("overview-expenses"),
  overallSpent: document.getElementById("overall-budget-spent"),
  overallLimit: document.getElementById("overall-budget-limit"),
  overallBar: document.getElementById("overall-budget-bar"),
  overallStatus: document.getElementById("overall-budget-status"),
  categoryBreakdownList: document.getElementById("category-breakdown-list"),
  recentTransactionsList: document.getElementById("recent-transactions-list"),

  // Transactions
  txSearch: document.getElementById("tx-search-input"),
  txCategoryFilter: document.getElementById("tx-category-filter"),
  txCountHeading: document.getElementById("tx-count-heading"),
  txFilteredTotal: document.getElementById("tx-filtered-total"),
  allTransactionsList: document.getElementById("all-transactions-list"),

  // Budgets
  budgetsOverallSummary: document.getElementById("budgets-overall-summary"),
  budgetCategoriesList: document.getElementById("budget-categories-list"),

  // Transaction modal
  txModal: document.getElementById("tx-modal"),
  txModalTitle: document.getElementById("tx-modal-title"),
  txForm: document.getElementById("tx-form"),
  txEditId: document.getElementById("tx-edit-id"),
  txAmount: document.getElementById("tx-amount"),
  txCategoryGrid: document.getElementById("tx-category-grid"),
  txDate: document.getElementById("tx-date"),
  txNote: document.getElementById("tx-note"),
  txFormError: document.getElementById("tx-form-error"),
  deleteTxBtn: document.getElementById("delete-tx-btn"),

  // Budget modal
  budgetModal: document.getElementById("budget-modal"),
  budgetModalTitle: document.getElementById("budget-modal-title"),
  budgetModalDesc: document.getElementById("budget-modal-desc"),
  budgetForm: document.getElementById("budget-form"),
  budgetTargetKey: document.getElementById("budget-target-key"),
  budgetLimitInput: document.getElementById("budget-limit-input"),

  // Toast
  toast: document.getElementById("toast")
};

let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 2400);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = validateImportData(JSON.parse(raw));
    state.transactions = parsed.transactions;
    state.budgets = parsed.budgets;
  } catch {
    state.transactions = [];
    state.budgets = { overall: 0, categories: {} };
  }
}

function saveState() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      transactions: state.transactions,
      budgets: state.budgets
    })
  );
}

function initInstallBanner() {
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const dismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === "1";
  if (!isStandalone && !dismissed) {
    els.installBanner.classList.remove("hidden");
  }
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabName}`);
  });
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
}

function formatDisplayDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function createTransactionRow(tx) {
  const cat = getCategoryById(tx.categoryId);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tx-item";
  btn.addEventListener("click", () => openTxModal(tx));

  const left = document.createElement("div");
  left.className = "tx-left";

  const emoji = document.createElement("span");
  emoji.className = "tx-emoji";
  emoji.textContent = cat.emoji;

  const info = document.createElement("div");
  info.className = "tx-info";

  const title = document.createElement("div");
  title.className = "tx-title";
  title.textContent = tx.note || cat.name;

  const meta = document.createElement("div");
  meta.className = "tx-meta";
  meta.textContent = tx.note ? `${cat.name} · ${formatDisplayDate(tx.date)}` : formatDisplayDate(tx.date);

  info.append(title, meta);
  left.append(emoji, info);

  const amount = document.createElement("span");
  amount.className = `tx-amount ${tx.type}`;
  amount.textContent = `${tx.type === "income" ? "+" : "-"}${formatINR(tx.amount)}`;

  btn.append(left, amount);
  return btn;
}

function renderEmptyState(container, text) {
  const div = document.createElement("div");
  div.className = "empty-state";
  div.textContent = text;
  container.replaceChildren(div);
}

function renderOverview(summary) {
  els.netBalance.textContent = formatINR(summary.netBalance);
  els.savingsRate.textContent = `${summary.savingsRate}% saved`;
  els.incomeTotal.textContent = formatINR(summary.incomeTotal);
  els.expenseTotal.textContent = formatINR(summary.expenseTotal);

  const ob = summary.overallBudget;
  els.overallSpent.textContent = `${formatINR(ob.spent)} spent`;
  if (ob.limit > 0) {
    els.overallLimit.textContent = `of ${formatINR(ob.limit)}`;
    els.overallBar.style.width = `${Math.min(100, ob.percentUsed)}%`;
    els.overallBar.className = `progress-fill ${ob.status === "over" ? "over" : ob.status === "warning" ? "warning" : ""}`;
    if (ob.remaining >= 0) {
      els.overallStatus.textContent = `${formatINR(ob.remaining)} remaining this month (${ob.percentUsed}% used).`;
    } else {
      els.overallStatus.textContent = `Over budget by ${formatINR(Math.abs(ob.remaining))} (${ob.percentUsed}% used).`;
    }
  } else {
    els.overallLimit.textContent = "No limit set";
    els.overallBar.style.width = "0%";
    els.overallBar.className = "progress-fill";
    els.overallStatus.textContent = 'Tap "Set limit" to track your monthly spending target.';
  }

  // Category Breakdown (show categories with spending or a budget)
  const visibleCats = summary.categoryBreakdown.filter((item) => item.spent > 0 || item.limit > 0);
  if (visibleCats.length === 0) {
    renderEmptyState(els.categoryBreakdownList, "No expenses logged for this month yet. Tap + to add one.");
  } else {
    const nodes = visibleCats.map((item) => {
      const row = document.createElement("div");
      row.className = "category-row";

      const top = document.createElement("div");
      top.className = "category-row-top";

      const title = document.createElement("div");
      title.className = "category-title";
      title.textContent = `${item.category.emoji} ${item.category.name}`;

      const amounts = document.createElement("div");
      amounts.className = "category-amounts";
      amounts.textContent = formatINR(item.spent);
      if (item.limit > 0) {
        const sub = document.createElement("span");
        sub.className = "muted";
        sub.textContent = ` / ${formatINR(item.limit)}`;
        amounts.append(sub);
      } else {
        const sub = document.createElement("span");
        sub.className = "muted";
        sub.textContent = ` (${item.shareOfSpend}%)`;
        amounts.append(sub);
      }

      top.append(title, amounts);

      const track = document.createElement("div");
      track.className = "progress-track";
      const fill = document.createElement("div");
      const width = item.limit > 0 ? Math.min(100, item.percentUsed) : item.shareOfSpend;
      fill.className = `progress-fill ${item.status === "over" ? "over" : item.status === "warning" ? "warning" : ""}`;
      fill.style.width = `${width}%`;
      track.append(fill);

      row.append(top, track);
      return row;
    });
    els.categoryBreakdownList.replaceChildren(...nodes);
  }

  // Recent Transactions (top 5)
  const recent = summary.transactions.slice(0, 5);
  if (recent.length === 0) {
    renderEmptyState(els.recentTransactionsList, "No activity this month.");
  } else {
    els.recentTransactionsList.replaceChildren(...recent.map(createTransactionRow));
  }
}

function renderTransactionsTab() {
  const filtered = filterTransactions(state.transactions, {
    monthKey: state.currentMonthKey,
    ...state.txFilters
  });

  els.txCountHeading.textContent = `${filtered.length} ${filtered.length === 1 ? "Entry" : "Entries"}`;
  const net = filtered.reduce((acc, tx) => acc + (tx.type === "income" ? tx.amount : -tx.amount), 0);
  els.txFilteredTotal.textContent = `Net: ${formatINR(net)}`;

  if (filtered.length === 0) {
    renderEmptyState(els.allTransactionsList, "No matching transactions for this month.");
  } else {
    els.allTransactionsList.replaceChildren(...filtered.map(createTransactionRow));
  }
}

function renderBudgetsTab(summary) {
  const overall = state.budgets.overall || 0;
  els.budgetsOverallSummary.textContent =
    overall > 0
      ? `Current monthly limit: ${formatINR(overall)} (${formatINR(summary.expenseTotal)} spent so far).`
      : "No overall monthly limit set yet.";

  const nodes = summary.categoryBreakdown.map((item) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "category-row clickable";
    row.addEventListener("click", () => openBudgetModal(item.category.id));

    const top = document.createElement("div");
    top.className = "category-row-top";

    const title = document.createElement("div");
    title.className = "category-title";
    title.textContent = `${item.category.emoji} ${item.category.name}`;

    const amounts = document.createElement("div");
    amounts.className = "category-amounts";
    if (item.limit > 0) {
      amounts.textContent = `${formatINR(item.spent)} / ${formatINR(item.limit)}`;
    } else {
      const sub = document.createElement("span");
      sub.className = "muted";
      sub.textContent = `${formatINR(item.spent)} spent · Set limit`;
      amounts.append(sub);
    }

    top.append(title, amounts);

    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = `progress-fill ${item.status === "over" ? "over" : item.status === "warning" ? "warning" : ""}`;
    fill.style.width = `${item.limit > 0 ? Math.min(100, item.percentUsed) : 0}%`;
    track.append(fill);

    row.append(top, track);
    return row;
  });

  els.budgetCategoriesList.replaceChildren(...nodes);
}

function populateCategoryFilter() {
  const prev = els.txCategoryFilter.value;
  const opts = [new Option("All categories", "all")];
  for (const cat of [...getCategoriesByType("expense"), ...getCategoriesByType("income")]) {
    opts.push(new Option(`${cat.emoji} ${cat.name}`, cat.id));
  }
  els.txCategoryFilter.replaceChildren(...opts);
  if ([...els.txCategoryFilter.options].some((o) => o.value === prev)) {
    els.txCategoryFilter.value = prev;
  }
}

function renderAll() {
  els.monthLabel.textContent = formatMonthLabel(state.currentMonthKey);
  const summary = computeMonthlySummary(state.transactions, state.budgets, state.currentMonthKey);
  renderOverview(summary);
  renderTransactionsTab();
  renderBudgetsTab(summary);
}

// Transaction Modal
function renderModalCategories() {
  const cats = getCategoriesByType(state.modalTxType);
  if (!cats.some((c) => c.id === state.modalCategoryId)) {
    state.modalCategoryId = cats[0].id;
  }

  const chips = cats.map((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cat-chip ${cat.id === state.modalCategoryId ? "selected" : ""}`;
    btn.textContent = `${cat.emoji} ${cat.name}`;
    btn.addEventListener("click", () => {
      state.modalCategoryId = cat.id;
      renderModalCategories();
    });
    return btn;
  });

  els.txCategoryGrid.replaceChildren(...chips);
}

function setModalTxType(type) {
  state.modalTxType = type;
  document.querySelectorAll("[data-tx-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.txType === type);
  });
  renderModalCategories();
}

function openTxModal(existingTx = null) {
  els.txFormError.classList.add("hidden");
  if (existingTx) {
    els.txModalTitle.textContent = "Edit Transaction";
    els.txEditId.value = existingTx.id;
    els.txAmount.value = existingTx.amount;
    els.txDate.value = existingTx.date;
    els.txNote.value = existingTx.note || "";
    state.modalCategoryId = existingTx.categoryId;
    setModalTxType(existingTx.type);
    els.deleteTxBtn.classList.remove("hidden");
  } else {
    els.txModalTitle.textContent = "Add Transaction";
    els.txEditId.value = "";
    els.txAmount.value = "";
    els.txDate.value = getTodayDateString();
    els.txNote.value = "";
    state.modalCategoryId = "food";
    setModalTxType("expense");
    els.deleteTxBtn.classList.add("hidden");
  }
  els.txModal.classList.remove("hidden");
  setTimeout(() => els.txAmount.focus(), 50);
}

function closeTxModal() {
  els.txModal.classList.add("hidden");
}

// Budget Modal
function openBudgetModal(targetKey) {
  els.budgetTargetKey.value = targetKey;
  if (targetKey === "overall") {
    els.budgetModalTitle.textContent = "Overall Monthly Budget";
    els.budgetModalDesc.textContent = "Set your total monthly spending limit in ₹ (enter 0 to remove).";
    els.budgetLimitInput.value = state.budgets.overall || "";
  } else {
    const cat = getCategoryById(targetKey);
    els.budgetModalTitle.textContent = `${cat.emoji} ${cat.name} Budget`;
    els.budgetModalDesc.textContent = `Set a monthly spending limit for ${cat.name} (enter 0 to remove).`;
    els.budgetLimitInput.value = state.budgets.categories[targetKey] || "";
  }
  els.budgetModal.classList.remove("hidden");
  setTimeout(() => els.budgetLimitInput.focus(), 50);
}

function closeBudgetModal() {
  els.budgetModal.classList.add("hidden");
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function attachEvents() {
  // Month switcher
  els.prevMonthBtn.addEventListener("click", () => {
    state.currentMonthKey = shiftMonthKey(state.currentMonthKey, -1);
    renderAll();
  });
  els.nextMonthBtn.addEventListener("click", () => {
    state.currentMonthKey = shiftMonthKey(state.currentMonthKey, 1);
    renderAll();
  });

  // Dismiss iOS banner
  els.dismissInstallBtn.addEventListener("click", () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    els.installBanner.classList.add("hidden");
  });

  // Bottom navigation
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  document.getElementById("goto-budgets-btn").addEventListener("click", () => switchTab("budgets"));
  document.getElementById("goto-transactions-btn").addEventListener("click", () => switchTab("transactions"));

  // Filters
  els.txSearch.addEventListener("input", (e) => {
    state.txFilters.query = e.target.value;
    renderTransactionsTab();
  });
  els.txCategoryFilter.addEventListener("change", (e) => {
    state.txFilters.categoryId = e.target.value;
    renderTransactionsTab();
  });
  document.querySelectorAll("[data-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.txFilters.type = btn.dataset.type;
      document.querySelectorAll("[data-type]").forEach((b) => b.classList.toggle("active", b === btn));
      renderTransactionsTab();
    });
  });

  // Modals
  document.getElementById("open-add-tx-btn").addEventListener("click", () => openTxModal(null));
  document.getElementById("close-tx-modal-btn").addEventListener("click", closeTxModal);
  els.txModal.addEventListener("click", (e) => {
    if (e.target === els.txModal) closeTxModal();
  });

  document.querySelectorAll("[data-tx-type]").forEach((btn) => {
    btn.addEventListener("click", () => setModalTxType(btn.dataset.txType));
  });

  els.txForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const editId = els.txEditId.value || null;
      const existing = editId ? state.transactions.find((t) => t.id === editId) : null;
      const tx = createTransaction(
        {
          type: state.modalTxType,
          amount: els.txAmount.value,
          categoryId: state.modalCategoryId,
          date: els.txDate.value,
          note: els.txNote.value,
          createdAt: existing?.createdAt
        },
        editId
      );

      if (editId) {
        state.transactions = state.transactions.map((t) => (t.id === editId ? tx : t));
        showToast("Transaction updated");
      } else {
        state.transactions.push(tx);
        showToast("Transaction saved");
      }
      state.currentMonthKey = tx.date.slice(0, 7);
      saveState();
      closeTxModal();
      renderAll();
    } catch (err) {
      els.txFormError.textContent = err.message;
      els.txFormError.classList.remove("hidden");
    }
  });

  els.deleteTxBtn.addEventListener("click", () => {
    const editId = els.txEditId.value;
    if (!editId) return;
    state.transactions = state.transactions.filter((t) => t.id !== editId);
    saveState();
    closeTxModal();
    renderAll();
    showToast("Transaction deleted");
  });

  // Budget Modal
  document.getElementById("edit-overall-budget-btn").addEventListener("click", () => openBudgetModal("overall"));
  document.getElementById("budgets-edit-overall-btn").addEventListener("click", () => openBudgetModal("overall"));
  document.getElementById("close-budget-modal-btn").addEventListener("click", closeBudgetModal);
  els.budgetModal.addEventListener("click", (e) => {
    if (e.target === els.budgetModal) closeBudgetModal();
  });

  els.budgetForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const key = els.budgetTargetKey.value;
    const limit = Math.max(0, Math.round(Number(els.budgetLimitInput.value) || 0));
    if (key === "overall") {
      state.budgets.overall = limit;
    } else if (limit > 0) {
      state.budgets.categories[key] = limit;
    } else {
      delete state.budgets.categories[key];
    }
    saveState();
    closeBudgetModal();
    renderAll();
    showToast(limit > 0 ? "Budget limit saved" : "Budget limit removed");
  });

  // Settings: Export / Import / Sample / Clear
  document.getElementById("export-csv-btn").addEventListener("click", () => {
    const monthly = filterTransactions(state.transactions, { monthKey: state.currentMonthKey });
    if (monthly.length === 0) {
      showToast("No entries in this month to export");
      return;
    }
    downloadFile(`rupeeledger-${state.currentMonthKey}.csv`, transactionsToCSV(monthly), "text/csv;charset=utf-8");
    showToast("CSV exported");
  });

  document.getElementById("export-json-btn").addEventListener("click", () => {
    const payload = JSON.stringify({ transactions: state.transactions, budgets: state.budgets }, null, 2);
    downloadFile(`rupeeledger-backup-${getTodayDateString()}.json`, payload, "application/json");
    showToast("Backup downloaded");
  });

  document.getElementById("import-json-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateImportData(JSON.parse(text));
      state.transactions = validated.transactions;
      state.budgets = validated.budgets;
      saveState();
      renderAll();
      showToast(`Restored ${validated.transactions.length} transactions`);
    } catch (err) {
      showToast(err.message || "Could not restore backup");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("load-sample-btn").addEventListener("click", () => {
    const sample = buildSampleData(state.currentMonthKey);
    state.transactions = sample.transactions;
    state.budgets = sample.budgets;
    saveState();
    renderAll();
    switchTab("overview");
    showToast("Sample data loaded");
  });

  document.getElementById("clear-data-btn").addEventListener("click", () => {
    if (!window.confirm("Clear all transactions and budgets on this device?")) return;
    state.transactions = [];
    state.budgets = { overall: 0, categories: {} };
    saveState();
    renderAll();
    showToast("All data cleared");
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Offline cache activates on HTTPS or localhost; local HTTP LAN still works normally.
    });
  }
}

loadState();
populateCategoryFilter();
initInstallBanner();
attachEvents();
renderAll();
registerServiceWorker();
