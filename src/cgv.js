// CGV 상영 회차·잔여좌석 조회.
// CGV 새 홈페이지(cgv.co.kr)가 내부적으로 쓰는 공개 조회 API를 호출한다.
// 비공식 API라 CGV가 바꾸면 깨질 수 있다. 그럴 땐 화면의 [진단] 메뉴에서
// 응답 필드를 확인하고 아래 *_KEYS 목록을 고치면 된다.

import { json, memGet, memSet } from './lib.js';

const DEFAULT_SITES = '0040:CGV압구정,0107:CGV청담씨네시티';
const DEFAULT_API_BASE = 'https://cgv.co.kr/api/v1/booking';

// 회차 객체를 알아보는 필드(시작 시각)
const START_KEYS = ['scnsrtTm', 'scnStrtTm', 'scnStartTm', 'strtTm', 'startTm', 'playStartTm'];
const END_KEYS = ['scnendTm', 'scnEndTm', 'endTm', 'playEndTm'];
const TITLE_KEYS = [
  'expoMovNm', 'movNm', 'movKorNm', 'movkorNm', 'scnMovNm', 'dispMovNm',
  'movTtl', 'movieNm', 'expoProdNm', 'prodNm',
];
const HALL_KEYS = ['expoScnsNm', 'scnsNm', 'scnsDsplNm', 'scrnNm'];
const FREE_KEYS = ['frSeatCnt', 'remnSeatCnt', 'rmnSeatCnt', 'restSeatCnt'];
const TOTAL_KEYS = [
  'totSeatCnt', 'scnsTotSeatCnt', 'scnsSeatCnt', 'totalSeatCnt', 'allSeatCnt',
  'seatCnt', 'stcnt', 'totStcnt', 'scnsStcnt',
];

// CGV 웹페이지 안에서 부르는 것과 같은 모양의 요청 헤더.
// (이 헤더가 없으면 상영 일정 조회가 거절된다는 보고가 있다)
function cgvHeaders() {
  return {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: 'https://cgv.co.kr/cnm/movieBook/cinema',
    Origin: 'https://cgv.co.kr',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Dest': 'empty',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  };
}

export function parseSites(str) {
  const out = [];
  for (const part of String(str || DEFAULT_SITES).split(',')) {
    const [no, ...rest] = part.split(':');
    const siteNo = (no || '').trim();
    if (!/^\d{4}$/.test(siteNo)) continue;
    out.push({ siteNo, name: rest.join(':').trim() || `CGV ${siteNo}` });
  }
  return out.length ? out : parseSites(DEFAULT_SITES);
}

function apiBase(env) {
  return (env && env.CGV_API_BASE) || DEFAULT_API_BASE;
}

// ---------- 엔드포인트 ----------

export async function handleCgvSchedule(request, env) {
  const url = new URL(request.url);
  const date = (url.searchParams.get('date') || '').replace(/-/g, '');
  if (!/^20\d{6}$/.test(date)) return json({ error: 'bad_date' }, 400);
  const debug = url.searchParams.get('debug') === '1';
  const sites = parseSites(env && env.CGV_SITES);
  const theaters = await Promise.all(sites.map((s) => fetchSchedule(s, date, env, debug)));
  return json({ fetchedAt: new Date().toISOString(), date, theaters });
}

export async function handleCgvDates(request, env) {
  const sites = parseSites(env && env.CGV_SITES);
  const theaters = await Promise.all(
    sites.map(async (site) => {
      const key = `dates:${site.siteNo}`;
      const hit = memGet(key);
      if (hit) return hit;
      const api = `${apiBase(env)}/searchSiteScnscYmdListBySite?coCd=A420&siteNo=${site.siteNo}`;
      const res = await getJson(api);
      const out = { siteNo: site.siteNo, name: site.name, ok: res.ok, status: res.status };
      if (!res.ok) {
        out.error = res.error;
        return out;
      }
      const dates = new Set();
      walkValues(res.data, (k, v) => {
        if (k === 'scnYmd' && /^\d{8}$/.test(String(v))) dates.add(String(v));
      });
      out.dates = [...dates].sort();
      memSet(key, out, 10 * 60);
      return out;
    }),
  );
  return json({ fetchedAt: new Date().toISOString(), theaters });
}

export async function handleCgvTheaters(request, env) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 30);
  let api = `${apiBase(env)}/searchRegnList?coCd=A420`;
  if (q) api += `&srchKwrd=${encodeURIComponent(q)}`;
  const res = await getJson(api);
  if (!res.ok) return json({ ok: false, status: res.status, error: res.error, snippet: res.snippet }, 200);
  const found = new Map();
  collectObjects(res.data, (o) => {
    const no = o.siteNo != null ? String(o.siteNo) : '';
    const nm = o.siteNm != null ? String(o.siteNm) : '';
    if (/^\d{4}$/.test(no) && nm) found.set(no, { siteNo: no, siteNm: nm });
  });
  let list = [...found.values()];
  if (q) list = list.filter((t) => t.siteNm.includes(q));
  return json({ ok: true, count: list.length, theaters: list.slice(0, 50) });
}

