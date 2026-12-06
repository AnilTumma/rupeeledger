import {
  applyRecurringTemplatesForMonth,
  buildSampleData,
  computeCategoryDonutData,
  computeMonthlySummary,
  computeMonthlyTrend,
  computeYearlySummary,
  createCustomCategory,
  createRecurringTemplate,
  createSavingsGoal,
  createTransaction,
  csvToTransactions,
  decideSyncAction,
  evaluateSavingsGoal,
  filterTransactions,
  formatINR,
  formatMonthLabel,
  getAllCategories,
  getBackupStatus,
  getCategoriesByType,
  getCategoryById,
  getTodayDateString,
  hashPin,
  mergeCloudStates,
  mergeTransactions,
  shiftMonthKey,
  transactionsToCSV,
  updateSavingsGoalContribution,
  validateImportData,
  verifyPin
} from "./budgetCore.js";
import {
  CLOUD_PROVIDERS,
  connectCloudAccount,
  pullCloudState,
  pushCloudState,
  SUPABASE_SETUP_SQL
} from "./cloudSync.js";
import { GOOGLE_CLIENT_ID } from "./appConfig.js";

const STORAGE_KEY = "rupeeledger_state_v1";
const PRIVACY_STORAGE_KEY = "rupeeledger_privacy_v1";
const CLOUD_STORAGE_KEY = "rupeeledger_cloud_v1";
const GOOGLE_CLIENT_OVERRIDE_KEY = "rupeeledger_google_client_id_v1";
const BACKUP_META_KEY = "rupeeledger_backup_meta_v1";
const INSTALL_DISMISSED_KEY = "rupeeledger_install_dismissed_v1";
const CATEGORY_EMOJI_PRESETS = ["☕", "🏋️", "✈️", "🐶", "🎓", "💡", "🧾", "🎁", "💼", "🏷️"];
const GOAL_EMOJI_PRESETS = ["🎯", "🛟", "✈️", "💻", "🏠", "🚗", "💍", "📚"];

const state = {
  transactions: [],
  budgets: { overall: 0, yearly: 0, categories: {} },
  customCategories: [],
  recurringTemplates: [],
  savingsGoals: [],
  updatedAt: 0,
  lastBackupAt: null,
  backupBannerDismissed: false,
  privacy: { pinRecord: null, lockOnOpen: false, hideIncome: false },
  cloud: { accounts: [], activeAccountId: null, autoSync: true, lastSyncedAt: null },
  cloudSyncStatus: "idle", // 'idle' | 'syncing' | 'synced' | 'offline' | 'error'
  cloudSyncError: "",
  pendingCloudRemote: null,
  incomeUnlocked: false,
  pendingCsvTransactions: null,
  currentMonthKey: getTodayDateString().slice(0, 7),
  activeTab: "overview",
  txFilters: { type: "all", categoryId: "all", query: "" },
  modalTxType: "expense",
  modalTxScope: "monthly",
  modalCategoryId: "food",
  newCatType: "expense",
  recType: "expense",
  recCategoryId: "rent",
  cloudModalProvider: "google-drive"
};

const pinUi = {
  active: false,
  mode: null,
  digits: "",
  firstPin: "",
  onSuccess: null
};

const els = {
  monthLabel: document.getElementById("current-month-label"),
  headerSubtitle: document.getElementById("header-subtitle"),
  prevMonthBtn: document.getElementById("prev-month-btn"),
  nextMonthBtn: document.getElementById("next-month-btn"),
  lockAppBtn: document.getElementById("lock-app-btn"),
  installBanner: document.getElementById("install-banner"),
  dismissInstallBtn: document.getElementById("dismiss-install-btn"),
  backupReminderBanner: document.getElementById("backup-reminder-banner"),
  backupReminderText: document.getElementById("backup-reminder-text"),
  recurringDueBanner: document.getElementById("recurring-due-banner"),
  recurringDueText: document.getElementById("recurring-due-text"),

  // Overview
  netBalance: document.getElementById("overview-net-balance"),
  toggleIncomeBtn: document.getElementById("toggle-income-btn"),
  savingsRate: document.getElementById("savings-rate-badge"),
  incomeTotal: document.getElementById("overview-income"),
  expenseTotal: document.getElementById("overview-expenses"),
  overallSpent: document.getElementById("overall-budget-spent"),
  overallLimit: document.getElementById("overall-budget-limit"),
  overallBar: document.getElementById("overall-budget-bar"),
  overallStatus: document.getElementById("overall-budget-status"),
  trendIncomeLegend: document.getElementById("trend-income-legend"),
  trendChart: document.getElementById("trend-chart"),
  trendSummaryText: document.getElementById("trend-summary-text"),
  savingsGoalsList: document.getElementById("savings-goals-list"),
  categoryDonutWrap: document.getElementById("category-donut-wrap"),
  categoryDonutChart: document.getElementById("category-donut-chart"),
  categoryDonutLegend: document.getElementById("category-donut-legend"),
  categoryBreakdownList: document.getElementById("category-breakdown-list"),
  recentTransactionsList: document.getElementById("recent-transactions-list"),
  yearlyCardTitle: document.getElementById("yearly-card-title"),
  yearlyTotalAmount: document.getElementById("yearly-total-amount"),
  yearlyBudgetLimit: document.getElementById("yearly-budget-limit"),
  yearlyBudgetBar: document.getElementById("yearly-budget-bar"),
  yearlyBudgetStatus: document.getElementById("yearly-budget-status"),
  yearlyTransactionsList: document.getElementById("yearly-transactions-list"),

  // Transactions
  txSearch: document.getElementById("tx-search-input"),
  txCategoryFilter: document.getElementById("tx-category-filter"),
  txCountHeading: document.getElementById("tx-count-heading"),
  txFilteredTotal: document.getElementById("tx-filtered-total"),
  allTransactionsList: document.getElementById("all-transactions-list"),

  // Budgets
  budgetsOverallSummary: document.getElementById("budgets-overall-summary"),
  budgetsYearlyHeading: document.getElementById("budgets-yearly-heading"),
  budgetsYearlySummary: document.getElementById("budgets-yearly-summary"),
  recurringList: document.getElementById("recurring-list"),
  applyRecurringBtn: document.getElementById("apply-recurring-btn"),
  budgetCategoriesList: document.getElementById("budget-categories-list"),

  // Transaction modal
  txModal: document.getElementById("tx-modal"),
  txModalTitle: document.getElementById("tx-modal-title"),
  txForm: document.getElementById("tx-form"),
  txEditId: document.getElementById("tx-edit-id"),
  txScopeField: document.getElementById("tx-scope-field"),
  txScopeHint: document.getElementById("tx-scope-hint"),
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

  // Settings / Privacy & Categories
  pinStatusText: document.getElementById("pin-status-text"),
  toggleLockOnOpen: document.getElementById("toggle-lock-on-open"),
  toggleHideIncome: document.getElementById("toggle-hide-income"),
  setPinBtn: document.getElementById("set-pin-btn"),
  removePinBtn: document.getElementById("remove-pin-btn"),
  customCategoriesList: document.getElementById("custom-categories-list"),
  backupStatusText: document.getElementById("backup-status-text"),

  // Cloud Sync
  cloudSyncStatus: document.getElementById("cloud-sync-status"),
  cloudAccountsList: document.getElementById("cloud-accounts-list"),
  cloudActiveControls: document.getElementById("cloud-active-controls"),
  cloudReconnectGoogleBtn: document.getElementById("cloud-reconnect-google-btn"),
  toggleCloudAutosync: document.getElementById("toggle-cloud-autosync"),
  cloudModal: document.getElementById("cloud-modal"),
  cloudForm: document.getElementById("cloud-form"),
  cloudProviderSummary: document.getElementById("cloud-provider-summary"),
  cloudLabelInput: document.getElementById("cloud-label-input"),
  cloudFieldsGoogle: document.getElementById("cloud-fields-google"),
  cloudGoogleClientIdWrap: document.getElementById("cloud-google-clientid-wrap"),
  cloudGoogleClientId: document.getElementById("cloud-google-clientid"),
  cloudFieldsGithub: document.getElementById("cloud-fields-github"),
  cloudFieldsSupabase: document.getElementById("cloud-fields-supabase"),
  cloudFieldsFirebase: document.getElementById("cloud-fields-firebase"),
  cloudGhToken: document.getElementById("cloud-gh-token"),
  cloudGhGistId: document.getElementById("cloud-gh-gist-id"),
  cloudSbUrl: document.getElementById("cloud-sb-url"),
  cloudSbKey: document.getElementById("cloud-sb-key"),
  cloudSbEmail: document.getElementById("cloud-sb-email"),
  cloudSbPassword: document.getElementById("cloud-sb-password"),
  cloudSbSignup: document.getElementById("cloud-sb-signup"),
  supabaseSqlCode: document.getElementById("supabase-sql-code"),
  cloudFbApiKey: document.getElementById("cloud-fb-apikey"),
  cloudFbProject: document.getElementById("cloud-fb-project"),
  cloudFbEmail: document.getElementById("cloud-fb-email"),
  cloudFbPassword: document.getElementById("cloud-fb-password"),
  cloudFbSignup: document.getElementById("cloud-fb-signup"),
  cloudFormError: document.getElementById("cloud-form-error"),
  cloudConnectSubmitBtn: document.getElementById("cloud-connect-submit-btn"),
  cloudConflictModal: document.getElementById("cloud-conflict-modal"),
  cloudConflictDesc: document.getElementById("cloud-conflict-desc"),

  // Startup Auth Gate
  authOverlay: document.getElementById("auth-overlay"),
  authClientIdSetup: document.getElementById("auth-clientid-setup"),
  authGoogleClientId: document.getElementById("auth-google-clientid"),
  authError: document.getElementById("auth-error"),
  authGoogleSigninBtn: document.getElementById("auth-google-signin-btn"),

  // Savings Goal Modals
  goalModal: document.getElementById("goal-modal"),
  goalModalTitle: document.getElementById("goal-modal-title"),
  goalForm: document.getElementById("goal-form"),
  goalEditId: document.getElementById("goal-edit-id"),
  goalNameInput: document.getElementById("goal-name-input"),
  goalEmojiInput: document.getElementById("goal-emoji-input"),
  goalEmojiPresets: document.getElementById("goal-emoji-presets"),
  goalTargetInput: document.getElementById("goal-target-input"),
  goalSavedInput: document.getElementById("goal-saved-input"),
  goalDateInput: document.getElementById("goal-date-input"),
  goalFormError: document.getElementById("goal-form-error"),
  deleteGoalBtn: document.getElementById("delete-goal-btn"),
  goalContributeModal: document.getElementById("goal-contribute-modal"),
  goalContributeForm: document.getElementById("goal-contribute-form"),
  goalContributeId: document.getElementById("goal-contribute-id"),
  goalContributeDesc: document.getElementById("goal-contribute-desc"),
  goalContributeAmount: document.getElementById("goal-contribute-amount"),
  goalContributeError: document.getElementById("goal-contribute-error"),

  // Recurring modal
  recurringModal: document.getElementById("recurring-modal"),
  recurringForm: document.getElementById("recurring-form"),
  recAmount: document.getElementById("rec-amount"),
  recCategoryGrid: document.getElementById("rec-category-grid"),
  recDay: document.getElementById("rec-day"),
  recNote: document.getElementById("rec-note"),
  recFormError: document.getElementById("rec-form-error"),

  // Category modal
  categoryModal: document.getElementById("category-modal"),
  categoryForm: document.getElementById("category-form"),
  categoryNameInput: document.getElementById("category-name-input"),
  categoryEmojiInput: document.getElementById("category-emoji-input"),
  categoryEmojiPresets: document.getElementById("category-emoji-presets"),
  categoryFormError: document.getElementById("category-form-error"),

  // CSV Restore modal
  csvRestoreModal: document.getElementById("csv-restore-modal"),
  csvModalDesc: document.getElementById("csv-modal-desc"),

  // PIN overlay
  pinOverlay: document.getElementById("pin-overlay"),
  pinTitle: document.getElementById("pin-title"),
  pinSubtitle: document.getElementById("pin-subtitle"),
  pinDots: document.getElementById("pin-dots"),
  pinError: document.getElementById("pin-error"),
  pinCancelBtn: document.getElementById("pin-cancel-btn"),
  pinForgotBtn: document.getElementById("pin-forgot-btn"),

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

let cloudSyncTimer = null;

function getSyncPayload() {
  return {
    customCategories: state.customCategories,
    recurringTemplates: state.recurringTemplates,
    savingsGoals: state.savingsGoals,
    transactions: state.transactions,
    budgets: state.budgets,
    updatedAt: state.updatedAt
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = validateImportData(JSON.parse(raw));
      state.transactions = parsed.transactions;
      state.budgets = parsed.budgets;
      state.customCategories = parsed.customCategories || [];
      state.recurringTemplates = parsed.recurringTemplates || [];
      state.savingsGoals = parsed.savingsGoals || [];
      state.updatedAt = parsed.updatedAt || 0;
    }
  } catch {
    state.transactions = [];
    state.budgets = { overall: 0, yearly: 0, categories: {} };
    state.customCategories = [];
    state.recurringTemplates = [];
    state.savingsGoals = [];
    state.updatedAt = 0;
  }
  try {
    const meta = JSON.parse(localStorage.getItem(BACKUP_META_KEY) || "null");
    state.lastBackupAt = meta && Number.isFinite(Number(meta.lastBackupAt)) ? Number(meta.lastBackupAt) : null;
  } catch {
    state.lastBackupAt = null;
  }
}

