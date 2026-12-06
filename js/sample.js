// Clearly invented demo data: made-up household, made-up merchants, deterministic random numbers.
import { addDays, addMonths, monthKey, monthStart, parse, daysInMonth, toISO, shiftMonthKey } from "./dates.js";
import { emptyState } from "./store.js";
import { generateDue } from "./money.js";

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildSample(todayISO) {
  const r = rng(20260101);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const between = (lo, hi) => Math.round(lo + r() * (hi - lo));
  let n = 0;
  const id = (p) => `${p}${++n}`;
  const s = emptyState();
  s.sample = true;

  const startMonth = shiftMonthKey(monthKey(todayISO), -6);
  const openDate = addDays(monthStart(startMonth), -1);

  s.accounts = [
    { id: "a-chk", name: "Sample Checking", type: "checking", openingBalance: 214000, openingDate: openDate },
    { id: "a-sav", name: "Sample Savings", type: "savings", openingBalance: 480000, openingDate: openDate },
    { id: "a-cc", name: "Sample Rewards Card", type: "credit", openingBalance: -156000, openingDate: openDate, apr: 22.9, minPayment: 4500 },
    { id: "a-cash", name: "Cash Wallet", type: "cash", openingBalance: 12000, openingDate: openDate }
  ];

  // Recurring rules. These generate their own history through the same auto-post code the app uses.
  const first = monthStart(startMonth);
  const rule = (o) => ({ id: id("r"), tags: [], auto: true, frequency: "monthly", startDate: first, ...o });
  s.recurring = [
    rule({ name: "Acme Widgets Paycheck", amount: 178000, accountId: "a-chk", categoryId: "c-pay", frequency: "biweekly", startDate: addDays(first, 3), tags: ["income"] }),
    rule({ name: "Maple Court Apartments", amount: -135000, accountId: "a-chk", categoryId: "c-rent", startDate: first, tags: ["fixed"] }),
    rule({ name: "Brightway Power & Light", amount: -9200, accountId: "a-chk", categoryId: "c-util", startDate: addDays(first, 9), tags: ["fixed"] }),
    rule({ name: "Skyline Fiber Internet", amount: -6000, accountId: "a-chk", categoryId: "c-net", startDate: addDays(first, 14), tags: ["fixed"] }),
    rule({ name: "Harbor Mutual Car Insurance", amount: -11800, accountId: "a-chk", categoryId: "c-cins", startDate: addDays(first, 4), tags: ["fixed"] }),
    rule({ name: "StreamBox Subscription", amount: -1599, accountId: "a-cc", categoryId: "c-stream", startDate: addDays(first, 11) }),
    rule({ name: "Pixel Gym Membership", amount: -2900, accountId: "a-cc", categoryId: "c-out", startDate: addDays(first, 6) }),
    rule({ name: "Sample Auto Loan payment", amount: -26000, accountId: "a-chk", categoryId: "c-debt", startDate: addDays(first, 17), tags: ["fixed"] }),
    rule({ name: "Sample Student Loan payment", amount: -15000, accountId: "a-chk", categoryId: "c-debt", startDate: addDays(first, 19), tags: ["fixed"] }),
    rule({ name: "Card payment", amount: -65000, accountId: "a-chk", toAccountId: "a-cc", startDate: addDays(first, 21) }),
    rule({ name: "Move to savings", amount: -25000, accountId: "a-chk", toAccountId: "a-sav", startDate: addDays(first, 4) }),
    rule({ name: "ATM cash", amount: -5000, accountId: "a-chk", toAccountId: "a-cash", startDate: addDays(first, 1) }),
    rule({ name: "Savings interest", amount: 1450, accountId: "a-sav", categoryId: "c-int", startDate: addDays(first, 27) })
  ];

  // Everyday spending, randomised but repeatable.
  const shops = {
    "c-groc": ["Maple Market", "Fresh Basket Grocers", "Corner Pantry"],
    "c-rest": ["Sunny Side Cafe", "Luna Taqueria", "Noodle Garden", "Pizza Forge"],
    "c-coffee": ["Bean There Coffee", "Morning Bakery"],
    "c-fuel": ["Pine Ridge Fuel", "QuickStop Gas"],
    "c-cloth": ["Threadline Outfitters"], "c-hh": ["Homestead Supply", "Dollar Depot"],
    "c-games": ["Pixel Palace Games", "Dice & Dragons Hobby"], "c-out": ["Starlight Cinema", "Lakeside Mini Golf"],
    "c-pharm": ["Greenleaf Pharmacy"], "c-gift": ["Giftbox Corner"], "c-maint": ["Quick Lube Express", "City Parking"]
  };
  const spendPlan = [["c-groc", 6, 3500, 12500], ["c-rest", 4, 1800, 6500], ["c-coffee", 7, 350, 900], ["c-fuel", 3, 3200, 5600], ["c-hh", 2, 1200, 4800], ["c-games", 1, 1500, 5900], ["c-out", 1, 1500, 4500], ["c-cloth", 1, 2500, 8500], ["c-pharm", 1, 600, 2400], ["c-gift", 1, 1500, 5500], ["c-maint", 1, 1000, 6500]];
  const txns = [];
  const todayKey = monthKey(todayISO);
  for (let k = startMonth; k <= todayKey; k = shiftMonthKey(k, 1)) {
    const { y, m } = parse(monthStart(k));
    const lastDay = k === todayKey ? parse(todayISO).d : daysInMonth(y, m);
    for (const [cat, count, lo, hi] of spendPlan) {
      const times = Math.max(1, count + between(-1, 1));
      for (let i = 0; i < times; i++) {
        const day = Math.min(lastDay, between(1, daysInMonth(y, m)));
        if (day > lastDay) continue;
        const onCard = ["c-groc", "c-rest", "c-fuel", "c-hh", "c-cloth", "c-games", "c-gift"].includes(cat) && r() < 0.65;
        const account = cat === "c-coffee" && r() < 0.4 ? "a-cash" : onCard ? "a-cc" : "a-chk";
        txns.push({
          id: id("t"), date: toISO(y, m, day), accountId: account, amount: -between(lo, hi),
          payee: pick(shops[cat]), categoryId: cat, tags: cat === "c-gift" ? ["holiday"] : [], notes: "", cleared: true
        });
      }
    }
  }
  // One split transaction and one refund as examples
  const splitDate = addDays(todayISO, -9);
  txns.push({
    id: id("t"), date: splitDate, accountId: "a-cc", amount: -9840, payee: "Maple Market (big shop)", categoryId: null, tags: ["split"], notes: "Groceries plus household items",
    splits: [{ categoryId: "c-groc", amount: -7340, note: "Food" }, { categoryId: "c-hh", amount: -1700, note: "Cleaning supplies" }, { categoryId: "c-pharm", amount: -800, note: "Vitamins" }], cleared: true
  });
  txns.push({ id: id("t"), date: addDays(todayISO, -4), accountId: "a-cc", amount: 2299, payee: "Threadline Outfitters (return)", categoryId: "c-cloth", tags: [], notes: "Refund", cleared: true });
  txns.push({ id: id("t"), date: addDays(todayISO, -2), accountId: "a-chk", amount: -4200, payee: "Maple Market", categoryId: "c-groc", tags: [], notes: "", cleared: false });

  const gen = generateDue(s.recurring, txns, todayISO, () => id("g"));
  s.transactions = [...txns, ...gen.txns].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  s.recurring = gen.rules;

  // Budgets add up to the planned monthly income (zero-based); some categories roll over
  const b = (amount, rollover = "none") => ({ amount, rollover, months: {} });
  s.budgets = {
    "c-house": b(165500), "c-food": b(65000, "surplus"), "c-trans": b(38000), "c-med": b(6000, "surplus"),
    "c-fun": b(16000), "c-shop": b(14000, "surplus"), "c-debt": b(43000), "c-gift": b(5000, "all"), "c-misc": b(7500)
  };
  s.settings.plannedIncomeDefault = 360000; // every budgeted dollar adds up to this: zero-based

  const t0 = todayISO;
  s.goals = [
    { id: "g-emerg", name: "Emergency fund (3 months)", target: 1200000, saved: 480000, date: addMonths(t0, 14), monthly: 25000, notes: "Kept in Sample Savings" },
    { id: "g-trip", name: "Beach trip", target: 240000, saved: 62000, date: addMonths(t0, 7), monthly: 15000, notes: "" },
    { id: "g-laptop", name: "New laptop", target: 120000, saved: 120000, date: addMonths(t0, -1), monthly: 0, notes: "Done!" }
  ];
  s.debts = [
    { id: "d-cc", name: "Sample Rewards Card", accountId: "a-cc", balance: 0, apr: 22.9, minPayment: 4500 },
    { id: "d-auto", name: "Sample Auto Loan", balance: 840000, apr: 6.9, minPayment: 26000 },
    { id: "d-stu", name: "Sample Student Loan", balance: 1400000, apr: 5.1, minPayment: 15000 },
    { id: "d-phone", name: "Sample Phone Payment Plan", balance: 65000, apr: 0, minPayment: 5500 },
    { id: "d-store", name: "Sample Furniture Store Card", balance: 90000, apr: 26.99, minPayment: 3500 }
  ];
  s.debtExtra = 20000;
  return s;
}
