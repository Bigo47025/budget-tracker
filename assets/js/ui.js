// Small UI helpers shared by every view: escaping, modal, toast, event registries, downloads.
import { esc } from "./charts.js";
export { esc };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Views register handlers here; one delegated listener per event type (see app.js).
export const acts = {}, forms = {}, changes = {}, inputs = {};

export function toast(msg, { label, onAction, ms = 5000 } = {}) {
  const host = $("#toasts");
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button" class="link">${esc(label)}</button>` : ""}`;
  if (label) el.querySelector("button").onclick = () => { onAction && onAction(); el.remove(); };
  host.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

let modalCleanup = null;
export function openModal(title, html, { wide = false, onClose } = {}) {
  const d = $("#modal");
  $(".modal-title", d).textContent = title;
  $(".modal-body", d).innerHTML = html;
  d.classList.toggle("wide", wide);
  modalCleanup = onClose || null;
  if (!d.open) d.showModal();
  const first = $("input:not([type=hidden]):not([type=file]), select, textarea", $(".modal-body", d));
  if (first && !matchMedia("(pointer: coarse)").matches) first.focus();
}
export function setModalBody(html) { $(".modal-body", $("#modal")).innerHTML = html; }
export function closeModal() {
  const d = $("#modal");
  if (d.open) d.close();
}
export function wireModal() {
  const d = $("#modal");
  d.addEventListener("close", () => { if (modalCleanup) { const f = modalCleanup; modalCleanup = null; f(); } });
  d.addEventListener("click", (e) => { if (e.target === d) closeModal(); });
}

export function download(filename, text, mime = "text/plain") {
  const blob = new Blob([text], { type: mime + ";charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const val = (form, name) => (form.elements[name] ? form.elements[name].value : "");
export const checked = (form, name) => !!(form.elements[name] && form.elements[name].checked);

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function options(list, selected, { empty } = {}) {
  return (empty !== undefined ? `<option value="">${esc(empty)}</option>` : "") +
    list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(selected) ? " selected" : ""}>${esc(l)}</option>`).join("");
}
