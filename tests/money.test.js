import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../assets/js/money.js";

const cats = [
  { id: "inc", name: "Paycheck", type: "income", parentId: null },
  { id: "food", name: "Food", type: "expense", parentId: null },
  { id: "groc", name: "Groceries", type: "expense", parentId: "food" },
  { id: "rest", name: "Restaurants", type: "expense", parentId: "food" },
  { id: "home", name: "Household", type: "expense", parentId: null }
];
let n = 0;
const newId = () => "id" + ++n;
const tx = (date, amount, categoryId, extra = {}) => ({ id: "t" + ++n, date, accountId: "chk", amount, categoryId, tags: [], ...extra });

test("parseAmount handles bank-style numbers", () => {
  assert.equal(M.parseAmount("$1,234.50"), 123450);
  assert.equal(M.parseAmount("(45.00)"), -4500);
  assert.equal(M.parseAmount("45.00-"), -4500);
  assert.equal(M.parseAmount("-12.3"), -1230);
  assert.equal(M.parseAmount("1.234,56"), 123456);
  assert.equal(M.parseAmount(""), null);
  assert.equal(M.parseAmount("abc"), null);
});

test("formatMoney", () => {
  assert.equal(M.formatMoney(-123456), "-$1,234.56");
  assert.equal(M.formatMoney(5), "$0.05");
  assert.equal(M.formatMoney(250, "$", { sign: true }), "+$2.50");
});

test("splitEven never loses a cent", () => {
  assert.deepEqual(M.splitEven(1000, 3), [334, 333, 333]);
  assert.deepEqual(M.splitEven(-1001, 3), [-334, -334, -333]);
  for (const total of [1, 99, 100, 12345, -7777]) for (const k of [1, 2, 3, 7]) {
    assert.equal(M.splitEven(total, k).reduce((a, b) => a + b, 0), total);
  }
});

test("split transactions count each line in its own category", () => {
  const t = tx("2026-03-05", -10000, null, { splits: [{ categoryId: "groc", amount: -7000 }, { categoryId: "home", amount: -3000 }] });
  assert.equal(M.splitRemainder(t.amount, t.splits), 0);
  assert.equal(M.splitRemainder(-10000, [{ amount: -6000 }]), -4000);
  const r = M.monthTotals([t], cats, "2026-03");
  assert.equal(r.spendTop.get("food"), 7000);
  assert.equal(r.spendTop.get("home"), 3000);
  assert.equal(r.spending, 10000);
});

test("transfers are not income or spending, refunds reduce spending", () => {
  const txns = [
    tx("2026-03-01", 300000, "inc"),
    tx("2026-03-02", -5000, "groc"),
    tx("2026-03-03", 1500, "groc"), // refund
    tx("2026-03-04", -50000, null, { transferId: "x1" }),
    tx("2026-03-04", 50000, null, { transferId: "x1", accountId: "sav" })
  ];
  const r = M.monthTotals(txns, cats, "2026-03");
  assert.equal(r.income, 300000);
  assert.equal(r.spending, 3500);
});

test("account balances and net worth (credit cards count as debt)", () => {
  const accounts = [
    { id: "chk", type: "checking", openingBalance: 100000 },
    { id: "cc", type: "credit", openingBalance: -20000 }
  ];
  const txns = [tx("2026-01-05", -3000, "groc"), tx("2026-02-05", -4000, "groc", { accountId: "cc" })];
  assert.equal(M.accountBalance(accounts[0], txns), 97000);
  assert.deepEqual(M.netWorth(accounts, txns), { assets: 97000, liabilities: 24000, net: 73000 });
  assert.equal(M.netWorth(accounts, txns, "2026-01-31").net, 100000 - 3000 - 20000);
  const series = M.netWorthSeries(accounts, txns, 3, "2026-03-10");
  assert.equal(series.length, 3);
  assert.equal(series[2].net, 73000);
});

