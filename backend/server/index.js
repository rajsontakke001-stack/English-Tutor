// Production server:  npm run build && npm start      (then open http://localhost:3000)
// Serves the built app from /dist and the free backend from /api/*. Zero extra dependencies.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './env.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
loadDotEnv(ROOT);

const API = {
  '/api/chat': () => import('../backend/api/chat.js'),
  '/api/translate': () => import('../backend/api/translate.js'),
  '/api/meaning': () => import('../backend/api/meaning.js'),
  '/api/tts': () => import('../backend/api/tts.js'),
  '/api/health': () => import('../backend/api/health.js'),
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  let file = path.normalize(path.join(DIST, rel));
  if (!file.startsWith(DIST)) { res.statusCode = 403; return res.end('Forbidden'); }
  try {
    const s = await stat(file);
    if (s.isDirectory()) file = path.join(file, 'index.html');
  } catch {
    // single-page app: unknown paths get index.html
    if (path.extname(rel)) { res.statusCode = 404; return res.end('Not found'); }
    file = path.join(DIST, 'index.html');
  }
  try {
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.statusCode = 200;
    return req.method === 'HEAD' ? res.end() : res.end(body);
  } catch {
    res.statusCode = 404;
    return res.end('Run "npm run build" first — the dist folder was not found.');
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const loader = API[url.pathname.replace(/\/+$/, '')];
    if (url.pathname.startsWith('/api/')) {
      if (!loader) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ error: { code: 'not-found', message: 'Unknown API route.' } }));
      }
      try {
        const mod = await loader();
        return await mod.default(req, res);
      } catch (err) {
        console.error(`[${url.pathname}]`, err && err.message);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
        }
        return res.end(JSON.stringify({ error: { code: 'server', message: 'The server had a problem.' } }));
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; return res.end('Method not allowed'); }
    return serveStatic(req, res, url.pathname);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, '0.0.0.0', () => {
    console.log(`Chalk & Voice is running → http://localhost:${port}`);
    console.log('No API key needed. Run "npm run doctor" to check the free services from this machine.');
  });
}
