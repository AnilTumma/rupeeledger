import test from "node:test";
import assert from "node:assert/strict";
import {
  applyRecurringTemplatesForMonth,
  buildSampleData,
  CATEGORIES,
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
  evaluateBudgetProgress,
  evaluateSavingsGoal,
  filterTransactions,
  formatINR,
  getAllCategories,
  getBackupStatus,
  getMonthKey,
  hashPin,
  isValidPin,
  mergeCloudStates,
  mergeTransactions,
  shiftMonthKey,
  transactionsToCSV,
  updateSavingsGoalContribution,
  validateImportData,
  verifyPin
} from "../budgetCore.js";
import { connectCloudAccount, pullCloudState, pushCloudState } from "../cloudSync.js";

test("formatINR formats Indian rupee amounts accurately", () => {
  assert.equal(formatINR(0), "₹0");
  assert.equal(formatINR(-0), "₹0");
  assert.equal(formatINR(125000), "₹1,25,000");
  assert.equal(formatINR(1234.5), "₹1,234.5");
  assert.equal(formatINR("not-a-number"), "₹0");
});

test("month key helpers extract and shift months", () => {
  assert.equal(getMonthKey("2026-12-05"), "2026-12");
  assert.equal(shiftMonthKey("2026-12", 1), "2027-01");
  assert.equal(shiftMonthKey("2026-01", -1), "2025-12");
});

test("createTransaction validates amounts, categories, and dates", () => {
  const tx = createTransaction({
    type: "expense",
    amount: "450.5",
    categoryId: "food",
    date: "2026-12-05",
    note: "  Coffee  "
  });
  assert.equal(tx.amount, 450.5);
  assert.equal(tx.note, "Coffee");
  assert.equal(tx.categoryId, "food");

  assert.throws(() => createTransaction({ type: "expense", amount: 0, categoryId: "food", date: "2026-12-05" }));
  assert.throws(() => createTransaction({ type: "expense", amount: 100, categoryId: "salary", date: "2026-12-05" }));
  assert.throws(() => createTransaction({ type: "income", amount: 100, categoryId: "salary", date: "12/05/2026" }));
});

test("evaluateBudgetProgress classifies ok, warning, and over states", () => {
  assert.equal(evaluateBudgetProgress(500, 0).status, "none");
  assert.equal(evaluateBudgetProgress(500, 1000).status, "ok");
  assert.equal(evaluateBudgetProgress(800, 1000).status, "warning");
  assert.equal(evaluateBudgetProgress(1200, 1000).status, "over");
  assert.equal(evaluateBudgetProgress(1200, 1000).remaining, -200);
});

test("computeMonthlySummary aggregates totals and category breakdown for the selected month", () => {
  const txs = [
    createTransaction({ type: "income", amount: 50000, categoryId: "salary", date: "2026-12-01" }, "1"),
    createTransaction({ type: "expense", amount: 15000, categoryId: "rent", date: "2026-12-02" }, "2"),
    createTransaction({ type: "expense", amount: 5000, categoryId: "food", date: "2026-12-03" }, "3"),
    createTransaction({ type: "expense", amount: 9000, categoryId: "food", date: "2026-11-28" }, "4")
  ];

  const summary = computeMonthlySummary(
    txs,
    { overall: 25000, categories: { rent: 16000, food: 4000 } },
    "2026-12"
  );

  assert.equal(summary.incomeTotal, 50000);
  assert.equal(summary.expenseTotal, 20000);
  assert.equal(summary.netBalance, 30000);
  assert.equal(summary.savingsRate, 60);
  assert.equal(summary.overallBudget.status, "warning");

  const rentRow = summary.categoryBreakdown.find((c) => c.category.id === "rent");
  const foodRow = summary.categoryBreakdown.find((c) => c.category.id === "food");
  assert.equal(rentRow.spent, 15000);
  assert.equal(rentRow.status, "warning");
  assert.equal(foodRow.spent, 5000);
  assert.equal(foodRow.status, "over");
});

