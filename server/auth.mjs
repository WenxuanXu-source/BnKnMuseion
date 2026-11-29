import { createHash } from 'node:crypto';
import { sendJson } from './http.mjs';

export function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

export function sessionCookieOptions(publicUrl) {
  const secure = String(publicUrl).startsWith('https://');
  return [
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=604800',
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

export function clearCookieOptions(publicUrl) {
  const secure = String(publicUrl).startsWith('https://');
  return [
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

export function getCurrentUser(req, db) {
  const token = parseCookies(req.headers.cookie).museion_session;
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return db.prepare(`
    SELECT users.id, users.created_at, sessions.expires_at
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(tokenHash, new Date().toISOString()) || null;
}

export function requireUser(req, res, db) {
  const user = getCurrentUser(req, db);
  if (!user) {
    sendJson(res, 401, { error: '請先登入管理後台。' });
    return null;
  }
  return user;
}
