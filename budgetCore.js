/**
 * Pure personal budget logic in INR (₹), shared by the browser UI and Node tests.
 */

export const CATEGORIES = [
  { id: "food", name: "Food & Dining", emoji: "🍽️", type: "expense" },
  { id: "groceries", name: "Groceries", emoji: "🛒", type: "expense" },
  { id: "rent", name: "Rent & Bills", emoji: "🏠", type: "expense" },
  { id: "transport", name: "Transport", emoji: "🚇", type: "expense" },
  { id: "shopping", name: "Shopping", emoji: "🛍️", type: "expense" },
  { id: "entertainment", name: "Entertainment", emoji: "🎬", type: "expense" },
  { id: "health", name: "Health", emoji: "🩺", type: "expense" },
  { id: "other_expense", name: "Other", emoji: "📦", type: "expense" },
  { id: "salary", name: "Salary", emoji: "💼", type: "income" },
  { id: "freelance", name: "Freelance", emoji: "💻", type: "income" },
  { id: "investment", name: "Investments", emoji: "📈", type: "income" },
  { id: "gift", name: "Gift / Refund", emoji: "🎁", type: "income" },
  { id: "upskill", name: "Upskill", emoji: "📚", type: "expense" },
  { id: "hydexpenses", name: "Hyd-Expenses", emoji: "💰", type: "expense" },
  { id: "other_income", name: "Other Income", emoji: "💰", type: "income" }
];

const CATEGORY_MAP = new Map(CATEGORIES.map((c) => [c.id, c]));

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});

/**
 * Format a numeric amount in Indian Rupees (e.g. ₹1,25,000).
 */
export function formatINR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "₹0";
  const rounded = Math.round(num * 100) / 100;
  return inrFormatter.format(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * Return today's date as YYYY-MM-DD in local time.
 */
export function getTodayDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Extract YYYY-MM from a YYYY-MM-DD date string.
 */
export function getMonthKey(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return getTodayDateString().slice(0, 7);
  }
  return dateStr.slice(0, 7);
}

/**
 * Shift a YYYY-MM month key by delta months.
 */
export function shiftMonthKey(monthKey, delta) {
  const [yStr, mStr] = String(monthKey).split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    return getTodayDateString().slice(0, 7);
  }
  const d = new Date(year, month - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Format YYYY-MM as "December 2026".
 */
export function formatMonthLabel(monthKey) {
  const [yStr, mStr] = String(monthKey).split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return String(monthKey);
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function getAllCategories(customCategories = []) {
  return [...CATEGORIES, ...(Array.isArray(customCategories) ? customCategories : [])];
}

export function getCategoryById(id, customCategories = []) {
  const all = getAllCategories(customCategories);
  return all.find((c) => c.id === id) || CATEGORY_MAP.get("other_expense");
}

export function getCategoriesByType(type, customCategories = []) {
  return getAllCategories(customCategories).filter((c) => c.type === type);
}

/**
 * Validate and create a user-defined custom category.
 */
export function createCustomCategory(input, existingCategories = []) {
  const type = input?.type === "income" ? "income" : "expense";
  const name = typeof input?.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > 28) {
    throw new Error("Category name must be between 1 and 28 characters.");
  }

  const duplicate = existingCategories.some(
    (c) => c.type === type && c.name.toLowerCase() === name.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`"${name}" already exists in ${type} categories.`);
  }

  const rawEmoji = typeof input?.emoji === "string" ? input.emoji.trim() : "";
  const emoji = rawEmoji ? Array.from(rawEmoji).slice(0, 2).join("") : type === "income" ? "💵" : "🏷️";
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16) || "cat";
  const id =
    typeof input?.id === "string" && input.id.trim()
      ? input.id.trim()
      : `custom_${slug}_${Math.random().toString(36).slice(2, 6)}`;

  return { id, name, emoji, type, custom: true };
}

