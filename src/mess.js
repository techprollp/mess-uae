// Mess cycle calculations: member shares, payment sync, carried dues, cycle close/reopen.
import { db, getSetting, logActivity } from './db.js';
import { round2, isoDate, cycleFromKey, resolveCycle, shiftCycleKey, recentCycleKeys } from './lib.js';

export class MessError extends Error {}

export async function getStartDay() {
  const n = Number(await getSetting('cycle_start_day', '10'));
  return Number.isFinite(n) && n >= 1 && n <= 28 ? Math.floor(n) : 10;
}

export async function currentCycle() {
  return resolveCycle(isoDate(), await getStartDay());
}

export async function getMealConfig() {
  const rows = await db.prepare("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ('default_meal_cost','lunch_weight','dinner_weight')").all();
  const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));
  return {
    cost: Number(map.default_meal_cost ?? '15') || 0,
    lunchWeight: Number(map.lunch_weight ?? '1') || 0,
    dinnerWeight: Number(map.dinner_weight ?? '1') || 0,
  };
}

export async function isCycleClosed(key) {
  const row = await db.prepare('SELECT status FROM cycles WHERE cycle_key = ?').get(key);
  return !!row && row.status === 'closed';
}

function deriveStatus(due, paid) {
  if (paid >= due - 0.005) return 'paid';
  if (paid > 0.005) return 'partial';
  return 'unpaid';
}

async function hasCycleActivity(key, startDayIn) {
  const startDay = startDayIn ?? (await getStartDay());
  const cycle = cycleFromKey(key, startDay);
  if (!cycle) return false;
  const [bills, att, entries] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS c FROM bills WHERE month_year = ?').get(key),
    db.prepare('SELECT COUNT(*) AS c FROM attendance WHERE attend_date BETWEEN ? AND ?').get(cycle.start, cycle.end),
    db.prepare('SELECT COUNT(*) AS c FROM payment_entries WHERE month_year = ?').get(key),
  ]);
  return bills.c > 0 || att.c > 0 || entries.c > 0;
}

function previousUnpaidMap(rows) {
  const map = new Map();
  for (const r of rows) map.set(r.member_id, round2(Math.max(0, r.amount_due - r.amount_paid)));
  return map;
}

export async function calculateCycleShares(cycleKey) {
  const startDay = await getStartDay();
  const cycle = cycleFromKey(cycleKey, startDay);
  if (!cycle) throw new MessError('Invalid cycle key');
  const prevKey = shiftCycleKey(cycleKey, -1, startDay);
  const [mealConfig, members, att, bills, prevRows, paidRows, closedRow] = await Promise.all([
    getMealConfig(),
    db.prepare('SELECT * FROM members ORDER BY is_active DESC, name COLLATE NOCASE').all(),
    db.prepare(`SELECT member_id, COALESCE(SUM(lunch), 0) AS lunch, COALESCE(SUM(dinner), 0) AS dinner
      FROM attendance WHERE attend_date BETWEEN ? AND ? GROUP BY member_id`).all(cycle.start, cycle.end),
    db.prepare("SELECT * FROM bills WHERE month_year = ? AND bill_type = 'debit' ORDER BY bill_date, id").all(cycleKey),
    db.prepare('SELECT member_id, amount_due, amount_paid FROM payments WHERE month_year = ?').all(prevKey),
    db.prepare('SELECT member_id, COALESCE(SUM(amount), 0) AS paid FROM payment_entries WHERE month_year = ? GROUP BY member_id').all(cycleKey),
    db.prepare('SELECT status FROM cycles WHERE cycle_key = ?').get(cycleKey),
  ]);
  const { cost, lunchWeight, dinnerWeight } = mealConfig;
  const active = members.filter((m) => m.is_active);
  const byId = new Map();

  for (const m of members) {
    byId.set(m.id, {
      member_id: m.id, name: m.name, room_bed: m.room_bed, phone: m.phone, is_active: m.is_active,
      lunch_count: 0, dinner_count: 0, meals: 0, meal_value: 0, bill_share: 0, share: 0,
      opening_due: 0, amount_due: 0, amount_paid: 0, status: 'unpaid',
    });
  }

  let totalMeals = 0;
  for (const a of att) {
    const row = byId.get(a.member_id);
    if (!row) continue;
    row.lunch_count = a.lunch;
    row.dinner_count = a.dinner;
    row.meals = round2(a.lunch * lunchWeight + a.dinner * dinnerWeight);
    row.meal_value = round2(row.meals * cost);
    totalMeals += row.meals;
  }

  let totalBills = 0;
  for (const b of bills) {
    totalBills = round2(totalBills + b.amount);
    let targets;
    if (b.target_scope === 'specific') {
      targets = String(b.target_members || '').split(',').map((s) => Number(s.trim())).filter((id) => byId.has(id));
      if (!targets.length) targets = active.map((m) => m.id);
    } else {
      targets = active.map((m) => m.id);
    }
    if (!targets.length) continue;
    const cut = round2(b.amount / targets.length);
    for (const id of targets) {
      const row = byId.get(id);
      if (row) row.bill_share = round2(row.bill_share + cut);
    }
  }

  for (const [memberId, unpaid] of previousUnpaidMap(prevRows)) {
    const row = byId.get(memberId);
    if (row) row.opening_due = unpaid;
  }

  for (const p of paidRows) {
    const row = byId.get(p.member_id);
    if (row) row.amount_paid = round2(p.paid);
  }

  const rows = [];
  for (const row of byId.values()) {
    row.share = round2(row.meal_value + row.bill_share);
    row.amount_due = round2(row.opening_due + row.share);
    row.amount_paid = round2(row.amount_paid);
    row.status = deriveStatus(row.amount_due, row.amount_paid);
    const hasValue = row.meals > 0 || row.bill_share > 0 || row.opening_due > 0 || row.amount_paid > 0;
    if (row.is_active || hasValue) rows.push(row);
  }

  const totals = {
    totalMeals: round2(totalMeals),
    totalMealValue: round2(rows.reduce((s, r) => s + r.meal_value, 0)),
    totalBills: round2(totalBills),
    totalShares: round2(rows.reduce((s, r) => s + r.share, 0)),
    totalOpening: round2(rows.reduce((s, r) => s + r.opening_due, 0)),
    totalDue: round2(rows.reduce((s, r) => s + r.amount_due, 0)),
    totalPaid: round2(rows.reduce((s, r) => s + r.amount_paid, 0)),
  };
  totals.totalOutstanding = round2(totals.totalDue - totals.totalPaid);
  totals.activeMembers = active.length;

  return { cycle, closed: !!closedRow && closedRow.status === 'closed', rows, totals };
}

