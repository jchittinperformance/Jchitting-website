// Accounts: password hashing, login sessions, cookies
import { one, run } from './db.js';

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomToken = (bytes = 32) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return hex(bits);
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createUser(db, { email, name, phone, password }, coachEmails) {
  const salt = randomToken(16);
  const hash = await hashPassword(password, salt);
  const isCoach = coachEmails.includes(email) ? 1 : 0;
  const res = await run(db, 'INSERT INTO users (email, name, phone, pass_hash, pass_salt, is_coach) VALUES (?, ?, ?, ?, ?, ?)', email, name, phone, hash, salt, isCoach);
  return res.meta.last_row_id;
}

export async function setPassword(db, userId, password) {
  const salt = randomToken(16);
  const hash = await hashPassword(password, salt);
  await run(db, 'UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?', hash, salt, userId);
}

export async function checkLogin(db, email, password) {
  const user = await one(db, 'SELECT * FROM users WHERE email = ?', email);
  if (!user) return null;
  const hash = await hashPassword(password, user.pass_salt);
  return safeEqual(hash, user.pass_hash) ? user : null;
}

const COOKIE = 'jch_session';
const DAYS = 60;

export async function startSession(db, userId) {
  const token = randomToken();
  await run(db, 'INSERT INTO logins (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, Date.now() + DAYS * 864e5);
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`;
}

export async function endSession(db, request) {
  const token = readCookie(request);
  if (token) await run(db, 'DELETE FROM logins WHERE token = ?', token);
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function readCookie(request) {
  const header = request.headers.get('Cookie') || '';
  const match = header.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  return match ? match.slice(COOKIE.length + 1) : null;
}

export async function currentUser(db, request) {
  const token = readCookie(request);
  if (!token) return null;
  const row = await one(db, 'SELECT u.* , l.expires_at FROM logins l JOIN users u ON u.id = l.user_id WHERE l.token = ?', token);
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}