/**
 * Validate and build a normalized transaction object.
 */
export function createTransaction(input, existingId = null, customCategories = []) {
  const type = input?.type === "income" ? "income" : "expense";
  const amount = Math.round(Number(input?.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Please enter a valid amount greater than ₹0.");
  }

  const category = getAllCategories(customCategories).find((c) => c.id === input?.categoryId);
  if (!category || category.type !== type) {
    throw new Error("Please select a valid category.");
  }

  const date = typeof input?.date === "string" ? input.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Please choose a valid date.");
  }

  const scope = type === "expense" && input?.scope === "yearly" ? "yearly" : "monthly";
  const note = typeof input?.note === "string" ? input.note.trim().slice(0, 80) : "";
  const id = existingId || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    type,
    scope,
    amount,
    categoryId: category.id,
    date,
    note,
    createdAt: Number.isFinite(input?.createdAt) ? input.createdAt : Date.now()
  };
}

/**
 * Compute budget status ('none' | 'ok' | 'warning' | 'over') and percentage.
 */
export function evaluateBudgetProgress(spent, limit) {
  const numericLimit = Number(limit) || 0;
  const numericSpent = Number(spent) || 0;
  if (numericLimit <= 0) {
    return { limit: 0, spent: numericSpent, remaining: 0, percentUsed: 0, status: "none" };
  }
  const percentUsed = Math.round((numericSpent / numericLimit) * 100);
  const remaining = Math.round((numericLimit - numericSpent) * 100) / 100;
  let status = "ok";
  if (numericSpent > numericLimit) {
    status = "over";
  } else if (percentUsed >= 80) {
    status = "warning";
  }
  return { limit: numericLimit, spent: numericSpent, remaining, percentUsed, status };
}

/**
 * Filter and sort transactions newest-first.
 */
