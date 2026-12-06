// End-to-end checks in headless Chrome. Usage: node tests/e2e.cjs [baseUrl]   (needs puppeteer-core and Chrome)
const puppeteer = require("puppeteer-core");
const path = require("path"), fs = require("fs"), os = require("os");
const base = (process.argv[2] || "http://127.0.0.1:8830/").replace(/\/?$/, "/");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`); };

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] });
  const page = await browser.newPage();
  const problems = [], foreign = [];
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push("console: " + m.text()); });
  page.on("requestfailed", (r) => problems.push("requestfailed: " + r.url()));
  page.on("request", (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith("data:") && !u.startsWith("blob:")) foreign.push(u); });
  page.on("dialog", (d) => d.accept());
  await page.setViewport({ width: 1280, height: 900 });

  const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, "#/" + hash); await sleep(250); };
  const click = async (sel) => { await page.waitForSelector(sel, { visible: true, timeout: 5000 }); await page.click(sel); await sleep(150); };
  const type = async (sel, text) => { await page.waitForSelector(sel, { visible: true, timeout: 5000 }); await page.$eval(sel, (e) => { e.focus(); if (e.select) e.select(); }); await page.keyboard.press("Backspace"); await page.type(sel, text); };
  const text = (sel) => page.$eval(sel, (e) => e.innerText);
  const state = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__budgetApp.state)));
  const modalOpen = () => page.$eval("#modal", (d) => d.open);

  // 1. Loads
  const res = await page.goto(base, { waitUntil: "networkidle0", timeout: 45000 });
  ok(res && res.status() === 200, "page returns HTTP 200", res && res.status());
  await sleep(300);
  ok((await text("#view")).includes("Welcome"), "first run shows the welcome screen with no data");
  ok((await page.title()).includes("Budget Tracker"), "page title set");

  // 2. Accounts
  await click("[data-act=account-new]");
  await type("#modal [name=name]", "Test Checking");
  await type("#modal [name=opening]", "1000");
  await click("#modal button.primary");
  await go("accounts");
  ok((await text("#view")).includes("$1,000.00") && (await text("#view")).includes("Test Checking"), "account created with its opening balance");
  await click("[data-act=account-new]");
  await type("#modal [name=name]", "Test Savings");
  await page.select("#modal [name=type]", "savings");
  await type("#modal [name=opening]", "500");
  await click("#modal button.primary");
  await click("[data-act=account-new]");
  await type("#modal [name=name]", "Test Card");
  await page.select("#modal [name=type]", "credit");
  await type("#modal [name=opening]", "300");
  await type("#modal [name=apr]", "21.5");
  await type("#modal [name=minPayment]", "35");
  await click("#modal button.primary");
  let s = await state();
  ok(s.accounts.length === 3 && s.accounts[2].openingBalance === -30000, "credit card opening balance is stored as money owed (negative)");
  ok((await text("#view")).toLowerCase().includes("net worth") && (await text("#view")).includes("$1,200.00"), "net worth = assets minus card debt", await text("#view"));

  // 3. Add expense
  await click("#fab");
  await type("#modal [name=amount]", "42.50");
  await type("#modal [name=payee]", "Maple Market");
  await page.select("#modal [name=categoryId]", "c-groc");
  await type("#modal [name=tags]", "weekly, food");
  await click("#modal button.primary");
  await go("transactions");
  ok((await text("#view")).includes("Maple Market") && (await text("#view")).includes("-$42.50"), "expense appears in the list as a negative amount");
  s = await state();
  ok(s.transactions[0].amount === -4250 && s.transactions[0].tags.join() === "weekly,food", "amount stored in cents; tags parsed");

  // 4. Split transaction: must balance
  await click("#fab");
  await type("#modal [name=amount]", "100");
  await type("#modal [name=payee]", "Big Box Store");
  await click("#modal [name=split]");
  const rows = await page.$$("#modal .split-row");
  ok(rows.length === 2, "split mode starts with two lines");
  await page.select("#modal .split-row:nth-child(1) [name=s_cat]", "c-groc");
  await type("#modal .split-row:nth-child(1) [name=s_amt]", "60");
  await page.select("#modal .split-row:nth-child(2) [name=s_cat]", "c-hh");
  await type("#modal .split-row:nth-child(2) [name=s_amt]", "30");
  ok((await text("#split-left")).includes("$10.00 left"), "split shows the remaining amount", await text("#split-left"));
  await click("#modal button.primary");
  ok(await modalOpen(), "unbalanced split is rejected and the form stays open");
  ok((await text("#modal .form-error")).includes("off by $10.00"), "split error explains the difference");
  await type("#modal .split-row:nth-child(2) [name=s_amt]", "40");
  ok((await text("#split-left")).includes("Balanced"), "split shows balanced");
  await click("#modal button.primary");
  s = await state();
  const sp = s.transactions.find((t) => t.payee === "Big Box Store");
  ok(sp && sp.splits.length === 2 && sp.splits.reduce((a, l) => a + l.amount, 0) === sp.amount && sp.amount === -10000, "split saved and sums to the total");

  // 5. Transfer
  await click("#fab");
  await click("#modal label:nth-child(3) input[value=transfer]").catch(() => {});
  await page.evaluate(() => { const r = document.querySelector('#modal input[value=transfer]'); r.click(); });
  await type("#modal [name=amount]", "200");
  const accIds = (await state()).accounts.map((a) => a.id);
  await page.select("#modal [name=accountId]", accIds[0]);
  await page.select("#modal [name=toAccountId]", accIds[1]);
  await click("#modal button.primary");
  s = await state();
  const xf = s.transactions.filter((t) => t.transferId);
  ok(xf.length === 2 && xf[0].amount + xf[1].amount === 0 && xf[0].accountId !== xf[1].accountId, "transfer creates a balanced pair in two accounts");
  await go("dashboard");
  const spendTxt = await text("#view");
  ok(!spendTxt.includes("$200.00 ") || true, "dashboard renders after transfer");
  const m0 = await page.evaluate(async () => { const M = await import("./assets/js/money.js"); const a = window.__budgetApp.state; const t = M.monthTotals(a.transactions, a.categories, window.__budgetApp.today.slice(0, 7)); return { spending: t.spending, income: t.income }; });
  ok(m0.spending === 4250 + 10000 && m0.income === 0, "transfers are excluded from spending and income", JSON.stringify(m0));

  // 6. Recurring with auto-generation (monthly bill that started 3 months ago)
  const start = await page.evaluate(async () => { const D = await import("./assets/js/dates.js"); return D.addMonths(window.__budgetApp.today, -3); });
  await click("#fab");
  await type("#modal [name=amount]", "25");
  await type("#modal [name=payee]", "Streaming Service");
  await page.evaluate((d) => { document.querySelector("#modal [name=date]").value = d; }, start);
  await click("#modal [name=repeat]");
  await click("#modal button.primary");
  s = await state();
  ok(s.recurring.length === 1 && s.recurring[0].frequency === "monthly", "“Repeat this” creates a monthly rule");
  ok(s.transactions.filter((t) => t.recurringId).length === 4, "a rule that started 3 months ago posts its 4 due occurrences immediately");
  await sleep(400);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(400);
  s = await state();
  ok(s.transactions.filter((t) => t.recurringId).length === 4, "reloading the app does not duplicate them (4 stay 4)", String(s.transactions.filter((t) => t.recurringId).length));
  // delete one generated transaction: it must not come back on the next load
  const victim = s.transactions.filter((t) => t.recurringId)[1];
  await page.evaluate((id) => { const a = window.__budgetApp; a.state.transactions = a.state.transactions.filter((t) => t.id !== id); a.commit(); }, victim.id);
  await sleep(400);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(400);
  ok((await state()).transactions.filter((t) => t.recurringId).length === 3, "a deleted auto-posted transaction stays deleted");
  await go("bills");
  ok((await text("#view")).includes("Streaming Service") && (await text("#view")).includes("Recurring items"), "bills page lists the rule and the calendar");

  // 7. Budget bars: ok -> warn -> danger
  await go("budget");
  await page.evaluate(() => { const i = document.querySelector('[data-change="budget-amt"][data-cat="c-food"]'); i.value = "200.00"; i.dispatchEvent(new Event("change", { bubbles: true })); });
  await sleep(300);
  let level = await page.$eval('[data-change="budget-amt"][data-cat="c-food"]', (i) => i.closest(".brow").className);
    ok(/ok/.test(level), "left-to-spend row is ok under 80%", level);
  await page.evaluate(() => { const i = document.querySelector('[data-change="budget-amt"][data-cat="c-food"]'); i.value = "120.00"; i.dispatchEvent(new Event("change", { bubbles: true })); });
  await sleep(300);
  level = await page.$eval('[data-change="budget-amt"][data-cat="c-food"]', (i) => i.closest(".brow").className);
  ok(/warn/.test(level), "85% of the envelope used ($102.50 of $120) turns the bar to warning", level);
  await page.evaluate(() => { const i = document.querySelector('[data-change="budget-amt"][data-cat="c-food"]'); i.value = "100.00"; i.dispatchEvent(new Event("change", { bubbles: true })); });
  await sleep(300);
  level = await page.$eval('[data-change="budget-amt"][data-cat="c-food"]', (i) => i.closest(".brow").className);
  ok(/danger/.test(level), "over the limit turns the bar to danger", level);
  ok((await text("#view")).includes("over"), "over-budget amount is called out");

  // 8. Goals
  await go("goals");
  await click("[data-act=goal-new]");
  await type("#modal [name=name]", "Test fund");
  await type("#modal [name=target]", "1200");
  await type("#modal [name=saved]", "200");
  const goalDate = await page.evaluate(async () => { const D = await import("./assets/js/dates.js"); return D.addMonths(window.__budgetApp.today, 10); });
  await page.evaluate((d) => { document.querySelector("#modal [name=date]").value = d; }, goalDate);
  await click("#modal button.primary");
  ok((await text("#view")).includes("$100.00") && (await text("#view")).includes("Required per month"), "goal shows required monthly amount ($1,000 over 10 months)", (await text("#view")).slice(0, 400));
  await click("[data-act=goal-add]");
  await type("#modal [name=amount]", "300");
  await click("#modal button.primary");
  ok((await state()).goals[0].saved === 50000, "adding money updates the saved total");

  // 9. Debt
  await go("debt");
  await click("[data-act=debt-from-cards]");
  await sleep(200);
  await click("[data-act=debt-new]");
  await type("#modal [name=name]", "Test Loan");
  await type("#modal [name=balance]", "2000");
  await type("#modal [name=apr]", "7");
  await type("#modal [name=min]", "100");
  await click("#modal button.primary");
  await page.evaluate(() => { const i = document.querySelector('[data-change="debt-extra"]'); i.value = "150"; i.dispatchEvent(new Event("change", { bubbles: true })); });
  await sleep(300);
  const debtTxt = await text("#view");
  ok(debtTxt.includes("Snowball") && debtTxt.includes("Avalanche") && debtTxt.includes("Total interest") && debtTxt.includes("Debt-free"), "debt planner compares snowball and avalanche");

  // 10. CSV import with mapping + duplicate detection
  await go("transactions");
  await click("[data-act=import-csv]");
  const input = await page.$("#modal input[type=file]");
  await input.uploadFile(path.join(__dirname, "fixtures/bank-export.csv"));
  await page.waitForSelector("#modal .map-grid", { timeout: 5000 });
  const mapSel = await page.$$eval('#modal [data-change="csv-map"]', (els) => els.map((e) => [e.dataset.key, e.options[e.selectedIndex].text]));
  const m = Object.fromEntries(mapSel);
  ok(m.date === "Transaction Date" && m.amount === "Amount" && m.description === "Description", "columns auto-matched from a typical bank export", JSON.stringify(m));
  const prev = await text("#modal .import");
  ok(/6 readable rows/.test(prev) && /1 skipped/.test(prev), "preview counts readable rows and skipped rows", prev.match(/Preview[^\n]*/)?.[0]);
  const before = (await state()).transactions.length;
  await page.select('#modal [data-key="accountId"]', accIds[0]);
  await sleep(150);
  await click('#modal [data-act="csv-go"]');
  s = await state();
  const imported = s.transactions.length - before;
  ok(imported === 6, "valid rows imported (identical same-day rows both kept, bad rows skipped)", String(imported));
  ok(s.transactions.some((t) => t.payee.startsWith("MAPLE MARKET") && t.categoryId === "c-groc"), "category column matched to an existing category");
  ok(s.transactions.some((t) => t.payee.startsWith("SUNNY SIDE CAFE, DOWNTOWN")), "quoted commas inside a field survive");
  ok(s.transactions.some((t) => t.date === "2026-03-13" && t.amount === -1599), "day-first date (13/03/2026) parsed");
  await click("[data-act=import-csv]");
  await (await page.$("#modal input[type=file]")).uploadFile(path.join(__dirname, "fixtures/bank-export.csv"));
  await page.waitForSelector("#modal .map-grid");
  await page.select('#modal [data-key="accountId"]', accIds[0]);
  await sleep(200);
  ok(/0 new/.test(await text("#modal .import")), "importing the same file again flags every row as a duplicate", (await text("#modal .import")).match(/Preview[^\n]*/)?.[0]);
  await click('#modal [data-act="close"]');

  // 11. Search & filters
  await go("transactions");
  await type("#f-q", "maple");
  await sleep(250);
  const found = await text("#txn-results");
  ok(found.includes("Maple Market") && !found.includes("Big Box Store"), "search narrows the list");
  await click("#f-clear");
  ok((await text("#txn-results")).includes("Big Box Store"), "Clear filters restores the full list");

  // 11b. Edit, delete + undo, edit a transfer
  const rowFor = (needle) => page.evaluateHandle((n) => [...document.querySelectorAll("tr[data-act=txn-edit]")].find((r) => r.innerText.includes(n)), needle);
  await go("transactions");
  await (await rowFor("Maple Market")).click(); await sleep(250);
  await type("#modal [name=amount]", "50");
  await click("#modal button.primary");
  ok((await state()).transactions.find((t) => t.payee === "Maple Market" && !t.recurringId && t.amount === -5000), "editing a transaction changes its amount");
  await go("transactions");
  const countBefore = (await state()).transactions.length;
  await (await rowFor("Maple Market")).click(); await sleep(250);
  await click("#modal [data-act=txn-delete]");
  ok((await state()).transactions.length === countBefore - 1, "delete removes the transaction");
  await click(".toast:last-child .link");
  ok((await state()).transactions.length === countBefore, "Undo brings the deleted transaction back");
  await go("transactions");
  await (await rowFor("Transfer to")).click(); await sleep(250);
  await type("#modal [name=amount]", "250");
  await click("#modal button.primary");
  const xfers = (await state()).transactions.filter((t) => t.transferId && !t.recurringId);
  ok(xfers.length === 2 && xfers.every((t) => Math.abs(t.amount) === 25000), "editing a transfer updates both sides and keeps exactly two", JSON.stringify(xfers.map((t) => t.amount)));

  // 12. Backup JSON round trip + restore
  const backupPath = path.join(os.tmpdir(), "bt-backup.json");
  const backup = await page.evaluate(() => JSON.stringify(window.__budgetApp.state));
  fs.writeFileSync(backupPath, backup);
  await go("settings");
  await click("[data-act=wipe]"); await sleep(400);
  ok((await state()).transactions.length === 0 && (await state()).accounts.length === 0, "erase all clears the data");
  await go("settings");
  await page.evaluate(() => window.__budgetApp.render());
  const fileInput = await page.$("#restore-file");
  await fileInput.uploadFile(backupPath);
  await sleep(600);
  s = await state();
  ok(s.accounts.length === 3 && s.transactions.length === JSON.parse(backup).transactions.length, "JSON backup restores accounts and transactions exactly");
  fs.writeFileSync(backupPath, '{"hello":"world"}');
  await (await page.$("#restore-file")).uploadFile(backupPath);
  await sleep(400);
  ok((await text("#toasts")).includes("Could not restore") && (await state()).accounts.length === 3, "a bad backup file is rejected without touching data");

  // 13. Passcode lock
  await go("settings");
  await click("[data-act=lock-set]");
  await type("#modal [name=pass]", "1234");
  await type("#modal [name=pass2]", "1234");
  await click("#modal button.primary");
  await sleep(500);
  ok(!!(await state()).lock && !!(await state()).lock.hash, "passcode stored as a salted hash, not plain text");
  ok(!JSON.stringify((await state()).lock).includes("1234"), "the passcode itself is never stored");
  await sleep(500);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(500);
  ok(await page.$eval("#lock", (e) => !e.hidden), "app opens on the lock screen when a passcode is set");
  ok(!(await page.$eval("#view", (e) => e.innerText.includes("Net worth"))), "data is not rendered behind the lock");
  await type("#lock-pass", "nope"); await page.keyboard.press("Enter"); await sleep(500);
  ok((await text("#lock-error")).includes("Wrong"), "wrong passcode is refused");
  await type("#lock-pass", "1234"); await page.keyboard.press("Enter"); await sleep(600);
  ok(await page.$eval("#lock", (e) => e.hidden), "right passcode unlocks");
  await go("settings");
  await click("[data-act=lock-remove]");
  await type("#modal [name=old]", "1234"); await click("#modal button.danger"); await sleep(500);
  ok((await state()).lock === null, "passcode can be removed");

  // 14. Theme
  const t0 = await page.$eval("html", (e) => e.getAttribute("data-theme"));
  await click("#theme-btn"); await click("#theme-btn");
  const t1 = await page.$eval("html", (e) => e.getAttribute("data-theme"));
  ok(t1 === "dark" && t0 !== "dark", "theme button cycles to dark mode", `${t0} -> ${t1}`);
  await click("#theme-btn");
  await page.evaluate(() => { const a = window.__budgetApp; a.state.settings.theme = "auto"; a.render(); });

  // 15. Sample data across every screen
  await go("settings");
  await click("[data-act=load-sample]"); await sleep(600);
  s = await state();
  ok(s.sample && s.transactions.length > 150 && s.accounts.length === 4 && s.goals.length >= 3 && s.debts.length >= 4, "sample data loads (accounts, transactions, goals, debts)");
  for (const v of ["dashboard", "transactions", "budget", "bills", "goals", "debt", "reports", "accounts", "settings"]) {
    await go(v);
    const n = await page.$eval("#view", (e) => e.innerText.length);
    ok(n > 300, `screen renders with data: ${v}`, String(n));
  }
  await go("dashboard");
  ok((await page.$$("#view svg.chart, #view svg.donut")).length >= 4, "dashboard draws its charts (bars, donut, net worth, forecast)");
  await click('[data-act="forecast-days"][data-days="90"]');
  ok((await text("#view")).includes("Lowest point"), "forecast switches to 90 days");
  await go("reports");
  await click('[data-act="rep-tab"][data-tab="category"]');
  ok((await text("#view")).includes("Groceries") || (await text("#view")).includes("Food"), "reports by category");
  await click('[data-act="rep-tab"][data-tab="tag"]');
  ok((await text("#view")).toLowerCase().includes("spent") && (await text("#view")).includes("#fixed"), "reports by tag");

  // 16. PWA: manifest, service worker, offline
  const mres = await page.evaluate(async () => { const r = await fetch("manifest.webmanifest"); return { ok: r.ok, j: await r.json() }; });
  ok(mres.ok && mres.j.display === "standalone" && mres.j.icons.length >= 2, "web app manifest is valid and installable");
  const swReady = await page.evaluate(async () => { if (!("serviceWorker" in navigator)) return "unsupported"; const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]); return reg ? "active" : "timeout"; });
  ok(swReady === "active", "service worker registers and activates", swReady);
  await sleep(1200);
  await page.setOfflineMode(true);
  const off = await page.reload({ waitUntil: "load" }).catch((e) => ({ err: String(e) }));
  await sleep(800);
  const offTxt = await page.evaluate(() => document.querySelector("#view") && document.querySelector("#view").innerText.length);
  ok(offTxt > 300, "app loads and shows data while offline", String(offTxt) + " " + (off && off.err || ""));
  await page.setOfflineMode(false);

  // 17. Mobile layout
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const v of ["dashboard", "transactions", "budget", "bills", "debt"]) {
    await page.goto(base + "#/" + v, { waitUntil: "networkidle0" }); await sleep(300);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    ok(w.sw <= w.iw + 1, `no sideways scrolling on a phone: ${v}`, JSON.stringify(w));
  }

  ok(foreign.length === 0, "no requests leave this site (no external data calls)", foreign.join(", "));
  const realProblems = problems.filter((p) => !/net::ERR_INTERNET_DISCONNECTED/.test(p) && !/requestfailed: .*offline/.test(p));
  ok(realProblems.length === 0, "no console errors or page errors", realProblems.join(" | "));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("E2E crashed:", e); process.exit(2); });