function saveState({ skipCloud = false, touchTimestamp = true } = {}) {
  if (touchTimestamp) {
    state.updatedAt = Date.now();
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(getSyncPayload()));
  if (!skipCloud && state.cloud.autoSync && getActiveCloudAccount()) {
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
      syncWithActiveCloudAccount({ mode: "auto", silent: true });
    }, 1200);
  }
}

function loadCloudConfig() {
  try {
    const raw = localStorage.getItem(CLOUD_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    state.cloud = {
      accounts: Array.isArray(parsed?.accounts) ? parsed.accounts : [],
      activeAccountId: parsed?.activeAccountId || null,
      autoSync: parsed?.autoSync !== false,
      lastSyncedAt: Number.isFinite(Number(parsed?.lastSyncedAt)) ? Number(parsed.lastSyncedAt) : null
    };
  } catch {
    state.cloud = { accounts: [], activeAccountId: null, autoSync: true, lastSyncedAt: null };
  }
}

function saveCloudConfig() {
  localStorage.setItem(CLOUD_STORAGE_KEY, JSON.stringify(state.cloud));
}

function getActiveCloudAccount() {
  if (!state.cloud.activeAccountId) return null;
  return state.cloud.accounts.find((a) => a.id === state.cloud.activeAccountId) || null;
}

function updateStoredAccount(updatedAccount) {
  state.cloud.accounts = state.cloud.accounts.map((a) =>
    a.id === updatedAccount.id ? updatedAccount : a
  );
  saveCloudConfig();
}

function recordBackupNow() {
  state.lastBackupAt = Date.now();
  state.backupBannerDismissed = false;
  localStorage.setItem(BACKUP_META_KEY, JSON.stringify({ lastBackupAt: state.lastBackupAt }));
  renderBackupStatus();
}

function hasPin() {
  return Boolean(state.privacy.pinRecord && state.privacy.pinRecord.hash);
}

function isIncomeHidden() {
  return Boolean(state.privacy.hideIncome && !state.incomeUnlocked);
}

function loadPrivacy() {
  try {
    const raw = localStorage.getItem(PRIVACY_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const pinRecord =
      parsed?.pinRecord && typeof parsed.pinRecord.salt === "string" && typeof parsed.pinRecord.hash === "string"
        ? parsed.pinRecord
        : null;
    state.privacy = {
      pinRecord,
      lockOnOpen: Boolean(pinRecord && parsed?.lockOnOpen),
      hideIncome: Boolean(pinRecord && parsed?.hideIncome)
    };
  } catch {
    state.privacy = { pinRecord: null, lockOnOpen: false, hideIncome: false };
  }
}

function savePrivacy() {
  localStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(state.privacy));
}

function createPinSalt() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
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
  const cat = getCategoryById(tx.categoryId, state.customCategories);
  const maskedIncome = tx.type === "income" && isIncomeHidden();
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tx-item";
  btn.addEventListener("click", () => {
    if (maskedIncome) {
      openPinFlow("verify-action", {
        subtitle: "Enter your PIN to view or edit this income entry.",
        onSuccess: () => {
          state.incomeUnlocked = true;
          renderAll();
          openTxModal(tx);
        }
      });
      return;
    }
    openTxModal(tx);
  });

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
  if (tx.scope === "yearly") {
    const badge = document.createElement("span");
    badge.className = "yearly-badge";
    badge.textContent = "Yearly";
    title.append(badge);
  }

  const meta = document.createElement("div");
  meta.className = "tx-meta";
  meta.textContent = tx.note ? `${cat.name} · ${formatDisplayDate(tx.date)}` : formatDisplayDate(tx.date);

  info.append(title, meta);
  left.append(emoji, info);

  const amount = document.createElement("span");
  if (maskedIncome) {
    amount.className = "tx-amount masked";
    amount.textContent = "••••";
  } else {
    amount.className = `tx-amount ${tx.type}`;
    amount.textContent = `${tx.type === "income" ? "+" : "-"}${formatINR(tx.amount)}`;
  }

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
  const hiddenIncome = isIncomeHidden();
  els.netBalance.textContent = hiddenIncome ? "₹••••" : formatINR(summary.netBalance);
  els.savingsRate.textContent = hiddenIncome ? "••% saved" : `${summary.savingsRate}% saved`;
  els.incomeTotal.textContent = hiddenIncome ? "₹••••" : formatINR(summary.incomeTotal);
  els.expenseTotal.textContent = formatINR(summary.expenseTotal);

  els.toggleIncomeBtn.classList.toggle("hidden", !state.privacy.hideIncome);
  if (state.privacy.hideIncome) {
    els.toggleIncomeBtn.textContent = hiddenIncome ? "👁 Show" : "🙈 Hide";
  }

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

  // Category Donut Chart
  const donutSlices = computeCategoryDonutData(summary.categoryBreakdown);
  if (donutSlices.length === 0) {
    els.categoryDonutWrap.classList.add("hidden");
  } else {
    els.categoryDonutWrap.classList.remove("hidden");
    const radius = 46;
    const circumference = 2 * Math.PI * radius;
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 120 120");
    svg.setAttribute("class", "donut-svg");

    const bgTrack = document.createElementNS(svgNS, "circle");
    bgTrack.setAttribute("cx", "60");
    bgTrack.setAttribute("cy", "60");
    bgTrack.setAttribute("r", String(radius));
    bgTrack.setAttribute("fill", "none");
    bgTrack.setAttribute("stroke", "#e8efec");
    bgTrack.setAttribute("stroke-width", "16");
    svg.append(bgTrack);

    let offset = 0;
    for (const slice of donutSlices) {
      const len = (slice.spent / summary.expenseTotal) * circumference;
      const seg = document.createElementNS(svgNS, "circle");
      seg.setAttribute("cx", "60");
      seg.setAttribute("cy", "60");
      seg.setAttribute("r", String(radius));
      seg.setAttribute("fill", "none");
      seg.setAttribute("stroke", slice.color);
      seg.setAttribute("stroke-width", "16");
      seg.setAttribute("stroke-dasharray", `${len} ${circumference}`);
      seg.setAttribute("stroke-dashoffset", String(-offset));
      svg.append(seg);
      offset += len;
    }

    const center = document.createElement("div");
    center.className = "donut-center";
    const centerAmt = document.createElement("span");
    centerAmt.className = "donut-center-amount";
    centerAmt.textContent = formatINR(summary.expenseTotal);
    const centerLbl = document.createElement("span");
    centerLbl.className = "donut-center-label";
    centerLbl.textContent = "Spent";
    center.append(centerAmt, centerLbl);

    els.categoryDonutChart.replaceChildren(svg, center);

    const legendNodes = donutSlices.map((slice) => {
      const row = document.createElement("div");
      row.className = "donut-legend-row";
      const left = document.createElement("span");
      left.className = "donut-legend-left";
      const dot = document.createElement("i");
      dot.className = "dot";
      dot.style.background = slice.color;
      const text = document.createElement("span");
      text.textContent = `${slice.emoji} ${slice.name}`;
      left.append(dot, text);

      const pct = document.createElement("span");
      pct.className = "donut-legend-pct";
      pct.textContent = `${slice.percent}%`;
      row.append(left, pct);
      return row;
    });
    els.categoryDonutLegend.replaceChildren(...legendNodes);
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

function renderYearlyOverview(yearlySummary) {
  els.yearlyCardTitle.textContent = `Yearly Expenses (${yearlySummary.yearKey})`;
  els.yearlyTotalAmount.textContent = formatINR(yearlySummary.yearlyExpenseTotal);

  const yb = yearlySummary.yearlyBudget;
  if (yb.limit > 0) {
    els.yearlyBudgetLimit.textContent = `Limit: ${formatINR(yb.limit)}`;
    els.yearlyBudgetBar.style.width = `${Math.min(100, yb.percentUsed)}%`;
    els.yearlyBudgetBar.className = `progress-fill ${yb.status === "over" ? "over" : yb.status === "warning" ? "warning" : ""}`;
    if (yb.remaining >= 0) {
      els.yearlyBudgetStatus.textContent = `${formatINR(yb.remaining)} remaining for ${yearlySummary.yearKey} (${yb.percentUsed}% used).`;
    } else {
      els.yearlyBudgetStatus.textContent = `Over yearly limit by ${formatINR(Math.abs(yb.remaining))} (${yb.percentUsed}% used).`;
    }
  } else {
    els.yearlyBudgetLimit.textContent = "No yearly limit set";
    els.yearlyBudgetBar.style.width = "0%";
    els.yearlyBudgetBar.className = "progress-fill";
    els.yearlyBudgetStatus.textContent = "Separate from monthly expenses — ideal for annual bills, insurance, or trips.";
  }

  if (yearlySummary.transactions.length === 0) {
    renderEmptyState(els.yearlyTransactionsList, `No yearly expenses logged for ${yearlySummary.yearKey}. Tap + Add to log one.`);
  } else {
    els.yearlyTransactionsList.replaceChildren(...yearlySummary.transactions.map(createTransactionRow));
  }
}

function renderTransactionsTab() {
  const isYearlyFilter = state.txFilters.type === "yearly";
  const filtered = filterTransactions(state.transactions, {
    monthKey: isYearlyFilter ? null : state.currentMonthKey,
    yearKey: isYearlyFilter ? state.currentMonthKey.slice(0, 4) : null,
    customCategories: state.customCategories,
    ...state.txFilters
  });

  els.txCountHeading.textContent = `${filtered.length} ${filtered.length === 1 ? "Entry" : "Entries"}`;
  const net = filtered.reduce((acc, tx) => acc + (tx.type === "income" ? tx.amount : -tx.amount), 0);
  if (isIncomeHidden() && state.txFilters.type !== "expense" && state.txFilters.type !== "yearly") {
    els.txFilteredTotal.textContent = "Net: ₹••••";
  } else {
    els.txFilteredTotal.textContent = `Net: ${formatINR(net)}`;
  }

  if (filtered.length === 0) {
    renderEmptyState(
      els.allTransactionsList,
      isYearlyFilter ? "No yearly expenses for this year." : "No matching transactions for this month."
    );
  } else {
    els.allTransactionsList.replaceChildren(...filtered.map(createTransactionRow));
  }
}

function renderBudgetsTab(summary, yearlySummary) {
  const overall = state.budgets.overall || 0;
  els.budgetsOverallSummary.textContent =
    overall > 0
      ? `Current monthly limit: ${formatINR(overall)} (${formatINR(summary.expenseTotal)} spent so far).`
      : "No overall monthly limit set yet.";

  const yearlyLimit = state.budgets.yearly || 0;
  els.budgetsYearlyHeading.textContent = `Yearly Expense Limit (${yearlySummary.yearKey})`;
  els.budgetsYearlySummary.textContent =
    yearlyLimit > 0
      ? `Current yearly limit: ${formatINR(yearlyLimit)} (${formatINR(yearlySummary.yearlyExpenseTotal)} spent in ${yearlySummary.yearKey}).`
      : `No yearly expense limit set for ${yearlySummary.yearKey} yet.`;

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
  for (const cat of [
    ...getCategoriesByType("expense", state.customCategories),
    ...getCategoriesByType("income", state.customCategories)
  ]) {
    opts.push(new Option(`${cat.emoji} ${cat.name}`, cat.id));
  }
  els.txCategoryFilter.replaceChildren(...opts);
  if ([...els.txCategoryFilter.options].some((o) => o.value === prev)) {
    els.txCategoryFilter.value = prev;
  }
}

function renderCustomCategoriesSettings() {
  if (state.customCategories.length === 0) {
    renderEmptyState(els.customCategoriesList, "No custom categories added yet. Tap + Add to create one.");
    return;
  }

  const rows = state.customCategories.map((cat) => {
    const row = document.createElement("div");
    row.className = "custom-cat-row";

    const left = document.createElement("div");
    left.className = "tx-left";

    const emoji = document.createElement("span");
    emoji.className = "tx-emoji";
    emoji.textContent = cat.emoji;

    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "tx-title";
    name.textContent = cat.name;
    const meta = document.createElement("div");
    meta.className = "custom-cat-meta";
    meta.textContent = cat.type;
    info.append(name, meta);
    left.append(emoji, info);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-danger-btn";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      if (!window.confirm(`Delete "${cat.name}"? Any entries in this category will move to Other.`)) return;
      const fallbackId = cat.type === "income" ? "other_income" : "other_expense";
      state.transactions = state.transactions.map((tx) =>
        tx.categoryId === cat.id ? { ...tx, categoryId: fallbackId } : tx
      );
      delete state.budgets.categories[cat.id];
      state.customCategories = state.customCategories.filter((c) => c.id !== cat.id);
      if (state.txFilters.categoryId === cat.id) {
        state.txFilters.categoryId = "all";
      }
      saveState();
      renderAll();
      showToast(`Deleted "${cat.name}"`);
    });

    row.append(left, delBtn);
    return row;
  });

  els.customCategoriesList.replaceChildren(...rows);
}