export function filterTransactions(
  transactions,
  { monthKey, yearKey, type = "all", scope = "all", categoryId = "all", query = "", customCategories = [] } = {}
) {
  const q = String(query || "").trim().toLowerCase();

  return [...transactions]
    .filter((tx) => {
      const txScope = tx.scope === "yearly" ? "yearly" : "monthly";
      if (monthKey && getMonthKey(tx.date) !== monthKey) return false;
      if (yearKey && String(tx.date || "").slice(0, 4) !== String(yearKey)) return false;
      if (scope !== "all" && txScope !== scope) return false;
      if (type === "yearly") {
        if (tx.type !== "expense" || txScope !== "yearly") return false;
      } else if (type !== "all" && tx.type !== type) {
        return false;
      }
      if (categoryId !== "all" && tx.categoryId !== categoryId) return false;
      if (q) {
        const cat = getCategoryById(tx.categoryId, customCategories);
        const haystack = `${tx.note || ""} ${cat.name}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
}

/**
 * Compute monthly totals, overall budget progress, and expense category breakdown.
 * Yearly-scoped expenses are excluded from monthly totals.
 */
export function computeMonthlySummary(
  transactions,
  budgets = { overall: 0, yearly: 0, categories: {} },
  monthKey,
  customCategories = []
) {
  const monthlyTxs = filterTransactions(transactions, {
    monthKey,
    scope: "monthly",
    customCategories
  });

  let incomeTotal = 0;
  let expenseTotal = 0;
  const spentByCategory = new Map();

  for (const tx of monthlyTxs) {
    if (tx.type === "income") {
      incomeTotal += tx.amount;
    } else {
      expenseTotal += tx.amount;
      spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) || 0) + tx.amount);
    }
  }

  incomeTotal = Math.round(incomeTotal * 100) / 100;
  expenseTotal = Math.round(expenseTotal * 100) / 100;
  const netBalance = Math.round((incomeTotal - expenseTotal) * 100) / 100;
  const savingsRate = incomeTotal > 0 ? Math.max(0, Math.round((netBalance / incomeTotal) * 100)) : 0;

  const overallBudget = evaluateBudgetProgress(expenseTotal, budgets?.overall || 0);

  const expenseCategories = getCategoriesByType("expense", customCategories);
  const categoryBreakdown = expenseCategories
    .map((cat) => {
      const spent = Math.round((spentByCategory.get(cat.id) || 0) * 100) / 100;
      const limit = Number(budgets?.categories?.[cat.id] || 0);
      const progress = evaluateBudgetProgress(spent, limit);
      const shareOfSpend = expenseTotal > 0 ? Math.round((spent / expenseTotal) * 100) : 0;
      return {
        category: cat,
        spent,
        shareOfSpend,
        ...progress
      };
    })
    .sort((a, b) => b.spent - a.spent || b.limit - a.limit);

  return {
    monthKey,
    incomeTotal,
    expenseTotal,
    netBalance,
    savingsRate,
    overallBudget,
    categoryBreakdown,
    transactions: monthlyTxs
  };
}

/**
 * Compute yearly-scoped expense totals and category breakdown for the selected year.
 */
export function computeYearlySummary(
  transactions,
  budgets = { overall: 0, yearly: 0, categories: {} },
  yearKey,
  customCategories = []
) {
  const yearlyTxs = filterTransactions(transactions, {
    yearKey,
    type: "yearly",
    customCategories
  });

  let yearlyExpenseTotal = 0;
  const spentByCategory = new Map();
  for (const tx of yearlyTxs) {
    yearlyExpenseTotal += tx.amount;
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) || 0) + tx.amount);
  }
  yearlyExpenseTotal = Math.round(yearlyExpenseTotal * 100) / 100;

  const yearlyBudget = evaluateBudgetProgress(yearlyExpenseTotal, budgets?.yearly || 0);
  const categoryBreakdown = getCategoriesByType("expense", customCategories)
    .map((cat) => {
      const spent = Math.round((spentByCategory.get(cat.id) || 0) * 100) / 100;
      const shareOfSpend = yearlyExpenseTotal > 0 ? Math.round((spent / yearlyExpenseTotal) * 100) : 0;
      return { category: cat, spent, shareOfSpend };
    })
    .filter((item) => item.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  return {
    yearKey: String(yearKey),
    yearlyExpenseTotal,
    yearlyBudget,
    categoryBreakdown,
    transactions: yearlyTxs
  };
}

/**
 * Convert transactions into a safe RFC-4180 CSV string.
 */
export function transactionsToCSV(transactions, customCategories = []) {
  const escape = (val) => {
    const str = String(val ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [["Date", "Type", "Scope", "Category", "Amount (INR)", "Note"]];
  for (const tx of transactions) {
    const cat = getCategoryById(tx.categoryId, customCategories);
    rows.push([tx.date, tx.type, tx.scope || "monthly", cat.name, tx.amount, tx.note || ""]);
  }
  return rows.map((row) => row.map(escape).join(",")).join("\n");
}

/**
 * Validate imported JSON backup payload and return sanitized state.
 */
export function validateImportData(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid backup file format.");
  }
  if (!Array.isArray(payload.transactions)) {
    throw new Error("Backup file is missing transactions.");
  }

  const customCategories = [];
  if (Array.isArray(payload.customCategories)) {
    for (const item of payload.customCategories) {
      try {
        const created = createCustomCategory(item, [...CATEGORIES, ...customCategories]);
        customCategories.push(created);
      } catch {
        // Skip invalid or duplicate custom category entries in backup
      }
    }
  }

  const transactions = payload.transactions.map((item) =>
    createTransaction(item, item?.id || null, customCategories)
  );
  const rawBudgets = payload.budgets && typeof payload.budgets === "object" ? payload.budgets : {};
  const overall = Math.max(0, Number(rawBudgets.overall) || 0);
  const yearly = Math.max(0, Number(rawBudgets.yearly) || 0);
  const categories = {};

  if (rawBudgets.categories && typeof rawBudgets.categories === "object") {
    for (const cat of getCategoriesByType("expense", customCategories)) {
      const val = Number(rawBudgets.categories[cat.id]);
      if (Number.isFinite(val) && val > 0) {
        categories[cat.id] = Math.round(val);
      }
    }
  }

  return {
    customCategories,
    recurringTemplates: Array.isArray(payload.recurringTemplates)
      ? payload.recurringTemplates.reduce((acc, item) => {
          try {
            acc.push(createRecurringTemplate(item, item?.id || null, customCategories));
          } catch {
            // Skip invalid recurring template entries in backup
          }
          return acc;
        }, [])
      : [],
    savingsGoals: Array.isArray(payload.savingsGoals)
      ? payload.savingsGoals.reduce((acc, item) => {
          try {
            acc.push(createSavingsGoal(item, item?.id || null));
          } catch {
            // Skip invalid savings goal entries in backup
          }
          return acc;
        }, [])
      : [],
    transactions,
    budgets: { overall: Math.round(overall), yearly: Math.round(yearly), categories },
    updatedAt: Number.isFinite(Number(payload.updatedAt)) ? Number(payload.updatedAt) : 0
  };
}

/**
 * Generate realistic INR sample data for the given month key.
 */
export function buildSampleData(monthKey) {
  const base = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : getTodayDateString().slice(0, 7);
  const sampleTransactions = [
    createTransaction({ type: "income", amount: 65000, categoryId: "salary", date: `${base}-01`, note: "Monthly salary" }, "sample_1"),
    createTransaction({ type: "expense", amount: 16500, categoryId: "rent", date: `${base}-02`, note: "House rent & Wi-Fi" }, "sample_2"),
    createTransaction({ type: "expense", amount: 3450, categoryId: "groceries", date: `${base}-04`, note: "Weekly groceries" }, "sample_3"),
    createTransaction({ type: "expense", amount: 1200, categoryId: "transport", date: `${base}-05`, note: "Metro & cab rides" }, "sample_4"),
    createTransaction({ type: "expense", amount: 1850, categoryId: "food", date: `${base}-07`, note: "Dinner with friends" }, "sample_5"),
    createTransaction({ type: "income", amount: 8500, categoryId: "freelance", date: `${base}-09`, note: "Weekend project" }, "sample_6"),
    createTransaction({ type: "expense", amount: 2400, categoryId: "shopping", date: `${base}-11`, note: "Running shoes" }, "sample_7")
  ];

  const sampleBudgets = {
    overall: 40000,
    yearly: 0,
    categories: {
      rent: 18000,
      groceries: 7000,
      food: 5000,
      transport: 3500,
      shopping: 4000,
      entertainment: 2500
    }
  };

  return { transactions: sampleTransactions, budgets: sampleBudgets };
}

/**
 * Validate a 4-digit numeric PIN string.
 */
export function isValidPin(pin) {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}

/**
 * Synchronous salted hash for PIN verification (works over both HTTPS and local HTTP).
 */
export function hashPin(pin, salt) {
  if (!isValidPin(pin)) {
    throw new Error("PIN must be exactly 4 digits.");
  }
  const input = `${salt}:${pin}:rupeeledger_pin_v1`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let round = 0; round < 64; round++) {
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 ^= ch + round;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (ch << 5) + round + (h1 >>> 0);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function verifyPin(pin, pinRecord) {
  if (!pinRecord || typeof pinRecord.salt !== "string" || typeof pinRecord.hash !== "string") {
    return false;
  }
  if (!isValidPin(pin)) return false;
  return hashPin(pin, pinRecord.salt) === pinRecord.hash;
}

/**
 * Parse RFC-4180 CSV text into rows of trimmed string cells.
 */
function parseCSVRows(csvText) {
  const clean = String(csvText || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

function resolveCategoryId(rawCategory, type, customCategories = []) {
  const needle = String(rawCategory || "").trim().toLowerCase();
  const match = getAllCategories(customCategories).find(
    (c) =>
      c.type === type &&
      (c.id.toLowerCase() === needle || c.name.toLowerCase() === needle)
  );
  if (match) return match.id;
  return type === "income" ? "other_income" : "other_expense";
}

/**
 * Parse and validate transactions from an exported or custom CSV file.
 */
export function csvToTransactions(csvText, customCategories = []) {
  const rows = parseCSVRows(csvText);
  if (rows.length < 2) {
    throw new Error("CSV file has no transaction rows to restore.");
  }

  const headers = rows[0].map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => h.includes("date"));
  const typeIdx = headers.findIndex((h) => h.includes("type"));
  const scopeIdx = headers.findIndex((h) => h.includes("scope"));
  const catIdx = headers.findIndex((h) => h.includes("category"));
  const amountIdx = headers.findIndex((h) => h.includes("amount"));
  const noteIdx = headers.findIndex((h) => h.includes("note"));

  if (dateIdx === -1 || amountIdx === -1) {
    throw new Error('CSV must include "Date" and "Amount" columns.');
  }

  const transactions = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const rawType = typeIdx !== -1 ? String(cols[typeIdx] || "").toLowerCase() : "expense";
    const type = rawType === "income" ? "income" : "expense";
    const rawScope = scopeIdx !== -1 ? String(cols[scopeIdx] || "").toLowerCase() : "monthly";
    const scope = type === "expense" && rawScope === "yearly" ? "yearly" : "monthly";
    const rawAmount = String(cols[amountIdx] || "").replace(/[₹,\s]/g, "");
    const categoryId = resolveCategoryId(catIdx !== -1 ? cols[catIdx] : "", type, customCategories);
    const date = String(cols[dateIdx] || "").trim();
    const note = noteIdx !== -1 ? String(cols[noteIdx] || "") : "";

    try {
      const tx = createTransaction(
        { type, scope, amount: rawAmount, categoryId, date, note },
        `csv_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        customCategories
      );
      transactions.push(tx);
    } catch (err) {
      throw new Error(`Row ${i + 1}: ${err.message}`);
    }
  }

  return transactions;
}