test("budget status: left to spend and warning levels", () => {
  const budgets = { food: { amount: 50000 } };
  const mk = (amt) => M.budgetStatus({ budgets, txns: [tx("2026-03-02", -amt, "groc")], categories: cats, catId: "food", key: "2026-03" });
  assert.equal(mk(10000).level, "ok");
  assert.equal(mk(10000).left, 40000);
  assert.equal(mk(40000).level, "warn"); // exactly 80%
  assert.equal(mk(50000).level, "warn"); // used it all, not over
  assert.equal(mk(50001).level, "danger");
  assert.equal(mk(60000).left, -10000);
});

test("budget override for one month beats the default", () => {
  const budgets = { food: { amount: 50000, months: { "2026-04": 70000 } } };
  assert.equal(M.budgetFor(budgets, "food", "2026-03"), 50000);
  assert.equal(M.budgetFor(budgets, "food", "2026-04"), 70000);
  assert.equal(M.budgetFor(budgets, "home", "2026-04"), 0);
});

test("rollover: surplus carries forward, deficit only in 'all' mode", () => {
  const txns = [tx("2026-01-10", -30000, "groc"), tx("2026-02-10", -80000, "groc"), tx("2026-03-10", -10000, "groc")];
  const run = (mode) => M.budgetStatus({ budgets: { food: { amount: 50000, rollover: mode } }, txns, categories: cats, catId: "food", key: "2026-03", startKey: "2026-01" });
  // Jan: 500 - 300 = +200 carry. Feb: 200 + 500 - 800 = -100.
  const none = run("none");
  assert.equal(none.carry, 0);
  assert.equal(none.available, 50000);
  const surplus = run("surplus");
  assert.equal(surplus.carry, 0); // Feb ended negative; surplus mode drops the deficit
  const all = run("all");
  assert.equal(all.carry, -10000);
  assert.equal(all.left, -10000 + 50000 - 10000);
  // Without the Feb overspend the leftover grows
  const t2 = [tx("2026-01-10", -30000, "groc"), tx("2026-02-10", -40000, "groc")];
  const s = M.budgetStatus({ budgets: { food: { amount: 50000, rollover: "surplus" } }, txns: t2, categories: cats, catId: "food", key: "2026-03", startKey: "2026-01" });
  assert.equal(s.carry, 20000 + 10000);
  assert.equal(s.available, 80000);
});

test("budgetOverview rolls subcategory spend into its parent and totals the plan", () => {
  const txns = [tx("2026-03-02", -2000, "groc"), tx("2026-03-03", -3000, "rest"), tx("2026-03-04", -1000, "home")];
  const o = M.budgetOverview({ budgets: { food: { amount: 10000 }, home: { amount: 4000 } }, txns, categories: cats, key: "2026-03" });
  const food = o.rows.find((r) => r.catId === "food");
  assert.equal(food.spent, 5000);
  assert.equal(food.left, 5000);
  assert.equal(o.totalBudgeted, 14000);
});

test("zero-based assignment", () => {
  assert.equal(M.toAssign({ plannedIncome: 400000, actualIncome: 1, totalBudgeted: 390000 }).unassigned, 10000);
  assert.equal(M.toAssign({ actualIncome: 250000, totalBudgeted: 260000 }).unassigned, -10000);
});

