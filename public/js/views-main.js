// Views: dashboard, members, attendance, weekly menu.
import {
  api, esc, money, num, fmtDate, fmtDateTime, todayIso, addDaysIso, dayName, can, state,
  toast, field, openModal, confirmDialog, statusBadge, options,
} from './core.js';
import { icon } from './icons.js';

const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', staff: 'Staff', viewer: 'Viewer', custom: 'Custom' };
export { ROLE_LABEL };

// ---------- Dashboard ----------
function greetingWord() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

// Donut chart built from parts [{ value, color }]. Shows a value in the middle.
function donutChart(parts, centerTop, centerSub) {
  const C = 2 * Math.PI * 42;
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  let acc = 0;
  const segs = total > 0 ? parts.map((p) => {
    const v = Math.max(0, p.value);
    if (!v) return '';
    const len = (v / total) * C;
    const seg = `<circle cx="60" cy="60" r="42" fill="none" stroke="${p.color}" stroke-width="13" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" transform="rotate(-90 60 60)"/>`;
    acc += len;
    return seg;
  }).join('') : '';
  return `<div class="donut">
    <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="42" fill="none" stroke="var(--panel-3)" stroke-width="13"/>${segs}</svg>
    <div class="donut-center"><b>${esc(centerTop)}</b><small>${esc(centerSub)}</small></div>
  </div>`;
}

