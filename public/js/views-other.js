// Views: reports, inventory, notices, settings.
import {
  api, esc, money, fmtDate, fmtDateTime, todayIso, can, state, toast, field, openModal, confirmDialog, statusBadge,
} from './core.js';
import { icon } from './icons.js';
import { renderAttendanceLog } from './views-main.js';

const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', staff: 'Staff', viewer: 'Viewer', custom: 'Custom' };
const PANEL_LABEL = {
  dashboard: 'Dashboard', members: 'Members', attendance: 'Attendance', menu: 'Menu', bills: 'Bills', payments: 'Payments',
  'payment-due': 'Due List', advances: 'Advances', 'credit-payments': 'Credit Payments', reports: 'Reports', inventory: 'Inventory',
  notices: 'Notices', settings: 'Settings', users: 'Users & Roles',
};

// ---------- Reports ----------
let reportCycle = '';
export async function renderReports(root, ctx) {
  const data = await api('/api/reports' + (reportCycle ? `?cycle=${encodeURIComponent(reportCycle)}` : ''));
  reportCycle = data.cycle.key;
  const t = data.totals;
  const maxCat = Math.max(1, ...data.categories.map((c) => c.total));
  root.innerHTML = `
    <div class="card no-print">
      <div class="toolbar" style="margin-bottom:0">
        <label class="field"><span>Cycle</span><select id="rep-cycle">
          ${data.cycles.map((c) => `<option value="${esc(c.key)}" ${c.key === data.cycle.key ? 'selected' : ''}>${esc(c.key)} · ${esc(c.label)}${c.status === 'closed' ? ' (closed)' : ''}</option>`).join('')}
        </select></label>
        <label class="field"><span>Export CSV</span><select id="rep-export">
          <option value="members">Member ledger (this cycle)</option>
          <option value="categories">Category breakdown</option>
          <option value="entries">Payment entries</option>
          <option value="ledger">Full payment history (all cycles)</option>
        </select></label>
        <button class="btn btn-primary" id="rep-export-btn">${icon('download')}Download CSV</button>
        <button class="btn btn-ghost" id="rep-print">${icon('printer')}Print report</button>
        <div class="grow"></div>
        <a class="btn btn-ghost btn-sm" href="/api/backup/export">${icon('download')}Download JSON backup</a>
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head">
        <div><h2>Cycle report · ${esc(data.cycle.key)}</h2><p>${esc(data.cycle.label)} · ${data.closed ? 'Closed cycle' : 'Open cycle'} · currency ${esc(data.currency)}</p></div>
      </div>
      <div class="grid grid-4">
        <div class="stat"><span class="label">Opening dues</span><span class="value">${esc(money(t.totalOpening))}</span></div>
        <div class="stat"><span class="label">Total due</span><span class="value">${esc(money(t.totalDue))}</span></div>
        <div class="stat good"><span class="label">Collected</span><span class="value">${esc(money(t.totalPaid))}</span></div>
        <div class="stat ${t.totalOutstanding > 0 ? 'bad' : 'good'}"><span class="label">Outstanding</span><span class="value">${esc(money(t.totalOutstanding))}</span></div>
      </div>
    </div>

    <div class="grid grid-2" style="margin-top:14px;align-items:start">
      <div class="card">
        <div class="card-head"><div><h2>Category breakdown</h2><p>Debit bills in this cycle</p></div></div>
        ${data.categories.length ? data.categories.map((c) => `
          <div class="bar-row">
            <span>${esc(c.category)}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.total / maxCat) * 100)}%"></div></div>
            <span class="num">${esc(money(c.total))}</span>
          </div>`).join('') + `<div class="table-wrap" style="margin-top:12px"><table>
            <thead><tr><th>Category</th><th class="num">Bills</th><th class="num">Total</th></tr></thead>
            <tbody>${data.categories.map((c) => `<tr><td>${esc(c.category)}</td><td class="num">${c.count}</td><td class="num">${esc(money(c.total))}</td></tr>`).join('')}
            <tr><td><b>Total debit bills</b></td><td class="num"></td><td class="num"><b>${esc(money(data.categories.reduce((s, c) => s + c.total, 0)))}</b></td></tr></tbody>
          </table></div>` : '<div class="empty">No debit bills in this cycle.</div>'}
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Inactive members with pending dues</h2></div></div>
        ${data.inactivePending.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Member</th><th class="num">Due</th><th class="num">Paid</th><th class="num">Pending</th></tr></thead>
          <tbody>${data.inactivePending.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${esc(money(r.amount_due))}</td><td class="num">${esc(money(r.amount_paid))}</td><td class="num"><b>${esc(money(r.amount_due - r.amount_paid))}</b></td></tr>`).join('')}</tbody>
        </table></div>` : '<div class="empty">No pending dues for inactive members.</div>'}
        <div class="card-head" style="margin-top:16px"><div><h2>Open credit bills</h2></div></div>
        ${data.creditPayments.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Title</th><th class="num">Amount</th><th class="num">Paid</th><th class="num">Outstanding</th><th>Status</th></tr></thead>
          <tbody>${data.creditPayments.map((b) => `<tr><td>${esc(b.title)}</td><td class="num">${esc(money(b.amount))}</td><td class="num">${esc(money(b.credit_paid_amount))}</td><td class="num">${esc(money(b.credit_outstanding))}</td><td>${statusBadge(b.credit_status)}</td></tr>`).join('')}</tbody>
        </table></div>` : '<div class="empty">No open credit bills.</div>'}
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head"><div><h2>Member ledger</h2><p>Cycle ${esc(data.cycle.key)} shares, dues, and payments</p></div></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Member</th><th>Status</th><th class="num">Lunch</th><th class="num">Dinner</th><th class="num">Meal value</th><th class="num">Bill share</th><th class="num">Share</th><th class="num">Opening</th><th class="num">Due</th><th class="num">Paid</th><th class="num">Outstanding</th></tr></thead>
        <tbody>${data.rows.map((r) => `<tr class="${r.is_active ? '' : 'row-dim'}">
          <td><b>${esc(r.name)}</b><div><small>${esc(r.room_bed || '')}${r.is_active ? '' : ' · inactive'}</small></div></td>
          <td>${statusBadge(r.status)}</td>
          <td class="num">${r.lunch_count}</td><td class="num">${r.dinner_count}</td>
          <td class="num">${esc(money(r.meal_value))}</td><td class="num">${esc(money(r.bill_share))}</td>
          <td class="num">${esc(money(r.amount_due - r.opening_due))}</td><td class="num">${esc(money(r.opening_due))}</td>
          <td class="num">${esc(money(r.amount_due))}</td><td class="num">${esc(money(r.amount_paid))}</td>
          <td class="num"><b>${esc(money(Math.max(0, r.amount_due - r.amount_paid)))}</b></td>
        </tr>`).join('') || '<tr><td colspan="11"><div class="empty">No data for this cycle.</div></td></tr>'}</tbody>
        <tfoot><tr><th colspan="8">Totals</th><th class="num">${esc(money(t.totalDue))}</th><th class="num">${esc(money(t.totalPaid))}</th><th class="num">${esc(money(t.totalOutstanding))}</th></tr></tfoot>
      </table></div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head"><div><h2>Payment entries</h2><p>Recorded payments in this cycle</p></div></div>
      ${data.entries.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Member</th><th>Method</th><th>Reference</th><th>Notes</th><th class="num">Amount</th></tr></thead>
        <tbody>${data.entries.map((e) => `<tr><td>${esc(fmtDate(e.payment_date))}</td><td>${esc(e.name)}</td><td>${esc(e.payment_method)}</td><td>${esc(e.transaction_ref || '-')}</td><td>${esc(e.notes || '-')}</td><td class="num">${esc(money(e.amount))}</td></tr>`).join('')}</tbody>
      </table></div>` : '<div class="empty">No payments recorded in this cycle.</div>'}
    </div>`;

  root.querySelector('#rep-cycle').addEventListener('change', (e) => { reportCycle = e.target.value; ctx.refresh(); });
  root.querySelector('#rep-export-btn').addEventListener('click', () => {
    const type = root.querySelector('#rep-export').value;
    window.location.href = `/api/reports/export?cycle=${encodeURIComponent(data.cycle.key)}&type=${encodeURIComponent(type)}`;
  });
  root.querySelector('#rep-print').addEventListener('click', () => window.print());
}