/**
 * Merge imported transactions into existing ones while skipping exact duplicates.
 */
export function mergeTransactions(existing, incoming) {
  const signature = (tx) =>
    `${tx.date}|${tx.type}|${tx.scope || "monthly"}|${tx.categoryId}|${tx.amount}|${tx.note || ""}`;
  const seen = new Set(existing.map(signature));
  const merged = [...existing];
  let added = 0;

  for (const tx of incoming) {
    const sig = signature(tx);
    if (!seen.has(sig)) {
      seen.add(sig);
      merged.push(tx);
      added++;
    }
  }
  return { transactions: merged, added, skipped: incoming.length - added };
}

/**
 * Compute monthly income & monthly expense totals for the last N months ending at endMonthKey.
 */
export function computeMonthlyTrend(transactions, endMonthKey, monthsCount = 6) {
  const count = Math.max(1, Math.min(12, Number(monthsCount) || 6));
  const buckets = [];
  const bucketMap = new Map();

  for (let offset = -(count - 1); offset <= 0; offset++) {
    const mk = shiftMonthKey(endMonthKey, offset);
    const [yStr, mStr] = mk.split("-");
    const d = new Date(Number(yStr), Number(mStr) - 1, 1);
    const shortLabel = d.toLocaleDateString("en-IN", { month: "short" });
    const entry = { monthKey: mk, shortLabel, incomeTotal: 0, expenseTotal: 0 };
    buckets.push(entry);
    bucketMap.set(mk, entry);
  }

  for (const tx of transactions) {
    if (tx.type === "expense" && tx.scope === "yearly") continue;
    const mk = getMonthKey(tx.date);
    const bucket = bucketMap.get(mk);
    if (!bucket) continue;
    if (tx.type === "income") {
      bucket.incomeTotal += tx.amount;
    } else {
      bucket.expenseTotal += tx.amount;
    }
  }

  for (const entry of buckets) {
    entry.incomeTotal = Math.round(entry.incomeTotal * 100) / 100;
    entry.expenseTotal = Math.round(entry.expenseTotal * 100) / 100;
  }
  return buckets;
}