test("recurring: monthly on the 31st clamps to short months", () => {
  const d = M.occurrences({ startDate: "2026-01-31", frequency: "monthly" }, "2026-01-01", "2026-05-31");
  assert.deepEqual(d, ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
});

test("recurring: biweekly, weekly, semimonthly, quarterly, yearly, end date", () => {
  assert.deepEqual(M.occurrences({ startDate: "2026-01-02", frequency: "biweekly" }, "2026-01-20", "2026-02-28"), ["2026-01-30", "2026-02-13", "2026-02-27"]);
  assert.equal(M.occurrences({ startDate: "2026-01-01", frequency: "weekly" }, "2026-01-01", "2026-01-31").length, 5);
  assert.deepEqual(M.occurrences({ startDate: "2026-01-01", frequency: "semimonthly" }, "2026-01-01", "2026-02-28"), ["2026-01-01", "2026-01-16", "2026-02-01", "2026-02-16"]);
  assert.deepEqual(M.occurrences({ startDate: "2026-01-15", frequency: "quarterly" }, "2026-01-01", "2026-12-31"), ["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]);
  assert.deepEqual(M.occurrences({ startDate: "2024-02-29", frequency: "yearly" }, "2025-01-01", "2028-12-31"), ["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
  assert.deepEqual(M.occurrences({ startDate: "2026-01-01", endDate: "2026-02-15", frequency: "monthly" }, "2026-01-01", "2026-12-31"), ["2026-01-01", "2026-02-01"]);
});

test("recurring auto-generation: posts due items once, never re-creates deleted ones", () => {
  const rule = { id: "r1", name: "Rent", amount: -120000, accountId: "chk", categoryId: "home", frequency: "monthly", startDate: "2026-01-01" };
  const first = M.generateDue([rule], [], "2026-03-15", newId);
  assert.equal(first.txns.length, 3);
  assert.deepEqual(first.txns.map((t) => t.date), ["2026-01-01", "2026-02-01", "2026-03-01"]);
  assert.equal(first.rules[0].generatedThrough, "2026-03-15");
  // user deletes February; next load must not bring it back
  const kept = first.txns.filter((t) => t.date !== "2026-02-01");
  const again = M.generateDue(first.rules, kept, "2026-04-02", newId);
  assert.deepEqual(again.txns.map((t) => t.date), ["2026-04-01"]);
  // existing key also prevents duplicates if generatedThrough was lost
  const noMemory = M.generateDue([rule], first.txns, "2026-03-15", newId);
  assert.equal(noMemory.txns.length, 0);
});

test("recurring transfers create a balanced pair", () => {
  const rule = { id: "r2", name: "Save", amount: -25000, accountId: "chk", toAccountId: "sav", frequency: "monthly", startDate: "2026-03-01" };
  const out = M.generateDue([rule], [], "2026-03-02", newId).txns;
  assert.equal(out.length, 2);
  assert.equal(out[0].amount + out[1].amount, 0);
  assert.equal(out[0].transferId, out[1].transferId);
  assert.notEqual(out[0].accountId, out[1].accountId);
});

test("forecast: paychecks and bills move the balance on the right days", () => {
  const accounts = [{ id: "chk", type: "checking", openingBalance: 100000 }, { id: "cc", type: "credit", openingBalance: 0 }];
  const rules = [
    { id: "p", name: "Pay", amount: 200000, accountId: "chk", frequency: "monthly", startDate: "2026-01-20" },
    { id: "r", name: "Rent", amount: -150000, accountId: "chk", frequency: "monthly", startDate: "2026-01-05" },
    { id: "c", name: "Card payment", amount: -30000, accountId: "chk", toAccountId: "cc", frequency: "monthly", startDate: "2026-01-10" },
    { id: "s", name: "Card subscription", amount: -999, accountId: "cc", frequency: "monthly", startDate: "2026-01-12" }
  ];
  const f = M.forecast({ accounts, txns: [], rules, todayISO: "2026-03-01", days: 30, everyday: false });
  assert.equal(f.start, 100000);
  // rent on Mar 5 (-1500), card payment Mar 10 (-300), pay Mar 20 (+2000); the card subscription is not cash
  assert.equal(f.end, 100000 - 150000 - 30000 + 200000);
  assert.equal(f.events.length, 3);
  assert.equal(f.low.balance, 100000 - 150000 - 30000);
  assert.equal(f.series.length, 31);
});

test("forecast everyday allowance uses recent non-recurring cash spending", () => {
  const accounts = [{ id: "chk", type: "checking", openingBalance: 0 }];
  const txns = [tx("2026-02-20", -9000, "groc"), tx("2026-02-21", -9000, "groc", { recurringId: "r" })];
  assert.equal(M.everydaySpendPerDay(txns, new Set(["chk"]), "2026-03-01"), 100); // 9000 / 90 days
  const f = M.forecast({ accounts, txns, rules: [], todayISO: "2026-03-01", days: 10, everyday: true });
  assert.equal(f.dailyAllowance, 100);
  assert.equal(f.end, -9000 * 2 + 0 - 10 * 100);
});

test("goals: required monthly amount and projection", () => {
  const g = { target: 120000, saved: 20000, date: "2026-12-31", monthly: 10000 };
  const s = M.goalStatus(g, "2026-06-30");
  assert.equal(s.monthsLeft, 6);
  assert.equal(s.remaining, 100000);
  assert.equal(s.requiredMonthly, 16667); // 100000 / 6, rounded up
  assert.equal(s.onTrack, false);
  assert.equal(s.projected, "2027-04-30");
  assert.equal(M.goalStatus({ ...g, saved: 120000 }, "2026-06-30").done, true);
  assert.equal(M.goalStatus({ ...g, date: "2026-01-01" }, "2026-06-30").overdue, true);
  assert.equal(M.goalStatus({ ...g, monthly: 20000 }, "2026-06-30").onTrack, true);
});

const debts = [
  { id: "card", name: "Card", balance: 100000, apr: 24, minPayment: 3000 },
  { id: "loan", name: "Loan", balance: 50000, apr: 6, minPayment: 2000 },
  { id: "store", name: "Store", balance: 30000, apr: 28, minPayment: 1500 }
];

test("snowball pays the smallest balance first, avalanche the highest APR", () => {
  const sn = M.simulatePayoff(debts, 10000, "snowball", "2026-01-15");
  const av = M.simulatePayoff(debts, 10000, "avalanche", "2026-01-15");
  assert.deepEqual(sn.order, ["store", "loan", "card"]);
  assert.deepEqual(av.order, ["store", "card", "loan"]);
  assert.equal(sn.neverPaysOff, false);
  assert.ok(av.totalInterest <= sn.totalInterest, "avalanche never costs more interest");
  // snowball clears the small loan sooner than avalanche does
  const when = (r, id) => r.perDebt.find((d) => d.id === id).month;
  assert.ok(when(sn, "loan") < when(av, "loan"));
});

test("payoff arithmetic: total paid = balances + interest, first month by hand", () => {
  const one = [{ id: "a", name: "A", balance: 100000, apr: 12, minPayment: 10000 }];
  const r = M.simulatePayoff(one, 0, "avalanche", "2026-01-15");
  assert.equal(r.series[0].balance, 100000);
  // month 1: interest = 1000 (1%), pay 10000 -> balance 91000
  assert.equal(r.series[1].balance, 91000);
  assert.equal(r.totalPaid, 100000 + r.totalInterest);
  assert.equal(r.series[r.series.length - 1].balance, 0);
  assert.equal(r.payoffDate, M.simulatePayoff(one, 0, "snowball", "2026-01-15").payoffDate);
});

test("extra payment shortens payoff and saves interest; minimum-only is the baseline", () => {
  const c = M.comparePayoff(debts, 20000, "2026-01-15");
  assert.ok(c.snowball.months < c.minimum.months);
  assert.ok(c.interestSavedVsMinimum > 0);
  assert.equal(c.interestSavedByAvalanche, c.snowball.totalInterest - c.avalanche.totalInterest);
  assert.ok(c.interestSavedByAvalanche >= 0);
});

test("a payment that cannot cover interest is flagged, not looped forever", () => {
  const r = M.simulatePayoff([{ id: "x", name: "X", balance: 1000000, apr: 30, minPayment: 5000 }], 0, "avalanche", "2026-01-15");
  assert.equal(r.neverPaysOff, true);
  assert.equal(r.payoffDate, null);
});

test("tag totals", () => {
  const t = [tx("2026-03-02", -2000, "groc", { tags: ["trip"] }), tx("2026-03-03", -500, "rest", { tags: ["trip", "fun"] }), tx("2026-03-04", -700, "home")];
  const m = M.totalsByTag(t, cats, "2026-03-01", "2026-03-31");
  assert.equal(m.get("trip"), 2500);
  assert.equal(m.get("fun"), 500);
  assert.equal(m.get("(untagged)"), 700);
});