test("filterTransactions filters by type, category, and search query", () => {
  const { transactions } = buildSampleData("2026-12");
  const foodOnly = filterTransactions(transactions, { monthKey: "2026-12", query: "friends" });
  assert.equal(foodOnly.length, 1);
  assert.equal(foodOnly[0].categoryId, "food");

  const incomeOnly = filterTransactions(transactions, { monthKey: "2026-12", type: "income" });
  assert.equal(incomeOnly.length, 2);
});

test("transactionsToCSV escapes commas and quotes properly", () => {
  const csv = transactionsToCSV([
    createTransaction({ type: "expense", amount: 250, categoryId: "food", date: "2026-12-05", note: 'Tea, "chai"' }, "1")
  ]);
  assert.match(csv, /^Date,Type,Scope,Category,Amount \(INR\),Note\n/);
  assert.match(csv, /"Tea, ""chai"""/);
});

test("validateImportData sanitizes valid backups and rejects broken payloads", () => {
  const sample = buildSampleData("2026-12");
  const restored = validateImportData(sample);
  assert.equal(restored.transactions.length, sample.transactions.length);
  assert.equal(restored.budgets.overall, 40000);

  assert.throws(() => validateImportData(null));
  assert.throws(() => validateImportData({ transactions: "invalid" }));
});

test("PIN validation, salted hashing, and verification work reliably", () => {
  assert.equal(isValidPin("1234"), true);
  assert.equal(isValidPin("123"), false);
  assert.equal(isValidPin("12ab"), false);

  const record = { salt: "salt_abc", hash: hashPin("2580", "salt_abc") };
  assert.equal(verifyPin("2580", record), true);
  assert.equal(verifyPin("0000", record), false);
  assert.equal(verifyPin("2580", { salt: "other_salt", hash: record.hash }), false);
  assert.throws(() => hashPin("12", "salt_abc"));
});

test("csvToTransactions round-trips exported CSV and parses custom formatted amounts", () => {
  const original = [
    createTransaction({ type: "income", amount: 65000, categoryId: "salary", date: "2026-12-01", note: "Monthly salary" }, "1"),
    createTransaction({ type: "expense", amount: 250.5, categoryId: "food", date: "2026-12-05", note: 'Tea, "chai"' }, "2")
  ];
  const csv = transactionsToCSV(original);
  const restored = csvToTransactions(csv);
  assert.equal(restored.length, 2);
  assert.equal(restored[0].type, "income");
  assert.equal(restored[0].categoryId, "salary");
  assert.equal(restored[0].amount, 65000);
  assert.equal(restored[1].note, 'Tea, "chai"');
  assert.equal(restored[1].amount, 250.5);

  const customCsv = '\uFEFFDate,Type,Category,Amount (INR),Note\r\n2026-12-06,expense,UnknownCat,"₹1,250",Metro';
  const parsedCustom = csvToTransactions(customCsv);
  assert.equal(parsedCustom[0].categoryId, "other_expense");
  assert.equal(parsedCustom[0].amount, 1250);

  assert.throws(() => csvToTransactions("Date,Amount\n"));
  assert.throws(() => csvToTransactions("Date,Type\n2026-12-01,expense"));
});

test("mergeTransactions skips exact duplicates and appends new entries", () => {
  const existing = [
    createTransaction({ type: "expense", amount: 500, categoryId: "food", date: "2026-12-05", note: "Lunch" }, "1")
  ];
  const incoming = [
    createTransaction({ type: "expense", amount: 500, categoryId: "food", date: "2026-12-05", note: "Lunch" }, "csv_1"),
    createTransaction({ type: "income", amount: 5000, categoryId: "freelance", date: "2026-12-06", note: "Design" }, "csv_2")
  ];
  const result = mergeTransactions(existing, incoming);
  assert.equal(result.transactions.length, 2);
  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
});

