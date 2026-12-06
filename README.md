<div align="center">

![Budget Tracker dashboard with sample data: net worth, income vs spending, spending by category, and a cash-flow forecast](docs/dashboard.png)

[![Live](https://img.shields.io/badge/Live_app-GitHub_Pages-0d9488?style=flat-square)](https://bigo47025.github.io/budget-tracker/)
[![License](https://img.shields.io/badge/License-MIT-lightgrey?style=flat-square)](LICENSE)
![Free](https://img.shields.io/badge/Cost-%240_forever-16a34a?style=flat-square)
![No server](https://img.shields.io/badge/Data-stays_on_your_device-6366f1?style=flat-square)

</div>

# Budget Tracker

A free, private, full-featured personal budget tracker that runs **entirely in your browser**. There is no account to create, no server, no subscription, no ads and no tracking. Everything you enter is stored on your own device.

**[Open the live app](https://bigo47025.github.io/budget-tracker/)** · press **Load sample data** to explore with invented numbers.

## Your data stays on your device

- Data is saved in your browser’s **IndexedDB** (with a `localStorage` fallback). It never leaves the device.
- The app makes **no network requests** for your data and uses no external fonts, scripts, analytics or APIs. A strict Content-Security-Policy in `index.html` enforces `connect-src 'self'`, so the browser itself blocks anything else.
- Clearing your browser’s site data erases the budget, so use **Settings → Download JSON backup** now and then. **Restore** brings it back on any device.

## What you can do

| Area | Features |
| --- | --- |
| **Accounts** | Checking, savings, credit card and cash accounts with live balances, net worth, “adjust balance” to match your bank, close or delete accounts |
| **Transactions** | Add, edit, delete (with Undo), categories and subcategories, tags, notes, **split transactions** across categories (must balance to the cent), **transfers** between accounts, **recurring** bills and paychecks that post themselves |
| **Budgets** | Monthly budgets per category, **zero-based** (“every dollar has a job”), **rollover** envelopes (surplus only, or surplus and overspending), “left to spend” bars that turn amber at 80% and red when over |
| **Bills calendar** | Month calendar of due dates and paychecks, a 45-day “coming up” list, post-now for manual items, pause or edit any rule |
| **Savings goals** | Target, date, what you have saved, **required monthly amount**, projected finish at your planned pace, on-track badge |
| **Debt payoff planner** | **Snowball vs avalanche** side by side: debt-free date, total interest, interest saved, payoff order, and a chart against paying only minimums |
| **Dashboard** | Income vs spending, spending-by-category donut, net worth over time, **cash-flow forecast for 30 / 60 / 90 days**, alerts, upcoming bills, goals |
| **Reports** | By month, category or tag for any date range and account, drill into transactions, export the report as CSV |
| **Search & filters** | Text search plus account, category, tag, type, date range, amount range and “not cleared” filters |
| **Import / export** | **CSV import** with column mapping and presets for typical bank exports, duplicate detection and a preview, **CSV export**, **JSON backup and restore** |
| **Everything else** | Optional **passcode lock**, **dark and light** mode, phone-friendly layout, installable **PWA that works offline**, keyboard shortcut `n` for a new transaction |

## Screenshots

All screenshots are real headless-Chrome captures of the live app running on **invented sample data**.

| Budget (zero-based, rollover, left to spend) | Transactions |
| :---: | :---: |
| <img src="docs/budget.png" width="440" alt="Budget screen with envelopes, rollover and left-to-spend bars"> | <img src="docs/transactions.png" width="440" alt="Transactions list with search and filters"> |

| Bills calendar | Debt payoff: snowball vs avalanche |
| :---: | :---: |
| <img src="docs/bills.png" width="440" alt="Bills calendar and upcoming bills"> | <img src="docs/debt.png" width="440" alt="Snowball vs avalanche comparison with payoff dates and interest"> |

| Split transaction | CSV import with column mapping |
| :---: | :---: |
| <img src="docs/split-form.png" width="300" alt="Split transaction form that must balance"> | <img src="docs/import.png" width="440" alt="CSV import mapping and preview"> |

| Reports | Goals | Dark mode |
| :---: | :---: | :---: |
| <img src="docs/reports.png" width="290" alt="Spending by category report"> | <img src="docs/goals.png" width="290" alt="Savings goals with required monthly amounts"> | <img src="docs/dark.png" width="290" alt="Dashboard in dark mode"> |

| Phone: dashboard | Phone: budget | Phone: transactions |
| :---: | :---: | :---: |
| <img src="docs/mobile-dashboard.png" width="220" alt="Dashboard on a phone"> | <img src="docs/mobile-budget.png" width="220" alt="Budget on a phone"> | <img src="docs/mobile-transactions.png" width="220" alt="Transactions on a phone"> |

## Getting started

1. Open the app and press **Load sample data** to look around, or **Add my first account**.
2. Add accounts with today’s balances. For a credit card enter what you **owe**.
3. Add transactions by hand (press **+ Add** or `n`) or **import a CSV** from your bank.
4. Add your rent, subscriptions and paychecks once as **recurring** items. They post on their due dates and feed the calendar and forecast.
5. Set monthly budgets on the **Budget** tab until “still to assign” reaches zero.
6. Download a **JSON backup** every month or so.

### Money conventions

- Amounts are stored as **integer cents**, so there is no floating-point drift.
- Money out is negative, money in is positive. A credit card’s balance is negative when you owe money.
- **Transfers** are two linked transactions that net to zero. They never count as income or spending.
- Refunds into an expense category reduce that category’s spending.

### How the less obvious parts work

- **Rollover:** with *surplus only* an envelope carries what is left into next month. With *surplus and overspending* it also carries a shortfall. Rollover is calculated from your first transaction month.
- **Left to spend:** `carry-in + budget − spent`. The bar is amber from 80% used and red above 100%.
- **Cash-flow forecast:** starts from today’s checking + savings + cash, then applies your recurring items for the next 30/60/90 days, plus (optionally) a daily allowance equal to your average non-recurring cash spending over the last 90 days. Credit-card purchases are not double counted: add a recurring card payment and the forecast includes it.
- **Debt payoff:** every month, interest (`APR ÷ 12`) is added, all minimums are paid, and the rest of your monthly budget (extra plus the minimums of cleared debts) goes to the target debt. Snowball targets the smallest balance first, avalanche the highest APR. If payments cannot cover the interest the planner says so instead of looping forever.
- **CSV import:** supports a single Amount column or separate Debit/Credit columns, `,` `;` tab or `|` separators, quoted fields, US or day-first dates, a “flip signs” option for card exports that list purchases as positive, and skips rows already in the account.

### Passcode lock (basic)

You can hide the app behind a passcode. It is stored as a salted PBKDF2 hash and checked entirely in your browser. **This is a screen lock, not encryption.** The data in your browser is not encrypted, so it keeps casual snoopers out but not someone with technical access to the device. Use your device’s own login and disk encryption for real protection. There is no recovery if you forget it: clear the site’s data, or restore a backup.

### Install it like an app

Chrome and Edge show an install button in the address bar (or **Settings → Install as an app**). On iPhone use **Share → Add to Home Screen**. After the first visit it works offline.

## Tests

```bash
npm test                 # unit tests for the money math, CSV parsing and sample data (Node, no dependencies)
npm i --no-save puppeteer-core            # once, for the browser tests
node tests/e2e.cjs http://127.0.0.1:8080/ # end-to-end flows in headless Chrome (serve with: npm run serve)
node scripts/screenshots.cjs              # regenerates the README screenshots
```

The unit tests cover budgets and “left to spend” levels, rollover (none, surplus, all), split transactions, transfers, recurring schedules (including the 31st clamping to short months, biweekly, semi-monthly, leap days), auto-posting that never duplicates or resurrects deleted items, cash-flow forecasting, goal projections, and snowball vs avalanche (ordering, interest, payoff months, “never pays off”). The end-to-end test drives the real UI: accounts, add/edit/delete/undo, splits, transfers, recurring, budget bar states, goals, debts, CSV import, backup/restore, passcode, theme, offline mode, a phone-width layout check, and a check that **no request leaves the site**.

## Project layout

```
index.html, styles.css          the app shell
js/money.js                     all money math (pure, unit-tested)
js/csv.js, js/dates.js          CSV parsing/mapping and date helpers
js/store.js                     state, IndexedDB persistence, passcode hashing
js/view-*.js                    one file per screen
js/charts.js                    dependency-free SVG charts
js/sample.js                    invented demo data
sw.js, manifest.webmanifest     offline support and installability
tests/                          unit tests + browser tests
```

No frameworks, no build step, no dependencies. Serve the folder with any static file server.

## Honest caveats

- It is a planning tool, not financial advice. Interest and payoff figures are estimates that assume fixed rates and no new charges.
- There is no bank sync (that would need a server and your bank login). Import a CSV instead.
- Data lives in one browser on one device. To move it, download a backup and restore it elsewhere. Private-browsing windows erase it when closed.
- The sample data is entirely invented. Its names, shops and numbers are not real.

## License

[MIT](LICENSE). Free to use, copy and change.