/**
 * Evaluate how recently the user backed up their device data.
 */
export function getBackupStatus(lastBackupAt, transactionCount, now = new Date()) {
  if (transactionCount <= 0) {
    return { label: "No entries to back up yet.", overdue: false, daysAgo: null };
  }
  if (!lastBackupAt || !Number.isFinite(Number(lastBackupAt))) {
    return {
      label: "Not backed up yet — export a JSON or CSV backup.",
      overdue: transactionCount >= 5,
      daysAgo: null
    };
  }
  const diffMs = Math.max(0, now.getTime() - Number(lastBackupAt));
  const daysAgo = Math.floor(diffMs / 86400000);
  if (daysAgo === 0) {
    return { label: "Last backed up today.", overdue: false, daysAgo: 0 };
  }
  if (daysAgo === 1) {
    return { label: "Last backed up yesterday.", overdue: false, daysAgo: 1 };
  }
  return {
    label: `Last backed up ${daysAgo} days ago${daysAgo >= 14 ? " — backup recommended" : ""}.`,
    overdue: daysAgo >= 14,
    daysAgo
  };
}

/**
 * Validate and normalize a recurring monthly bill/income template.
 */
export function createRecurringTemplate(input, existingId = null, customCategories = []) {
  const type = input?.type === "income" ? "income" : "expense";
  const amount = Math.round(Number(input?.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Please enter a valid recurring amount greater than ₹0.");
  }

  const category = getAllCategories(customCategories).find((c) => c.id === input?.categoryId);
  if (!category || category.type !== type) {
    throw new Error("Please select a valid category.");
  }

  const rawDay = Math.trunc(Number(input?.dayOfMonth) || 1);
  const dayOfMonth = Math.max(1, Math.min(31, rawDay));
  const note = typeof input?.note === "string" ? input.note.trim().slice(0, 80) : "";
  const id = existingId || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    type,
    amount,
    categoryId: category.id,
    dayOfMonth,
    note
  };
}