test("custom categories work across transactions, budgets, CSV, and JSON backups", () => {
  const customCat = createCustomCategory(
    { type: "expense", name: "  Coffee   Club ", emoji: "☕" },
    CATEGORIES
  );
  assert.equal(customCat.name, "Coffee Club");
  assert.equal(customCat.emoji, "☕");
  assert.equal(customCat.custom, true);

  assert.throws(() =>
    createCustomCategory({ type: "expense", name: "Food & Dining" }, CATEGORIES)
  );
  assert.throws(() => createCustomCategory({ type: "expense", name: "   " }, CATEGORIES));

  const customCategories = [customCat];
  const tx = createTransaction(
    { type: "expense", amount: 180, categoryId: customCat.id, date: "2026-12-05", note: "Latte" },
    "tx_custom_1",
    customCategories
  );
  const summary = computeMonthlySummary(
    [tx],
    { overall: 1000, categories: { [customCat.id]: 500 } },
    "2026-12",
    customCategories
  );
  const row = summary.categoryBreakdown.find((c) => c.category.id === customCat.id);
  assert.equal(row.spent, 180);
  assert.equal(row.limit, 500);

  const csv = transactionsToCSV([tx], customCategories);
  assert.match(csv, /Coffee Club/);
  const parsedCsv = csvToTransactions(csv, customCategories);
  assert.equal(parsedCsv[0].categoryId, customCat.id);

  const backup = validateImportData({
    customCategories,
    transactions: [tx],
    budgets: { overall: 1000, categories: { [customCat.id]: 500 } }
  });
  assert.equal(backup.customCategories.length, 1);
  assert.equal(backup.budgets.categories[customCat.id], 500);
  assert.equal(getAllCategories(backup.customCategories).some((c) => c.id === customCat.id), true);
});

test("yearly expenses are excluded from monthly totals and tracked in yearly summary", () => {
  const txs = [
    createTransaction({ type: "income", amount: 60000, categoryId: "salary", date: "2026-12-01" }, "y1"),
    createTransaction({ type: "expense", scope: "monthly", amount: 5000, categoryId: "food", date: "2026-12-05" }, "y2"),
    createTransaction({ type: "expense", scope: "yearly", amount: 18000, categoryId: "health", date: "2026-12-05", note: "Annual insurance" }, "y3"),
    createTransaction({ type: "expense", scope: "yearly", amount: 12000, categoryId: "transport", date: "2026-03-10", note: "Car service" }, "y4"),
    createTransaction({ type: "expense", scope: "yearly", amount: 9000, categoryId: "other_expense", date: "2025-11-01" }, "y5")
  ];

  const budgets = { overall: 20000, yearly: 35000, categories: { health: 2000 } };
  const monthly = computeMonthlySummary(txs, budgets, "2026-12");
  assert.equal(monthly.expenseTotal, 5000);
  assert.equal(monthly.netBalance, 55000);
  const monthlyHealth = monthly.categoryBreakdown.find((c) => c.category.id === "health");
  assert.equal(monthlyHealth.spent, 0);

  const yearly = computeYearlySummary(txs, budgets, "2026");
  assert.equal(yearly.yearlyExpenseTotal, 30000);
  assert.equal(yearly.transactions.length, 2);
  assert.equal(yearly.yearlyBudget.status, "warning");
  assert.equal(yearly.yearlyBudget.remaining, 5000);

  const csv = transactionsToCSV(txs);
  const restored = csvToTransactions(csv);
  const restoredYearly = restored.filter((t) => t.scope === "yearly");
  assert.equal(restoredYearly.length, 3);

  const backup = validateImportData({ transactions: txs, budgets });
  assert.equal(backup.budgets.yearly, 35000);
});