// ---------- 내부 ----------

async function fetchSchedule(site, date, env, debug) {
  const key = `sch:${site.siteNo}:${date}`;
  if (!debug) {
    const hit = memGet(key);
    if (hit) return { ...hit, cache: 'HIT' };
  }
  const fixed = env && env.CGV_RTCTL;
  const url = (rtctl) =>
    `${apiBase(env)}/searchMovScnInfo?coCd=A420&siteNo=${site.siteNo}&scnYmd=${date}&rtctlScopCd=${rtctl}`;
  let res = await getJson(url(fixed || '08'));
  if (!fixed && res.ok && !extractSessions(res.data).length) {
    // 공개된 사용 예가 08과 01 두 가지라서, 비어 있으면 다른 값으로 한 번 더 확인한다
    const alt = await getJson(url('01'));
    if (alt.ok && extractSessions(alt.data).length) res = alt;
  }
  const out = {
    siteNo: site.siteNo,
    name: site.name,
    ok: res.ok,
    status: res.status,
    fetchedAt: new Date().toISOString(),
  };
  if (!res.ok) {
    out.error = res.error;
    if (debug) out.snippet = res.snippet;
    return out;
  }
  const data = res.data;
  if (data && data.statusCode != null && String(data.statusCode) !== '0') {
    out.warning = `CGV statusCode ${data.statusCode} ${data.statusMessage || ''}`.trim();
  }
  const raw = extractSessions(data);
  out.sessions = raw.map(normalizeSession).filter((s) => s.start);
  out.count = out.sessions.length;
  out.siteNm = (raw.find((s) => s.siteNm) || {}).siteNm || '';
  if (debug) {
    out.rawTopKeys = data && typeof data === 'object' ? Object.keys(data) : [];
    out.rawKeys = raw[0] ? Object.keys(raw[0]) : [];
    out.rawSample = raw.slice(0, 2);
  }
  memSet(key, out, 45);
  return out;
}

async function getJson(api) {
  let resp;
  let text = '';
  try {
    resp = await fetch(api, { headers: cgvHeaders(), redirect: 'follow' });
    text = await resp.text();
  } catch (err) {
    return { ok: false, status: 0, error: 'CGV에 연결하지 못했어요: ' + String(err && err.message) };
  }
  const snippet = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: describeFailure(resp.status, text), snippet };
  }
  try {
    return { ok: true, status: resp.status, data: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      status: resp.status,
      error: 'CGV 응답이 JSON이 아니에요 (차단 페이지일 수 있어요)',
      snippet,
    };
  }
}

export function describeFailure(status, text) {
  const t = String(text || '').slice(0, 4000);
  if (status === 403) {
    return /cloudflare|cf-ray|attention required|비정상|abnormal/i.test(t)
      ? 'CGV가 요청을 차단했어요 (403, Cloudflare 보안)'
      : 'CGV가 요청을 거부했어요 (403)';
  }
  if (status === 429) return '요청이 잦다고 CGV가 잠시 막았어요 (429). 몇 분 뒤 다시 시도하세요';
  if (status >= 500) return `CGV 서버 오류 (${status})`;
  return `CGV 응답 오류 (${status})`;
}

