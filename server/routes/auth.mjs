import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { methodNotAllowed, readJson, sendJson } from '../http.mjs';
import { sessionCookieOptions, clearCookieOptions, getCurrentUser } from '../auth.mjs';

const scrypt = promisify(scryptCallback);

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [scheme, salt, expected] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const hash = await scrypt(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, 'hex');
  return hash.length === expectedBuffer.length && timingSafeEqual(hash, expectedBuffer);
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createSession(res, db, userId, publicUrl) {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash(token), userId, expires.toISOString(), now.toISOString());
  res.setHeader('Set-Cookie', `museion_session=${token}; ${sessionCookieOptions(publicUrl)}`);
}

export async function handleAuth(req, res, db, url, config) {
  if (url.pathname === '/api/auth/status') {
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
    const count = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    return sendJson(res, 200, {
      setupRequired: count === 0,
      authenticated: Boolean(getCurrentUser(req, db)),
    });
  }

  if (url.pathname === '/api/auth/setup') {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
    if (db.prepare('SELECT COUNT(*) AS count FROM users').get().count > 0) {
      return sendJson(res, 409, { error: '管理員已建立，請直接登入。' });
    }
    const body = await readJson(req);
    const password = String(body.password || '');
    if (password.length < 12) return sendJson(res, 400, { error: '密碼至少需要 12 個字元。' });
    if (password.length > 200) return sendJson(res, 400, { error: '密碼不可超過 200 個字元。' });
    const userId = randomBytes(16).toString('hex');
    db.prepare('INSERT INTO users (id, password_hash, created_at) VALUES (?, ?, ?)')
      .run(userId, await hashPassword(password), new Date().toISOString());
    createSession(res, db, userId, config.publicUrl);
    return sendJson(res, 201, { authenticated: true });
  }

  if (url.pathname === '/api/auth/login') {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
    const body = await readJson(req);
    const user = db.prepare('SELECT * FROM users LIMIT 1').get();
    if (!user || !(await verifyPassword(String(body.password || ''), user.password_hash))) {
      return sendJson(res, 401, { error: '密碼不正確。' });
    }
    createSession(res, db, user.id, config.publicUrl);
    return sendJson(res, 200, { authenticated: true });
  }

  if (url.pathname === '/api/auth/logout') {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
    const token = String(req.headers.cookie || '').split(';').map((part) => part.trim())
      .find((part) => part.startsWith('museion_session='))?.slice('museion_session='.length);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(decodeURIComponent(token)));
    res.setHeader('Set-Cookie', `museion_session=; ${clearCookieOptions(config.publicUrl)}`);
    return sendJson(res, 200, { authenticated: false });
  }

  return sendJson(res, 404, { error: '找不到驗證端點。' });
}