test("computeMonthlyTrend builds 6 monthly buckets and excludes yearly expenses", () => {
  const txs = [
    createTransaction({ type: "income", amount: 50000, categoryId: "salary", date: "2026-10-01" }, "t1"),
    createTransaction({ type: "expense", scope: "monthly", amount: 12000, categoryId: "rent", date: "2026-10-02" }, "t2"),
    createTransaction({ type: "expense", scope: "yearly", amount: 30000, categoryId: "health", date: "2026-12-03" }, "t3"),
    createTransaction({ type: "expense", scope: "monthly", amount: 4000, categoryId: "food", date: "2026-12-04" }, "t4")
  ];

  const trend = computeMonthlyTrend(txs, "2026-12", 6);
  assert.equal(trend.length, 6);
  assert.equal(trend[0].monthKey, "2026-07");
  assert.equal(trend[5].monthKey, "2026-12");
  const oct = trend.find((b) => b.monthKey === "2026-10");
  const dec = trend.find((b) => b.monthKey === "2026-12");
  assert.equal(oct.incomeTotal, 50000);
  assert.equal(oct.expenseTotal, 12000);
  assert.equal(dec.expenseTotal, 4000);
});

test("getBackupStatus reports empty, never backed up, recent, and overdue states", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  assert.equal(getBackupStatus(null, 0, now).overdue, false);
  assert.equal(getBackupStatus(null, 6, now).overdue, true);
  assert.equal(getBackupStatus(now.getTime(), 6, now).overdue, false);
  assert.match(getBackupStatus(now.getTime(), 6, now).label, /today/);
  const fifteenDaysAgo = now.getTime() - 15 * 86400000;
  assert.equal(getBackupStatus(fifteenDaysAgo, 6, now).overdue, true);
});

test("recurring templates apply idempotently and clamp days for short months", () => {
  const rentTpl = createRecurringTemplate(
    { type: "expense", amount: 15000, categoryId: "rent", dayOfMonth: 31, note: "House Rent" },
    "rec_1"
  );
  const salaryTpl = createRecurringTemplate(
    { type: "income", amount: 65000, categoryId: "salary", dayOfMonth: 1, note: "Salary" },
    "rec_2"
  );

  const firstRun = applyRecurringTemplatesForMonth([rentTpl, salaryTpl], [], "2026-02");
  assert.equal(firstRun.created.length, 2);
  assert.equal(firstRun.created[0].date, "2026-02-28");
  assert.equal(firstRun.created[1].date, "2026-02-01");

  const secondRun = applyRecurringTemplatesForMonth([rentTpl, salaryTpl], firstRun.created, "2026-02");
  assert.equal(secondRun.created.length, 0);
  assert.equal(secondRun.skipped, 2);

  const backup = validateImportData({
    recurringTemplates: [rentTpl, salaryTpl],
    transactions: firstRun.created,
    budgets: { overall: 20000 }
  });
  assert.equal(backup.recurringTemplates.length, 2);
});

test("decideSyncAction and mergeCloudStates handle multi-device sync cleanly", () => {
  const emptyLocal = { transactions: [], customCategories: [], recurringTemplates: [], updatedAt: 0 };
  const populated = {
    transactions: [createTransaction({ type: "expense", amount: 300, categoryId: "food", date: "2026-12-05" }, "s1")],
    customCategories: [],
    recurringTemplates: [],
    budgets: { overall: 10000, yearly: 0, categories: {} },
    updatedAt: 200
  };

  assert.equal(decideSyncAction(emptyLocal, populated), "pull");
  assert.equal(decideSyncAction(populated, null), "push");
  assert.equal(decideSyncAction({ ...populated, updatedAt: 100 }, { ...populated, updatedAt: 200 }), "pull");
  assert.equal(decideSyncAction({ ...populated, updatedAt: 300 }, { ...populated, updatedAt: 200 }), "push");
  assert.equal(decideSyncAction(populated, populated), "noop");

  const phoneA = {
    customCategories: [createCustomCategory({ type: "expense", name: "Tea", emoji: "🍵" }, CATEGORIES)],
    recurringTemplates: [createRecurringTemplate({ type: "expense", amount: 1000, categoryId: "rent", dayOfMonth: 1 }, "r1")],
    transactions: [createTransaction({ type: "expense", amount: 150, categoryId: "food", date: "2026-12-05", note: "Idli" }, "a1")],
    budgets: { overall: 10000, yearly: 0, categories: { food: 3000 } },
    updatedAt: 100
  };
  const phoneB = {
    customCategories: [createCustomCategory({ type: "income", name: "Bonus", emoji: "🎉" }, CATEGORIES)],
    recurringTemplates: [createRecurringTemplate({ type: "income", amount: 50000, categoryId: "salary", dayOfMonth: 1 }, "r2")],
    transactions: [
      createTransaction({ type: "expense", amount: 150, categoryId: "food", date: "2026-12-05", note: "Idli" }, "b1"),
      createTransaction({ type: "expense", amount: 500, categoryId: "transport", date: "2026-12-05", note: "Metro" }, "b2")
    ],
    budgets: { overall: 12000, yearly: 20000, categories: { transport: 2000 } },
    updatedAt: 250
  };

  const merged = mergeCloudStates(phoneA, phoneB);
  assert.equal(merged.customCategories.length, 2);
  assert.equal(merged.recurringTemplates.length, 2);
  assert.equal(merged.transactions.length, 2);
  assert.equal(merged.budgets.overall, 12000);
  assert.equal(merged.budgets.categories.food, 3000);
  assert.equal(merged.budgets.categories.transport, 2000);
});

