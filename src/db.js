// Cloudflare D1 database: schema, default settings, and first-run demo seed data.
// The D1 binding is attached once per Worker isolate with bindDb(env.DB).
import { isoDate, addDays, resolveCycle } from './lib.js';

let D1 = null;
export function bindDb(d1) { D1 = d1; }

function clean(params) {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

class Statement {
  constructor(sql, params = []) { this.sql = sql; this.params = params; }
  bind(...params) { return new Statement(this.sql, params); }
  toD1() { return D1.prepare(this.sql).bind(...clean(this.params)); }
  async all(...params) {
    const r = await D1.prepare(this.sql).bind(...clean([...this.params, ...params])).all();
    return r.results || [];
  }
  async get(...params) {
    const row = await D1.prepare(this.sql).bind(...clean([...this.params, ...params])).first();
    return row || undefined;
  }
  async run(...params) {
    const r = await D1.prepare(this.sql).bind(...clean([...this.params, ...params])).run();
    return { changes: r.meta?.changes ?? 0, lastInsertRowid: r.meta?.last_row_id ?? 0 };
  }
  async first(...params) {
    const r = await D1.prepare(this.sql).bind(...clean([...this.params, ...params])).all();
    return (r.results || [])[0];
  }
}

// db.prepare(sql).all/get/run(...params) run at once.
// db.q(sql, ...params) makes a pending statement for db.batch(), which runs all in one transaction.
export const db = {
  prepare(sql) { return new Statement(sql); },
  q(sql, ...params) { return new Statement(sql, params); },
  async batch(items) {
    const results = await D1.batch(items.map((s) => s.toD1()));
    return results.map((r) => ({
      changes: r.meta?.changes ?? 0,
      lastInsertRowid: r.meta?.last_row_id ?? 0,
      results: r.results || [],
    }));
  },
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'viewer',
    permissions TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    room_bed TEXT NOT NULL DEFAULT '',
    join_date TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    pin TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day_of_week INTEGER NOT NULL,
    meal_type TEXT NOT NULL CHECK (meal_type IN ('lunch','dinner')),
    menu_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    estimated_cost REAL NOT NULL DEFAULT 0,
    week_start TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    amount REAL NOT NULL DEFAULT 0,
    bill_type TEXT NOT NULL DEFAULT 'debit' CHECK (bill_type IN ('debit','credit')),
    credit_status TEXT NOT NULL DEFAULT 'unpaid',
    credit_paid_date TEXT NOT NULL DEFAULT '',
    credit_paid_amount REAL NOT NULL DEFAULT 0,
    is_locked INTEGER NOT NULL DEFAULT 0,
    locked_at TEXT NOT NULL DEFAULT '',
    locked_by INTEGER,
    bill_date TEXT NOT NULL,
    month_year TEXT NOT NULL DEFAULT '',
    paid_by TEXT NOT NULL DEFAULT '',
    receipt_path TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    target_scope TEXT NOT NULL DEFAULT 'all',
    target_members TEXT NOT NULL DEFAULT '',
    created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    month_year TEXT NOT NULL,
    opening_due REAL NOT NULL DEFAULT 0,
    amount_due REAL NOT NULL DEFAULT 0,
    amount_paid REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'unpaid',
    payment_date TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT '',
    transaction_ref TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (member_id, month_year)
  )`,
  `CREATE TABLE IF NOT EXISTS payment_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    month_year TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    payment_date TEXT NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    transaction_ref TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS advances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    amount REAL NOT NULL DEFAULT 0,
    advance_date TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Advance',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    attend_date TEXT NOT NULL,
    lunch INTEGER NOT NULL DEFAULT 0,
    dinner INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (member_id, attend_date)
  )`,
  `CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    quantity REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'pcs',
    min_level REAL NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    priority TEXT NOT NULL DEFAULT 'normal',
    created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS cycles (
    cycle_key TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'open',
    closed_at TEXT NOT NULL DEFAULT '',
    closed_by INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    username TEXT NOT NULL,
    success INTEGER NOT NULL DEFAULT 0,
    attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_bills_month ON bills(month_year)',
  'CREATE INDEX IF NOT EXISTS idx_payments_month ON payments(month_year)',
  'CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(attend_date)',
];

