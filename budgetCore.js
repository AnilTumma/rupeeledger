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

export function getCategoryById(id) {
  return CATEGORY_MAP.get(id) || CATEGORY_MAP.get("other_expense");
}

export function getCategoriesByType(type) {
  return CATEGORIES.filter((c) => c.type === type);
}

/**
 * Validate and build a normalized transaction object.
 */
export function createTransaction(input, existingId = null) {
  const type = input?.type === "income" ? "income" : "expense";
  const amount = Math.round(Number(input?.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Please enter a valid amount greater than ₹0.");
  }

  const category = CATEGORY_MAP.get(input?.categoryId);
  if (!category || category.type !== type) {
    throw new Error("Please select a valid category.");
  }

  const date = typeof input?.date === "string" ? input.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Please choose a valid date.");
  }

  const note = typeof input?.note === "string" ? input.note.trim().slice(0, 80) : "";
  const id = existingId || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    type,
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
export function filterTransactions(transactions, { monthKey, type = "all", categoryId = "all", query = "" } = {}) {
  const q = String(query || "").trim().toLowerCase();

  return [...transactions]
    .filter((tx) => {
      if (monthKey && getMonthKey(tx.date) !== monthKey) return false;
      if (type !== "all" && tx.type !== type) return false;
      if (categoryId !== "all" && tx.categoryId !== categoryId) return false;
      if (q) {
        const cat = getCategoryById(tx.categoryId);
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
 */
export function computeMonthlySummary(transactions, budgets = { overall: 0, categories: {} }, monthKey) {
  const monthlyTxs = filterTransactions(transactions, { monthKey });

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

  const expenseCategories = getCategoriesByType("expense");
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
 * Convert transactions into a safe RFC-4180 CSV string.
 */
export function transactionsToCSV(transactions) {
  const escape = (val) => {
    const str = String(val ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [["Date", "Type", "Category", "Amount (INR)", "Note"]];
  for (const tx of transactions) {
    const cat = getCategoryById(tx.categoryId);
    rows.push([tx.date, tx.type, cat.name, tx.amount, tx.note || ""]);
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

  const transactions = payload.transactions.map((item) => createTransaction(item, item?.id || null));
  const rawBudgets = payload.budgets && typeof payload.budgets === "object" ? payload.budgets : {};
  const overall = Math.max(0, Number(rawBudgets.overall) || 0);
  const categories = {};

  if (rawBudgets.categories && typeof rawBudgets.categories === "object") {
    for (const cat of getCategoriesByType("expense")) {
      const val = Number(rawBudgets.categories[cat.id]);
      if (Number.isFinite(val) && val > 0) {
        categories[cat.id] = Math.round(val);
      }
    }
  }

  return {
    transactions,
    budgets: { overall: Math.round(overall), categories }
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