// 응답 구조가 평평하든(회차 배열) 중첩이든(영화 → 상영관 → 회차) 회차 객체를 모두 찾는다.
// 바깥 객체의 값(영화 제목 등)은 안쪽 회차에 물려준다.
export function extractSessions(root) {
  const out = [];
  (function walk(node, ctx, depth) {
    if (node == null || depth > 10) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, ctx, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const scalars = {};
    for (const [k, v] of Object.entries(node)) {
      if (v === null || typeof v !== 'object') scalars[k] = v;
    }
    const merged = { ...ctx, ...scalars };
    if (START_KEYS.some((k) => scalars[k] != null && scalars[k] !== '')) {
      out.push(merged);
      return;
    }
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') walk(v, merged, depth + 1);
    }
  })(root, {}, 0);
  return out;
}

export function normalizeSession(s) {
  return {
    movNo: str(first(s, ['movNo', 'movCd', 'movieNo'])),
    title: pickTitle(s),
    hall: str(first(s, HALL_KEYS)),
    scnsNo: str(first(s, ['scnsNo', 'scrnNo'])),
    scnSseq: str(first(s, ['scnSseq', 'scnSeq'])),
    scnYmd: str(first(s, ['scnYmd', 'playYmd'])),
    start: hhmm(first(s, START_KEYS)),
    end: hhmm(first(s, END_KEYS)),
    free: num(first(s, FREE_KEYS)),
    total: pickTotal(s),
    rating: str(first(s, ['cratgClsNm', 'grdNm', 'ratingNm'])),
    format: str(first(s, ['movkndDsplNm', 'movkndNm'])),
    siteNo: str(s.siteNo),
    siteNm: str(s.siteNm),
  };
}

function pickTitle(s) {
  const v = first(s, TITLE_KEYS);
  if (v) return str(v);
  for (const [k, val] of Object.entries(s)) {
    if (typeof val !== 'string' || !val.trim()) continue;
    if (/(mov|prod).*nm$/i.test(k) && !/knd|kind|grad|typ|cls|eng|en$/i.test(k)) return val.trim();
  }
  return '';
}

function pickTotal(s) {
  const v = first(s, TOTAL_KEYS);
  if (v != null && v !== '') return num(v);
  for (const [k, val] of Object.entries(s)) {
    if (/fr|rem|rmn|rest|sale|rsv|tmp/i.test(k)) continue;
    if (/(tot|all).*seat|seat.*(tot|cnt)$|stcnt/i.test(k) && Number.isFinite(Number(val))) return Number(val);
  }
  return null;
}

function first(obj, keys) {
  for (const k of keys) {
    if (obj[k] != null && obj[k] !== '') return obj[k];
  }
  return null;
}

function str(v) {
  return v == null ? '' : String(v).trim();
}

function num(v) {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

// '1730', '17:30', 1730, '2410' → 'HHMM' (24시 이후 표기는 그대로 둔다)
export function hhmm(v) {
  if (v == null) return '';
  const d = String(v).replace(/[^\d]/g, '');
  if (d.length === 3) return '0' + d;
  if (d.length === 4) return d;
  if (d.length === 6) return d.slice(0, 4); // HHMMSS
  return '';
}

function walkValues(node, fn, depth = 0) {
  if (node == null || depth > 10) return;
  if (Array.isArray(node)) return node.forEach((x) => walkValues(x, fn, depth + 1));
  if (typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if (v && typeof v === 'object') walkValues(v, fn, depth + 1);
    else fn(k, v);
  }
}

function collectObjects(node, fn, depth = 0) {
  if (node == null || depth > 10) return;
  if (Array.isArray(node)) return node.forEach((x) => collectObjects(x, fn, depth + 1));
  if (typeof node !== 'object') return;
  fn(node);
  for (const v of Object.values(node)) if (v && typeof v === 'object') collectObjects(v, fn, depth + 1);
}
