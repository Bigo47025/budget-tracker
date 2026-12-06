// README screenshots from real headless Chrome: node scripts/screenshots.cjs [baseUrl]
const puppeteer = require("puppeteer-core");
const path = require("path"), fs = require("fs");
const base = (process.argv[2] || "http://127.0.0.1:8830/").replace(/\/?$/, "/");
const docs = path.resolve(__dirname, "../docs/screenshots");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(docs, { recursive: true });

(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] });
  const p = await b.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("dialog", (d) => d.accept());
  const shot = async (name, opts = {}) => {
    await p.evaluate(() => { document.querySelector("#toasts").innerHTML = ""; window.scrollTo(0, 0); });
    await sleep(150);
    await p.screenshot({ path: path.join(docs, name + ".png"), ...opts });
  };
  const go = async (v) => { await p.evaluate((h) => { location.hash = h; }, "#/" + v); await sleep(450); };

  await p.setViewport({ width: 1240, height: 900, deviceScaleFactor: 1 });
  await p.goto(base, { waitUntil: "networkidle0" });
  await sleep(300);
  await shot("welcome", { clip: { x: 0, y: 0, width: 1240, height: 520 } });
  await p.click("[data-act=load-sample]"); await sleep(600);
  await go("dashboard"); await shot("dashboard", { fullPage: true });
  await go("budget"); await shot("budget", { fullPage: true });
  await go("transactions"); await shot("transactions", { clip: { x: 0, y: 0, width: 1240, height: 900 } });
  await go("bills");
  await p.evaluate(() => document.querySelector(".day.has")?.click()); await sleep(300);
  await shot("bills", { fullPage: false, clip: { x: 0, y: 0, width: 1240, height: 980 } });
  await go("goals"); await shot("goals", { fullPage: true });
  await go("debt"); await shot("debt", { fullPage: true });
  await go("reports"); await p.evaluate(() => document.querySelector('[data-act="rep-tab"][data-tab="category"]').click()); await sleep(300); await shot("reports", { fullPage: true });
  await go("accounts"); await shot("accounts", { fullPage: true });

  // Split transaction form
  await go("transactions");
  await p.click("#fab"); await sleep(300);
  await p.type("#modal [name=amount]", "98.40");
  await p.type("#modal [name=payee]", "Maple Market");
  await p.evaluate(() => document.querySelector("#modal [name=split]").click()); await sleep(150);
  await p.select("#modal .split-row:nth-child(1) [name=s_cat]", "c-groc");
  await p.type("#modal .split-row:nth-child(1) [name=s_amt]", "73.40");
  await p.select("#modal .split-row:nth-child(2) [name=s_cat]", "c-hh");
  await p.type("#modal .split-row:nth-child(2) [name=s_amt]", "25");
  await sleep(200);
  await shot("split-form", { clip: { x: 300, y: 0, width: 640, height: 900 } });
  await p.evaluate(() => document.querySelector("#modal [data-act=close]").click());

  // CSV import mapping
  await p.click("[data-act=import-csv]"); await sleep(300);
  await (await p.$("#modal input[type=file]")).uploadFile(path.resolve(__dirname, "../tests/fixtures/bank-export.csv"));
  await p.waitForSelector("#modal .map-grid"); await sleep(300);
  await shot("import", { clip: { x: 200, y: 0, width: 840, height: 900 } });
  await p.evaluate(() => document.querySelector("#modal [data-act=close]").click());

  // Dark mode
  await p.evaluate(() => { const a = window.__budgetApp; a.state.settings.theme = "dark"; a.commit(); });
  await go("dashboard"); await shot("dark", { clip: { x: 0, y: 0, width: 1240, height: 900 } });
  await p.evaluate(() => { const a = window.__budgetApp; a.state.settings.theme = "light"; a.commit(); });
  await sleep(500);

  // Mobile
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(base + "#/dashboard", { waitUntil: "networkidle0" }); await sleep(400);
  await shot("mobile-dashboard", { clip: { x: 0, y: 0, width: 390, height: 844 } });
  await go("budget"); await shot("mobile-budget", { clip: { x: 0, y: 0, width: 390, height: 844 } });
  await go("transactions"); await shot("mobile-transactions", { clip: { x: 0, y: 0, width: 390, height: 844 } });
  await b.close();
  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "screenshots ok");
  process.exit(errors.length ? 1 : 0);
})();
