import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSample } from "../assets/js/sample.js";
import { normalizeState, emptyState } from "../assets/js/store.js";
import * as M from "../assets/js/money.js";

const TODAY = "2026-12-06";
const s = buildSample(TODAY);

test("sample data is deterministic and clearly invented", () => {
  assert.deepEqual(buildSample(TODAY).transactions.map((t) => t.id), s.transactions.map((t) => t.id));
  assert.ok(s.sample);
  assert.ok(s.accounts.every((a) => /^Sample|^Cash/.test(a.name)));
  const blob = JSON.stringify(s).toLowerCase();
  for (const bad of ["@", "http", "robinhood", "kroger", "chase", "wells fargo"]) assert.ok(!blob.includes(bad), `sample must not contain "${bad}"`);
});

test("every transfer is a balanced pair and splits add up", () => {
  const byPair = new Map();
  for (const t of s.transactions) if (t.transferId) byPair.set(t.transferId, [...(byPair.get(t.transferId) || []), t]);
  assert.ok(byPair.size >= 5);
  for (const pair of byPair.values()) {
    assert.equal(pair.length, 2);
    assert.equal(pair[0].amount + pair[1].amount, 0);
  }
  for (const t of s.transactions.filter((x) => x.splits)) assert.equal(M.splitRemainder(t.amount, t.splits), 0);
});

test("zero-based sample: budgets add up to planned income", () => {
  const o = M.budgetOverview({ budgets: s.budgets, txns: s.transactions, categories: s.categories, key: "2026-11", startKey: "2026-06" });
  assert.equal(M.toAssign({ plannedIncome: s.settings.plannedIncomeDefault, actualIncome: o.income, totalBudgeted: o.totalBudgeted }).unassigned, 0);
});

test("sample never leaves a cash account overdrawn", () => {
  for (const a of s.accounts.filter(M.isCashAccount)) {
    let bal = a.openingBalance;
    for (const t of [...s.transactions].filter((x) => x.accountId === a.id).sort((x, y) => (x.date < y.date ? -1 : 1))) {
      bal += t.amount;
      assert.ok(bal > -5000, `${a.name} dipped to ${bal} on ${t.date}`);
    }
  }
});

test("recurring rules in the sample produced their history and know they are caught up", () => {
  assert.ok(s.transactions.filter((t) => t.recurringId).length > 60);
  assert.ok(s.recurring.every((r) => r.generatedThrough === TODAY));
  const again = M.generateDue(s.recurring, s.transactions, TODAY, () => "x");
  assert.equal(again.txns.length, 0);
});

test("normalizeState accepts good backups and rejects bad ones", () => {
  const round = normalizeState(JSON.parse(JSON.stringify(s)));
  assert.equal(round.transactions.length, s.transactions.length);
  assert.throws(() => normalizeState({ hello: "world" }), /not a backup|missing/i);
  assert.throws(() => normalizeState(null));
  assert.throws(() => normalizeState({ accounts: [], transactions: [{ id: "a", date: "bad", amount: 1 }] }), /invalid/);
  assert.throws(() => normalizeState({ accounts: [], transactions: [{ id: "a", date: "2026-01-01", amount: 1.5 }] }), /invalid/);
  const filled = normalizeState({ accounts: [], transactions: [] });
  assert.ok(filled.categories.length > 10 && filled.settings.theme === "auto");
  assert.equal(emptyState().transactions.length, 0);
});

test("debt list from the sample compares snowball and avalanche differently", () => {
  const debts = s.debts.map((d) => ({ ...d, balance: d.accountId ? 214461 : d.balance }));
  const c = M.comparePayoff(debts, s.debtExtra, TODAY);
  assert.notDeepEqual(c.snowball.order, c.avalanche.order);
  assert.ok(c.interestSavedByAvalanche > 0);
});