export const DEFAULT_SETTINGS = {
  room_name: 'Room 308',
  roomNo: 'Room 308',
  app_name: 'Room 308 Mess Manager',
  currency: 'AED',
  default_meal_cost: '15.00',
  whatsapp_prefix: '971',
  theme: 'light',
  cycle_start_day: '10',
  cycle_mode: 'auto',
  auto_close_cycle: '1',
  primary_color: '#059669',
  theme_preset: 'emerald',
  font_family: 'inter',
  card_radius: '16',
  lunch_weight: '1',
  dinner_weight: '1',
  portal_pin_default: '1234',
  logo_path: '',
};

export const ADMIN_PANELS = [
  'dashboard', 'members', 'attendance', 'menu', 'bills', 'payments',
  'payment-due', 'advances', 'credit-payments', 'reports', 'inventory',
  'notices', 'settings', 'users',
];

export const ROLE_DEFAULTS = {
  admin: { panels: ADMIN_PANELS, write: ADMIN_PANELS },
  manager: {
    panels: ADMIN_PANELS.filter((p) => p !== 'users'),
    write: ADMIN_PANELS.filter((p) => p !== 'users' && p !== 'settings'),
  },
  staff: {
    panels: ['dashboard', 'members', 'attendance', 'menu', 'bills', 'inventory', 'notices'],
    write: ['attendance', 'menu', 'inventory', 'bills'],
  },
  viewer: {
    panels: ADMIN_PANELS.filter((p) => p !== 'users'),
    write: [],
  },
  custom: { panels: ['dashboard'], write: [] },
};

// ---------- password hashing (PBKDF2-SHA256, WebCrypto) ----------
const PBKDF2_ITERATIONS = 100000;
const enc = new TextEncoder();

function toB64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function fromB64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!(iterations > 0)) return false;
  try {
    const test = await pbkdf2(password, fromB64(parts[2]), iterations);
    return sameBytes(test, fromB64(parts[3]));
  } catch { return false; }
}

const defaultPwCache = new Map();
export async function isDefaultPassword(stored) {
  const key = String(stored || '');
  if (!key) return false;
  if (!defaultPwCache.has(key)) {
    if (defaultPwCache.size >= 64) defaultPwCache.clear();
    defaultPwCache.set(key, await verifyPassword('admin123', key));
  }
  return defaultPwCache.get(key);
}

export async function getSetting(key, fallback = '') {
  const row = await db.prepare('SELECT setting_value FROM settings WHERE setting_key = ?').get(key);
  return row ? row.setting_value : fallback;
}

export async function setSetting(key, value) {
  await db.prepare(`INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`)
    .run(key, String(value ?? ''));
}

export async function logActivity(adminId, action, details = '', ip = '') {
  try {
    await db.prepare('INSERT INTO activity_logs (admin_id, action, details, ip) VALUES (?, ?, ?, ?)')
      .run(adminId ?? null, action, String(details).slice(0, 500), ip || '');
  } catch { /* logging must never break a request */ }
}

export function getRoleDefaults(role) {
  return ROLE_DEFAULTS[role] || ROLE_DEFAULTS.viewer;
}

export function getUserPanels(admin) {
  if (!admin) return { panels: [], write: [] };
  if (admin.role === 'custom') {
    let custom = {};
    try { custom = JSON.parse(admin.permissions || '{}'); } catch { custom = {}; }
    const panels = Array.isArray(custom.panels) ? custom.panels.filter((p) => ADMIN_PANELS.includes(p)) : ['dashboard'];
    const write = Array.isArray(custom.write) ? custom.write.filter((p) => panels.includes(p)) : [];
    return { panels: panels.length ? panels : ['dashboard'], write };
  }
  const d = getRoleDefaults(admin.role);
  return { panels: [...d.panels], write: [...d.write] };
}

