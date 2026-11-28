// SIFF 공식 사이트(siff.kr) 페이지 중계.
// 브라우저는 다른 사이트 HTML을 직접 읽을 수 없어서(CORS) 이 Worker가 대신 가져온다.
// 아무 주소나 중계하지 않도록 허용된 경로만 통과시킨다.

import { json, memGet, memSet } from './lib.js';

const SIFF_ORIGIN = 'https://siff.kr';

const ALLOWED = [
  { re: /^\/screening\/timetable\/?$/, ttl: 10 * 60 },        // 상영시간표: 10분
  { re: /^\/films\/[^/?#]+\/?$/, ttl: 6 * 60 * 60 },           // 작품 상세: 6시간
  { re: /^\/screen-section\/[^/?#]+\/?$/, ttl: 60 * 60 },      // 섹션 목록: 1시간
  { re: /^\/program\/films\/?$/, ttl: 60 * 60 },
];

const HEADERS = {
  Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.6',
  'User-Agent':
    'Mozilla/5.0 (compatible; SIFF-Planner/1.0; personal timetable helper)',
};

export async function handleSiff(request) {
  const url = new URL(request.url);
  let path = url.searchParams.get('path') || '';
  if (!path.startsWith('/')) path = '/' + path;
  if (path.length > 500 || /[\s<>"'\\]/.test(path)) {
    return json({ error: 'bad_path' }, 400);
  }

  let decoded;
  try {
    decoded = decodeURIComponent(path).normalize('NFC');
  } catch {
    return json({ error: 'bad_path' }, 400);
  }
  if (decoded.includes('..')) return json({ error: 'bad_path' }, 400);

  const rule = ALLOWED.find((r) => r.re.test(decoded));
  if (!rule) return json({ error: 'path_not_allowed', path: decoded }, 403);

  // 한글 슬러그는 세그먼트별로 다시 인코딩해서 요청한다
  const target =
    SIFF_ORIGIN +
    decoded
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');

  const force = url.searchParams.get('fresh') === '1';
  const cacheKey = 'siff:' + target;
  if (!force) {
    const hit = memGet(cacheKey);
    if (hit) return htmlResponse(hit.body, hit.status, rule.ttl, 'HIT');
  }

  let upstream;
  try {
    upstream = force
      ? // 새로 불러오기: Cloudflare 캐시도 건너뛰도록 주소에 시각을 붙인다
        await fetch(`${target}?_ts=${Date.now()}`, { headers: HEADERS, redirect: 'follow' })
      : await fetch(target, {
          headers: HEADERS,
          redirect: 'follow',
          cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': rule.ttl, '300-599': 0 } },
        });
  } catch (err) {
    return json({ error: 'siff_unreachable', message: String(err && err.message) }, 502);
  }

  const body = await upstream.text();
  if (upstream.ok) memSet(cacheKey, { body, status: upstream.status }, rule.ttl);
  return htmlResponse(body, upstream.status, upstream.ok ? rule.ttl : 0, 'MISS');
}

function htmlResponse(body, status, ttl, cacheState) {
  return new Response(body, {
    status,
    headers: {
      // 우리 사이트 주소에서 SIFF 페이지가 '실행'되지 않도록 일반 텍스트로 내려보낸다.
      // (화면 쪽 코드가 텍스트로 받아서 직접 분석한다)
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': ttl > 0 ? `public, max-age=${Math.min(ttl, 600)}` : 'no-store',
      'X-Relay-Cache': cacheState,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
