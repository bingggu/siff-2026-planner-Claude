// 데이터 불러오기: SIFF 시간표·작품 정보, CGV 회차·좌석. 캐시와 데모 모드를 함께 다룬다.
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const U = window.U;
  const P = window.SiffParse;
  const M = window.Matcher;

  const D = {};
  D.demo = !!window.__FORCE_DEMO || new URLSearchParams(location.search).has('demo');

  const TT_KEY = 'siff2026.timetable.v1';
  const SUM_KEY = 'siff2026.filmsum.v1';
  const TT_TTL = 30 * 60 * 1000; // 시간표는 30분마다 새로
  const CGV_TTL = 60 * 1000; // 좌석은 1분 안에 같은 날짜를 다시 묻지 않는다

  async function fetchText(url) {
    const r = await fetch(url, { headers: { Accept: 'text/plain, text/html' } });
    if (!r.ok) {
      let msg = `HTTP ${r.status}`;
      try {
        const j = JSON.parse(await r.text());
        if (j.error) msg += ` (${j.error})`;
      } catch {
        /* 본문 없음 */
      }
      throw new Error(msg);
    }
    return r.text();
  }

  async function fetchJson(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    let j = null;
    try {
      j = await r.json();
    } catch {
      /* JSON 아님 */
    }
    if (!r.ok) throw new Error((j && (j.message || j.error)) || `HTTP ${r.status}`);
    return j;
  }

  function siffApi(path, fresh) {
    return `/api/siff?path=${encodeURIComponent(path)}${fresh ? '&fresh=1' : ''}`;
  }

  // ---------- SIFF 시간표 ----------
  D.getTimetable = async function ({ force = false, onProgress } = {}) {
    const cached = U.store.get(TT_KEY);
    const usable = cached && cached.data && cached.data.version === 1 && !!cached.demo === D.demo;
    if (!force && usable && Date.now() - cached.savedAt < TT_TTL) {
      return { data: cached.data, savedAt: cached.savedAt, cached: true };
    }
    try {
      const html = D.demo ? window.DemoData.timetableHtml() : await fetchText(siffApi(CFG.timetablePath, force));
      let data = P.parseTimetable(html);
      if (!data.sessions.length && data.allFilms && data.allFilms.length) {
        // 시간표 구조를 못 읽었으면 작품 페이지들의 상영 일정으로 다시 만든다
        data = await D.rebuildFromFilms(data.allFilms, onProgress);
        data.warnings.unshift('시간표 페이지 구조를 읽지 못해 작품 페이지 기준으로 만들었어요');
      }
      if (!data.sessions.length) throw new Error('시간표에서 회차를 하나도 찾지 못했어요');
      const savedAt = Date.now();
      U.store.set(TT_KEY, { savedAt, demo: D.demo, data });
      return { data, savedAt, cached: false };
    } catch (err) {
      if (usable) return { data: cached.data, savedAt: cached.savedAt, cached: true, stale: true, error: err };
      throw err;
    }
  };

  D.rebuildFromFilms = async function (films, onProgress) {
    let done = 0;
    const details = await U.pool(films, 4, async (f) => {
      const d = await D.getFilm(f.slug, f.url).catch(() => null);
      done++;
      if (onProgress) onProgress(done, films.length);
      return d;
    });
    return P.buildFromFilms(details.filter((d) => d && !d.error));
  };

  D.clearCaches = function () {
    U.store.del(TT_KEY);
    U.store.del(SUM_KEY);
    filmMem.clear();
    cgvMem.clear();
    summaries = {};
  };

  // ---------- 작품 상세 ----------
  const filmMem = new Map();
  let summaries = U.store.get(SUM_KEY, {}) || {};
  let sumTimer = null;

  D.summary = (slug) => summaries[slug] || null;

  function saveSummary(film) {
    summaries[film.slug] = {
      title: film.title,
      titleEn: film.titleEn,
      infoLine: film.infoLine,
      director: film.director,
      runtime: film.runtime,
      thumb: film.thumb,
      at: Date.now(),
    };
    clearTimeout(sumTimer);
    sumTimer = setTimeout(() => {
      const entries = Object.entries(summaries).sort((a, b) => b[1].at - a[1].at).slice(0, 400);
      summaries = Object.fromEntries(entries);
      U.store.set(SUM_KEY, summaries);
    }, 400);
  }

  D.getFilm = function (slug, url) {
    if (filmMem.has(slug)) return filmMem.get(slug);
    const p = (async () => {
      const path = url ? new URL(url, CFG.siffOrigin + '/').pathname : P.filmPath(slug);
      const html = D.demo ? window.DemoData.filmHtml(slug) : await fetchText(siffApi(path));
      const film = P.parseFilm(html, url || CFG.siffOrigin + path);
      if (!film.slug) film.slug = slug;
      saveSummary(film);
      return film;
    })();
    filmMem.set(slug, p);
    p.catch(() => filmMem.delete(slug));
    return p;
  };

  // ---------- CGV ----------
  const cgvMem = new Map();

  D.getCgv = function (iso, { force = false } = {}) {
    const hit = cgvMem.get(iso);
    if (hit && hit.promise) return hit.promise;
    if (!force && hit && hit.data && Date.now() - hit.at < CGV_TTL) return Promise.resolve(hit.data);
    const promise = (D.demo ? window.DemoData.cgv(iso) : fetchJson(`/api/cgv/schedule?date=${U.ymd(iso)}`))
      .then((data) => {
        cgvMem.set(iso, { at: Date.now(), data });
        return data;
      })
      .catch((err) => {
        cgvMem.set(iso, hit && hit.data ? { ...hit, promise: null } : { at: 0, data: null });
        throw err;
      });
    cgvMem.set(iso, { ...(hit || {}), promise });
    return promise;
  };

  D.cgvFetchedAt = (iso) => (cgvMem.get(iso) || {}).at || 0;

  let datesPromise = null;
  D.getCgvDates = function () {
    if (!datesPromise) {
      datesPromise = (D.demo ? window.DemoData.cgvDates() : fetchJson('/api/cgv/dates')).catch(() => null);
      setTimeout(() => (datesPromise = null), 10 * 60 * 1000);
    }
    return datesPromise;
  };

  // 한 날짜의 SIFF 회차를 CGV 회차와 짝짓는다. 심야 회차가 있으면 다음 날 CGV 응답도 본다.
  D.matchDay = async function (iso, sessions, { force = false } = {}) {
    const dates = sessions.some((s) => s.start >= 1440) ? [iso, U.addDays(iso, 1)] : [iso];
    const results = await Promise.all(
      dates.map((d) =>
        D.getCgv(d, { force: force && d === iso })
          .then((data) => ({ date: d, data }))
          .catch((error) => ({ date: d, error })),
      ),
    );
    const main = results[0];
    const list = M.flattenCgv(results.filter((r) => r.data));
    const res = M.match(sessions, list);
    return {
      date: iso,
      at: D.cgvFetchedAt(iso) || Date.now(),
      bySession: res.bySession,
      unmatchedCgv: res.unmatchedCgv.filter((c) => c.iso === iso && c.abs < U.dayNum(iso) * 1440 + 1440 + 360),
      theaters: main.data ? main.data.theaters : [],
      error: main.error ? String(main.error.message || main.error) : null,
    };
  };

  window.Data = D;
})();