function renderPrivacySettings() {
  const pinSet = hasPin();
  els.lockAppBtn.classList.toggle("hidden", !pinSet);
  els.toggleLockOnOpen.checked = state.privacy.lockOnOpen;
  els.toggleHideIncome.checked = state.privacy.hideIncome;
  els.setPinBtn.textContent = pinSet ? "Change 4-Digit PIN" : "Set 4-Digit PIN";
  els.removePinBtn.classList.toggle("hidden", !pinSet);
  els.pinStatusText.textContent = pinSet
    ? "4-digit PIN is active on this device."
    : "Set a 4-digit PIN to lock the app and hide salary & income.";
}

function renderTrendChart() {
  const buckets = computeMonthlyTrend(state.transactions, state.currentMonthKey, 6);
  const hiddenIncome = isIncomeHidden();
  els.trendIncomeLegend.classList.toggle("hidden", hiddenIncome);

  const maxVal = buckets.reduce((max, b) => {
    const candidate = hiddenIncome ? b.expenseTotal : Math.max(b.incomeTotal, b.expenseTotal);
    return Math.max(max, candidate);
  }, 0);

  const cols = buckets.map((b) => {
    const col = document.createElement("div");
    col.className = "trend-col";

    const bars = document.createElement("div");
    bars.className = "trend-bars";

    if (!hiddenIncome) {
      const incBar = document.createElement("div");
      incBar.className = "trend-bar income";
      const incPct = maxVal > 0 ? Math.round((b.incomeTotal / maxVal) * 100) : 0;
      incBar.style.height = `${b.incomeTotal > 0 ? Math.max(6, incPct) : 3}%`;
      incBar.title = `${b.shortLabel} Income: ${formatINR(b.incomeTotal)}`;
      bars.append(incBar);
    }

    const expBar = document.createElement("div");
    const isOver = !hiddenIncome && b.incomeTotal > 0 && b.expenseTotal > b.incomeTotal;
    expBar.className = `trend-bar expense ${isOver ? "over" : ""}`;
    const expPct = maxVal > 0 ? Math.round((b.expenseTotal / maxVal) * 100) : 0;
    expBar.style.height = `${b.expenseTotal > 0 ? Math.max(6, expPct) : 3}%`;
    expBar.title = `${b.shortLabel} Expenses: ${formatINR(b.expenseTotal)}`;
    bars.append(expBar);

    const label = document.createElement("span");
    label.className = `trend-month ${b.monthKey === state.currentMonthKey ? "current" : ""}`;
    label.textContent = b.shortLabel;

    col.append(bars, label);
    return col;
  });

  els.trendChart.replaceChildren(...cols);
  const avgExp = buckets.reduce((sum, b) => sum + b.expenseTotal, 0) / buckets.length;
  if (hiddenIncome) {
    els.trendSummaryText.textContent = `6-month avg monthly spend: ${formatINR(avgExp)} (income bars hidden).`;
  } else {
    const avgInc = buckets.reduce((sum, b) => sum + b.incomeTotal, 0) / buckets.length;
    els.trendSummaryText.textContent = `6-month avg: ${formatINR(avgInc)} income · ${formatINR(avgExp)} spend.`;
  }
}

function renderBackupStatus() {
  const status = getBackupStatus(state.lastBackupAt, state.transactions.length);
  els.backupStatusText.textContent = status.label;
  els.backupStatusText.classList.toggle("overdue", status.overdue);
  els.backupReminderBanner.classList.toggle("hidden", !status.overdue || state.backupBannerDismissed);
  if (status.overdue) {
    els.backupReminderText.textContent = status.label;
  }
}