export async function syncPaymentsFromShares(cycleKey) {
  const startDay = await getStartDay();
  const cycle = cycleFromKey(cycleKey, startDay);
  if (!cycle) throw new MessError('Invalid cycle key');
  const prevKey = shiftCycleKey(cycleKey, -1, startDay);
  const [closed, prevActive] = await Promise.all([isCycleClosed(cycleKey), hasCycleActivity(prevKey, startDay)]);
  if (closed) return readCycleData(cycleKey);

  if (prevActive) await syncPaymentsFromShares(prevKey);

  const data = await calculateCycleShares(cycleKey);
  const stmts = [];
  const keep = new Set();
  for (const r of data.rows) {
    stmts.push(db.q(`INSERT INTO payments (member_id, month_year, opening_due, amount_due, amount_paid, status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(member_id, month_year) DO UPDATE SET
        opening_due = excluded.opening_due, amount_due = excluded.amount_due,
        amount_paid = excluded.amount_paid, status = excluded.status, updated_at = datetime('now')`,
      r.member_id, cycleKey, r.opening_due, r.amount_due, r.amount_paid, r.status));
    keep.add(r.member_id);
  }
  const existing = await db.prepare('SELECT member_id FROM payments WHERE month_year = ?').all(cycleKey);
  for (const e of existing) {
    if (!keep.has(e.member_id)) {
      stmts.push(db.q('DELETE FROM payments WHERE member_id = ? AND month_year = ?', e.member_id, cycleKey));
    }
  }
  if (stmts.length) await db.batch(stmts);
  return readCycleData(cycleKey);
}

export async function getCycleData(cycleKey, { sync = true } = {}) {
  const cycle = cycleFromKey(cycleKey, await getStartDay());
  if (!cycle) throw new MessError('Invalid cycle key');
  if (sync && !(await isCycleClosed(cycleKey))) await syncPaymentsFromShares(cycleKey);
  return readCycleData(cycleKey);
}

async function readCycleData(cycleKey) {
  const [startDay, rows, closedRow, debitRow] = await Promise.all([
    getStartDay(),
    db.prepare(`SELECT p.*, m.name, m.room_bed, m.phone, m.is_active,
      COALESCE((SELECT SUM(a.amount) FROM advances a WHERE a.member_id = p.member_id), 0) AS advance_balance
      FROM payments p JOIN members m ON m.id = p.member_id
      WHERE p.month_year = ? ORDER BY m.is_active DESC, m.name COLLATE NOCASE`).all(cycleKey),
    db.prepare('SELECT * FROM cycles WHERE cycle_key = ?').get(cycleKey),
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS t FROM bills WHERE month_year = ? AND bill_type = 'debit'").get(cycleKey),
  ]);
  const cycle = cycleFromKey(cycleKey, startDay);
  const debitBills = debitRow.t;
  const totals = {
    totalOpening: round2(rows.reduce((s, r) => s + r.opening_due, 0)),
    totalDue: round2(rows.reduce((s, r) => s + r.amount_due, 0)),
    totalPaid: round2(rows.reduce((s, r) => s + r.amount_paid, 0)),
    totalBills: round2(debitBills),
  };
  totals.totalShares = round2(totals.totalDue - totals.totalOpening);
  totals.totalMealValue = round2(totals.totalShares - totals.totalBills);
  totals.totalOutstanding = round2(totals.totalDue - totals.totalPaid);
  return {
    cycle,
    closed: !!closedRow && closedRow.status === 'closed',
    closed_at: closedRow ? closedRow.closed_at : '',
    rows,
    totals,
  };
}

