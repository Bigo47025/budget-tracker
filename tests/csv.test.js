import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../assets/js/csv.js";

test("parseCSV: quotes, commas, doubled quotes, embedded newline, BOM, CRLF", () => {
  const text = '\uFEFFDate,Description,Amount\r\n2026-03-01,"Coffee, large",-4.50\r\n2026-03-02,"He said ""hi""\nthere",10\r\n\r\n';
  const rows = C.parseCSV(text);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ["2026-03-01", "Coffee, large", "-4.50"]);
  assert.equal(rows[2][1], 'He said "hi"\nthere');
});

test("delimiter detection", () => {
  assert.equal(C.detectDelimiter("a;b;c\n1;2;3"), ";");
  assert.equal(C.detectDelimiter("a\tb\n1\t2"), "\t");
  assert.equal(C.parseCSV("a;b\n1;2")[1][1], "2");
});

test("toCSV round-trips awkward values", () => {
  const rows = [["a", "b,c", 'd"e', "line\nbreak", ""], ["1", 2, null, " pad", "x"]];
  assert.deepEqual(C.parseCSV(C.toCSV(rows)), rows.map((r) => r.map((v) => (v === null ? "" : String(v)))));
});

test("parseDate: ISO, US, day-first, 2-digit years, month names, invalid", () => {
  assert.equal(C.parseDate("2026-03-05"), "2026-03-05");
  assert.equal(C.parseDate("03/05/2026"), "2026-03-05");
  assert.equal(C.parseDate("3/5/26"), "2026-03-05");
  assert.equal(C.parseDate("25/03/2026"), "2026-03-25"); // only valid day-first
  assert.equal(C.parseDate("03/05/2026", "dmy"), "2026-05-03");
  assert.equal(C.parseDate("Mar 5, 2026"), "2026-03-05");
  assert.equal(C.parseDate("2026-02-30"), null);
  assert.equal(C.parseDate("hello"), null);
});

test("guessMapping finds typical columns", () => {
  const m = C.guessMapping(["Transaction Date", "Post Date", "Description", "Category", "Type", "Amount", "Memo"]);
  assert.equal(m.date, 0); assert.equal(m.description, 2); assert.equal(m.amount, 5); assert.equal(m.category, 3);
  const m2 = C.guessMapping(["Date", "Payee", "Debit", "Credit"]);
  assert.deepEqual([m2.date, m2.description, m2.debit, m2.credit, m2.amount], [0, 1, 2, 3, -1]);
});

test("mapRows: single amount column, debit/credit columns, invert, bad rows", () => {
  const rows = [["03/01/2026", "Maple Market", "-52.10"], ["03/02/2026", "Paycheck", "2,000.00"], ["nope", "x", "1"], ["03/03/2026", "y", ""]];
  const r = C.mapRows(rows, { date: 0, description: 1, amount: 2, debit: -1, credit: -1, category: -1, notes: -1 });
  assert.equal(r.drafts.length, 2);
  assert.equal(r.drafts[0].amount, -5210);
  assert.equal(r.drafts[1].amount, 200000);
  assert.equal(r.errors.length, 2);
  const inv = C.mapRows([["2026-03-01", "Shop", "20.00"]], { date: 0, description: 1, amount: 2, debit: -1, credit: -1, category: -1, notes: -1 }, { invert: true });
  assert.equal(inv.drafts[0].amount, -2000);
  const dc = C.mapRows([["2026-03-01", "Shop", "20.00", ""], ["2026-03-02", "Pay", "", "100.00"]], { date: 0, description: 1, amount: -1, debit: 2, credit: 3, category: -1, notes: -1 });
  assert.deepEqual(dc.drafts.map((d) => d.amount), [-2000, 10000]);
});

test("duplicate detection only flags rows that already exist", () => {
  const existing = [{ accountId: "a", date: "2026-03-01", amount: -450, payee: "Sunny Cafe" }];
  const drafts = [
    { date: "2026-03-01", amount: -450, payee: "sunny  cafe" },
    { date: "2026-03-01", amount: -450, payee: "Sunny Cafe" }, // a second identical coffee is real
    { date: "2026-03-02", amount: -450, payee: "Sunny Cafe" }
  ];
  assert.deepEqual(C.findDuplicates(existing, "a", drafts), [true, false, false]);
});
