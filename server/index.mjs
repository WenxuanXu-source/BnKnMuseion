import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from './db.mjs';
import { handleAuth } from './routes/auth.mjs';
import { handleLibrary } from './routes/library.mjs';
import { handleAdmin } from './routes/admin.mjs';
import { sendJson } from './http.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicDir = resolve(root, 'public');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function loadConfig() {
  const envPath = resolve(root, '.env');
  if (existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // A malformed optional .env should not hide the useful startup error.
    }
  }
  return {
    port: Number(process.env.PORT || 3000),
    host: process.env.HOST || '127.0.0.1',
    nodeEnv: process.env.NODE_ENV || 'development',
    dbPath: process.env.MUSEION_DB_PATH || resolve(root, 'data/library.sqlite'),
    publicUrl: process.env.MUSEION_PUBLIC_URL || `http://127.0.0.1:${process.env.PORT || 3000}`,
  };
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "img-src 'self' data: https:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "connect-src 'self' https://api.github.com https://openlibrary.org https://www.googleapis.com",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; '));
}

async function serveStatic(req, res, pathname) {
  let relativePath;
  try {
    relativePath = decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch {
    return sendJson(res, 400, { error: '路徑格式不正確。' });
  }
  if (relativePath === 'admin') relativePath = 'admin/index.html';
  if (relativePath === '') relativePath = 'index.html';
  const filePath = resolve(publicDir, relativePath);
  if (!filePath.startsWith(`${publicDir}${sep}`) && filePath !== publicDir) {
    return sendJson(res, 403, { error: '禁止存取。' });
  }
  let target = filePath;
  if (existsSync(target) && statSync(target).isDirectory()) target = resolve(target, 'index.html');
  if (!existsSync(target) || !statSync(target).isFile()) {
    return sendJson(res, 404, { error: '找不到頁面。' });
  }
  const extension = extname(target).toLowerCase();
  const type = mimeTypes[extension] || 'application/octet-stream';
  const cache = extension === '.html' ? 'no-cache' : 'public, max-age=3600';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': statSync(target).size,
    'Cache-Control': cache,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(target).pipe(res);
}

function rateLimit(res, key, limit, windowMs, buckets) {
  const current = buckets.get(key) || { count: 0, resetAt: Date.now() + windowMs };
  if (current.resetAt <= Date.now()) {
    current.count = 0;
    current.resetAt = Date.now() + windowMs;
  }
  current.count += 1;
  buckets.set(key, current);
  if (current.count > limit) {
    sendJson(res, 429, { error: '請求過於頻繁，請稍後再試。' }, { 'Retry-After': String(Math.ceil((current.resetAt - Date.now()) / 1000)) });
    return false;
  }
  return true;
}

export function createMuseionServer(options = {}) {
  const config = { ...loadConfig(), ...options.config };
  const db = options.db || openDatabase(options.dbPath || config.dbPath);
  const buckets = new Map();
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [key, value] of buckets) {
      if (value.resetAt < cutoff) buckets.delete(key);
    }
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  }, 60_000);
  cleanupTimer.unref();

  const server = createServer(async (req, res) => {
    securityHeaders(res);
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true, service: 'museion' });
        return;
      }
      if (url.pathname === '/api/library') {
        handleLibrary(req, res, db);
        return;
      }
      if (url.pathname.startsWith('/api/auth/')) {
        const key = `${req.socket.remoteAddress}:${url.pathname}`;
        if (!rateLimit(res, key, url.pathname.endsWith('/lookup') ? 20 : 30, 60_000, buckets)) return;
        await handleAuth(req, res, db, url, config);
        return;
      }
      if (url.pathname === '/api/admin/books/lookup') {
        const key = `lookup:${req.socket.remoteAddress}`;
        if (!rateLimit(res, key, 20, 60_000, buckets)) return;
        await handleAdmin(req, res, db, url);
        return;
      }
      if (url.pathname === '/api/admin/import/copyright-page') {
        const key = `copyright-ocr:${req.socket.remoteAddress}`;
        if (!rateLimit(res, key, 6, 300_000, buckets)) return;
        await handleAdmin(req, res, db, url);
        return;
      }
      if (url.pathname === '/api/admin/books/import') {
        const key = `book-import:${req.socket.remoteAddress}`;
        if (!rateLimit(res, key, 30, 300_000, buckets)) return;
        await handleAdmin(req, res, db, url);
        return;
      }
      if (url.pathname.startsWith('/api/admin/')) {
        await handleAdmin(req, res, db, url);
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: '找不到 API 端點。' });
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        sendJson(res, 405, { error: '不支援的請求方法。' });
        return;
      }
      await serveStatic(req, res, url.pathname);
    } catch (error) {
      if (!res.headersSent) sendJson(res, 500, { error: error.message || '伺服器錯誤。' });
      else res.end();
    }
  });

  server.on('close', () => {
    clearInterval(cleanupTimer);
    if (options.closeDb !== false && !options.db) db.close();
  });

  return { server, db, config };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { server, config } = createMuseionServer();
  server.listen(config.port, config.host, () => {
    console.log(`Wenxuan Xu's Museion`);
    console.log(`Local: http://${config.host}:${config.port}`);
    console.log(`Future domain: https://museion.wenxuanxu.uk`);
  });
}