function renderRecurringSection() {
  const preview = applyRecurringTemplatesForMonth(
    state.recurringTemplates,
    state.transactions,
    state.currentMonthKey,
    state.customCategories
  );
  const dueCount = preview.created.length;
  const monthName = formatMonthLabel(state.currentMonthKey);

  els.recurringDueBanner.classList.toggle("hidden", dueCount === 0);
  if (dueCount > 0) {
    els.recurringDueText.textContent = `${dueCount} recurring ${dueCount === 1 ? "entry" : "entries"} ready for ${monthName}.`;
  }

  els.applyRecurringBtn.classList.toggle("hidden", state.recurringTemplates.length === 0);
  els.applyRecurringBtn.textContent =
    dueCount > 0 ? `Log ${dueCount} Due for ${monthName}` : `All Recurring Logged for ${monthName}`;
  els.applyRecurringBtn.disabled = dueCount === 0;

  if (state.recurringTemplates.length === 0) {
    renderEmptyState(els.recurringList, "No recurring templates yet. Tap + Add for Rent, Wi-Fi, or Salary.");
    return;
  }

  const hiddenIncome = isIncomeHidden();
  const rows = state.recurringTemplates.map((tpl) => {
    const cat = getCategoryById(tpl.categoryId, state.customCategories);
    const row = document.createElement("div");
    row.className = "custom-cat-row";

    const left = document.createElement("div");
    left.className = "tx-left";

    const emoji = document.createElement("span");
    emoji.className = "tx-emoji";
    emoji.textContent = cat.emoji;

    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "tx-title";
    const amtText = tpl.type === "income" && hiddenIncome ? "₹••••" : formatINR(tpl.amount);
    name.textContent = `${tpl.note || cat.name} · ${amtText}`;

    const meta = document.createElement("div");
    meta.className = "custom-cat-meta";
    meta.textContent = `${tpl.type} · Day ${tpl.dayOfMonth} of month`;
    info.append(name, meta);
    left.append(emoji, info);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-danger-btn";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      state.recurringTemplates = state.recurringTemplates.filter((t) => t.id !== tpl.id);
      saveState();
      renderAll();
      showToast("Recurring template removed");
    });

    row.append(left, delBtn);
    return row;
  });

  els.recurringList.replaceChildren(...rows);
}

function renderCloudSettings() {
  const active = getActiveCloudAccount();
  els.cloudActiveControls.classList.toggle("hidden", !active);
  els.cloudReconnectGoogleBtn.classList.toggle("hidden", !active || active.provider !== "google-drive");
  els.toggleCloudAutosync.checked = state.cloud.autoSync;

  els.cloudSyncStatus.classList.remove("synced", "overdue");
  if (!active) {
    els.headerSubtitle.textContent = "Personal Budget";
    els.cloudSyncStatus.textContent = "Not connected — saved on this device only.";
  } else if (state.cloudSyncStatus === "syncing") {
    els.headerSubtitle.textContent = "☁️ Syncing...";
    els.cloudSyncStatus.textContent = `Syncing with ${active.label}...`;
  } else if (state.cloudSyncStatus === "error") {
    els.headerSubtitle.textContent = "☁️ Sync issue";
    els.cloudSyncStatus.classList.add("overdue");
    els.cloudSyncStatus.textContent = `Sync error (${active.label}): ${state.cloudSyncError}`;
  } else if (!navigator.onLine) {
    els.headerSubtitle.textContent = "☁️ Offline";
    els.cloudSyncStatus.textContent = `Active: ${active.label} (offline — will sync when online).`;
  } else {
    els.headerSubtitle.textContent = `☁️ ${active.label}`;
    els.cloudSyncStatus.classList.add("synced");
    const when = state.cloud.lastSyncedAt
      ? new Date(state.cloud.lastSyncedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
      : "connected";
    els.cloudSyncStatus.textContent = `Active: ${active.label} · Synced (${when})`;
  }

  if (state.cloud.accounts.length === 0) {
    renderEmptyState(els.cloudAccountsList, "No cloud accounts added yet. Tap + Add Account to connect one.");
    return;
  }

  const rows = state.cloud.accounts.map((acc) => {
    const isActive = acc.id === state.cloud.activeAccountId;
    const providerInfo = CLOUD_PROVIDERS[acc.provider] || { name: acc.provider };
    const row = document.createElement("div");
    row.className = `cloud-account-row ${isActive ? "active" : ""}`;

    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "tx-title";
    name.textContent = acc.label;
    const meta = document.createElement("div");
    meta.className = "custom-cat-meta";
    meta.textContent = `${providerInfo.name}${isActive ? " · Active" : ""}`;
    info.append(name, meta);

    const actions = document.createElement("div");
    actions.className = "cloud-account-actions";
    if (!isActive) {
      const useBtn = document.createElement("button");
      useBtn.type = "button";
      useBtn.className = "mini-outline-btn";
      useBtn.textContent = "Use";
      useBtn.addEventListener("click", async () => {
        state.cloud.activeAccountId = acc.id;
        saveCloudConfig();
        renderCloudSettings();
        await handleInitialAccountSync(acc);
      });
      actions.append(useBtn);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "mini-danger-btn";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      if (!window.confirm(`Remove "${acc.label}" from this device? Cloud data itself won't be deleted.`)) return;
      state.cloud.accounts = state.cloud.accounts.filter((a) => a.id !== acc.id);
      if (state.cloud.activeAccountId === acc.id) {
        state.cloud.activeAccountId = state.cloud.accounts[0]?.id || null;
      }
      state.cloudSyncStatus = "idle";
      saveCloudConfig();
      renderCloudSettings();
      updateAuthGate();
      showToast("Cloud account removed");
    });
    actions.append(removeBtn);

    row.append(info, actions);
    return row;
  });

  els.cloudAccountsList.replaceChildren(...rows);
}

function renderAll() {
  els.monthLabel.textContent = formatMonthLabel(state.currentMonthKey);
  populateCategoryFilter();
  const yearKey = state.currentMonthKey.slice(0, 4);
  const summary = computeMonthlySummary(
    state.transactions,
    state.budgets,
    state.currentMonthKey,
    state.customCategories
  );
  const yearlySummary = computeYearlySummary(
    state.transactions,
    state.budgets,
    yearKey,
    state.customCategories
  );
  renderOverview(summary);
  renderSavingsGoals();
  renderTrendChart();
  renderYearlyOverview(yearlySummary);
  renderTransactionsTab();
  renderBudgetsTab(summary, yearlySummary);
  renderRecurringSection();
  renderCustomCategoriesSettings();
  renderBackupStatus();
  renderCloudSettings();
  renderPrivacySettings();
}

// Transaction Modal
function renderModalCategories() {
  const cats = getCategoriesByType(state.modalTxType, state.customCategories);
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

  const addChip = document.createElement("button");
  addChip.type = "button";
  addChip.className = "cat-chip cat-chip-add";
  addChip.textContent = "+ New Category";
  addChip.addEventListener("click", () => openCategoryModal(state.modalTxType));
  chips.push(addChip);

  els.txCategoryGrid.replaceChildren(...chips);
}

function setModalTxScope(scope) {
  state.modalTxScope = scope === "yearly" ? "yearly" : "monthly";
  document.querySelectorAll("[data-tx-scope]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.txScope === state.modalTxScope);
  });
  els.txScopeHint.classList.toggle("hidden", state.modalTxScope !== "yearly");
}

function setModalTxType(type) {
  state.modalTxType = type;
  document.querySelectorAll("[data-tx-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.txType === type);
  });
  els.txScopeField.classList.toggle("hidden", type !== "expense");
  if (type !== "expense") {
    setModalTxScope("monthly");
  }
  renderModalCategories();
}

function openTxModal(existingTx = null, defaultScope = "monthly") {
  els.txFormError.classList.add("hidden");
  if (existingTx) {
    els.txModalTitle.textContent = "Edit Transaction";
    els.txEditId.value = existingTx.id;
    els.txAmount.value = existingTx.amount;
    els.txDate.value = existingTx.date;
    els.txNote.value = existingTx.note || "";
    state.modalCategoryId = existingTx.categoryId;
    setModalTxType(existingTx.type);
    setModalTxScope(existingTx.scope === "yearly" ? "yearly" : "monthly");
    els.deleteTxBtn.classList.remove("hidden");
  } else {
    els.txModalTitle.textContent = defaultScope === "yearly" ? "Add Yearly Expense" : "Add Transaction";
    els.txEditId.value = "";
    els.txAmount.value = "";
    els.txDate.value = getTodayDateString();
    els.txNote.value = "";
    state.modalCategoryId = "food";
    setModalTxType("expense");
    setModalTxScope(defaultScope);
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
  } else if (targetKey === "yearly") {
    els.budgetModalTitle.textContent = "Yearly Expense Limit";
    els.budgetModalDesc.textContent = "Set your annual limit for yearly-only expenses in ₹ (enter 0 to remove).";
    els.budgetLimitInput.value = state.budgets.yearly || "";
  } else {
    const cat = getCategoryById(targetKey, state.customCategories);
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

// Add Custom Category Modal
function renderEmojiPresets() {
  const current = els.categoryEmojiInput.value.trim();
  const btns = CATEGORY_EMOJI_PRESETS.map((emoji) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `emoji-btn ${current === emoji ? "selected" : ""}`;
    btn.textContent = emoji;
    btn.addEventListener("click", () => {
      els.categoryEmojiInput.value = emoji;
      renderEmojiPresets();
    });
    return btn;
  });
  els.categoryEmojiPresets.replaceChildren(...btns);
}

function setNewCategoryType(type) {
  state.newCatType = type === "income" ? "income" : "expense";
  document.querySelectorAll("[data-cat-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.catType === state.newCatType);
  });
}

function openCategoryModal(defaultType = "expense") {
  els.categoryFormError.classList.add("hidden");
  els.categoryNameInput.value = "";
  els.categoryEmojiInput.value = defaultType === "income" ? "💵" : "🏷️";
  setNewCategoryType(defaultType);
  renderEmojiPresets();
  els.categoryModal.classList.remove("hidden");
  setTimeout(() => els.categoryNameInput.focus(), 50);
}

function closeCategoryModal() {
  els.categoryModal.classList.add("hidden");
}