export async function renderDashboard(root, ctx) {
  const d = await api('/api/dashboard');
  const today = d.today || todayIso();
  const maxCat = Math.max(1, ...d.categories.map((c) => c.total));
  const catTotal = d.categories.reduce((s, c) => s + c.total, 0);
  const totalDue = d.totals.totalDue || 0;
  const totalPaid = d.totals.totalPaid || 0;
  const totalOut = d.totals.totalOutstanding || 0;
  const paidPct = totalDue > 0.005 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : 0;
  const duesCount = (d.statusCounts.unpaid || 0) + (d.statusCounts.partial || 0);
  const shortcuts = [
    ['/attendance', 'Attendance', 'Mark meals', 'calendar', 'attendance'],
    ['/bills?new=1', 'Add bill', 'New expense', 'plus', 'bills'],
    ['/payments', 'Payments', 'Record money', 'card', 'payments'],
    ['/members', 'Members', 'People and PINs', 'users', 'members'],
    ['/payment-due', 'Due list', 'Who still owes', 'clipboard', 'payment-due'],
    ['/menu', 'Weekly menu', 'Plan the week', 'utensils', 'menu'],
    ['/reports', 'Reports', 'Charts and CSV', 'chart', 'reports'],
    ['/inventory', 'Inventory', 'Stock levels', 'box', 'inventory'],
  ].filter((item) => can(item[4]));
  const headActions = [
    can('attendance') ? `<a class="btn btn-primary" href="/attendance">${icon('calendar')}Mark attendance</a>` : '',
    can('bills') ? `<a class="btn btn-ghost" href="/bills?new=1">${icon('plus')}Add bill</a>` : '',
    can('payments') ? `<a class="btn btn-ghost" href="/payments">${icon('card')}Record payment</a>` : '',
  ].filter(Boolean).join('');
  const week = d.attWeek || [];
  const maxAtt = Math.max(1, ...week.map((x) => Math.max(x.lunch || 0, x.dinner || 0)));
  const dows = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const weekLunch = week.reduce((s, x) => s + (x.lunch || 0), 0);
  const weekDinner = week.reduce((s, x) => s + (x.dinner || 0), 0);
  const payParts = [
    { value: d.statusCounts.paid || 0, color: 'var(--accent)' },
    { value: d.statusCounts.partial || 0, color: 'var(--warn)' },
    { value: d.statusCounts.unpaid || 0, color: 'var(--danger)' },
  ];
  const topDues = d.topDues || [];
  const duesMax = Math.max(1, ...topDues.map((r) => r.out));
  const name = state.me?.full_name || state.me?.username || 'Admin';
  root.innerHTML = `
    ${d.alerts.map((a) => `<div class="alert alert-${a.level === 'warning' ? 'warning' : 'info'}">${icon(a.level === 'warning' ? 'alertTriangle' : 'info')}<span>${esc(a.text)}</span></div>`).join('')}

    <div class="dash-hero">
      <div class="dash-hero-text">
        <span class="eyebrow">${icon('sparkles')}${esc(fmtDate(today))} · Cycle ${esc(d.cycle.key)} ${d.cycle.closed ? '<span class="badge badge-closed">Closed</span>' : '<span class="badge badge-open">Open</span>'}</span>
        <h2>${greetingWord()}, ${esc(name)}</h2>
        <p class="muted">${esc(d.cycle.label)} · ${d.billsCount} bill(s) recorded · ${d.members.active || 0} active member(s).</p>
      </div>
      <div class="dash-hero-actions">${headActions}</div>
    </div>

    <div class="grid grid-4" style="margin-top:14px">
      <div class="stat"><span class="stat-ico">${icon('users')}</span><span class="label">Active members</span><span class="value">${d.members.active || 0}</span><span class="sub">${d.members.total || 0} total members</span></div>
      <div class="stat"><span class="stat-ico">${icon('receipt')}</span><span class="label">Cycle due</span><span class="value">${esc(money(totalDue))}</span><span class="sub">${esc(d.cycle.label)}</span></div>
      <div class="stat good"><span class="stat-ico">${icon('wallet')}</span><span class="label">Collected</span><span class="value">${esc(money(totalPaid))}</span><span class="sub">Payments in this cycle</span></div>
      <div class="stat ${totalOut > 0 ? 'bad' : 'good'}"><span class="stat-ico">${icon('alertTriangle')}</span><span class="label">Outstanding</span><span class="value">${esc(money(totalOut))}</span><span class="sub">${duesCount} member(s) not fully paid</span></div>
    </div>

    <div class="dash-charts" style="margin-top:14px">
      <div class="card">
        <div class="card-head"><div><h2>Collection progress</h2><p>Paid against cycle due</p></div><span class="trend-chip ${paidPct >= 100 ? 'up' : ''}">${icon('trendingUp')}${paidPct}%</span></div>
        <div class="chart-split">
          ${donutChart([{ value: totalPaid, color: 'var(--accent)' }, { value: Math.max(0, totalDue - totalPaid), color: 'var(--danger)' }], `${paidPct}%`, 'collected')}
          <div class="legend-list">
            <div class="legend-row"><i class="dot" style="background:var(--accent)"></i><span>Collected</span><b>${esc(money(totalPaid))}</b></div>
            <div class="legend-row"><i class="dot" style="background:var(--danger)"></i><span>Outstanding</span><b>${esc(money(totalOut))}</b></div>
            <div class="legend-row"><i class="dot" style="background:var(--panel-3)"></i><span>Cycle due</span><b>${esc(money(totalDue))}</b></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h2>Attendance · last 7 days</h2><p>Meals marked each day</p></div></div>
        ${week.length ? `<div class="col-chart" role="img" aria-label="Attendance for the last 7 days">
          ${week.map((x) => {
            const dt = new Date(x.date + 'T00:00:00');
            return `<div class="col ${x.date === today ? 'today' : ''}" title="${esc(fmtDate(x.date))}: lunch ${x.lunch || 0}, dinner ${x.dinner || 0}"><div class="col-bars"><span class="col-bar lunch" style="height:${Math.round(((x.lunch || 0) / maxAtt) * 100)}%"></span><span class="col-bar dinner" style="height:${Math.round(((x.dinner || 0) / maxAtt) * 100)}%"></span></div><span class="col-lbl">${dows[dt.getDay()] || ''}</span></div>`;
          }).join('')}
        </div>
        <div class="chart-legend"><span><i class="dot" style="background:var(--accent)"></i>Lunch <b>${weekLunch}</b></span><span><i class="dot" style="background:var(--accent-2)"></i>Dinner <b>${weekDinner}</b></span><span class="muted">Today: lunch ${d.todayAtt.lunch || 0} · dinner ${d.todayAtt.dinner || 0}</span></div>` : '<div class="empty">No attendance data yet.</div>'}
      </div>

      <div class="card">
        <div class="card-head"><div><h2>Expense by category</h2><p>Debit bills in this cycle</p></div></div>
        ${d.categories.length ? d.categories.map((c) => {
          const pct = catTotal > 0 ? Math.round((c.total / catTotal) * 100) : 0;
          return `<div class="bar-row">
            <span>${esc(c.category)}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(3, Math.round((c.total / maxCat) * 100))}%"></div></div>
            <span class="num">${esc(money(c.total))} <small>${pct}%</small></span>
          </div>`;
        }).join('') + `<div class="chart-foot"><span>${d.categories.length} category(ies)</span><b>${esc(money(catTotal))}</b></div>` : '<div class="empty">No bills in this cycle yet.</div>'}
      </div>

      <div class="card">
        <div class="card-head"><div><h2>Payment status</h2><p>Members in the current cycle</p></div><a class="btn btn-ghost btn-sm" href="/payments">${icon('ledger')}Payments</a></div>
        <div class="chart-split">
          ${donutChart(payParts, String(d.members.total || 0), 'members')}
          <div class="legend-list">
            <div class="legend-row"><i class="dot" style="background:var(--accent)"></i><span>Paid</span><b>${d.statusCounts.paid || 0}</b></div>
            <div class="legend-row"><i class="dot" style="background:var(--warn)"></i><span>Partial</span><b>${d.statusCounts.partial || 0}</b></div>
            <div class="legend-row"><i class="dot" style="background:var(--danger)"></i><span>Unpaid</span><b>${d.statusCounts.unpaid || 0}</b></div>
          </div>
        </div>
        <div class="mini-stats">
          <div><small>Credits open</small><b>${d.credit.count}</b></div>
          <div><small>Credit outstanding</small><b>${esc(money(d.credit.outstanding))}</b></div>
          <div><small>Advance balance</small><b>${esc(money(d.advanceTotal))}</b></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head">
        <div><h2>Quick access</h2><p>Jump to the pages you use most</p></div>
      </div>
      <div class="shortcut-grid">
        ${shortcuts.map(([href, label, sub, ic]) => `<a class="shortcut" href="${href}"><span class="shortcut-ico">${icon(ic)}</span><span class="shortcut-txt"><b>${esc(label)}</b><small>${esc(sub)}</small></span>${icon('chevronRight', 'shortcut-arrow')}</a>`).join('') || '<div class="empty">No shortcuts for this account.</div>'}
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head">
        <div><h2>Current cycle ${esc(d.cycle.key)} ${d.cycle.closed ? '<span class="badge badge-closed">Closed</span>' : '<span class="badge badge-open">Open</span>'}</h2>
        <p>${esc(d.cycle.label)} · starts on day ${d.cycle.startDay} · ${d.billsCount} bill(s) recorded</p></div>
        <a class="btn btn-ghost btn-sm" href="/reports">${icon('chart')}Open reports</a>
      </div>
      <div class="grid grid-4">
        <div><small>Meal value</small><div><b>${esc(money(d.totals.totalMealValue))}</b></div></div>
        <div><small>Debit bills</small><div><b>${esc(money(d.totals.totalBills))}</b></div></div>
        <div><small>Opening dues carried</small><div><b>${esc(money(d.totals.totalOpening))}</b></div></div>
        <div><small>Members with dues</small><div><b>${duesCount}</b></div></div>
      </div>
    </div>

    <div class="split" style="margin-top:14px">
      <div class="card">
        <div class="card-head"><div><h2>Top outstanding dues</h2><p>Largest unpaid balances in this cycle</p></div><a class="btn btn-ghost btn-sm" href="/payment-due">${icon('clipboard')}Due list</a></div>
        ${topDues.length ? topDues.map((r) => `<div class="due-row">
          <div class="due-info"><b>${esc(r.name)}</b><small>Paid ${esc(money(r.paid))} of ${esc(money(r.due))}</small></div>
          <div class="due-meter"><div class="bar-track"><div class="bar-fill danger" style="width:${Math.max(4, Math.round((r.out / duesMax) * 100))}%"></div></div><span class="num">${esc(money(r.out))}</span></div>
        </div>`).join('') : '<div class="empty">No pending dues. Everyone is paid up.</div>'}
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Low stock items</h2></div><a class="btn btn-ghost btn-sm" href="/inventory">${icon('box')}Inventory</a></div>
        ${d.lowStock.length ? d.lowStock.map((i) => `<div class="notice-card notice-high"><b>${esc(i.item_name)}</b><div class="meta">${i.quantity} ${esc(i.unit)} left · minimum ${i.min_level}</div></div>`).join('') : '<div class="empty">Stock levels are fine.</div>'}
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head"><div><h2>Recent bills</h2></div><a class="btn btn-ghost btn-sm" href="/bills">${icon('receipt')}All bills</a></div>
      ${d.recentBills.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Title</th><th>Category</th><th class="num">Amount</th><th>Type</th></tr></thead>
        <tbody>${d.recentBills.map((b) => `<tr>
          <td>${esc(fmtDate(b.bill_date))}</td><td>${esc(b.title)}</td><td>${esc(b.category)}</td>
          <td class="num">${esc(money(b.amount))}</td>
          <td><span class="badge badge-${esc(b.bill_type)}">${esc(b.bill_type)}</span></td>
        </tr>`).join('')}</tbody></table></div>` : '<div class="empty">No bills yet.</div>'}
    </div>
  `;
}

// ---------- Members ----------
let memberSearch = '';
export async function renderMembers(root, ctx) {
  const data = await api('/api/members?search=' + encodeURIComponent(memberSearch));
  const writable = can('members', true);
  root.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <label class="field grow"><span>Search members</span><input id="member-search" type="search" placeholder="Name, phone, or bed" value="${esc(memberSearch)}"></label>
        ${writable ? `<button class="btn btn-primary" id="add-member">${icon('plus')}Add member</button>` : ''}
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Member</th><th>Room / Bed</th><th>Phone</th><th>Email</th><th>Joined</th><th>Status</th><th class="num">Advance</th><th>Actions</th></tr></thead>
        <tbody>
          ${data.members.map((m) => `<tr class="${m.is_active ? '' : 'row-dim'}">
            <td><b>${esc(m.name)}</b>${m.notes ? `<div><small>${esc(m.notes)}</small></div>` : ''}</td>
            <td>${esc(m.room_bed || '-')}</td>
            <td>${esc(m.phone || '-')}</td>
            <td>${esc(m.email || '-')}</td>
            <td>${esc(fmtDate(m.join_date))}</td>
            <td>${m.is_active ? '<span class="badge badge-open">Active</span>' : '<span class="badge badge-closed">Inactive</span>'}</td>
            <td class="num">${esc(money(m.advance_balance))}</td>
            <td><div class="actions">
              ${writable ? `<button class="btn btn-ghost btn-sm" data-edit="${m.id}" title="Edit" aria-label="Edit">${icon('edit')}</button>
              <button class="btn btn-ghost btn-sm" data-delete="${m.id}" title="Delete" aria-label="Delete">${icon('trash')}</button>` : '<span class="muted">View only</span>'}
            </div></td>
          </tr>`).join('') || '<tr><td colspan="8"><div class="empty">No members found.</div></td></tr>'}
        </tbody>
      </table></div>
      <p style="margin-top:12px"><small>Members sign in to the member portal with their name (or phone) and personal PIN. Default PIN for new members: ${esc(state.settings.portal_pin_default || '1234')}.</small></p>
    </div>`;

  const search = root.querySelector('#member-search');
  let timer;
  search.addEventListener('input', () => {
    memberSearch = search.value;
    clearTimeout(timer);
    timer = setTimeout(() => ctx.refresh(true), 300);
  });
  if (memberSearch && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }

  const memberForm = (m = null) => `
    <div class="form-grid">
      ${field('Full name', `<input name="name" required value="${esc(m?.name || '')}" placeholder="e.g. Ahmed Khan">`).replace('class="field"', 'class="field span-2"')}
      ${field('Phone', `<input name="phone" value="${esc(m?.phone || '')}" placeholder="501234567">`)}
      ${field('Email', `<input name="email" type="email" value="${esc(m?.email || '')}" placeholder="name@example.com">`)}
      ${field('Room / Bed', `<input name="room_bed" value="${esc(m?.room_bed || '')}" placeholder="Bed A-1">`)}
      ${field('Join date', `<input name="join_date" type="date" value="${esc(m?.join_date || todayIso())}">`)}
      ${field('Member portal PIN', `<input name="pin" inputmode="numeric" value="${esc(m?.pin || state.settings.portal_pin_default || '1234')}">`, '4 to 8 digits. The member uses this PIN with their name.')}
      ${field('Status', `<select name="is_active"><option value="1" ${!m || m.is_active ? 'selected' : ''}>Active</option><option value="0" ${m && !m.is_active ? 'selected' : ''}>Inactive</option></select>`)}
      ${field('Notes', `<textarea name="notes" placeholder="Optional notes">${esc(m?.notes || '')}</textarea>`).replace('class="field"', 'class="field span-2"')}
    </div>`;

  root.querySelector('#add-member')?.addEventListener('click', () => openModal({
    title: 'Add member', body: memberForm(), submitText: 'Add member',
    onSubmit: async (v) => { await api('/api/members', { method: 'POST', body: v }); toast('Member added.'); ctx.refresh(); },
  }));
  root.querySelectorAll('[data-edit]').forEach((btn) => btn.addEventListener('click', () => {
    const m = data.members.find((x) => x.id === Number(btn.dataset.edit));
    openModal({
      title: 'Edit member', body: memberForm(m), submitText: 'Save changes',
      onSubmit: async (v) => { await api(`/api/members/${m.id}`, { method: 'PUT', body: v }); toast('Member updated.'); ctx.refresh(); },
    });
  }));
  root.querySelectorAll('[data-delete]').forEach((btn) => btn.addEventListener('click', async () => {
    const m = data.members.find((x) => x.id === Number(btn.dataset.delete));
    if (!(await confirmDialog('Delete member', `Delete ${m.name}? This cannot be undone. If the member has history, set them to inactive instead.`, 'Delete', true))) return;
    try { await api(`/api/members/${m.id}`, { method: 'DELETE' }); toast('Member deleted.'); ctx.refresh(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

// ---------- Attendance ----------
let attDate = todayIso();
export async function renderAttendance(root, ctx) {
  let data = await api('/api/attendance?date=' + encodeURIComponent(attDate));
  const writable = can('attendance', true);
  // Auto-attendance: when a day has no marks yet, carry forward the previous day's marking so the user only adjusts changes.
  if (writable && data.members.length) {
    const hasAny = data.members.some((m) => m.lunch || m.dinner);
    if (!hasAny) {
      try {
        const prev = await api('/api/attendance?date=' + encodeURIComponent(addDaysIso(attDate, -1)));
        const prevMap = new Map((prev.members || []).map((m) => [m.id, m]));
        data.members = data.members.map((m) => {
          const p = prevMap.get(m.id);
          return p ? { ...m, lunch: p.lunch, dinner: p.dinner } : m;
        });
        data.lunchTotal = data.members.filter((m) => m.lunch).length;
        data.dinnerTotal = data.members.filter((m) => m.dinner).length;
      } catch (e) { /* ignore */ }
    }
  }
  const closed = false; // cycle closed state is enforced by the server on save
  root.innerHTML = `
    <div class="card">
      <div class="toolbar att-toolbar">
        <div class="att-nav">
          <button class="btn btn-ghost btn-sm att-step" id="att-prev" title="Previous day" aria-label="Previous day">${icon('chevronLeft')}</button>
          <label class="field"><span>Attendance date</span><input id="att-date" type="date" value="${esc(attDate)}"></label>
          <button class="btn btn-ghost btn-sm att-step" id="att-next" title="Next day" aria-label="Next day">${icon('chevronRight')}</button>
        </div>
        <div class="att-bulk">
          <button class="btn btn-ghost btn-sm" id="att-today" type="button">${icon('today')}Today</button>
          ${writable ? `<button class="btn btn-ghost btn-sm" id="att-toggle-all" type="button" aria-pressed="false">${icon('checkSquare')}<span>Mark all</span></button>` : ''}
        </div>
        <div class="grow"></div>
        <div class="att-cycle"><small>Cycle ${esc(data.cycle.key)} (${esc(data.cycle.label)})</small></div>
        ${writable ? `<span class="att-status" id="att-status" aria-live="polite">Auto-saves</span>` : ''}
      </div>
      ${!writable ? '<div class="alert alert-info">You have read-only access to attendance.</div>' : ''}
      <div class="table-wrap"><table>
        <thead><tr><th>Member</th><th>Room / Bed</th><th>Status</th><th>Lunch</th><th>Dinner</th></tr></thead>
        <tbody>
          ${data.members.map((m) => `<tr class="${m.is_active ? '' : 'row-dim'}">
            <td><b>${esc(m.name)}</b></td>
            <td>${esc(m.room_bed || '-')}</td>
            <td>${m.is_active ? '<span class="badge badge-open">Active</span>' : '<span class="badge badge-closed">Inactive</span>'}</td>
            <td><label class="att-check"><input type="checkbox" data-member="${m.id}" data-meal="lunch" ${m.lunch ? 'checked' : ''} ${!m.is_active || !writable ? 'disabled' : ''}> Lunch</label></td>
            <td><label class="att-check"><input type="checkbox" data-member="${m.id}" data-meal="dinner" ${m.dinner ? 'checked' : ''} ${!m.is_active || !writable ? 'disabled' : ''}> Dinner</label></td>
          </tr>`).join('') || '<tr><td colspan="5"><div class="empty">No members yet. Add members first.</div></td></tr>'}
        </tbody>
      </table></div>
      <p style="margin-top:12px"><small>Counted for ${esc(fmtDate(attDate))}: lunch ${data.lunchTotal} · dinner ${data.dinnerTotal}. Attendance auto-saves when you mark a meal; member shares update for cycle ${esc(data.cycle.key)}.</small></p>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="card-head"><div><h2>Attendance logs & reports</h2><p>Daily totals and member meal totals moved to a separate page.</p></div>
      <button class="btn btn-ghost btn-sm" id="att-open-log">${icon('book')}Open attendance log</button></div>
    </div>`;

  const setDate = (d) => { attDate = d; ctx.refresh(); };
  root.querySelector('#att-prev').addEventListener('click', () => setDate(addDaysIso(attDate, -1)));
  root.querySelector('#att-next').addEventListener('click', () => setDate(addDaysIso(attDate, 1)));
  root.querySelector('#att-today').addEventListener('click', () => setDate(todayIso()));
  root.querySelector('#att-date').addEventListener('change', (e) => { if (e.target.value) setDate(e.target.value); });
  root.querySelector('#att-open-log')?.addEventListener('click', () => navigate('/attendance-log'));

  // Auto-save attendance (no save button). A short delay groups rapid clicks.
  let saveTimer = null;
  const doSave = async () => {
    if (!writable) return;
    const records = [];
    for (const m of data.members) {
      if (!m.is_active) continue;
      const lunch = root.querySelector(`input[data-member="${m.id}"][data-meal="lunch"]`)?.checked ? 1 : 0;
      const dinner = root.querySelector(`input[data-member="${m.id}"][data-meal="dinner"]`)?.checked ? 1 : 0;
      records.push({ member_id: m.id, lunch, dinner });
    }
    if (!records.length) return;
    const status = root.querySelector('#att-status');
    if (status) status.textContent = 'Saving...';
    try {
      await api('/api/attendance', { method: 'POST', body: { date: attDate, records } });
      if (status) status.textContent = 'Saved';
    } catch (err) { if (status) status.textContent = 'Save failed'; toast(err.message, 'err'); }
  };
  const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(doSave, 350); };

  // One click marks every active member for lunch and dinner, and one more click unmarks them all.
  const bulkBtn = root.querySelector('#att-toggle-all');
  if (bulkBtn) {
    const activeBoxes = () => [...root.querySelectorAll('input[type="checkbox"][data-member]:not(:disabled)')];
    const syncBulk = () => {
      const list = activeBoxes();
      const all = list.length > 0 && list.every((b) => b.checked);
      bulkBtn.innerHTML = `${icon(all ? 'x' : 'checkSquare')}<span>${all ? 'Unmark all' : 'Mark all'}</span>`;
      bulkBtn.classList.toggle('btn-soft', all);
      bulkBtn.setAttribute('aria-pressed', all ? 'true' : 'false');
    };
    bulkBtn.addEventListener('click', () => {
      const list = activeBoxes();
      if (!list.length) return;
      const mark = !list.every((b) => b.checked);
      list.forEach((b) => { b.checked = mark; });
      syncBulk();
      toast(mark ? 'All active members marked.' : 'All active members unmarked.');
      scheduleSave();
    });
    root.querySelectorAll('input[type="checkbox"][data-member]').forEach((b) => {
      b.addEventListener('change', () => { syncBulk(); scheduleSave(); });
    });
    syncBulk();
  } else {
    root.querySelectorAll('input[type="checkbox"][data-member]').forEach((b) => b.addEventListener('change', scheduleSave));
  }
}

// ---------- Attendance log & reports (separate page) ----------
let attLogDate = todayIso();
export async function renderAttendanceLog(root, ctx) {
  const data = await api('/api/attendance?date=' + encodeURIComponent(attLogDate));
  root.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="att-nav">
          <button class="btn btn-ghost btn-sm att-step" id="attl-prev" aria-label="Previous day">${icon('chevronLeft')}</button>
          <label class="field"><span>Date</span><input id="attl-date" type="date" value="${esc(attLogDate)}"></label>
          <button class="btn btn-ghost btn-sm att-step" id="attl-next" aria-label="Next day">${icon('chevronRight')}</button>
        </div>
        <div class="grow"></div>
        <div class="att-cycle"><small>Cycle ${esc(data.cycle.key)} (${esc(data.cycle.label)})</small></div>
        <button class="btn btn-ghost btn-sm" id="attl-today">${icon('today')}Today</button>
      </div>
      <p style="margin-top:8px"><small>Lunch ${data.lunchTotal} · Dinner ${data.dinnerTotal} on ${esc(fmtDate(attLogDate))}.</small></p>
    </div>

    <div class="split" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><div><h2>Attendance log</h2><p>Daily totals for the cycle</p></div></div>
        ${data.log.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Date</th><th class="num">Lunch</th><th class="num">Dinner</th><th class="num">Records</th></tr></thead>
          <tbody>${data.log.map((l) => `<tr><td>${esc(fmtDate(l.attend_date))}</td>
            <td class="num">${l.lunch || 0}</td><td class="num">${l.dinner || 0}</td><td class="num">${l.records || 0}</td></tr>`).join('')}</tbody>
        </table></div>` : '<div class="empty">No attendance records in this cycle.</div>'}
      </div>
      <div class="card">
        <div class="card-head"><div><h2>Member meal totals</h2><p>Cycle ${esc(data.cycle.key)}</p></div></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Member</th><th class="num">Lunch</th><th class="num">Dinner</th></tr></thead>
          <tbody>${data.memberTotals.map((m) => `<tr><td>${esc(m.name)}</td><td class="num">${m.lunch}</td><td class="num">${m.dinner}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
    </div>`;

  const setDate = (d) => { attLogDate = d; ctx.refresh(); };
  root.querySelector('#attl-prev').addEventListener('click', () => setDate(addDaysIso(attLogDate, -1)));
  root.querySelector('#attl-next').addEventListener('click', () => setDate(addDaysIso(attLogDate, 1)));
  root.querySelector('#attl-today').addEventListener('click', () => setDate(todayIso()));
  root.querySelector('#attl-date').addEventListener('change', (e) => { if (e.target.value) setDate(e.target.value); });
}

// ---------- Weekly menu ----------
export async function renderMenu(root, ctx) {
  const { items, cycle } = await api('/api/menu');
  const writable = can('menu', true);
  const byDay = new Map();
  for (const it of items) {
    if (!byDay.has(it.day_of_week)) byDay.set(it.day_of_week, { lunch: null, dinner: null });
    byDay.get(it.day_of_week)[it.meal_type] = it;
  }
  const mealCell = (day, meal, item) => {
    if (!item) return `<div class="meal"><div class="meal-head"><span>${meal}</span></div><div class="meal-empty">Not planned yet${writable ? ` · <button class="link-btn" data-edit-meal="${day}:${meal}" title="Add ${meal}" aria-label="Add ${meal}">${icon('plus')}</button>` : ''}</div></div>`;
    return `<div class="meal">
      <div class="meal-head"><span>${meal}</span>
        ${writable ? `<span><button class="link-btn" data-edit-meal="${day}:${meal}" title="Edit" aria-label="Edit">${icon('edit')}</button> · <button class="link-btn danger" data-del-meal="${item.id}" title="Remove" aria-label="Remove">${icon('trash')}</button></span>` : ''}
      </div>
      <div class="dish">${esc(item.menu_name)}</div>
      ${item.description ? `<div class="desc">${esc(item.description)}</div>` : ''}
      ${item.estimated_cost ? `<div class="cost">Est. ${esc(money(item.estimated_cost))}</div>` : ''}
    </div>`;
  };
  root.innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <div class="card-head" style="margin-bottom:0">
        <div><h2>Weekly meal planner</h2><p>Lunch and dinner for Sunday to Saturday · week of ${esc(fmtDate(cycle.start))}${writable ? '' : ' · view only'}</p></div>
      </div>
    </div>
    <div class="menu-grid">
      ${[0, 1, 2, 3, 4, 5, 6].map((day) => {
        const m = byDay.get(day) || { lunch: null, dinner: null };
        return `<div class="day-card">
          <h3>${dayName(day)}<small>${byDay.has(day) ? '' : 'No meals'}</small></h3>
          ${mealCell(day, 'lunch', m.lunch)}
          ${mealCell(day, 'dinner', m.dinner)}
        </div>`;
      }).join('')}
    </div>`;

  const openMealModal = (day, meal) => {
    const item = byDay.get(day)?.[meal];
    openModal({
      title: `${item ? 'Edit' : 'Add'} ${meal} · ${dayName(day)}`,
      submitText: item ? 'Save changes' : 'Add meal',
      body: `<div class="form-grid">
        ${field('Meal', `<select name="meal_type"><option value="lunch" ${meal === 'lunch' ? 'selected' : ''}>Lunch</option><option value="dinner" ${meal === 'dinner' ? 'selected' : ''}>Dinner</option></select>`)}
        ${field('Day', `<select name="day_of_week">${options([0, 1, 2, 3, 4, 5, 6], day, [0, 1, 2, 3, 4, 5, 6].map(dayName))}</select>`)}
        ${field('Menu name', `<input name="menu_name" required value="${esc(item?.menu_name || '')}" placeholder="e.g. Chicken Biryani">`).replace('class="field"', 'class="field span-2"')}
        ${field('Description', `<input name="description" value="${esc(item?.description || '')}" placeholder="Short description">`).replace('class="field"', 'class="field span-2"')}
        ${field('Estimated cost', `<input name="estimated_cost" type="number" min="0" step="0.01" value="${esc(item?.estimated_cost ?? '')}" placeholder="0.00">`)}
      </div>`,
      onSubmit: async (v) => {
        await api('/api/menu', { method: 'POST', body: v });
        toast('Menu saved.');
        ctx.refresh();
      },
    });
  };
  root.querySelectorAll('[data-edit-meal]').forEach((b) => b.addEventListener('click', () => {
    const [day, meal] = b.dataset.editMeal.split(':');
    openMealModal(Number(day), meal);
  }));
  root.querySelectorAll('[data-del-meal]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Remove meal', 'Remove this meal from the weekly menu?', 'Remove', true))) return;
    try { await api(`/api/menu/${b.dataset.delMeal}`, { method: 'DELETE' }); toast('Meal removed.'); ctx.refresh(); }
    catch (e) { toast(e.message, 'err'); }
  }));
}

export { num, fmtDateTime, statusBadge };