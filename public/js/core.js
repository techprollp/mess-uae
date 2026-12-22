// Shared client helpers: state, API wrapper, formatting, toasts, and modals.
import { icon } from './icons.js';

export const state = {
  me: null,
  settings: {},
  apk: { available: false },
  publicInfo: null,
  onUnauthorized: null,
};

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function money(n) {
  const cur = state.settings.currency || 'AED';
  return `${cur} ${Number(n || 0).toFixed(2)}`;
}

export function num(n) {
  return Number(n || 0).toFixed(2);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function fmtDateTime(v) {
  if (!v) return '';
  const d = new Date(String(v).replace(' ', 'T') + (String(v).endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return String(v);
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysIso(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function dayName(n) {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][Number(n)] || '';
}

export async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw Object.assign(new Error('Network error. Check your connection and try again.'), { status: 0 });
  }
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/me' && !path.startsWith('/api/login') && !path.startsWith('/api/portal/')) {
      state.onUnauthorized?.();
    }
    throw Object.assign(new Error(data.error || 'Request failed.'), { status: res.status, code: data.code });
  }
  return data;
}

export function can(panel, write = false) {
  const me = state.me;
  if (!me) return false;
  if (!me.panels?.includes(panel)) return false;
  return write ? !!me.write?.includes(panel) : true;
}

// Modern loading animation shown while a page or tab loads.
export function loaderHtml(label = 'Loading...') {
  return `<div class="loader" role="status" aria-live="polite"><span class="loader-orbit" aria-hidden="true"></span><span class="loader-text">${esc(label)}</span></div>`;
}

export function toast(message, type = 'ok') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, type === 'err' ? 5000 : 3000);
}

export function field(label, inputHtml, hint = '') {
  return `<label class="field"><span>${esc(label)}</span>${inputHtml}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
}

export function options(values, selected, labels = null) {
  return values.map((v, i) => `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(labels ? labels[i] : v)}</option>`).join('');
}

export function statusBadge(status) {
  const s = String(status || 'unpaid').toLowerCase();
  const label = s === 'partial' ? 'Partial' : s === 'paid' ? 'Paid' : s === 'no_dues' ? 'No dues' : 'Unpaid';
  return `<span class="badge badge-${esc(s)}">${label}</span>`;
}

// Adds labels to table cells so tables can turn into stacked cards on small screens.
export function decorateTables(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('table').forEach((table) => {
    if (table.dataset.decorated) return;
    table.dataset.decorated = '1';
    const wrap = table.closest('.table-wrap');
    if (wrap) wrap.classList.add('cardify');
    table.classList.add('cardify-table');
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    table.querySelectorAll('tbody tr').forEach((tr) => {
      const tds = [...tr.children].filter((c) => c.tagName === 'TD');
      if (!tds.length) return;
      if (tds.length === 1 && tds[0].hasAttribute('colspan')) { tds[0].classList.add('cell-empty'); return; }
      tds.forEach((td, i) => {
        if (headers[i]) td.setAttribute('data-label', headers[i]);
        // Hide cells with no visible content (for example an empty status cell) in card mode.
        if (!td.textContent.trim() && !td.querySelector('img, input, select, textarea, button, a, .badge, .att-check')) td.classList.add('cell-blank');
      });
      // Pick a title cell: the first cell with bold text (name, title), else the first cell.
      let titleIdx = tds.findIndex((td, i) => i <= 1 && td.querySelector('b'));
      if (titleIdx < 0) titleIdx = 0;
      tds[titleIdx].classList.add('cell-title');
      // Cells that hold buttons become an action bar at the bottom of the card.
      tds.forEach((td) => {
        const hasBtn = td.querySelector('button, .actions');
        const onlyText = td.textContent.replace(/\s+/g, ' ').trim();
        if (hasBtn && onlyText.length < 80) td.classList.add('cell-actions');
      });
    });
  });
}

// Opens a dialog with a form. onSubmit(values, form, close) may be async and may throw to keep it open.
export function openModal({ title, body, submitText = 'Save', cancelText = 'Cancel', onSubmit = null, size = '', onOpen = null, danger = false }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${size ? 'modal-' + size : ''}" role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
        </div>
        <form class="modal-form" novalidate>
          <div class="modal-body">${body}</div>
          <div class="modal-foot">
            <button type="button" class="btn btn-ghost" data-close>${esc(cancelText)}</button>
            ${onSubmit ? `<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${esc(submitText)}</button>` : ''}
          </div>
        </form>
      </div>`;
    document.body.appendChild(wrap);
    decorateTables(wrap);
    const form = wrap.querySelector('form');
    let closed = false;
    const close = (value = null) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(null); });
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => close(null)));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit) return;
      const values = Object.fromEntries(new FormData(form).entries());
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const keepOpen = await onSubmit(values, form, close);
        if (keepOpen !== false) close(values);
      } catch (err) {
        toast(err.message || 'Something went wrong.', 'err');
        if (btn) btn.disabled = false;
      }
    });
    if (onOpen) onOpen(form, close);
    // Do not auto-focus inputs on touch devices: that opens the on-screen keyboard by default.
    // The keyboard opens only when the user taps an input field.
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (!coarse) {
      const first = form.querySelector('input:not([type=hidden]):not([type=checkbox]), select, textarea');
      if (first) setTimeout(() => first.focus(), 30);
    }
  });
}

export function confirmDialog(title, message, confirmText = 'Confirm', danger = false) {
  return openModal({
    title,
    body: `<p class="confirm-text">${esc(message)}</p>`,
    submitText: confirmText,
    danger,
    onSubmit: async () => true,
  }).then((v) => v !== null);
}

export function setBusy(el, busy) {
  if (!el) return;
  el.querySelectorAll('button, input, select, textarea').forEach((c) => { c.disabled = busy; });
}