// Recurring Template Modal
function renderRecurringModalCategories() {
  const cats = getCategoriesByType(state.recType, state.customCategories);
  if (!cats.some((c) => c.id === state.recCategoryId)) {
    state.recCategoryId = cats[0].id;
  }
  const chips = cats.map((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cat-chip ${cat.id === state.recCategoryId ? "selected" : ""}`;
    btn.textContent = `${cat.emoji} ${cat.name}`;
    btn.addEventListener("click", () => {
      state.recCategoryId = cat.id;
      renderRecurringModalCategories();
    });
    return btn;
  });
  els.recCategoryGrid.replaceChildren(...chips);
}

function setRecurringModalType(type) {
  state.recType = type === "income" ? "income" : "expense";
  document.querySelectorAll("[data-rec-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.recType === state.recType);
  });
  renderRecurringModalCategories();
}

function openRecurringModal() {
  els.recFormError.classList.add("hidden");
  els.recAmount.value = "";
  els.recDay.value = "1";
  els.recNote.value = "";
  state.recCategoryId = "rent";
  setRecurringModalType("expense");
  els.recurringModal.classList.remove("hidden");
  setTimeout(() => els.recAmount.focus(), 50);
}

function closeRecurringModal() {
  els.recurringModal.classList.add("hidden");
}

function applyDueRecurringForMonth() {
  const res = applyRecurringTemplatesForMonth(
    state.recurringTemplates,
    state.transactions,
    state.currentMonthKey,
    state.customCategories
  );
  if (res.created.length === 0) {
    showToast("All recurring entries already logged for this month");
    return;
  }
  state.transactions.push(...res.created);
  saveState();
  renderAll();
  showToast(`Logged ${res.created.length} recurring ${res.created.length === 1 ? "entry" : "entries"}`);
}

function downloadJsonBackup() {
  const payload = JSON.stringify(getSyncPayload(), null, 2);
  downloadFile(`rupeeledger-backup-${getTodayDateString()}.json`, payload, "application/json");
  recordBackupNow();
  showToast("Backup downloaded");
}

// Cloud Sync Modal & Flows
function applyRemoteState(remoteState) {
  state.customCategories = remoteState.customCategories || [];
  state.recurringTemplates = remoteState.recurringTemplates || [];
  state.savingsGoals = remoteState.savingsGoals || [];
  state.transactions = remoteState.transactions || [];
  state.budgets = remoteState.budgets || { overall: 0, yearly: 0, categories: {} };
  state.updatedAt = remoteState.updatedAt || Date.now();
  saveState({ skipCloud: true, touchTimestamp: false });
  renderAll();
}

// Savings Goals UI & Modals
function renderSavingsGoals() {
  if (state.savingsGoals.length === 0) {
    renderEmptyState(
      els.savingsGoalsList,
      "No savings goals yet. Tap + New Goal to track targets like an Emergency Fund."
    );
    return;
  }

  const nodes = state.savingsGoals.map((goal) => {
    const prog = evaluateSavingsGoal(goal);
    const card = document.createElement("div");
    card.className = "goal-card-row";

    const header = document.createElement("div");
    header.className = "goal-header";

    const info = document.createElement("div");
    const title = document.createElement("div");
    title.className = "category-title";
    title.textContent = `${goal.emoji} ${goal.name}`;
    if (prog.completed) {
      const done = document.createElement("span");
      done.className = "goal-done-badge";
      done.textContent = "Reached!";
      title.append(done);
    }

    const sub = document.createElement("div");
    sub.className = "goal-sub";
    const datePart = goal.targetDate ? ` · Target ${formatDisplayDate(goal.targetDate)}` : "";
    sub.textContent = `${formatINR(goal.savedAmount)} of ${formatINR(goal.targetAmount)} (${prog.percent}%)${datePart}`;
    info.append(title, sub);

    const actions = document.createElement("div");
    actions.className = "goal-actions";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "mini-primary-btn";
    addBtn.textContent = "+ ₹";
    addBtn.addEventListener("click", () => openGoalContributeModal(goal));

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini-outline-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openGoalModal(goal));

    actions.append(addBtn, editBtn);
    header.append(info, actions);

    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = `${prog.percent}%`;
    track.append(fill);

    card.append(header, track);
    return card;
  });

  els.savingsGoalsList.replaceChildren(...nodes);
}

function renderGoalEmojiPresets() {
  const current = els.goalEmojiInput.value.trim();
  const btns = GOAL_EMOJI_PRESETS.map((emoji) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `emoji-btn ${current === emoji ? "selected" : ""}`;
    btn.textContent = emoji;
    btn.addEventListener("click", () => {
      els.goalEmojiInput.value = emoji;
      renderGoalEmojiPresets();
    });
    return btn;
  });
  els.goalEmojiPresets.replaceChildren(...btns);
}

function openGoalModal(existingGoal = null) {
  els.goalFormError.classList.add("hidden");
  if (existingGoal) {
    els.goalModalTitle.textContent = "Edit Savings Goal";
    els.goalEditId.value = existingGoal.id;
    els.goalNameInput.value = existingGoal.name;
    els.goalEmojiInput.value = existingGoal.emoji || "🎯";
    els.goalTargetInput.value = existingGoal.targetAmount;
    els.goalSavedInput.value = existingGoal.savedAmount;
    els.goalDateInput.value = existingGoal.targetDate || "";
    els.deleteGoalBtn.classList.remove("hidden");
  } else {
    els.goalModalTitle.textContent = "New Savings Goal";
    els.goalEditId.value = "";
    els.goalNameInput.value = "";
    els.goalEmojiInput.value = "🎯";
    els.goalTargetInput.value = "";
    els.goalSavedInput.value = "0";
    els.goalDateInput.value = "";
    els.deleteGoalBtn.classList.add("hidden");
  }
  renderGoalEmojiPresets();
  els.goalModal.classList.remove("hidden");
  setTimeout(() => els.goalNameInput.focus(), 50);
}

function closeGoalModal() {
  els.goalModal.classList.add("hidden");
}

function openGoalContributeModal(goal) {
  els.goalContributeError.classList.add("hidden");
  els.goalContributeId.value = goal.id;
  els.goalContributeDesc.textContent = `${goal.emoji} ${goal.name}: ${formatINR(goal.savedAmount)} of ${formatINR(goal.targetAmount)} saved.`;
  els.goalContributeAmount.value = "";
  els.goalContributeModal.classList.remove("hidden");
  setTimeout(() => els.goalContributeAmount.focus(), 50);
}

function closeGoalContributeModal() {
  els.goalContributeModal.classList.add("hidden");
}

async function syncWithActiveCloudAccount({ mode = "auto", silent = false } = {}) {
  const active = getActiveCloudAccount();
  if (!active || !navigator.onLine) {
    renderCloudSettings();
    return;
  }
  state.cloudSyncStatus = "syncing";
  state.cloudSyncError = "";
  renderCloudSettings();

  try {
    const pullRes = await pullCloudState(active);
    let account = pullRes.account;
    updateStoredAccount(account);
    const remoteState = pullRes.state;
    const localState = getSyncPayload();

    if (mode === "merge" && remoteState) {
      const merged = mergeCloudStates(localState, remoteState);
      applyRemoteState(merged);
      account = await pushCloudState(account, getSyncPayload());
      updateStoredAccount(account);
      if (!silent) showToast("Merged cloud and device data");
    } else if (mode === "force-push") {
      if (!state.updatedAt) state.updatedAt = Date.now();
      saveState({ skipCloud: true, touchTimestamp: false });
      account = await pushCloudState(account, getSyncPayload());
      updateStoredAccount(account);
      if (!silent) showToast("Uploaded device data to cloud");
    } else if (mode === "force-pull" && remoteState) {
      applyRemoteState(remoteState);
      if (!silent) showToast("Loaded data from cloud");
    } else {
      const action = decideSyncAction(localState, remoteState);
      if (action === "pull" && remoteState) {
        applyRemoteState(remoteState);
        if (!silent) showToast("Synced latest data from cloud");
      } else if (action === "push") {
        if (!state.updatedAt) state.updatedAt = Date.now();
        saveState({ skipCloud: true, touchTimestamp: false });
        account = await pushCloudState(account, getSyncPayload());
        updateStoredAccount(account);
        if (!silent) showToast("Synced changes to cloud");
      } else if (!silent) {
        showToast("Already up to date");
      }
    }

    state.cloudSyncStatus = "synced";
    state.cloud.lastSyncedAt = Date.now();
    saveCloudConfig();
    renderCloudSettings();
  } catch (err) {
    state.cloudSyncStatus = "error";
    state.cloudSyncError = err.message || "Sync failed";
    renderCloudSettings();
    if (!silent) showToast(state.cloudSyncError);
  }
}

async function handleInitialAccountSync(account) {
  state.cloudSyncStatus = "syncing";
  renderCloudSettings();
  try {
    const pullRes = await pullCloudState(account);
    const updated = pullRes.account;
    updateStoredAccount(updated);
    const remoteState = pullRes.state;
    const localHasData =
      state.transactions.length > 0 ||
      state.customCategories.length > 0 ||
      state.recurringTemplates.length > 0;
    const remoteHasData =
      remoteState &&
      (remoteState.transactions.length > 0 ||
        remoteState.customCategories.length > 0 ||
        remoteState.recurringTemplates.length > 0);

    if (localHasData && remoteHasData) {
      state.pendingCloudRemote = remoteState;
      state.cloudSyncStatus = "idle";
      renderCloudSettings();
      els.cloudConflictDesc.textContent = `This device has ${state.transactions.length} entries and "${updated.label}" has ${remoteState.transactions.length} entries.`;
      els.cloudConflictModal.classList.remove("hidden");
      return;
    }

    await syncWithActiveCloudAccount({ mode: "auto", silent: false });
  } catch (err) {
    state.cloudSyncStatus = "error";
    state.cloudSyncError = err.message || "Could not sync account";
    renderCloudSettings();
    showToast(state.cloudSyncError);
  }
}

function getEffectiveGoogleClientId() {
  const configured = String(GOOGLE_CLIENT_ID || "").trim();
  if (configured) return configured;
  return String(localStorage.getItem(GOOGLE_CLIENT_OVERRIDE_KEY) || "").trim();
}

function saveGoogleClientIdOverride(value) {
  const clean = String(value || "").trim();
  if (clean && !String(GOOGLE_CLIENT_ID || "").trim()) {
    localStorage.setItem(GOOGLE_CLIENT_OVERRIDE_KEY, clean);
  }
}

function updateAuthGate() {
  const signedIn = Boolean(getActiveCloudAccount());
  els.authOverlay.classList.toggle("hidden", signedIn);
  if (!signedIn) {
    const hasConfiguredId = Boolean(String(GOOGLE_CLIENT_ID || "").trim());
    els.authClientIdSetup.classList.toggle("hidden", hasConfiguredId);
    if (!hasConfiguredId) {
      els.authGoogleClientId.value = getEffectiveGoogleClientId();
    }
    els.authError.classList.add("hidden");
  }
}

function upsertConnectedAccount(connected) {
  const existing = state.cloud.accounts.find((a) => {
    if (a.provider !== connected.provider) return false;
    if (connected.provider === "google-drive") {
      return a.credentials?.email && a.credentials.email === connected.credentials?.email;
    }
    return false;
  });

  if (existing) {
    const merged = {
      ...existing,
      label: connected.label || existing.label,
      credentials: {
        ...existing.credentials,
        ...connected.credentials,
        fileId: connected.credentials?.fileId || existing.credentials?.fileId || ""
      }
    };
    updateStoredAccount(merged);
    state.cloud.activeAccountId = merged.id;
    saveCloudConfig();
    return merged;
  }

  const account = {
    id: `cloud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ...connected
  };
  state.cloud.accounts.push(account);
  state.cloud.activeAccountId = account.id;
  saveCloudConfig();
  return account;
}

function setCloudProviderTab(provider) {
  state.cloudModalProvider = provider;
  document.querySelectorAll("[data-cloud-provider]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.cloudProvider === provider);
  });
  els.cloudProviderSummary.textContent = CLOUD_PROVIDERS[provider]?.summary || "";
  els.cloudFieldsGoogle.classList.toggle("hidden", provider !== "google-drive");
  els.cloudFieldsGithub.classList.toggle("hidden", provider !== "github-gist");
  els.cloudFieldsSupabase.classList.toggle("hidden", provider !== "supabase");
  els.cloudFieldsFirebase.classList.toggle("hidden", provider !== "firebase");
  els.cloudConnectSubmitBtn.textContent =
    provider === "google-drive" ? "Sign in with Google" : "Connect Account";

  if (provider === "google-drive") {
    const hasConfiguredId = Boolean(String(GOOGLE_CLIENT_ID || "").trim());
    els.cloudGoogleClientIdWrap.classList.toggle("hidden", hasConfiguredId);
    if (!hasConfiguredId) {
      els.cloudGoogleClientId.value = getEffectiveGoogleClientId();
    }
  }
}