export function hasPermission(admin, panel, write = false) {
  if (!admin) return false;
  if (!panel) return true;
  const { panels, write: w } = getUserPanels(admin);
  if (!panels.includes(panel)) return false;
  return write ? w.includes(panel) : true;
}

async function seed() {
  const stmts = [];
  const put = (key, value) => stmts.push(db.q(
    `INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(setting_key) DO NOTHING`, key, value));
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) put(k, v);

  stmts.push(db.q(`INSERT OR IGNORE INTO admins (username, password_hash, full_name, email, role, is_active)
    VALUES (?, ?, ?, ?, 'admin', 1)`, 'admin', await hashPassword('admin123'), 'Administrator', 'admin@room308.local'));

  const today = isoDate();
  const startDay = Number(DEFAULT_SETTINGS.cycle_start_day);
  const cycle = resolveCycle(today, startDay);

  const members = [
    ['Ahmed Khan', '501234567', 'ahmed@example.com', 'Bed A-1', '2024-01-10'],
    ['Bilal Rahman', '502345678', 'bilal@example.com', 'Bed A-2', '2024-02-10'],
    ['Faisal Noor', '503456789', 'faisal@example.com', 'Bed B-1', '2024-03-10'],
    ['Imran Sheikh', '504567890', 'imran@example.com', 'Bed B-2', '2024-06-10'],
    ['Omar Farooq', '505678901', 'omar@example.com', 'Bed C-1', '2024-09-10'],
    ['Yusuf Ali', '506789012', 'yusuf@example.com', 'Bed C-2', '2025-01-10'],
  ];
  for (const m of members) {
    stmts.push(db.q('INSERT INTO members (name, phone, email, room_bed, join_date, is_active, pin) VALUES (?, ?, ?, ?, ?, 1, ?)',
      ...m, DEFAULT_SETTINGS.portal_pin_default));
  }

  const menu = [
    [0, 'lunch', 'Chicken Biryani', 'Spiced rice with chicken and raita', 28],
    [0, 'dinner', 'Daal Chawal', 'Lentil curry with steamed rice', 14],
    [1, 'lunch', 'Aloo Gosht', 'Mutton and potato curry with roti', 26],
    [1, 'dinner', 'Mixed Vegetable', 'Seasonal vegetables with roti', 12],
    [2, 'lunch', 'Chana Pulao', 'Chickpea rice with salad', 16],
    [2, 'dinner', 'Chicken Karahi', 'Tomato and ginger chicken curry', 30],
    [3, 'lunch', 'Daal Fry', 'Fried lentils with rice', 13],
    [3, 'dinner', 'Egg Curry', 'Boiled eggs in onion gravy', 15],
    [4, 'lunch', 'Beef Pulao', 'Rice with beef and shorba', 30],
    [4, 'dinner', 'Bhindi Masala', 'Okra curry with roti', 14],
    [5, 'lunch', 'Chicken Haleem', 'Slow-cooked wheat and chicken', 25],
    [5, 'dinner', 'Palak Paneer', 'Spinach with cottage cheese and roti', 18],
    [6, 'lunch', 'Nihari', 'Slow-cooked beef stew with naan', 32],
    [6, 'dinner', 'Chicken Pasta', 'Creamy pasta with chicken', 22],
  ];
  for (const m of menu) {
    stmts.push(db.q('INSERT INTO menu_items (day_of_week, meal_type, menu_name, description, estimated_cost, week_start) VALUES (?, ?, ?, ?, ?, ?)',
      ...m, cycle.start));
  }

  const bills = [
    ['Weekly groceries', 'Food', 420.0, 'debit', 'unpaid', addDays(cycle.start, 1), 'Cash', 'Rice, flour, oil and spices', 'all', ''],
    ['Cooking gas cylinder', 'Utilities', 180.0, 'debit', 'unpaid', addDays(cycle.start, 2), 'Ahmed Khan', '', 'all', ''],
    ['Water filter service', 'Utilities', 60.0, 'debit', 'unpaid', addDays(cycle.start, 3), 'Bilal Rahman', '', 'all', ''],
    ['Internet bill', 'Utilities', 120.0, 'debit', 'unpaid', addDays(cycle.start, 4), 'Faisal Noor', '', 'all', ''],
    ['Fresh vegetables', 'Food', 150.0, 'debit', 'unpaid', addDays(cycle.start, 5), 'Cash', '', 'specific', '1,2,3'],
    ['Cleaning supplies', 'Household', 85.5, 'debit', 'unpaid', addDays(cycle.start, 6), 'Omar Farooq', '', 'all', ''],
    ['Rice supplier credit', 'Food', 200.0, 'credit', 'unpaid', addDays(cycle.start, 2), 'Supplier', 'To settle at month end', 'all', ''],
  ];
  for (const b of bills) {
    stmts.push(db.q(`INSERT INTO bills (title, category, amount, bill_type, credit_status, bill_date, month_year, paid_by, notes, target_scope, target_members, created_by)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, id FROM admins WHERE username = 'admin'`,
      b[0], b[1], b[2], b[3], b[4], b[5], cycle.key, b[6], b[7], b[8], b[9]));
  }

  let cursor = cycle.start;
  let i = 0;
  while (cursor <= today && i < 60) {
    for (let mi = 0; mi < members.length; mi++) {
      const h = (mi * 7 + i * 5 + 3) % 10;
      stmts.push(db.q(`INSERT INTO attendance (member_id, attend_date, lunch, dinner)
        SELECT id, ?, ?, ? FROM members WHERE name = ?
        ON CONFLICT(member_id, attend_date) DO UPDATE SET lunch = excluded.lunch, dinner = excluded.dinner`,
        cursor, h < 8 ? 1 : 0, h % 10 < 6 ? 1 : 0, members[mi][0]));
    }
    cursor = addDays(cursor, 1);
    i++;
  }

  stmts.push(db.q(`INSERT INTO advances (member_id, amount, advance_date, category, notes)
    SELECT id, ?, ?, ?, ? FROM members WHERE name = 'Ahmed Khan'`, 100, cycle.start, 'Advance', 'Monthly advance'));
  stmts.push(db.q(`INSERT INTO advances (member_id, amount, advance_date, category, notes)
    SELECT id, ?, ?, ?, ? FROM members WHERE name = 'Bilal Rahman'`, 50, addDays(cycle.start, 2), 'Advance', ''));

  const inv = [
    ['Rice', 'Food', 25, 'kg', 10, ''], ['Wheat flour', 'Food', 15, 'kg', 8, ''],
    ['Cooking oil', 'Food', 6, 'L', 3, ''], ['Red lentils', 'Food', 8, 'kg', 4, ''],
    ['Cooking gas', 'Utilities', 1, 'cylinder', 1, 'Spare cylinder needed'],
    ['Dish soap', 'Household', 3, 'bottles', 2, ''], ['Toilet paper', 'Household', 12, 'rolls', 6, ''],
    ['Tea', 'Beverages', 2, 'kg', 1, ''],
  ];
  for (const r of inv) {
    stmts.push(db.q('INSERT INTO inventory (item_name, category, quantity, unit, min_level, notes) VALUES (?, ?, ?, ?, ?, ?)', ...r));
  }
  stmts.push(db.q(`INSERT INTO notices (title, content, priority, created_by, created_at)
    SELECT ?, ?, ?, id, ? FROM admins WHERE username = 'admin'`,
    'Mess duty roster', 'Ahmed and Bilal are on kitchen duty this week. Please clear your plates after dinner.', 'normal', addDays(today, -2)));
  stmts.push(db.q(`INSERT INTO notices (title, content, priority, created_by, created_at)
    SELECT ?, ?, ?, id, ? FROM admins WHERE username = 'admin'`,
    'Cycle closes on ' + cycle.end, 'All bills for this cycle must be recorded before the closing date so shares can be settled.', 'high', addDays(today, -1)));

  await db.batch(stmts);
  await setSetting('_seeded', new Date().toISOString());
}

export async function initDb() {
  await db.batch(SCHEMA.map((sql) => db.q(sql)));
  const row = await db.prepare('SELECT COUNT(*) AS c FROM settings').get();
  if (!row || row.c === 0) await seed();
}