/**
 * Apply recurring templates to a target YYYY-MM month, skipping templates already logged that month.
 */
export function applyRecurringTemplatesForMonth(
  templates,
  existingTransactions,
  monthKey,
  customCategories = []
) {
  const [yStr, mStr] = String(monthKey).split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const daysInMonth = Number.isInteger(year) && Number.isInteger(month)
    ? new Date(year, month, 0).getDate()
    : 28;

  const monthlyExisting = filterTransactions(existingTransactions, {
    monthKey,
    scope: "monthly",
    customCategories
  });
  const sig = (item) => `${item.type}|${item.categoryId}|${item.amount}|${(item.note || "").trim().toLowerCase()}`;
  const seen = new Set(monthlyExisting.map(sig));

  const created = [];
  for (const tpl of templates) {
    if (seen.has(sig(tpl))) continue;
    const day = Math.min(tpl.dayOfMonth || 1, daysInMonth);
    const date = `${monthKey}-${String(day).padStart(2, "0")}`;
    const tx = createTransaction(
      {
        type: tpl.type,
        scope: "monthly",
        amount: tpl.amount,
        categoryId: tpl.categoryId,
        date,
        note: tpl.note || ""
      },
      null,
      customCategories
    );
    created.push(tx);
    seen.add(sig(tpl));
  }

  return {
    created,
    skipped: templates.length - created.length
  };
}

