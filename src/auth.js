// Authentication: signed session cookies and login throttling.
// Passwords are hashed with PBKDF2 in db.js. The cookie is HMAC-SHA256 signed with a
// random secret kept in the settings table.
import { db, getSetting, setSetting, verifyPassword } from './db.js';

export const COOKIE_NAME = 'r308_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
export const REMEMBER_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const enc = new TextEncoder();

function toB64Url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(text) {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

let cachedSecret = null;
async function getSecret() {
  if (cachedSecret) return cachedSecret;
  let secret = await getSetting('_session_secret', '');
  if (!secret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    secret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await setSetting('_session_secret', secret);
  }
  cachedSecret = secret;
  return secret;
}

async function sign(data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(await getSecret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return toB64Url(sig);
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionToken(adminId, ttlMs = SESSION_TTL_MS) {
  const payload = toB64Url(enc.encode(JSON.stringify({ id: adminId, exp: Date.now() + (Number(ttlMs) > 0 ? Number(ttlMs) : SESSION_TTL_MS) })));
  return `${payload}.${await sign(payload)}`;
}

export async function parseSessionToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const want = await sign(payload);
  if (!sameString(sig, want)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64Url(payload)));
    if (!data || !data.id || !data.exp || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* skip bad cookie */ }
    }
  }
  return out;
}

// remember=true keeps the sign-in for 30 days. Without it the cookie lasts until the browser closes.
export function sessionCookie(token, { clear = false, secure = false, remember = false } = {}) {
  const attrs = ['Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (secure) attrs.push('Secure');
  if (clear) attrs.push('Max-Age=0');
  else if (remember) attrs.push(`Max-Age=${Math.floor(REMEMBER_TTL_MS / 1000)}`);
  return `${COOKIE_NAME}=${clear ? '' : token}; ${attrs.join('; ')}`;
}

export async function currentAdmin(req) {
  const token = parseCookies(req.headers.get('cookie'))[COOKIE_NAME];
  const session = await parseSessionToken(token);
  if (!session) return null;
  const admin = await db.prepare('SELECT id, username, full_name, email, role, permissions, is_active, created_at, password_hash FROM admins WHERE id = ?').get(session.id);
  if (!admin || !admin.is_active) return null;
  return admin;
}

const MAX_FAILS = 5;
const WINDOW_MINUTES = 10;

async function isThrottled(ip, username) {
  const row = await db.prepare(`SELECT COUNT(*) AS c FROM login_attempts
    WHERE ip = ? AND username = ? AND success = 0 AND attempted_at > datetime('now', ?)`)
    .get(ip, username, `-${WINDOW_MINUTES} minutes`);
  return (row ? row.c : 0) >= MAX_FAILS;
}

export async function attemptLogin(username, password, ip) {
  const uname = String(username || '').trim();
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  if (!uname || !password) return { ok: false, error: 'Enter your username and password.' };
  if (await isThrottled(ip, uname)) {
    return { ok: false, error: `Too many failed attempts. Try again after ${WINDOW_MINUTES} minutes.` };
  }
  const admin = await db.prepare('SELECT * FROM admins WHERE username = ?').get(uname);
  const valid = !!admin && !!admin.is_active && await verifyPassword(password, admin.password_hash);
  await db.prepare('INSERT INTO login_attempts (ip, username, success, attempted_at) VALUES (?, ?, ?, ?)').run(ip, uname, valid ? 1 : 0, now);
  if (!valid) return { ok: false, error: admin && !admin.is_active ? 'This account is disabled.' : 'Invalid username or password.' };
  // A correct sign-in clears older failed tries for this account and address.
  await db.prepare('DELETE FROM login_attempts WHERE ip = ? AND username = ? AND success = 0').run(ip, uname);
  return { ok: true, admin };
}
