import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSampleData,
  computeMonthlySummary,
  createTransaction,
  evaluateBudgetProgress,
  filterTransactions,
  formatINR,
  getMonthKey,
  shiftMonthKey,
  transactionsToCSV,
  validateImportData
} from "../budgetCore.js";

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
  assert.match(csv, /^Date,Type,Category,Amount \(INR\),Note\n/);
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