/**
 * Determine whether local or cloud state is newer, or merge both states cleanly.
 */
export function decideSyncAction(localState, remoteState) {
  const localHasData =
    (localState?.transactions?.length || 0) > 0 ||
    (localState?.customCategories?.length || 0) > 0 ||
    (localState?.recurringTemplates?.length || 0) > 0 ||
    (localState?.savingsGoals?.length || 0) > 0;

  if (!remoteState) {
    return localHasData ? "push" : "noop";
  }

  const remoteHasData =
    (remoteState.transactions?.length || 0) > 0 ||
    (remoteState.customCategories?.length || 0) > 0 ||
    (remoteState.recurringTemplates?.length || 0) > 0 ||
    (remoteState.savingsGoals?.length || 0) > 0;

  if (!localHasData && remoteHasData) return "pull";
  if (localHasData && !remoteHasData) return "push";

  const localTs = Number(localState?.updatedAt) || 0;
  const remoteTs = Number(remoteState?.updatedAt) || 0;
  if (remoteTs > localTs) return "pull";
  if (localTs > remoteTs) return "push";
  return "noop";
}

/**
 * Merge local and remote app states without losing unique transactions, categories, or templates.
 */
export function mergeCloudStates(localState, remoteState) {
  const baseCategories = [...(localState?.customCategories || [])];
  for (const cat of remoteState?.customCategories || []) {
    const exists = baseCategories.some(
      (c) => c.id === cat.id || (c.type === cat.type && c.name.toLowerCase() === cat.name.toLowerCase())
    );
    if (!exists) baseCategories.push(cat);
  }

  const txMerged = mergeTransactions(localState?.transactions || [], remoteState?.transactions || []);

  const templates = [...(localState?.recurringTemplates || [])];
  const tplSig = (t) => `${t.type}|${t.categoryId}|${t.amount}|${t.dayOfMonth}|${(t.note || "").toLowerCase()}`;
  const seenTpl = new Set(templates.map(tplSig));
  for (const tpl of remoteState?.recurringTemplates || []) {
    const s = tplSig(tpl);
    if (!seenTpl.has(s)) {
      seenTpl.add(s);
      templates.push(tpl);
    }
  }

  const localTs = Number(localState?.updatedAt) || 0;
  const remoteTs = Number(remoteState?.updatedAt) || 0;
  const newerBudgets = remoteTs > localTs ? remoteState?.budgets : localState?.budgets;
  const olderBudgets = remoteTs > localTs ? localState?.budgets : remoteState?.budgets;
  const mergedCategoriesBudget = {
    ...(olderBudgets?.categories || {}),
    ...(newerBudgets?.categories || {})
  };

  const goals = [...(localState?.savingsGoals || [])];
  const goalMap = new Map(goals.map((g) => [g.id, g]));
  for (const rg of remoteState?.savingsGoals || []) {
    const existing = goalMap.get(rg.id);
    if (!existing) {
      const nameDup = goals.some((g) => g.name.toLowerCase() === rg.name.toLowerCase());
      if (!nameDup) {
        goals.push(rg);
        goalMap.set(rg.id, rg);
      }
    } else if (remoteTs > localTs) {
      const idx = goals.findIndex((g) => g.id === rg.id);
      if (idx !== -1) goals[idx] = rg;
    }
  }

  return {
    customCategories: baseCategories,
    recurringTemplates: templates,
    savingsGoals: goals,
    transactions: txMerged.transactions,
    budgets: {
      overall: Number(newerBudgets?.overall || olderBudgets?.overall || 0),
      yearly: Number(newerBudgets?.yearly || olderBudgets?.yearly || 0),
      categories: mergedCategoriesBudget
    },
    updatedAt: Math.max(localTs, remoteTs, Date.now())
  };
}

const DONUT_COLORS = ["#0f766e", "#059669", "#f59e0b", "#3b82f6", "#8b5cf6", "#64748b"];

