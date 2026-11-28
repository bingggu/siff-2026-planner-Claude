// 내 컴퓨터에서 미리 돌려보는 로컬 서버 (Node.js 18 이상, 추가 설치 없음)
//   node tools/dev-server.mjs        → http://localhost:8787
//   node tools/dev-server.mjs --demo → 가짜 데이터로 화면만 확인 (CGV·SIFF 접속 안 함)
// 실제 배포(Cloudflare)와 같은 src/worker.js 코드를 그대로 사용한다.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8787);
const DEMO = process.argv.includes('--demo');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function stripJsonComments(src) {
  let out = '';
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (inStr) {
      out += c;
      if (c === '\\') {
        out += n;
        i++;
      } else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i++;
    } else out += c;
  }
  return out;
}

async function loadVars() {
  try {
    const cfg = JSON.parse(stripJsonComments(await readFile(path.join(ROOT, 'wrangler.jsonc'), 'utf8')));
    return cfg.vars || {};
  } catch {
    return {};
  }
}

async function serveStatic(pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) return new Response('Forbidden', { status: 403 });
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('not file');
    const body = await readFile(file);
    return new Response(body, {
      headers: {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

const vars = await loadVars();
const env = {
  ...vars,
  ...(process.env.CGV_SITES ? { CGV_SITES: process.env.CGV_SITES } : {}),
  ASSETS: { fetch: (req) => serveStatic(new URL(req.url).pathname) },
};

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://localhost:${PORT}`);
      const request = new Request(url, { method: req.method, headers: req.headers });
      const response = await worker.fetch(request, env, { waitUntil() {}, passThroughOnException() {} });
      const headers = {};
      response.headers.forEach((v, k) => (headers[k] = v));
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('dev-server error: ' + (err && err.stack));
    }
  })
  .listen(PORT, () => {
    const url = `http://localhost:${PORT}/${DEMO ? '?demo=1' : ''}`;
    console.log(`SIFF 플래너 로컬 서버: ${url}`);
    if (DEMO) console.log('데모 모드: 가짜 데이터로 화면만 보여줍니다.');
  });