export async function recordPayment({ member_id, month_year, amount, payment_date, payment_method, transaction_ref, notes }, adminId) {
  const key = month_year || (await currentCycle()).key;
  if (await isCycleClosed(key)) throw new MessError('This cycle is closed. Reopen it before recording payments.');
  const amt = round2(amount);
  if (!(amt > 0)) throw new MessError('Payment amount must be greater than zero.');
  const member = await db.prepare('SELECT id FROM members WHERE id = ?').get(Number(member_id));
  if (!member) throw new MessError('Member not found.');
  await db.prepare(`INSERT INTO payment_entries (member_id, month_year, amount, payment_date, payment_method, transaction_ref, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(Number(member_id), key, amt, payment_date || isoDate(), payment_method || 'cash', transaction_ref || '', notes || '', adminId ?? null);
  await syncPaymentsFromShares(key);
  return getCycleData(key);
}

export async function settleCycle(cycleKey, adminId, ip = '') {
  const startDay = await getStartDay();
  const cycle = cycleFromKey(cycleKey, startDay);
  if (!cycle) throw new MessError('Invalid cycle key');
  if (await isCycleClosed(cycleKey)) throw new MessError('This cycle is already closed.');
  const data = await syncPaymentsFromShares(cycleKey);
  await db.prepare(`INSERT INTO cycles (cycle_key, status, closed_at, closed_by) VALUES (?, 'closed', datetime('now'), ?)
    ON CONFLICT(cycle_key) DO UPDATE SET status = 'closed', closed_at = datetime('now'), closed_by = excluded.closed_by`)
    .run(cycleKey, adminId ?? null);
  await logActivity(adminId, 'cycle.close', `Closed cycle ${cycleKey}; outstanding ${data.totals.totalOutstanding}`, ip);
  const nextKey = shiftCycleKey(cycleKey, 1, startDay);
  await syncPaymentsFromShares(nextKey);
  return { closed: await getCycleData(cycleKey), next: await getCycleData(nextKey) };
}

export async function reopenCycle(cycleKey, adminId, ip = '') {
  const cycle = cycleFromKey(cycleKey, await getStartDay());
  if (!cycle) throw new MessError('Invalid cycle key');
  if (!(await isCycleClosed(cycleKey))) throw new MessError('This cycle is already open.');
  await db.prepare("UPDATE cycles SET status = 'open', closed_at = '', closed_by = NULL WHERE cycle_key = ?").run(cycleKey);
  await logActivity(adminId, 'cycle.reopen', `Reopened cycle ${cycleKey}`, ip);
  await syncPaymentsFromShares(cycleKey);
  const nextKey = shiftCycleKey(cycleKey, 1, await getStartDay());
  await syncPaymentsFromShares(nextKey);
  return { reopened: await getCycleData(cycleKey), next: await getCycleData(nextKey) };
}

export async function maybeAutoCloseCycle() {
  const rows = await db.prepare("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ('auto_close_cycle','cycle_start_day')").all();
  const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));
  if ((map.auto_close_cycle ?? '1') !== '1') return;
  const today = isoDate();
  const sd = Number(map.cycle_start_day);
  const startDay = Number.isFinite(sd) && sd >= 1 && sd <= 28 ? Math.floor(sd) : 10;
  const cur = resolveCycle(today, startDay);
  const prevKey = shiftCycleKey(cur.key, -1, startDay);
  const [closed, active] = await Promise.all([isCycleClosed(prevKey), hasCycleActivity(prevKey, startDay)]);
  if (closed || !active) return;
  try { await settleCycle(prevKey, null, 'auto'); } catch { /* do not break page loads */ }
}

export async function cycleList(count = 12) {
  const startDay = await getStartDay();
  const keys = recentCycleKeys(isoDate(), startDay, count);
  const cur = (await currentCycle()).key;
  const rows = await db.prepare('SELECT cycle_key, status FROM cycles').all();
  const statusByKey = new Map(rows.map((r) => [r.cycle_key, r.status]));
  const activity = await Promise.all(keys.map((k) => hasCycleActivity(k, startDay)));
  return keys.map((k, i) => ({
    ...cycleFromKey(k, startDay), status: statusByKey.get(k) || 'open', is_current: k === cur, has_activity: activity[i],
  }));
}

export async function memberLedger() {
  return db.prepare(`SELECT p.member_id, m.name, m.room_bed, m.is_active, p.month_year,
      p.opening_due, p.amount_due, p.amount_paid, p.status
    FROM payments p JOIN members m ON m.id = p.member_id
    ORDER BY p.month_year DESC, m.name COLLATE NOCASE`).all();
}