function openCloudModal() {
  els.cloudFormError.classList.add("hidden");
  els.cloudLabelInput.value = "";
  els.supabaseSqlCode.textContent = SUPABASE_SETUP_SQL;
  setCloudProviderTab(state.cloudModalProvider || "google-drive");
  els.cloudModal.classList.remove("hidden");
}

function closeCloudModal() {
  els.cloudModal.classList.add("hidden");
}

function closeCloudConflictModal() {
  state.pendingCloudRemote = null;
  els.cloudConflictModal.classList.add("hidden");
}

// PIN Overlay Flow
function updatePinDots() {
  const dots = els.pinDots.querySelectorAll(".pin-dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("filled", idx < pinUi.digits.length);
  });
}

function showPinError(msg) {
  els.pinError.textContent = msg;
  els.pinError.classList.remove("hidden");
}

function clearPinError() {
  els.pinError.textContent = "";
  els.pinError.classList.add("hidden");
}

function openPinFlow(mode, { subtitle = "", onSuccess = null } = {}) {
  pinUi.active = true;
  pinUi.mode = mode;
  pinUi.digits = "";
  pinUi.firstPin = "";
  pinUi.onSuccess = onSuccess;
  clearPinError();

  const isAppLock = mode === "unlock-app";
  els.pinOverlay.classList.toggle("solid", isAppLock);
  els.pinCancelBtn.classList.toggle("hidden", isAppLock);
  els.pinForgotBtn.classList.toggle("hidden", !isAppLock);

  if (mode === "set-pin-1") {
    els.pinTitle.textContent = "Create 4-Digit PIN";
    els.pinSubtitle.textContent = subtitle || "Choose a 4-digit PIN for RupeeLedger.";
  } else if (mode === "verify-action") {
    els.pinTitle.textContent = "Enter PIN";
    els.pinSubtitle.textContent = subtitle || "Enter your 4-digit PIN to continue.";
  } else {
    els.pinTitle.textContent = "Unlock RupeeLedger";
    els.pinSubtitle.textContent = subtitle || "Enter your 4-digit PIN to unlock.";
  }

  updatePinDots();
  els.pinOverlay.classList.remove("hidden");
}

function closePinFlow() {
  pinUi.active = false;
  pinUi.mode = null;
  pinUi.digits = "";
  pinUi.firstPin = "";
  pinUi.onSuccess = null;
  clearPinError();
  els.pinOverlay.classList.add("hidden");
}

function handlePinComplete(entered) {
  if (pinUi.mode === "set-pin-1") {
    pinUi.firstPin = entered;
    pinUi.mode = "set-pin-2";
    pinUi.digits = "";
    clearPinError();
    els.pinTitle.textContent = "Confirm PIN";
    els.pinSubtitle.textContent = "Re-enter your 4-digit PIN to confirm.";
    updatePinDots();
    return;
  }

  if (pinUi.mode === "set-pin-2") {
    if (entered !== pinUi.firstPin) {
      pinUi.mode = "set-pin-1";
      pinUi.digits = "";
      pinUi.firstPin = "";
      els.pinTitle.textContent = "Create 4-Digit PIN";
      els.pinSubtitle.textContent = "Choose a 4-digit PIN for RupeeLedger.";
      showPinError("PINs did not match. Try again.");
      updatePinDots();
      return;
    }
    const salt = createPinSalt();
    state.privacy.pinRecord = { salt, hash: hashPin(entered, salt) };
    if (!state.privacy.lockOnOpen && !state.privacy.hideIncome) {
      state.privacy.lockOnOpen = true;
    }
    savePrivacy();
    const cb = pinUi.onSuccess;
    closePinFlow();
    renderAll();
    showToast("4-digit PIN saved");
    if (cb) cb();
    return;
  }

  if (!verifyPin(entered, state.privacy.pinRecord)) {
    pinUi.digits = "";
    showPinError("Incorrect PIN. Try again.");
    updatePinDots();
    return;
  }

  const cb = pinUi.onSuccess;
  closePinFlow();
  if (cb) cb();
}

function pressPinDigit(digit) {
  if (!pinUi.active || pinUi.digits.length >= 4) return;
  clearPinError();
  pinUi.digits += digit;
  updatePinDots();
  if (pinUi.digits.length === 4) {
    const completed = pinUi.digits;
    setTimeout(() => handlePinComplete(completed), 80);
  }
}

function applyCsvTransactions(transactions, mode) {
  if (mode === "replace") {
    state.transactions = transactions;
    showToast(`Restored ${transactions.length} transactions from CSV`);
  } else {
    const merged = mergeTransactions(state.transactions, transactions);
    state.transactions = merged.transactions;
    showToast(`Added ${merged.added} entries (${merged.skipped} duplicates skipped)`);
  }
  const latest = [...transactions].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latest) {
    state.currentMonthKey = latest.date.slice(0, 7);
  }
  saveState();
  renderAll();
}

