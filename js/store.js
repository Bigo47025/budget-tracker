// State shape, defaults, and on-device persistence (IndexedDB, with a localStorage fallback).
// Nothing here ever makes a network request.
export const SCHEMA = 1;
const DB_NAME = "budget-tracker", STORE = "kv", KEY = "state", LS_KEY = "budget-tracker:state";

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID().slice(0, 13);
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

const exp = (id, name, parentId = null) => ({ id, name, type: "expense", parentId });
const inc = (id, name) => ({ id, name, type: "income", parentId: null });

export function defaultCategories() {
  return [
    inc("c-pay", "Paycheck"), inc("c-side", "Side income"), inc("c-int", "Interest & other income"),
    exp("c-house", "Housing"), exp("c-rent", "Rent / mortgage", "c-house"), exp("c-util", "Utilities", "c-house"), exp("c-net", "Internet & phone", "c-house"), exp("c-hins", "Home insurance", "c-house"),
    exp("c-food", "Food"), exp("c-groc", "Groceries", "c-food"), exp("c-rest", "Restaurants", "c-food"), exp("c-coffee", "Coffee & snacks", "c-food"),
    exp("c-trans", "Transportation"), exp("c-fuel", "Fuel", "c-trans"), exp("c-cins", "Car insurance", "c-trans"), exp("c-maint", "Maintenance & parking", "c-trans"),
    exp("c-med", "Medical"), exp("c-pharm", "Pharmacy", "c-med"), exp("c-doc", "Appointments", "c-med"),
    exp("c-fun", "Fun"), exp("c-stream", "Streaming & apps", "c-fun"), exp("c-games", "Games & hobbies", "c-fun"), exp("c-out", "Events & outings", "c-fun"),
    exp("c-shop", "Shopping"), exp("c-cloth", "Clothing", "c-shop"), exp("c-hh", "Household items", "c-shop"),
    exp("c-save", "Savings goals"),
    exp("c-debt", "Debt payments"), exp("c-fees", "Fees & interest", "c-debt"),
    exp("c-gift", "Gifts & giving"),
    exp("c-misc", "Everything else")
  ];
}

export function emptyState() {
  return {
    schema: SCHEMA,
    settings: { currency: "$", theme: "auto", plannedIncome: {}, plannedIncomeDefault: null, forecastEveryday: true, lastBackup: null },
    lock: null,
    accounts: [], categories: defaultCategories(), transactions: [], recurring: [],
    budgets: {}, goals: [], debts: [], debtExtra: 0,
    savedViews: [], sample: false
  };
}

/** Accept only a well-formed backup; fill in anything missing from older versions. */
export function normalizeState(raw) {
  if (!raw || typeof raw !== "object") throw new Error("That file is not a backup from this app.");
  if (!Array.isArray(raw.accounts) || !Array.isArray(raw.transactions)) throw new Error("This backup is missing accounts or transactions.");
  const s = emptyState();
  const out = { ...s, ...raw, settings: { ...s.settings, ...(raw.settings || {}) } };
  for (const k of ["accounts", "categories", "transactions", "recurring", "goals", "debts", "savedViews"]) if (!Array.isArray(out[k])) out[k] = s[k];
  if (!out.categories.length) out.categories = s.categories;
  if (typeof out.budgets !== "object" || !out.budgets) out.budgets = {};
  for (const t of out.transactions) {
    if (!t.id || !/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !Number.isInteger(t.amount)) throw new Error("A transaction in this backup is invalid (id, date or amount).");
    t.tags = Array.isArray(t.tags) ? t.tags : [];
  }
  out.schema = SCHEMA;
  return out;
}

/* ---------------------------------------------------------------- persistence */

function openDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("no indexedDB"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const backend = { name: "IndexedDB" };

export async function loadState() {
  try {
    const db = await openDB();
    const val = await new Promise((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(KEY);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    db.close();
    if (val) return normalizeState(val);
  } catch (e) {
    backend.name = "localStorage";
    try { const raw = localStorage.getItem(LS_KEY); if (raw) return normalizeState(JSON.parse(raw)); } catch { /* ignore */ }
  }
  try { const raw = localStorage.getItem(LS_KEY); if (raw && backend.name === "localStorage") return normalizeState(JSON.parse(raw)); } catch { /* ignore */ }
  return emptyState();
}

export async function saveState(state) {
  try {
    const db = await openDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(JSON.parse(JSON.stringify(state)), KEY);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
    backend.name = "IndexedDB";
    return true;
  } catch (e) {
    backend.name = "localStorage";
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); return true; } catch { return false; }
  }
}

export async function wipeState() {
  try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
  try {
    const db = await openDB();
    await new Promise((res) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(KEY); tx.oncomplete = res; tx.onerror = res; });
    db.close();
  } catch { /* ignore */ }
}

/* ---------------------------------------------------------------- passcode lock */
// Client-side only. It hides the screen; it does NOT encrypt what is stored in the browser.

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function hashPasscode(pass, saltHex) {
  if (!globalThis.crypto || !crypto.subtle) throw new Error("Passcode lock needs a secure (https) page.");
  const salt = saltHex ? new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" }, key, 256);
  return { salt: hex(salt), hash: hex(bits) };
}

export async function checkPasscode(pass, lock) {
  const { hash } = await hashPasscode(pass, lock.salt);
  return hash === lock.hash;
}
