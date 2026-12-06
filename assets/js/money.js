// Money math. Pure functions only: no DOM, no storage, so everything here is unit-tested in Node.
// All amounts are INTEGER CENTS. Money leaving an account is negative, money arriving is positive.
import {
  addDays, addMonths, diffDays, monthKey, monthStart, monthEnd, shiftMonthKey,
  monthsBetweenKeys, monthShift, parse, toISO, daysInMonth, monthRange
} from "./dates.js";

export const toCents = (x) => Math.round(Number(x) * 100);
export const fromCents = (c) => c / 100;

export function formatMoney(cents, currency = "$", { sign = false } = {}) {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const body = `${currency}${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
  return (neg ? "-" : sign && cents > 0 ? "+" : "") + body;
}

/** Parse "12.34", "$1,234.50", "(45.00)", "45.00-" into cents. Returns null if it is not a number. */
export function parseAmount(input) {
  if (input === null || input === undefined) return null;
  let s = String(input).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
  s = s.replace(/[^0-9.,]/g, "");
  if (!s) return null;
  // "1.234,56" style: last separator is the decimal mark if it is followed by exactly 1-2 digits
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot && /,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const c = Math.round(n * 100);
  return neg ? -c : c;
}

/* -------------------------------------------------------------------- splits */

/** Split a total into n parts that add back to the total exactly (extra cents go to the first parts). */
export function splitEven(total, n) {
  if (n < 1) return [];
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / n), extra = abs - base * n;
  return Array.from({ length: n }, (_, i) => sign * (base + (i < extra ? 1 : 0)));
}

/** Cents still unassigned (total minus the splits). 0 means the split is balanced. */
export function splitRemainder(total, splits) {
  return total - splits.reduce((s, x) => s + x.amount, 0);
}

/** The category lines of a transaction: its splits, or one line for the whole amount. */
export function lines(txn) {
  return txn.splits && txn.splits.length
    ? txn.splits
    : [{ categoryId: txn.categoryId || null, amount: txn.amount }];
}

export const isTransfer = (t) => !!t.transferId;

/* ------------------------------------------------------------------ balances */

export function accountBalance(account, txns, asOf) {
  let bal = account.openingBalance || 0;
  for (const t of txns) {
    if (t.accountId === account.id && (!asOf || t.date <= asOf)) bal += t.amount;
  }
  return bal;
}

export function balancesByAccount(accounts, txns, asOf) {
  const m = new Map(accounts.map((a) => [a.id, a.openingBalance || 0]));
  for (const t of txns) {
    if (asOf && t.date > asOf) continue;
    if (m.has(t.accountId)) m.set(t.accountId, m.get(t.accountId) + t.amount);
  }
  return m;
}

/** Net worth = everything you have minus everything you owe (credit-card balances are negative). */
export function netWorth(accounts, txns, asOf) {
  let assets = 0, liabilities = 0;
  for (const bal of balancesByAccount(accounts, txns, asOf).values()) {
    if (bal >= 0) assets += bal; else liabilities += -bal;
  }
  return { assets, liabilities, net: assets - liabilities };
}

export function netWorthSeries(accounts, txns, months, todayISO) {
  const out = [];
  const last = monthKey(todayISO);
  for (let i = months - 1; i >= 0; i--) {
    const key = shiftMonthKey(last, -i);
    const date = i === 0 ? todayISO : monthEnd(key);
    out.push({ key, date, ...netWorth(accounts, txns, date) });
  }
  return out;
}

/* ------------------------------------------------------ spending / categories */

export function categoryIndex(categories) {
  return new Map(categories.map((c) => [c.id, c]));
}
/** Top-level category id for any category id (a subcategory rolls up into its parent). */
export function topId(categories, id) {
  const idx = categories instanceof Map ? categories : categoryIndex(categories);
  let c = idx.get(id), guard = 0;
  while (c && c.parentId && guard++ < 5) c = idx.get(c.parentId);
  return c ? c.id : null;
}

/**
 * Totals for a month (or any date range): spending and income per category, split lines honoured,
 * transfers ignored. Spending is positive; a refund into an expense category reduces it.
 * Returns Maps keyed by category id (or "none"): spendByCat, incomeByCat (leaf level), spendTop, incomeTop (rolled up to the parent).
 */
export function totalsForRange(txns, categories, from, to) {
  const idx = categoryIndex(categories);
  const spend = new Map(), income = new Map(), spendTop = new Map(), incomeTop = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const t of txns) {
    if (isTransfer(t) || t.date < from || t.date > to) continue;
    for (const ln of lines(t)) {
      const cat = ln.categoryId ? idx.get(ln.categoryId) : null;
      const type = cat ? cat.type : ln.amount >= 0 ? "income" : "expense";
      const key = cat ? cat.id : "none";
      const top = cat ? topId(idx, cat.id) : "none";
      if (type === "income") { add(income, key, ln.amount); add(incomeTop, top, ln.amount); }
      else { add(spend, key, -ln.amount); add(spendTop, top, -ln.amount); }
    }
  }
  return { spendByCat: spend, incomeByCat: income, spendTop, incomeTop };
}

export const sumMap = (m) => { let s = 0; for (const v of m.values()) s += v; return s; };

export function monthTotals(txns, categories, key) {
  const t = totalsForRange(txns, categories, monthStart(key), monthEnd(key));
  const income = sumMap(t.incomeByCat), spending = sumMap(t.spendByCat);
  return { ...t, key, income, spending, net: income - spending };
}

/** Spending by tag (a split transaction's tags apply to each of its lines). */
export function totalsByTag(txns, categories, from, to) {
  const idx = categoryIndex(categories);
  const out = new Map();
  for (const t of txns) {
    if (isTransfer(t) || t.date < from || t.date > to) continue;
    const tags = t.tags && t.tags.length ? t.tags : ["(untagged)"];
    for (const ln of lines(t)) {
      const cat = ln.categoryId ? idx.get(ln.categoryId) : null;
      if (cat && cat.type === "income") continue;
      for (const tag of tags) out.set(tag, (out.get(tag) || 0) + -ln.amount);
    }
  }
  return out;
}

/* ------------------------------------------------------------------- budgets */
// budgets = { [topCategoryId]: { amount, rollover: "none"|"surplus"|"all", months: { "YYYY-MM": cents } } }

export function budgetFor(budgets, catId, key) {
  const b = budgets[catId];
  if (!b) return 0;
  if (b.months && b.months[key] !== undefined) return b.months[key];
  return b.amount || 0;
}

export const WARN_AT = 0.8;

export function levelFor(spent, available) {
  if (available <= 0 && spent <= 0) return "none";
  if (available <= 0) return "danger";
  const ratio = spent / available;
  if (ratio > 1) return "danger";
  if (ratio >= WARN_AT) return "warn";
  return "ok";
}

/**
 * Envelope status for one category in one month.
 *  carry     = what rolled in from earlier months (only if the category rolls over)
 *  available = carry + budgeted
 *  left      = available - spent   (can be negative = overspent)
 * Rollover "surplus" carries only leftover money; "all" also carries overspending forward as a deficit.
 */
export function budgetStatus({ budgets, txns, categories, catId, key, startKey }) {
  const b = budgets[catId] || {};
  const mode = b.rollover || "none";
  const first = startKey || key;
  let carry = 0;
  if (mode !== "none") {
    for (const k of monthRange(first, shiftMonthKey(key, -1))) {
      const spent = monthTotals(txns, categories, k).spendTop.get(catId) || 0;
      const left = carry + budgetFor(budgets, catId, k) - spent;
      carry = mode === "all" ? left : Math.max(0, left);
    }
  }
  const budgeted = budgetFor(budgets, catId, key);
  const spent = monthTotals(txns, categories, key).spendTop.get(catId) || 0;
  const available = carry + budgeted;
  const left = available - spent;
  return {
    catId, key, budgeted, carry, available, spent, left,
    pct: available > 0 ? spent / available : spent > 0 ? Infinity : 0,
    level: levelFor(spent, available)
  };
}

/** Status for every budgeted/spent top-level expense category (month totals computed once per month). */
export function budgetOverview({ budgets, txns, categories, key, startKey }) {
  const first = startKey || key;
  const months = monthRange(first, key);
  const perMonth = new Map(months.map((k) => [k, monthTotals(txns, categories, k)]));
  const tops = categories.filter((c) => !c.parentId && c.type === "expense");
  const rows = tops.map((cat) => {
    const b = budgets[cat.id] || {};
    const mode = b.rollover || "none";
    let carry = 0;
    if (mode !== "none") {
      for (const k of months.slice(0, -1)) {
        const spent = perMonth.get(k).spendTop.get(cat.id) || 0;
        const left = carry + budgetFor(budgets, cat.id, k) - spent;
        carry = mode === "all" ? left : Math.max(0, left);
      }
    }
    const budgeted = budgetFor(budgets, cat.id, key);
    const spent = perMonth.get(key).spendTop.get(cat.id) || 0;
    const available = carry + budgeted;
    return {
      cat, catId: cat.id, key, budgeted, carry, available, spent, left: available - spent,
      pct: available > 0 ? spent / available : spent > 0 ? Infinity : 0,
      level: levelFor(spent, available), rollover: mode
    };
  });
  const cur = perMonth.get(key);
  const totalBudgeted = rows.reduce((s, r) => s + r.budgeted, 0);
  return { rows, income: cur.income, spending: cur.spending, totalBudgeted, totalSpent: rows.reduce((s, r) => s + r.spent, 0), totals: cur };
}

/** Zero-based check: income you plan to receive minus every dollar you gave a job. 0 = fully assigned. */
export function toAssign({ plannedIncome, actualIncome, totalBudgeted }) {
  const basis = plannedIncome !== undefined && plannedIncome !== null ? plannedIncome : actualIncome;
  return { basis, unassigned: basis - totalBudgeted };
}

/* ----------------------------------------------------------------- recurring */
// rule = { startDate, endDate?, frequency: weekly|biweekly|semimonthly|monthly|quarterly|yearly }

export const FREQUENCIES = {
  weekly: "Every week", biweekly: "Every 2 weeks", semimonthly: "Twice a month",
  monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year"
};

/** All occurrence dates of a rule between from and to (inclusive). */
export function occurrences(rule, from, to) {
  const out = [];
  const end = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const start = rule.startDate;
  if (!start || start > end) return out;
  const push = (d) => { if (d >= start && d >= from && d <= end) out.push(d); };
  const f = rule.frequency;
  if (f === "weekly" || f === "biweekly") {
    const step = f === "weekly" ? 7 : 14;
    let d = start;
    if (from > start) d = addDays(start, Math.floor(diffDays(start, from) / step) * step);
    for (let i = 0; d <= end && i < 5000; i++, d = addDays(d, step)) push(d);
  } else if (f === "semimonthly") {
    const day = parse(start).d;
    const a = day <= 15 ? day : day - 15, b = a + 15;
    const { y: y0, m: m0 } = parse(from > start ? from : start);
    for (let i = 0; i < 1200; i++) {
      const ym = monthShift(y0, m0, i, 1);
      const { y, m } = parse(ym);
      if (ym > end) break;
      push(toISO(y, m, Math.min(a, daysInMonth(y, m))));
      push(toISO(y, m, Math.min(b, daysInMonth(y, m))));
    }
    out.sort();
  } else {
    const stepM = f === "yearly" ? 12 : f === "quarterly" ? 3 : 1;
    const { y, m, d } = parse(start);
    for (let n = 0; n < 2400; n++) {
      const date = monthShift(y, m, n * stepM, d);
      if (date > end) break;
      push(date);
    }
  }
  return out;
}

export const nextOccurrence = (rule, afterISO, horizonDays = 800) =>
  occurrences(rule, afterISO, addDays(afterISO, horizonDays))[0] || null;

/**
 * Create the transactions that are due for each auto-posting rule up to today.
 * Rules remember generatedThrough, so a transaction you delete does not come back.
 * Returns { txns: [...new], rules: [...updated copies] }.
 */
export function generateDue(rules, existing, todayISO, newId) {
  const have = new Set(existing.filter((t) => t.recurringId).map((t) => `${t.recurringId}:${t.occurrence}`));
  const created = [];
  const updated = rules.map((r) => {
    if (r.auto === false || r.paused) return r;
    const from = r.generatedThrough ? addDays(r.generatedThrough, 1) : r.startDate;
    const dates = occurrences(r, from, todayISO).slice(0, 500);
    for (const date of dates) {
      if (have.has(`${r.id}:${date}`)) continue;
      created.push(...buildOccurrence(r, date, newId));
    }
    return { ...r, generatedThrough: todayISO };
  });
  return { txns: created, rules: updated };
}

/** The transaction (or the two halves of a transfer) a rule produces on a given date. */
export function buildOccurrence(rule, date, newId) {
  const base = {
    date, payee: rule.name, tags: rule.tags ? [...rule.tags] : [], notes: rule.notes || "",
    recurringId: rule.id, occurrence: date, cleared: false
  };
  if (rule.toAccountId) {
    const pair = newId();
    const amt = Math.abs(rule.amount);
    return [
      { ...base, id: newId(), accountId: rule.accountId, amount: -amt, categoryId: null, transferId: pair, transferAccountId: rule.toAccountId },
      { ...base, id: newId(), accountId: rule.toAccountId, amount: amt, categoryId: null, transferId: pair, transferAccountId: rule.accountId }
    ];
  }
  return [{ ...base, id: newId(), accountId: rule.accountId, amount: rule.amount, categoryId: rule.categoryId || null }];
}

/* ------------------------------------------------------------------ forecast */

export const isCashAccount = (a) => a.type !== "credit" && !a.closed;

/**
 * Cash-flow forecast for the next `days` days for checking + savings + cash.
 * Uses your recurring rules (bills, paychecks, transfers out to a credit card). Optionally adds a
 * flat daily allowance for everyday spending based on the average of the last 90 days.
 */
export function forecast({ accounts, txns, rules, todayISO, days, everyday = true }) {
  const cash = accounts.filter(isCashAccount);
  const cashIds = new Set(cash.map((a) => a.id));
  let balance = 0;
  for (const a of cash) balance += accountBalance(a, txns, todayISO);
  const start = balance;
  const from = addDays(todayISO, 1), to = addDays(todayISO, days);
  const events = [];
  for (const r of rules) {
    if (r.paused) continue;
    for (const date of occurrences(r, from, to)) {
      const fromCash = cashIds.has(r.accountId);
      if (r.toAccountId) {
        const toCash = cashIds.has(r.toAccountId);
        const delta = (fromCash ? -Math.abs(r.amount) : 0) + (toCash ? Math.abs(r.amount) : 0);
        if (delta !== 0) events.push({ date, name: r.name, amount: delta, ruleId: r.id });
      } else if (fromCash) {
        events.push({ date, name: r.name, amount: r.amount, ruleId: r.id });
      }
    }
  }
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const daily = everyday ? everydaySpendPerDay(txns, cashIds, todayISO) : 0;
  const series = [{ date: todayISO, balance }];
  let low = { date: todayISO, balance }, ei = 0;
  for (let i = 1; i <= days; i++) {
    const date = addDays(todayISO, i);
    while (ei < events.length && events[ei].date === date) balance += events[ei++].amount;
    balance -= daily;
    series.push({ date, balance });
    if (balance < low.balance) low = { date, balance };
  }
  return { start, end: balance, series, events, low, dailyAllowance: daily, days };
}

/**
 * Average daily everyday spending in cents over the last 90 days: purchases on checking/savings/cash that
 * did not come from a recurring rule. Credit-card purchases are left out on purpose, because paying the card
 * shows up in the forecast as a transfer (add a recurring card payment to see it).
 */
export function everydaySpendPerDay(txns, cashIds, todayISO, window = 90) {
  const from = addDays(todayISO, -window + 1);
  let total = 0;
  for (const t of txns) {
    if (isTransfer(t) || t.recurringId || t.date < from || t.date > todayISO) continue;
    if (cashIds.has(t.accountId) && t.amount < 0) total += -t.amount;
  }
  return Math.round(total / window);
}

/* --------------------------------------------------------------------- goals */
// goal = { target, saved, date, monthly? }

export function monthsLeft(todayISO, targetISO) {
  if (targetISO <= todayISO) return 0;
  // whole calendar months from today to the target day, never fewer than 1
  const a = parse(todayISO), b = parse(targetISO);
  const months = (b.y - a.y) * 12 + (b.m - a.m) - (b.d < a.d ? 1 : 0);
  return Math.max(1, months);
}

export function goalStatus(goal, todayISO) {
  const target = goal.target, saved = goal.saved || 0;
  const remaining = Math.max(0, target - saved);
  const left = goal.date ? monthsLeft(todayISO, goal.date) : null;
  const done = saved >= target;
  const overdue = !done && goal.date && goal.date <= todayISO;
  const requiredMonthly = done ? 0 : left ? Math.ceil(remaining / left) : remaining;
  let projected = null, onTrack = null;
  if (!done && goal.monthly > 0) {
    const n = Math.ceil(remaining / goal.monthly);
    projected = addMonths(todayISO, n);
    onTrack = goal.date ? projected <= goal.date : null;
  }
  return {
    pct: target > 0 ? Math.min(1, saved / target) : 0, remaining, monthsLeft: left,
    requiredMonthly, done, overdue: !!overdue, projected, onTrack
  };
}

/* ---------------------------------------------------------------------- debt */
// debts = [{ id, name, balance, apr (percent), minPayment }]

export const MAX_PAYOFF_MONTHS = 600;

/**
 * Month-by-month payoff simulation. Each month: interest is added (apr/12, rounded to cents), every
 * minimum is paid, then everything left of the monthly budget (sum of minimums + extra) goes to the
 * priority debt. When a debt is cleared its minimum "rolls" into the next one.
 * strategy: "snowball" (smallest balance first) | "avalanche" (highest APR first) | "minimum" (no extra, no roll).
 */
export function simulatePayoff(debts, extra, strategy, startISO) {
  const list = debts.filter((d) => d.balance > 0).map((d) => ({ ...d }));
  if (!list.length) return { strategy, months: 0, totalInterest: 0, totalPaid: 0, payoffDate: startISO, order: [], series: [], neverPaysOff: false, perDebt: [] };
  const order = [...list];
  if (strategy === "snowball") order.sort((a, b) => a.balance - b.balance || b.apr - a.apr);
  else if (strategy === "avalanche") order.sort((a, b) => b.apr - a.apr || a.balance - b.balance);
  const rolling = strategy !== "minimum";
  const budget = list.reduce((s, d) => s + d.minPayment, 0) + (rolling ? Math.max(0, extra) : 0);
  const bal = new Map(list.map((d) => [d.id, d.balance]));
  const paidOff = new Map();
  let totalInterest = 0, totalPaid = 0, month = 0;
  const series = [{ month: 0, balance: list.reduce((s, d) => s + d.balance, 0) }];
  while ([...bal.values()].some((b) => b > 0) && month < MAX_PAYOFF_MONTHS) {
    month++;
    for (const d of list) {
      const b = bal.get(d.id);
      if (b <= 0) continue;
      const i = Math.round((b * d.apr) / 1200);
      totalInterest += i;
      bal.set(d.id, b + i);
    }
    let pool = rolling ? budget : list.reduce((s, d) => s + (bal.get(d.id) > 0 ? d.minPayment : 0), 0);
    for (const d of list) { // minimums first
      const b = bal.get(d.id);
      if (b <= 0) continue;
      const pay = Math.min(b, d.minPayment, pool);
      bal.set(d.id, b - pay); pool -= pay; totalPaid += pay;
    }
    if (rolling) {
      for (const d of order) { // then the rest to the priority debt
        if (pool <= 0) break;
        const b = bal.get(d.id);
        if (b <= 0) continue;
        const pay = Math.min(b, pool);
        bal.set(d.id, b - pay); pool -= pay; totalPaid += pay;
      }
    }
    for (const d of list) if (bal.get(d.id) <= 0 && !paidOff.has(d.id)) paidOff.set(d.id, month);
    series.push({ month, balance: [...bal.values()].reduce((s, v) => s + v, 0) });
  }
  const neverPaysOff = [...bal.values()].some((b) => b > 0);
  return {
    strategy, months: month, totalInterest, totalPaid, neverPaysOff,
    payoffDate: neverPaysOff ? null : addMonths(monthStart(monthKey(startISO)), month),
    order: order.map((d) => d.id),
    perDebt: list.map((d) => ({
      id: d.id, name: d.name, month: paidOff.get(d.id) || null,
      date: paidOff.has(d.id) ? addMonths(monthStart(monthKey(startISO)), paidOff.get(d.id)) : null
    })),
    series
  };
}

export function comparePayoff(debts, extra, startISO) {
  const snowball = simulatePayoff(debts, extra, "snowball", startISO);
  const avalanche = simulatePayoff(debts, extra, "avalanche", startISO);
  const minimum = simulatePayoff(debts, 0, "minimum", startISO);
  return {
    snowball, avalanche, minimum,
    interestSavedByAvalanche: snowball.totalInterest - avalanche.totalInterest,
    monthsSavedByAvalanche: snowball.months - avalanche.months,
    interestSavedVsMinimum: minimum.totalInterest - Math.min(snowball.totalInterest, avalanche.totalInterest)
  };
}