/**
 * Compute donut chart slices from monthly expense category breakdown.
 */
export function computeCategoryDonutData(categoryBreakdown = [], maxSlices = 5) {
  const positive = categoryBreakdown.filter((item) => Number(item?.spent) > 0);
  const totalSpent = Math.round(positive.reduce((sum, item) => sum + item.spent, 0) * 100) / 100;
  if (totalSpent <= 0) return [];

  const limit = Math.max(1, Number(maxSlices) || 5);
  const slices = [];

  if (positive.length <= limit + 1) {
    for (let i = 0; i < positive.length; i++) {
      const item = positive[i];
      slices.push({
        id: item.category.id,
        name: item.category.name,
        emoji: item.category.emoji,
        spent: item.spent,
        percent: Math.round((item.spent / totalSpent) * 100),
        color: DONUT_COLORS[i % DONUT_COLORS.length]
      });
    }
    return slices;
  }

  for (let i = 0; i < limit; i++) {
    const item = positive[i];
    slices.push({
      id: item.category.id,
      name: item.category.name,
      emoji: item.category.emoji,
      spent: item.spent,
      percent: Math.round((item.spent / totalSpent) * 100),
      color: DONUT_COLORS[i % DONUT_COLORS.length]
    });
  }

  const otherSpent =
    Math.round(positive.slice(limit).reduce((sum, item) => sum + item.spent, 0) * 100) / 100;
  slices.push({
    id: "other_slice",
    name: "Others",
    emoji: "📦",
    spent: otherSpent,
    percent: Math.round((otherSpent / totalSpent) * 100),
    color: DONUT_COLORS[limit % DONUT_COLORS.length]
  });

  return slices;
}

/**
 * Validate and normalize a savings goal object.
 */
export function createSavingsGoal(input, existingId = null) {
  const name = typeof input?.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > 36) {
    throw new Error("Goal name must be between 1 and 36 characters.");
  }

  const targetAmount = Math.round(Number(input?.targetAmount) * 100) / 100;
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    throw new Error("Please enter a target amount greater than ₹0.");
  }

  const rawSaved = input?.savedAmount === "" || input?.savedAmount == null ? 0 : Number(input.savedAmount);
  const savedAmount = Math.round(rawSaved * 100) / 100;
  if (!Number.isFinite(savedAmount) || savedAmount < 0) {
    throw new Error("Saved amount cannot be negative.");
  }

  const rawDate = typeof input?.targetDate === "string" ? input.targetDate.trim() : "";
  if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    throw new Error("Please choose a valid target date.");
  }

  const rawEmoji = typeof input?.emoji === "string" ? input.emoji.trim() : "";
  const emoji = rawEmoji ? Array.from(rawEmoji).slice(0, 2).join("") : "🎯";
  const id = existingId || `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    name,
    emoji,
    targetAmount,
    savedAmount,
    targetDate: rawDate
  };
}

/**
 * Compute completion percentage and remaining amount for a savings goal.
 */
export function evaluateSavingsGoal(goal) {
  const target = Number(goal?.targetAmount) || 0;
  const saved = Number(goal?.savedAmount) || 0;
  if (target <= 0) return { percent: 0, remaining: 0, completed: false };
  const percent = Math.min(100, Math.round((saved / target) * 100));
  const remaining = Math.max(0, Math.round((target - saved) * 100) / 100);
  return {
    percent,
    remaining,
    completed: saved >= target
  };
}

/**
 * Add or subtract a contribution amount to a savings goal.
 */
export function updateSavingsGoalContribution(goal, deltaAmount) {
  const delta = Math.round(Number(deltaAmount) * 100) / 100;
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error("Please enter a valid contribution amount.");
  }
  const nextSaved = Math.max(0, Math.round(((Number(goal?.savedAmount) || 0) + delta) * 100) / 100);
  return {
    ...goal,
    savedAmount: nextSaved
  };
}