test("cloudSync GitHub Gist adapter connects, pushes, and pulls via mocked fetch", async () => {
  const originalFetch = globalThis.fetch;
  let storedContent = null;

  globalThis.fetch = async (url, opts = {}) => {
    const method = opts.method || "GET";
    if (url === "https://api.github.com/user") {
      return new Response(JSON.stringify({ login: "AnilTumma" }), { status: 200 });
    }
    if (url.startsWith("https://api.github.com/gists?") && method === "GET") {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url === "https://api.github.com/gists" && method === "POST") {
      const parsed = JSON.parse(opts.body);
      storedContent = parsed.files["rupeeledger-sync.json"].content;
      return new Response(JSON.stringify({ id: "gist_123" }), { status: 201 });
    }
    if (url === "https://api.github.com/gists/gist_123" && method === "GET") {
      return new Response(
        JSON.stringify({ id: "gist_123", files: { "rupeeledger-sync.json": { content: storedContent } } }),
        { status: 200 }
      );
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const account = await connectCloudAccount("github-gist", { token: "ghp_test_token" });
    assert.equal(account.label, "GitHub (@AnilTumma)");
    assert.equal(account.credentials.gistId, "");

    const payload = {
      customCategories: [],
      recurringTemplates: [],
      transactions: [createTransaction({ type: "expense", amount: 220, categoryId: "food", date: "2026-12-05" }, "g1")],
      budgets: { overall: 5000, yearly: 0, categories: {} },
      updatedAt: 999
    };
    const updatedAcc = await pushCloudState(account, payload);
    assert.equal(updatedAcc.credentials.gistId, "gist_123");

    const pulled = await pullCloudState(updatedAcc);
    assert.equal(pulled.state.transactions.length, 1);
    assert.equal(pulled.state.transactions[0].amount, 220);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cloudSync Google Drive adapter pushes and pulls via visible RupeeLedger folder", async () => {
  const originalFetch = globalThis.fetch;
  let storedJson = null;
  let folderCreated = false;

  globalThis.fetch = async (url, opts = {}) => {
    const method = opts.method || "GET";
    if (url.startsWith("https://www.googleapis.com/drive/v3/files?q=") && method === "GET") {
      if (url.includes("application%2Fvnd.google-apps.folder")) {
        return new Response(
          JSON.stringify({ files: folderCreated ? [{ id: "folder_1", name: "RupeeLedger" }] : [] }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    }
    if (url === "https://www.googleapis.com/drive/v3/files?fields=id" && method === "POST") {
      folderCreated = true;
      return new Response(JSON.stringify({ id: "folder_1" }), { status: 200 });
    }
    if (url.startsWith("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart") && method === "POST") {
      const marker = "Content-Type: application/json\r\n\r\n";
      const start = opts.body.indexOf(marker) + marker.length;
      const end = opts.body.lastIndexOf("\r\n--");
      storedJson = opts.body.slice(start, end);
      return new Response(JSON.stringify({ id: "drive_file_1" }), { status: 200 });
    }
    if (url === "https://www.googleapis.com/drive/v3/files/drive_file_1?alt=media" && method === "GET") {
      return new Response(storedJson, { status: 200 });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const account = {
      id: "cloud_gd_1",
      provider: "google-drive",
      label: "Google (user@gmail.com)",
      credentials: {
        clientId: "test-client-id",
        email: "user@gmail.com",
        storageMode: "drive-folder",
        folderId: "",
        fileId: "",
        accessToken: "ya29.test",
        expiresAt: Date.now() + 3600000
      }
    };

    const initialPull = await pullCloudState(account);
    assert.equal(initialPull.state, null);

    const payload = {
      customCategories: [],
      recurringTemplates: [],
      transactions: [createTransaction({ type: "income", amount: 55000, categoryId: "salary", date: "2026-12-01" }, "gd1")],
      budgets: { overall: 20000, yearly: 0, categories: {} },
      updatedAt: 12345
    };
    const updatedAcc = await pushCloudState(account, payload);
    assert.equal(updatedAcc.credentials.folderId, "folder_1");
    assert.equal(updatedAcc.credentials.fileId, "drive_file_1");

    const pulled = await pullCloudState(updatedAcc);
    assert.equal(pulled.state.transactions.length, 1);
    assert.equal(pulled.state.transactions[0].amount, 55000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("computeCategoryDonutData slices top categories and groups remainder into Others", () => {
  const breakdown = [
    { category: { id: "c1", name: "Rent", emoji: "🏠" }, spent: 15000 },
    { category: { id: "c2", name: "Food", emoji: "🍽️" }, spent: 5000 },
    { category: { id: "c3", name: "Groceries", emoji: "🛒" }, spent: 4000 },
    { category: { id: "c4", name: "Transport", emoji: "🚇" }, spent: 2000 },
    { category: { id: "c5", name: "Shopping", emoji: "🛍️" }, spent: 1500 },
    { category: { id: "c6", name: "Health", emoji: "🩺" }, spent: 1000 },
    { category: { id: "c7", name: "Entertainment", emoji: "🎬" }, spent: 500 },
    { category: { id: "c8", name: "Empty", emoji: "📦" }, spent: 0 }
  ];

  const slices = computeCategoryDonutData(breakdown, 5);
  assert.equal(slices.length, 6);
  assert.equal(slices[0].name, "Rent");
  assert.equal(slices[5].name, "Others");
  assert.equal(slices[5].spent, 1500);
  assert.deepEqual(computeCategoryDonutData([]), []);
});

test("savings goals validate, track progress, accept contributions, and sync cleanly", () => {
  const goal = createSavingsGoal({
    name: "  Emergency Fund  ",
    emoji: "🛟",
    targetAmount: 100000,
    savedAmount: 25000,
    targetDate: "2027-06-01"
  }, "goal_1");

  assert.equal(goal.name, "Emergency Fund");
  assert.equal(evaluateSavingsGoal(goal).percent, 25);
  assert.equal(evaluateSavingsGoal(goal).remaining, 75000);
  assert.equal(evaluateSavingsGoal(goal).completed, false);

  const updated = updateSavingsGoalContribution(goal, 75000);
  assert.equal(updated.savedAmount, 100000);
  assert.equal(evaluateSavingsGoal(updated).completed, true);

  assert.throws(() => createSavingsGoal({ name: "", targetAmount: 1000 }));
  assert.throws(() => createSavingsGoal({ name: "Trip", targetAmount: 0 }));

  const backup = validateImportData({
    savingsGoals: [updated],
    transactions: [],
    budgets: { overall: 10000 }
  });
  assert.equal(backup.savingsGoals.length, 1);
  assert.equal(backup.savingsGoals[0].name, "Emergency Fund");

  const merged = mergeCloudStates(
    { savingsGoals: [goal], transactions: [], updatedAt: 10 },
    { savingsGoals: [createSavingsGoal({ name: "Laptop", targetAmount: 80000 }, "goal_2")], transactions: [], updatedAt: 20 }
  );
  assert.equal(merged.savingsGoals.length, 2);
});
