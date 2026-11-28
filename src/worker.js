// Cloudflare Worker 진입점.
// /api/* 요청은 여기서 처리하고, 나머지(화면 파일)는 public/ 폴더에서 그대로 내려준다.

import { handleSiff } from './siff.js';
import { handleCgvSchedule, handleCgvDates, handleCgvTheaters } from './cgv.js';
import { json } from './lib.js';

const ROUTES = {
  '/api/siff': handleSiff,
  '/api/cgv/schedule': handleCgvSchedule,
  '/api/cgv/dates': handleCgvDates,
  '/api/cgv/theaters': handleCgvTheaters,
  '/api/health': async () => json({ ok: true, time: new Date().toISOString() }),
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const handler = ROUTES[url.pathname];
    if (handler) {
      if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
      try {
        return await handler(request, env, ctx);
      } catch (err) {
        return json({ error: 'internal', message: String((err && err.message) || err) }, 500);
      }
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
    if (env && env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },
};