function closeCsvModal() {
  state.pendingCsvTransactions = null;
  els.csvRestoreModal.classList.add("hidden");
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

  // Dismiss iOS & backup banners
  els.dismissInstallBtn.addEventListener("click", () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    els.installBanner.classList.add("hidden");
  });
  document.getElementById("dismiss-backup-banner-btn").addEventListener("click", () => {
    state.backupBannerDismissed = true;
    els.backupReminderBanner.classList.add("hidden");
  });
  document.getElementById("quick-backup-btn").addEventListener("click", downloadJsonBackup);
  document.getElementById("overview-apply-recurring-btn").addEventListener("click", applyDueRecurringForMonth);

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
  document.getElementById("open-add-tx-btn").addEventListener("click", () => openTxModal(null, "monthly"));
  document.getElementById("add-yearly-tx-btn").addEventListener("click", () => openTxModal(null, "yearly"));
  document.getElementById("close-tx-modal-btn").addEventListener("click", closeTxModal);
  els.txModal.addEventListener("click", (e) => {
    if (e.target === els.txModal) closeTxModal();
  });

  document.querySelectorAll("[data-tx-type]").forEach((btn) => {
    btn.addEventListener("click", () => setModalTxType(btn.dataset.txType));
  });
  document.querySelectorAll("[data-tx-scope]").forEach((btn) => {
    btn.addEventListener("click", () => setModalTxScope(btn.dataset.txScope));
  });

  els.txForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const editId = els.txEditId.value || null;
      const existing = editId ? state.transactions.find((t) => t.id === editId) : null;
      const tx = createTransaction(
        {
          type: state.modalTxType,
          scope: state.modalTxScope,
          amount: els.txAmount.value,
          categoryId: state.modalCategoryId,
          date: els.txDate.value,
          note: els.txNote.value,
          createdAt: existing?.createdAt
        },
        editId,
        state.customCategories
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

  // Startup Google Sign-In Gate
  els.authGoogleSigninBtn.addEventListener("click", async () => {
    els.authError.classList.add("hidden");
    const typedId = els.authGoogleClientId.value.trim();
    if (typedId) saveGoogleClientIdOverride(typedId);
    const clientId = getEffectiveGoogleClientId();

    els.authGoogleSigninBtn.disabled = true;
    try {
      const connected = await connectCloudAccount("google-drive", { clientId });
      const account = upsertConnectedAccount(connected);
      updateAuthGate();
      renderCloudSettings();
      showToast(`Signed in as ${account.credentials.email || account.label}`);
      await handleInitialAccountSync(account);
    } catch (err) {
      els.authError.textContent = err.message || "Google sign-in failed.";
      els.authError.classList.remove("hidden");
    } finally {
      els.authGoogleSigninBtn.disabled = false;
    }
  });

  document.getElementById("auth-other-cloud-btn").addEventListener("click", () => {
    setCloudProviderTab("github-gist");
    openCloudModal();
  });

  // Cloud Sync Controls & Modals
  document.getElementById("open-cloud-modal-btn").addEventListener("click", openCloudModal);
  document.getElementById("close-cloud-modal-btn").addEventListener("click", closeCloudModal);
  els.cloudModal.addEventListener("click", (e) => {
    if (e.target === els.cloudModal) closeCloudModal();
  });
  document.querySelectorAll("[data-cloud-provider]").forEach((btn) => {
    btn.addEventListener("click", () => setCloudProviderTab(btn.dataset.cloudProvider));
  });
  document.getElementById("copy-supabase-sql-btn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      showToast("SQL copied to clipboard");
    } catch {
      showToast("Copy failed — select and copy SQL manually");
    }
  });
  els.toggleCloudAutosync.addEventListener("change", (e) => {
    state.cloud.autoSync = e.target.checked;
    saveCloudConfig();
    showToast(state.cloud.autoSync ? "Auto-sync enabled" : "Auto-sync paused");
  });
  document.getElementById("cloud-sync-now-btn").addEventListener("click", () => {
    syncWithActiveCloudAccount({ mode: "auto", silent: false });
  });
  els.cloudReconnectGoogleBtn.addEventListener("click", async () => {
    const active = getActiveCloudAccount();
    if (!active || active.provider !== "google-drive") return;
    try {
      const clientId = active.credentials?.clientId || getEffectiveGoogleClientId();
      const connected = await connectCloudAccount("google-drive", { clientId });
      const account = upsertConnectedAccount(connected);
      renderCloudSettings();
      showToast(`Connected ${account.label}`);
      await syncWithActiveCloudAccount({ mode: "auto", silent: false });
    } catch (err) {
      showToast(err.message || "Could not reconnect Google Drive");
    }
  });
  document.getElementById("cloud-merge-now-btn").addEventListener("click", () => {
    syncWithActiveCloudAccount({ mode: "merge", silent: false });
  });
  document.getElementById("cloud-signout-btn").addEventListener("click", () => {
    if (!window.confirm("Sign out of your cloud account on this device?")) return;
    const active = getActiveCloudAccount();
    if (active && active.provider === "google-drive") {
      updateStoredAccount({
        ...active,
        credentials: { ...active.credentials, accessToken: "", expiresAt: 0 }
      });
    }
    state.cloud.activeAccountId = null;
    state.cloudSyncStatus = "idle";
    saveCloudConfig();
    renderCloudSettings();
    updateAuthGate();
    showToast("Signed out");
  });

  els.cloudForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.cloudFormError.classList.add("hidden");
    els.cloudConnectSubmitBtn.disabled = true;
    els.cloudConnectSubmitBtn.textContent = "Connecting...";

    try {
      const provider = state.cloudModalProvider;
      const label = els.cloudLabelInput.value;
      let params;
      if (provider === "google-drive") {
        const typedId = els.cloudGoogleClientId.value.trim();
        if (typedId) saveGoogleClientIdOverride(typedId);
        params = { clientId: getEffectiveGoogleClientId(), label };
      } else if (provider === "github-gist") {
        params = { token: els.cloudGhToken.value, gistId: els.cloudGhGistId.value, label };
      } else if (provider === "supabase") {
        params = {
          url: els.cloudSbUrl.value,
          anonKey: els.cloudSbKey.value,
          email: els.cloudSbEmail.value,
          password: els.cloudSbPassword.value,
          isSignUp: els.cloudSbSignup.checked,
          label
        };
      } else {
        params = {
          apiKey: els.cloudFbApiKey.value,
          projectId: els.cloudFbProject.value,
          email: els.cloudFbEmail.value,
          password: els.cloudFbPassword.value,
          isSignUp: els.cloudFbSignup.checked,
          label
        };
      }

      const connected = await connectCloudAccount(provider, params);
      const account = upsertConnectedAccount(connected);
      closeCloudModal();
      updateAuthGate();
      renderCloudSettings();
      showToast(`Connected ${account.label}`);
      await handleInitialAccountSync(account);
    } catch (err) {
      els.cloudFormError.textContent = err.message || "Could not connect cloud account";
      els.cloudFormError.classList.remove("hidden");
    } finally {
      els.cloudConnectSubmitBtn.disabled = false;
      els.cloudConnectSubmitBtn.textContent =
        state.cloudModalProvider === "google-drive" ? "Sign in with Google" : "Connect Account";
    }
  });

  document.getElementById("close-cloud-conflict-btn").addEventListener("click", closeCloudConflictModal);
  els.cloudConflictModal.addEventListener("click", (e) => {
    if (e.target === els.cloudConflictModal) closeCloudConflictModal();
  });
  document.getElementById("cloud-choose-merge-btn").addEventListener("click", async () => {
    closeCloudConflictModal();
    await syncWithActiveCloudAccount({ mode: "merge", silent: false });
  });
  document.getElementById("cloud-choose-pull-btn").addEventListener("click", async () => {
    closeCloudConflictModal();
    await syncWithActiveCloudAccount({ mode: "force-pull", silent: false });
  });
  document.getElementById("cloud-choose-push-btn").addEventListener("click", async () => {
    closeCloudConflictModal();
    await syncWithActiveCloudAccount({ mode: "force-push", silent: false });
  });

  window.addEventListener("online", () => {
    if (state.cloud.autoSync && getActiveCloudAccount()) {
      syncWithActiveCloudAccount({ mode: "auto", silent: true });
    } else {
      renderCloudSettings();
    }
  });
  window.addEventListener("offline", () => {
    renderCloudSettings();
  });

  // Savings Goal Modals
  document.getElementById("add-goal-btn").addEventListener("click", () => openGoalModal(null));
  document.getElementById("close-goal-modal-btn").addEventListener("click", closeGoalModal);
  els.goalModal.addEventListener("click", (e) => {
    if (e.target === els.goalModal) closeGoalModal();
  });
  els.goalEmojiInput.addEventListener("input", renderGoalEmojiPresets);

  els.goalForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const editId = els.goalEditId.value || null;
      const goal = createSavingsGoal(
        {
          name: els.goalNameInput.value,
          emoji: els.goalEmojiInput.value,
          targetAmount: els.goalTargetInput.value,
          savedAmount: els.goalSavedInput.value,
          targetDate: els.goalDateInput.value
        },
        editId
      );
      if (editId) {
        state.savingsGoals = state.savingsGoals.map((g) => (g.id === editId ? goal : g));
        showToast("Goal updated");
      } else {
        state.savingsGoals.push(goal);
        showToast("Savings goal added");
      }
      saveState();
      closeGoalModal();
      renderAll();
    } catch (err) {
      els.goalFormError.textContent = err.message;
      els.goalFormError.classList.remove("hidden");
    }
  });

  els.deleteGoalBtn.addEventListener("click", () => {
    const editId = els.goalEditId.value;
    if (!editId) return;
    state.savingsGoals = state.savingsGoals.filter((g) => g.id !== editId);
    saveState();
    closeGoalModal();
    renderAll();
    showToast("Goal deleted");
  });

  document.getElementById("close-goal-contribute-btn").addEventListener("click", closeGoalContributeModal);
  els.goalContributeModal.addEventListener("click", (e) => {
    if (e.target === els.goalContributeModal) closeGoalContributeModal();
  });
  document.querySelectorAll("[data-quick-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      els.goalContributeAmount.value = btn.dataset.quickAdd;
    });
  });
  els.goalContributeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const goalId = els.goalContributeId.value;
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target) return;
      const updated = updateSavingsGoalContribution(target, els.goalContributeAmount.value);
      state.savingsGoals = state.savingsGoals.map((g) => (g.id === goalId ? updated : g));
      saveState();
      closeGoalContributeModal();
      renderAll();
      showToast(`Updated "${updated.name}"`);
    } catch (err) {
      els.goalContributeError.textContent = err.message;
      els.goalContributeError.classList.remove("hidden");
    }
  });

  // Recurring Templates Modal & Actions
  document.getElementById("add-recurring-btn").addEventListener("click", openRecurringModal);
  document.getElementById("close-recurring-modal-btn").addEventListener("click", closeRecurringModal);
  els.recurringModal.addEventListener("click", (e) => {
    if (e.target === els.recurringModal) closeRecurringModal();
  });
  document.querySelectorAll("[data-rec-type]").forEach((btn) => {
    btn.addEventListener("click", () => setRecurringModalType(btn.dataset.recType));
  });
  els.recurringForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const tpl = createRecurringTemplate(
        {
          type: state.recType,
          amount: els.recAmount.value,
          categoryId: state.recCategoryId,
          dayOfMonth: els.recDay.value,
          note: els.recNote.value
        },
        null,
        state.customCategories
      );
      state.recurringTemplates.push(tpl);
      saveState();
      closeRecurringModal();
      renderAll();
      showToast("Recurring template saved");
    } catch (err) {
      els.recFormError.textContent = err.message;
      els.recFormError.classList.remove("hidden");
    }
  });
  els.applyRecurringBtn.addEventListener("click", applyDueRecurringForMonth);

  // Custom Category Modal
  document.getElementById("budgets-add-category-btn").addEventListener("click", () => openCategoryModal("expense"));
  document.getElementById("settings-add-category-btn").addEventListener("click", () => openCategoryModal("expense"));
  document.getElementById("close-category-modal-btn").addEventListener("click", closeCategoryModal);
  els.categoryModal.addEventListener("click", (e) => {
    if (e.target === els.categoryModal) closeCategoryModal();
  });
  document.querySelectorAll("[data-cat-type]").forEach((btn) => {
    btn.addEventListener("click", () => setNewCategoryType(btn.dataset.catType));
  });
  els.categoryEmojiInput.addEventListener("input", renderEmojiPresets);
  els.categoryForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const cat = createCustomCategory(
        {
          type: state.newCatType,
          name: els.categoryNameInput.value,
          emoji: els.categoryEmojiInput.value
        },
        getAllCategories(state.customCategories)
      );
      state.customCategories.push(cat);
      saveState();
      closeCategoryModal();
      if (!els.txModal.classList.contains("hidden")) {
        state.modalCategoryId = cat.id;
        setModalTxType(cat.type);
      }
      renderAll();
      showToast(`Added "${cat.emoji} ${cat.name}"`);
    } catch (err) {
      els.categoryFormError.textContent = err.message;
      els.categoryFormError.classList.remove("hidden");
    }
  });

  // Budget Modal
  document.getElementById("edit-overall-budget-btn").addEventListener("click", () => openBudgetModal("overall"));
  document.getElementById("budgets-edit-overall-btn").addEventListener("click", () => openBudgetModal("overall"));
  document.getElementById("edit-yearly-budget-btn").addEventListener("click", () => openBudgetModal("yearly"));
  document.getElementById("budgets-edit-yearly-btn").addEventListener("click", () => openBudgetModal("yearly"));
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
    } else if (key === "yearly") {
      state.budgets.yearly = limit;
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

  // Privacy, PIN & Income visibility
  els.lockAppBtn.addEventListener("click", () => {
    if (!hasPin()) return;
    state.incomeUnlocked = false;
    renderAll();
    openPinFlow("unlock-app");
  });

  els.toggleIncomeBtn.addEventListener("click", () => {
    if (!state.privacy.hideIncome) return;
    if (isIncomeHidden()) {
      openPinFlow("verify-action", {
        subtitle: "Enter your PIN to view salary & income.",
        onSuccess: () => {
          state.incomeUnlocked = true;
          renderAll();
        }
      });
    } else {
      state.incomeUnlocked = false;
      renderAll();
    }
  });

  els.toggleLockOnOpen.addEventListener("change", (e) => {
    const wantOn = e.target.checked;
    if (!hasPin()) {
      e.target.checked = false;
      openPinFlow("set-pin-1", {
        subtitle: "Set a 4-digit PIN first to lock the app.",
        onSuccess: () => {
          state.privacy.lockOnOpen = true;
          savePrivacy();
          renderPrivacySettings();
        }
      });
      return;
    }
    if (!wantOn) {
      e.target.checked = true;
      openPinFlow("verify-action", {
        subtitle: "Enter your PIN to disable app lock on open.",
        onSuccess: () => {
          state.privacy.lockOnOpen = false;
          savePrivacy();
          renderPrivacySettings();
          showToast("App lock on open disabled");
        }
      });
      return;
    }
    state.privacy.lockOnOpen = true;
    savePrivacy();
    renderPrivacySettings();
    showToast("App lock on open enabled");
  });

  els.toggleHideIncome.addEventListener("change", (e) => {
    const wantOn = e.target.checked;
    if (!hasPin()) {
      e.target.checked = false;
      openPinFlow("set-pin-1", {
        subtitle: "Set a 4-digit PIN to hide salary & income.",
        onSuccess: () => {
          state.privacy.hideIncome = true;
          state.incomeUnlocked = false;
          savePrivacy();
          renderAll();
        }
      });
      return;
    }
    if (!wantOn) {
      e.target.checked = true;
      openPinFlow("verify-action", {
        subtitle: "Enter your PIN to stop hiding salary & income.",
        onSuccess: () => {
          state.privacy.hideIncome = false;
          state.incomeUnlocked = false;
          savePrivacy();
          renderAll();
          showToast("Salary & income visible");
        }
      });
      return;
    }
    state.privacy.hideIncome = true;
    state.incomeUnlocked = false;
    savePrivacy();
    renderAll();
    showToast("Salary & income hidden");
  });

  els.setPinBtn.addEventListener("click", () => {
    if (hasPin()) {
      openPinFlow("verify-action", {
        subtitle: "Enter your current PIN first.",
        onSuccess: () => openPinFlow("set-pin-1", { subtitle: "Choose a new 4-digit PIN." })
      });
    } else {
      openPinFlow("set-pin-1");
    }
  });

  els.removePinBtn.addEventListener("click", () => {
    if (!hasPin()) return;
    openPinFlow("verify-action", {
      subtitle: "Enter your current PIN to remove PIN lock.",
      onSuccess: () => {
        state.privacy = { pinRecord: null, lockOnOpen: false, hideIncome: false };
        state.incomeUnlocked = false;
        savePrivacy();
        renderAll();
        showToast("PIN removed");
      }
    });
  });

  document.querySelectorAll("[data-pin-key]").forEach((btn) => {
    btn.addEventListener("click", () => pressPinDigit(btn.dataset.pinKey));
  });
  document.getElementById("pin-backspace-btn").addEventListener("click", () => {
    if (!pinUi.active || pinUi.digits.length === 0) return;
    pinUi.digits = pinUi.digits.slice(0, -1);
    clearPinError();
    updatePinDots();
  });
  els.pinCancelBtn.addEventListener("click", closePinFlow);
  els.pinForgotBtn.addEventListener("click", () => {
    if (!window.confirm("Forgot PIN? This will remove your PIN and clear saved local data on this device.")) return;
    state.transactions = [];
    state.budgets = { overall: 0, yearly: 0, categories: {} };
    state.customCategories = [];
    state.recurringTemplates = [];
    state.savingsGoals = [];
    state.privacy = { pinRecord: null, lockOnOpen: false, hideIncome: false };
    state.incomeUnlocked = false;
    saveState();
    savePrivacy();
    closePinFlow();
    renderAll();
    showToast("App reset");
  });
  window.addEventListener("keydown", (e) => {
    if (!pinUi.active) return;
    if (/^\d$/.test(e.key)) {
      pressPinDigit(e.key);
    } else if (e.key === "Backspace") {
      pinUi.digits = pinUi.digits.slice(0, -1);
      clearPinError();
      updatePinDots();
    } else if (e.key === "Escape" && pinUi.mode !== "unlock-app") {
      closePinFlow();
    }
  });

  // Settings: Export / Import / Sample / Clear
  document.getElementById("export-csv-btn").addEventListener("click", () => {
    const monthly = filterTransactions(state.transactions, {
      monthKey: state.currentMonthKey,
      customCategories: state.customCategories
    });
    if (monthly.length === 0) {
      showToast("No entries in this month to export");
      return;
    }
    downloadFile(
      `rupeeledger-${state.currentMonthKey}.csv`,
      transactionsToCSV(monthly, state.customCategories),
      "text/csv;charset=utf-8"
    );
    recordBackupNow();
    showToast("Month CSV exported");
  });

  document.getElementById("export-year-csv-btn").addEventListener("click", () => {
    const yearKey = state.currentMonthKey.slice(0, 4);
    const yearly = filterTransactions(state.transactions, {
      yearKey,
      customCategories: state.customCategories
    });
    if (yearly.length === 0) {
      showToast(`No entries in ${yearKey} to export`);
      return;
    }
    downloadFile(
      `rupeeledger-${yearKey}.csv`,
      transactionsToCSV(yearly, state.customCategories),
      "text/csv;charset=utf-8"
    );
    recordBackupNow();
    showToast(`${yearKey} CSV exported`);
  });

  document.getElementById("export-all-csv-btn").addEventListener("click", () => {
    const all = filterTransactions(state.transactions, {
      customCategories: state.customCategories
    });
    if (all.length === 0) {
      showToast("No entries to export");
      return;
    }
    downloadFile(
      `rupeeledger-all-${getTodayDateString()}.csv`,
      transactionsToCSV(all, state.customCategories),
      "text/csv;charset=utf-8"
    );
    recordBackupNow();
    showToast("Full history CSV exported");
  });

  document.getElementById("import-csv-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = csvToTransactions(text, state.customCategories);
      if (state.transactions.length === 0) {
        applyCsvTransactions(imported, "replace");
      } else {
        state.pendingCsvTransactions = imported;
        els.csvModalDesc.textContent = `Found ${imported.length} entries in your CSV. You currently have ${state.transactions.length} saved entries.`;
        els.csvRestoreModal.classList.remove("hidden");
      }
    } catch (err) {
      showToast(err.message || "Could not restore CSV");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("close-csv-modal-btn").addEventListener("click", closeCsvModal);
  els.csvRestoreModal.addEventListener("click", (e) => {
    if (e.target === els.csvRestoreModal) closeCsvModal();
  });
  document.getElementById("csv-merge-btn").addEventListener("click", () => {
    if (!state.pendingCsvTransactions) return;
    const rows = state.pendingCsvTransactions;
    closeCsvModal();
    applyCsvTransactions(rows, "merge");
  });
  document.getElementById("csv-replace-btn").addEventListener("click", () => {
    if (!state.pendingCsvTransactions) return;
    const rows = state.pendingCsvTransactions;
    closeCsvModal();
    applyCsvTransactions(rows, "replace");
  });

  document.getElementById("export-json-btn").addEventListener("click", downloadJsonBackup);

  document.getElementById("import-json-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateImportData(JSON.parse(text));
      state.customCategories = validated.customCategories || [];
      state.recurringTemplates = validated.recurringTemplates || [];
      state.savingsGoals = validated.savingsGoals || [];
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
    if (!window.confirm("Clear all transactions, budgets, templates, and custom categories on this device?")) return;
    state.transactions = [];
    state.budgets = { overall: 0, yearly: 0, categories: {} };
    state.customCategories = [];
    state.recurringTemplates = [];
    state.savingsGoals = [];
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
loadPrivacy();
loadCloudConfig();
populateCategoryFilter();
initInstallBanner();
attachEvents();
renderAll();
updateAuthGate();
if (getActiveCloudAccount()) {
  if (state.privacy.lockOnOpen && hasPin()) {
    openPinFlow("unlock-app", {
      onSuccess: () => {
        if (state.cloud.autoSync && getActiveCloudAccount()) {
          syncWithActiveCloudAccount({ mode: "auto", silent: true });
        }
      }
    });
  } else if (state.cloud.autoSync) {
    syncWithActiveCloudAccount({ mode: "auto", silent: true });
  }
}
registerServiceWorker();