// ---------- Inventory ----------
export async function renderInventory(root, ctx) {
  const data = await api('/api/inventory');
  const writable = can('inventory', true);
  root.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h2>Inventory</h2><p>${data.items.length} item(s) · ${data.lowStock} item(s) at or below minimum stock</p></div>
        ${writable ? `<button class="btn btn-primary" id="add-inv">${icon('plus')}Add item</button>` : ''}
      </div>
      ${data.items.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Item</th><th>Category</th><th class="num">Quantity</th><th>Unit</th><th class="num">Minimum</th><th>Status</th><th>Notes</th>${writable ? '<th>Actions</th>' : ''}</tr></thead>
        <tbody>${data.items.map((it) => {
          const low = it.min_level > 0 && it.quantity <= it.min_level;
          return `<tr>
            <td><b>${esc(it.item_name)}</b></td><td>${esc(it.category)}</td>
            <td class="num">${it.quantity}</td><td>${esc(it.unit)}</td><td class="num">${it.min_level}</td>
            <td>${low ? '<span class="badge badge-low">Low stock</span>' : '<span class="badge badge-ok">OK</span>'}</td>
            <td>${esc(it.notes || '-')}</td>
            ${writable ? `<td><div class="actions">
              <button class="btn btn-ghost btn-sm" data-edit="${it.id}" title="Edit" aria-label="Edit">${icon('edit')}</button>
              <button class="btn btn-ghost btn-sm" data-del="${it.id}" title="Delete" aria-label="Delete">${icon('trash')}</button>
            </div></td>` : ''}
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : '<div class="empty">No inventory items yet.</div>'}
    </div>`;

  const invForm = (it = null) => `<div class="form-grid">
    ${field('Item name', `<input name="item_name" required value="${esc(it?.item_name || '')}" placeholder="e.g. Rice">`).replace('class="field"', 'class="field span-2"')}
    ${field('Category', `<input name="category" value="${esc(it?.category || 'General')}" list="inv-cats"><datalist id="inv-cats"><option value="Food"><option value="Utilities"><option value="Household"><option value="Beverages"><option value="General"></datalist>`)}
    ${field('Unit', `<input name="unit" value="${esc(it?.unit || 'pcs')}" placeholder="kg, L, pcs">`)}
    ${field('Quantity', `<input name="quantity" type="number" min="0" step="0.01" required value="${esc(it?.quantity ?? 0)}">`)}
    ${field('Minimum level', `<input name="min_level" type="number" min="0" step="0.01" value="${esc(it?.min_level ?? 0)}">`)}
    ${field('Notes', `<input name="notes" value="${esc(it?.notes || '')}" placeholder="Optional">`).replace('class="field"', 'class="field span-2"')}
  </div>`;
  root.querySelector('#add-inv')?.addEventListener('click', () => openModal({
    title: 'Add inventory item', body: invForm(), submitText: 'Add item',
    onSubmit: async (v) => { await api('/api/inventory', { method: 'POST', body: v }); toast('Item added.'); ctx.refresh(); },
  }));
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const it = data.items.find((x) => x.id === Number(b.dataset.edit));
    openModal({
      title: 'Edit inventory item', body: invForm(it), submitText: 'Save changes',
      onSubmit: async (v) => { await api(`/api/inventory/${it.id}`, { method: 'PUT', body: v }); toast('Item updated.'); ctx.refresh(); },
    });
  }));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Delete item', 'Delete this inventory item?', 'Delete', true))) return;
    try { await api(`/api/inventory/${b.dataset.del}`, { method: 'DELETE' }); toast('Item deleted.'); ctx.refresh(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// ---------- Notices ----------
export async function renderNotices(root, ctx) {
  const data = await api('/api/notices');
  const writable = can('notices', true);
  root.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h2>Notices</h2><p>Notices appear on the public landing page and member portal.</p></div>
        ${writable ? `<button class="btn btn-primary" id="add-notice">${icon('plus')}Add notice</button>` : ''}
      </div>
      ${data.notices.length ? data.notices.map((n) => `
        <div class="notice-card notice-${esc(n.priority)}" style="padding:14px 16px">
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">
            <b>${esc(n.title)}</b>
            <span>${n.priority !== 'normal' ? `<span class="badge badge-${esc(n.priority)}">${esc(n.priority)}</span>` : ''}</span>
          </div>
          ${n.content ? `<p class="muted" style="margin:6px 0 0">${esc(n.content)}</p>` : ''}
          <div class="meta">${esc(fmtDateTime(n.created_at))}${n.created_by_name ? ' · by ' + esc(n.created_by_name) : ''}
            ${writable ? ` · <button class="link-btn" data-edit="${n.id}" title="Edit" aria-label="Edit">${icon('edit')}</button> · <button class="link-btn danger" data-del="${n.id}" title="Delete" aria-label="Delete">${icon('trash')}</button>` : ''}
          </div>
        </div>`).join('') : '<div class="empty">No notices yet.</div>'}
    </div>`;

  const noticeForm = (n = null) => `<div class="form-grid">
    ${field('Title', `<input name="title" required value="${esc(n?.title || '')}" placeholder="Notice title">`).replace('class="field"', 'class="field span-2"')}
    ${field('Priority', `<select name="priority"><option value="normal" ${n?.priority === 'normal' || !n ? 'selected' : ''}>Normal</option><option value="high" ${n?.priority === 'high' ? 'selected' : ''}>High</option><option value="urgent" ${n?.priority === 'urgent' ? 'selected' : ''}>Urgent</option></select>`)}
    ${field('Content', `<textarea name="content" placeholder="Notice details">${esc(n?.content || '')}</textarea>`).replace('class="field"', 'class="field span-2"')}
  </div>`;
  root.querySelector('#add-notice')?.addEventListener('click', () => openModal({
    title: 'Add notice', body: noticeForm(), submitText: 'Add notice',
    onSubmit: async (v) => { await api('/api/notices', { method: 'POST', body: v }); toast('Notice added.'); ctx.refresh(); },
  }));
  root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const n = data.notices.find((x) => x.id === Number(b.dataset.edit));
    openModal({
      title: 'Edit notice', body: noticeForm(n), submitText: 'Save changes',
      onSubmit: async (v) => { await api(`/api/notices/${n.id}`, { method: 'PUT', body: v }); toast('Notice updated.'); ctx.refresh(); },
    });
  }));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Delete notice', 'Delete this notice?', 'Delete', true))) return;
    try { await api(`/api/notices/${b.dataset.del}`, { method: 'DELETE' }); toast('Notice deleted.'); ctx.refresh(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// ---------- Settings ----------
let settingsTab = 'general';
export async function renderSettings(root, ctx) {
  const data = await api('/api/settings');
  const s = data.settings;
  const writable = can('settings', true);
  // Password and account management moved to More > Mess Owner.
  const tabs = [['general', 'Room & Branding'], ['attendance', 'Attendance log'], ['backup', 'Backup & Import'], ['activity', 'Activity Log']];
  if (!tabs.some(([k]) => k === settingsTab)) settingsTab = 'general';

  const dis = writable ? '' : 'disabled';
  let tabHtml = '';
  if (settingsTab === 'general') {
    tabHtml = `
      <div class="card">
        <div class="card-head"><div><h2>Room & branding</h2><p>${writable ? 'These values change labels, the theme, and how shares are calculated.' : 'You have read-only access to settings.'}</p></div></div>
        <form id="settings-form">
          <div class="form-grid">
            ${field('Room name', `<input name="room_name" value="${esc(s.room_name)}" ${dis}>`)}
            ${field('Application name', `<input name="app_name" value="${esc(s.app_name)}" ${dis}>`)}
            ${field('Currency code', `<input name="currency" value="${esc(s.currency)}" ${dis} placeholder="AED">`, 'Used in all money labels.')}
            ${field('Theme', `<select name="theme" ${dis}><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option></select>`)}
            ${field('Default meal cost', `<input name="default_meal_cost" type="number" min="0" step="0.01" value="${esc(s.default_meal_cost)}" ${dis}>`, 'Cost of one meal unit used for member shares.')}
            ${field('Lunch weight', `<input name="lunch_weight" type="number" min="0" step="0.1" value="${esc(s.lunch_weight)}" ${dis}>`, 'Meal units for one lunch.')}
            ${field('Dinner weight', `<input name="dinner_weight" type="number" min="0" step="0.1" value="${esc(s.dinner_weight)}" ${dis}>`, 'Meal units for one dinner.')}
            ${field('Cycle start day', `<input name="cycle_start_day" type="number" min="1" max="28" value="${esc(s.cycle_start_day)}" ${dis}>`, 'Day of the month when a mess cycle starts (1–28).')}
            ${field('Default portal PIN', `<input name="portal_pin_default" inputmode="numeric" value="${esc(s.portal_pin_default)}" ${dis}>`, 'PIN given to new members for the member portal.')}
            ${field('WhatsApp prefix', `<input name="whatsapp_prefix" value="${esc(s.whatsapp_prefix)}" ${dis}>`)}
            ${field('Primary color', `<input name="primary_color" type="color" value="${esc(s.primary_color)}" ${dis}>`)}
            ${field('Auto-close previous cycle', `<select name="auto_close_cycle" ${dis}><option value="1" ${s.auto_close_cycle === '1' ? 'selected' : ''}>Yes, close when the cycle ends</option><option value="0" ${s.auto_close_cycle === '0' ? 'selected' : ''}>No, close manually</option></select>`)}
          </div>
          <div style="margin-top:16px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            ${writable ? `<button class="btn btn-primary" type="submit">${icon('check')}Save settings</button>` : ''}
            <small>Current cycle: ${esc(data.cycle.key)} (${esc(data.cycle.label)})</small>
          </div>
        </form>
      </div>`;
  } else if (settingsTab === 'account') {
    tabHtml = `
      <div class="card">
        <div class="card-head"><div><h2>Change your password</h2><p>Signed in as <b>${esc(state.me.username)}</b> (${esc(ROLE_LABEL[state.me.role] || state.me.role)})</p></div></div>
        <form id="pw-form" style="max-width:460px">
          <div style="display:flex;flex-direction:column;gap:12px">
            ${field('Current password', '<input name="current_password" type="password" required autocomplete="current-password">')}
            ${field('New password', '<input name="new_password" type="password" required minlength="6" autocomplete="new-password">', 'At least 6 characters. Do not reuse the default password.')}
            ${field('Confirm new password', '<input name="confirm_password" type="password" required minlength="6" autocomplete="new-password">')}
            <div><button class="btn btn-primary" type="submit">Update password</button></div>
          </div>
        </form>
      </div>`;
  } else if (settingsTab === 'attendance') {
    tabHtml = `<div id="settings-attlog"></div>`;
  } else if (settingsTab === 'backup') {
    tabHtml = `
      <div class="card">
        <div class="card-head"><div><h2>Database backup</h2><p>Download a JSON copy of settings, members, bills, menu, payments, advances, attendance, inventory, and notices.</p></div></div>
        <a class="btn btn-primary" href="/api/backup/export">${icon('download')}Download JSON backup</a>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Import backup</h2><p>Import settings, members, menu, bills, advances, and attendance from a JSON backup. Existing records are kept; duplicates are skipped. Take a backup first.</p></div></div>
        ${writable ? `
        <div class="toolbar" style="margin-bottom:0">
          <label class="field grow"><span>Backup file (.json)</span><input type="file" id="import-file" accept=".json,application/json"></label>
          <button class="btn btn-primary" id="import-btn">${icon('upload')}Import backup</button>
        </div>` : '<div class="alert alert-info" style="margin:0">You need settings write permission to import a backup.</div>'}
      </div>`;
  } else if (settingsTab === 'users') {
    tabHtml = `
      <div class="card">
        <div class="card-head">
          <div><h2>User accounts & roles</h2><p>Admin has full access. Manager can do everything except users. Staff handles daily operations. Viewer is read-only. Custom uses selected panels.</p></div>
          <button class="btn btn-primary" id="add-user">+ Add account</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Username</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Access</th><th>Actions</th></tr></thead>
          <tbody>${data.users.map((u) => `<tr>
            <td><b>${esc(u.username)}</b>${u.id === state.me.id ? ' <span class="badge badge-open">You</span>' : ''}</td>
            <td>${esc(u.full_name || '-')}</td><td>${esc(u.email || '-')}</td>
            <td><span class="badge badge-credit">${esc(ROLE_LABEL[u.role] || u.role)}</span></td>
            <td>${u.is_active ? '<span class="badge badge-open">Active</span>' : '<span class="badge badge-closed">Disabled</span>'}</td>
            <td><small>${esc(u.panels.panels.map((p) => PANEL_LABEL[p] || p).join(', '))}</small></td>
            <td><div class="actions">
              <button class="btn btn-ghost btn-sm" data-edit-user="${u.id}" title="Edit" aria-label="Edit">${icon('edit')}</button>
              ${u.id === state.me.id ? '' : `<button class="btn btn-ghost btn-sm" data-del-user="${u.id}" title="Delete" aria-label="Delete">${icon('trash')}</button>`}
            </div></td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>`;
  } else {
    tabHtml = `
      <div class="card">
        <div class="card-head"><div><h2>Activity log</h2><p>Latest 30 administrative actions</p></div></div>
        ${data.logs.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Time (UTC)</th><th>User</th><th>Action</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>${data.logs.map((l) => `<tr>
            <td>${esc(fmtDateTime(l.created_at))}</td><td>${esc(l.username || 'system/auto')}</td>
            <td><span class="badge">${esc(l.action)}</span></td><td>${esc(l.details || '')}</td><td>${esc(l.ip || '')}</td>
          </tr>`).join('')}</tbody>
        </table></div>` : '<div class="empty">No activity logged yet.</div>'}
      </div>`;
  }

  root.innerHTML = `
    <div class="tabs no-print">${tabs.map(([k, label]) => `<button class="tab-btn ${k === settingsTab ? 'active' : ''}" data-tab="${k}">${esc(label)}</button>`).join('')}</div>
    ${tabHtml}`;

  if (settingsTab === 'attendance') {
    const host = root.querySelector('#settings-attlog');
    if (host) renderAttendanceLog(host, ctx);
  }
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { settingsTab = b.dataset.tab; ctx.refresh(); }));

  root.querySelector('#settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = Object.fromEntries(new FormData(form).entries());
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await api('/api/settings', { method: 'PUT', body: { settings: fd } });
      state.settings = { ...state.settings, ...res.settings };
      applyTheme(state.settings.theme);
      toast('Settings saved.');
      ctx.refresh();
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
  });

  root.querySelector('#pw-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const v = Object.fromEntries(new FormData(form).entries());
    if (v.new_password !== v.confirm_password) { toast('The new passwords do not match.', 'err'); return; }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await api('/api/change-password', { method: 'POST', body: { current_password: v.current_password, new_password: v.new_password } });
      toast('Password updated.');
      form.reset();
      if (state.me.must_change_password) { state.me.must_change_password = false; ctx.refresh(); }
    } catch (err) { toast(err.message, 'err'); }
    finally { btn.disabled = false; }
  });

  root.querySelector('#import-btn')?.addEventListener('click', async () => {
    const file = root.querySelector('#import-file').files[0];
    if (!file) { toast('Choose a JSON backup file first.', 'err'); return; }
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { toast('The file is not valid JSON.', 'err'); return; }
    const ok = await confirmDialog('Import backup', `Import "${file.name}"? Existing records are kept and duplicates are skipped. Take a backup first.`, 'Import');
    if (!ok) return;
    try {
      const res = await api('/api/backup/import', { method: 'POST', body: { data: parsed } });
      const c = res.counts;
      toast(`Import finished: ${c.members} members, ${c.menu} menu items, ${c.bills} bills, ${c.advances} advances, ${c.attendance} attendance rows. Skipped ${c.skipped}.`);
      ctx.refresh();
    } catch (err) { toast(err.message, 'err'); }
  });

}

// ---------- Mess owner (owner profile, accounts, and roles) ----------
export async function renderOwner(root, ctx) {
  const data = await api('/api/settings');
  const s = data.settings;
  const me = state.me;
  const canUsers = can('users');
  const writable = can('users', true);
  const owner = (data.users || []).find((u) => u.id === me.id) || me;
  const usersHtml = canUsers ? `
    <div class="card" style="margin-top:14px">
      <div class="card-head">
        <div><h2>Owner accounts & roles</h2><p>Admin has full access. Manager can do everything except users. Staff handles daily operations. Viewer is read-only. Custom uses selected panels.</p></div>
        ${writable ? `<button class="btn btn-primary" id="add-user">${icon('plus')}Add account</button>` : ''}
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Username</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${(data.users || []).map((u) => `<tr>
          <td><b>${esc(u.username)}</b>${u.id === me.id ? ' <span class="badge badge-open">You</span>' : ''}</td>
          <td>${esc(u.full_name || '-')}</td><td>${esc(u.email || '-')}</td>
          <td><span class="badge badge-credit">${esc(ROLE_LABEL[u.role] || u.role)}</span></td>
          <td>${u.is_active ? '<span class="badge badge-open">Active</span>' : '<span class="badge badge-closed">Disabled</span>'}</td>
          <td><div class="actions">
            ${writable ? `<button class="btn btn-ghost btn-sm" data-edit-user="${u.id}" title="Edit" aria-label="Edit">${icon('edit')}</button>` : '<span class="muted">View only</span>'}
            ${writable && u.id !== me.id ? `<button class="btn btn-ghost btn-sm" data-del-user="${u.id}" title="Delete" aria-label="Delete">${icon('trash')}</button>` : ''}
          </div></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>` : '';
  root.innerHTML = `
    <div class="card">
      <div class="card-head"><div><h2>Mess owner</h2><p>${esc(s.app_name || 'Room 308 Mess Manager')} · ${esc(s.room_name || 'Room 308')} · currency ${esc(s.currency || 'AED')}</p></div></div>
      <div class="grid grid-4">
        <div class="stat"><span class="label">Owner</span><span class="value name">${esc(owner.full_name || owner.username)}</span><span class="sub">${esc(ROLE_LABEL[owner.role] || owner.role)} · ${esc(owner.username)}</span></div>
        <div class="stat"><span class="label">Room</span><span class="value name">${esc(s.room_name || 'Room 308')}</span><span class="sub">Cycle starts on day ${esc(s.cycle_start_day || '10')}</span></div>
        <div class="stat"><span class="label">Currency</span><span class="value name">${esc(s.currency || 'AED')}</span><span class="sub">Cycle ${esc(data.cycle.key)}</span></div>
        <div class="stat"><span class="label">Accounts</span><span class="value">${data.users.length}</span><span class="sub">${data.users.filter((u) => u.is_active).length} active</span></div>
      </div>
      <div class="action-grid" style="margin-top:16px">
        <a class="btn btn-primary" href="/change-password">${icon('key')}Change password</a>
        <a class="btn btn-ghost" href="/member-portal" target="_blank" rel="noopener">${icon('user')}Member portal</a>
        ${state.apk?.available ? `<a class="btn btn-ghost" href="/download" target="_blank" rel="noopener">${icon('phone')}Android app</a>` : ''}
        <button class="btn btn-ghost" id="owner-logout" type="button">${icon('logout')}Sign out</button>
      </div>
    </div>
    ${usersHtml}`;

  root.querySelector('#owner-logout')?.addEventListener('click', async () => {
    try { await api('/api/logout', { method: 'POST' }); } catch { /* ignore */ }
    state.me = null;
    toast('Signed out.');
    ctx.navigate('/login');
  });
  if (canUsers) {
    root.querySelector('#add-user')?.addEventListener('click', () => openUserModal(null, data, ctx));
    root.querySelectorAll('[data-edit-user]').forEach((b) => b.addEventListener('click', () => {
      openUserModal(data.users.find((u) => u.id === Number(b.dataset.editUser)), data, ctx);
    }));
    root.querySelectorAll('[data-del-user]').forEach((b) => b.addEventListener('click', async () => {
      const u = data.users.find((x) => x.id === Number(b.dataset.delUser));
      if (!(await confirmDialog('Delete account', `Delete the account "${u.username}"? This cannot be undone.`, 'Delete', true))) return;
      try { await api(`/api/users/${u.id}`, { method: 'DELETE' }); toast('Account deleted.'); ctx.refresh(); }
      catch (e) { toast(e.message, 'err'); }
    }));
  }
}

export function openUserModal(user, data, ctx) {
  const isEdit = !!user;
  let custom = { panels: ['dashboard'], write: [] };
  try { custom = user?.role === 'custom' ? JSON.parse(user.permissions || '{}') : custom; } catch { custom = { panels: ['dashboard'], write: [] }; }
  const panels = data.panels.filter((p) => p !== 'users' || state.me.role === 'admin');
  const body = `<div class="form-grid">
    ${isEdit ? '' : field('Username', '<input name="username" required autocomplete="off" placeholder="e.g. manager1">')}
    ${field('Full name', `<input name="full_name" value="${esc(user?.full_name || '')}">`)}
    ${field('Email', `<input name="email" type="email" value="${esc(user?.email || '')}">`)}
    ${field('Role', `<select name="role">${['admin', 'manager', 'staff', 'viewer', 'custom'].map((r) => `<option value="${r}" ${user?.role === r ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select>`)}
    ${field(isEdit ? 'New password (optional)' : 'Password', `<input name="password" type="password" ${isEdit ? '' : 'required minlength="6"'} autocomplete="new-password" placeholder="${isEdit ? 'Leave blank to keep current' : 'At least 6 characters'}">`)}
    ${field('Status', `<select name="is_active"><option value="1" ${!user || user.is_active ? 'selected' : ''}>Active</option><option value="0" ${user && !user.is_active ? 'selected' : ''}>Disabled</option></select>`)}
  </div>
  <div id="custom-perms" style="${user?.role === 'custom' ? '' : 'display:none'}">
    <div class="field"><span>Custom panel permissions</span>
      <div class="table-wrap" style="margin-top:4px"><table>
        <thead><tr><th>Panel</th><th>View</th><th>Change</th></tr></thead>
        <tbody>${panels.map((p) => `<tr>
          <td>${esc(PANEL_LABEL[p] || p)}</td>
          <td><input type="checkbox" data-perm="panel" value="${p}" ${custom.panels?.includes(p) ? 'checked' : ''}></td>
          <td><input type="checkbox" data-perm="write" value="${p}" ${custom.write?.includes(p) ? 'checked' : ''}></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>
  </div>`;
  openModal({
    title: isEdit ? `Edit account · ${user.username}` : 'Add account', body, size: 'wide', submitText: isEdit ? 'Save changes' : 'Create account',
    onOpen: (form) => {
      const roleSel = form.querySelector('select[name="role"]');
      roleSel.addEventListener('change', () => { form.querySelector('#custom-perms').style.display = roleSel.value === 'custom' ? '' : 'none'; });
    },
    onSubmit: async (v, form) => {
      const payload = { ...v, is_active: v.is_active === '1' };
      if (payload.role === 'custom') {
        payload.panels = [...form.querySelectorAll('input[data-perm="panel"]:checked')].map((c) => c.value);
        const w = [...form.querySelectorAll('input[data-perm="write"]:checked')].map((c) => c.value).filter((p) => payload.panels.includes(p));
        payload.write = w;
      }
      if (isEdit && !payload.password) delete payload.password;
      if (isEdit) await api(`/api/users/${user.id}`, { method: 'PUT', body: payload });
      else await api('/api/users', { method: 'POST', body: payload });
      toast(isEdit ? 'Account updated.' : 'Account created.');
      ctx.refresh();
    },
  });
}

// Applies the dark or light theme. save=true keeps the choice on this device for the next visit.
export function applyTheme(theme, save = true) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  if (save) { try { localStorage.setItem('r308-theme', t); } catch { /* private mode */ } }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'light' ? '#F8FAFC' : '#0F172A');
}
