// SIFF 회차 ↔ CGV 회차 짝짓기
// 1순위: 같은 극장 + 같은 시작 시각(절대 시각으로 비교, 심야 24시 표기 포함)
// 2순위: 제목(묶음 프로그램명 또는 작품명)과 상영관 번호로 검증·동점 처리
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const U = window.U;
  const M = {};

  M.normTitle = function (s) {
    return String(s || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/siff\s*-?\s*20\d\d/g, ' ')
      .replace(/서울독립영화제\s*(20\d\d)?/g, ' ')
      .replace(/제\s*\d+\s*회/g, ' ')
      .replace(/[^0-9a-z가-힣]/g, '');
  };

  function bigrams(s) {
    const out = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      out.set(g, (out.get(g) || 0) + 1);
    }
    return out;
  }

  function dice(a, b) {
    if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
    const A = bigrams(a);
    const B = bigrams(b);
    let inter = 0;
    A.forEach((n, g) => (inter += Math.min(n, B.get(g) || 0)));
    return (2 * inter) / (a.length - 1 + (b.length - 1));
  }

  function lastNumber(s) {
    const m = s.match(/(\d+)(?!.*\d)/);
    return m ? m[1] : null;
  }

  function pairScore(a, b) {
    if (!a || !b) return 0;
    const na = lastNumber(a);
    const nb = lastNumber(b);
    if (na && nb && na !== nb) return 0; // '단편경쟁1' vs '단편경쟁10' 같은 오답 방지
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) {
      const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
      return 0.55 + 0.4 * ratio;
    }
    return dice(a, b) * 0.85;
  }

  M.titleScore = function (cgvTitle, session) {
    const c = M.normTitle(cgvTitle);
    if (!c) return 0;
    const cands = [session.program.ko, session.program.en];
    session.films.forEach((f) => cands.push(f.title, f.titleEn));
    let best = 0;
    for (const t of cands) {
      const n = M.normTitle(t);
      if (n.length >= 2) best = Math.max(best, pairScore(n, c));
    }
    return best;
  };

  function hallKey(s) {
    const t = String(s || '').toLowerCase().replace(/\s+/g, '');
    const num = (t.match(/(\d+)관/) || t.match(/cinema(\d+)/) || t.match(/art(\d+)/) || t.match(/(\d+)/) || [])[1] || '';
    return { num: num.replace(/^0+/, ''), art: /art|아트/.test(t), prem: /프리미엄|premium/.test(t) };
  }

  M.hallScore = function (cgvHall, venue) {
    const a = hallKey(cgvHall);
    const b = hallKey(`${venue.hall} ${venue.nameEn || ''}`);
    if (a.prem && b.prem) return 1;
    if (a.num && a.num === b.num) return a.art === b.art ? 1 : 0.6;
    return 0;
  };

  function absMin(iso, min) {
    return U.dayNum(iso) * 1440 + min;
  }

  // cgvDays: [{ date: 'YYYY-MM-DD', data: /api/cgv/schedule 응답 }]
  M.flattenCgv = function (cgvDays) {
    const out = [];
    for (const day of cgvDays) {
      if (!day || !day.data || !day.data.theaters) continue;
      for (const th of day.data.theaters) {
        if (!th.ok || !th.sessions) continue;
        const theater = U.theaterOf(`${th.name} ${th.siteNm || ''}`);
        for (const s of th.sessions) {
          const startMin = U.hhmmToMin(s.start);
          if (startMin == null) continue;
          const ymd = /^\d{8}$/.test(s.scnYmd) ? s.scnYmd : U.ymd(day.date);
          const iso = U.isoFromYmd(ymd);
          let endMin = U.hhmmToMin(s.end);
          if (endMin != null && endMin < startMin) endMin += 1440;
          out.push({
            ...s,
            siteNo: s.siteNo || th.siteNo,
            theater,
            theaterName: th.name,
            iso,
            abs: absMin(iso, startMin),
            absEnd: endMin != null ? absMin(iso, endMin) : null,
            key: `${th.siteNo}|${ymd}|${s.start}|${s.scnsNo || s.hall}|${s.movNo}`,
            isSiff: CFG.cgvTitlePattern.test(s.title || ''),
          });
        }
      }
    }
    // 같은 회차가 두 날짜 응답에 겹쳐 들어온 경우 하나만 남긴다
    const seen = new Set();
    return out.filter((c) => {
      const k = `${c.siteNo}|${c.abs}|${c.scnsNo || c.hall}|${c.movNo}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  // sessions: SIFF 회차들, cgvList: flattenCgv 결과
  M.match = function (sessions, cgvList) {
    const tol = CFG.matchToleranceMin;
    const pairs = [];
    for (const s of sessions) {
      const sAbs = absMin(s.date, s.start);
      const unknownVenue = s.venue.theater === 'other';
      for (const c of cgvList) {
        // 상영관을 못 읽은 회차는 극장을 가리지 않되, 제목이 더 확실히 맞아야 한다
        if (!unknownVenue && c.theater !== s.venue.theater) continue;
        const dt = Math.abs(c.abs - sAbs);
        if (dt > tol) continue;
        const ts = M.titleScore(c.title, s);
        const hs = unknownVenue ? 0 : M.hallScore(c.hall, s.venue);
        const eligible = unknownVenue
          ? ts >= 0.5
          : ts >= 0.35 || (c.isSiff && (dt === 0 || hs >= 0.6)) || (dt <= 2 && hs === 1);
        if (!eligible) continue;
        const score = (1 - dt / (tol + 1)) * 0.45 + ts * 0.35 + hs * 0.15 + (c.isSiff ? 0.05 : 0);
        pairs.push({ s, c, dt, ts, hs, score });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    const bySession = new Map();
    const usedCgv = new Set();
    for (const p of pairs) {
      if (bySession.has(p.s.id) || usedCgv.has(p.c.key)) continue;
      bySession.set(p.s.id, {
        cgv: p.c,
        dt: p.dt,
        titleScore: Number(p.ts.toFixed(2)),
        hallScore: p.hs,
        confidence: confidenceOf(p),
      });
      usedCgv.add(p.c.key);
    }
    const unmatchedCgv = cgvList.filter((c) => c.isSiff && !usedCgv.has(c.key));
    return { bySession, unmatchedCgv };
  };

  function confidenceOf(p) {
    if (p.dt <= 2 && (p.ts >= 0.6 || (p.hs === 1 && p.c.isSiff))) return 'high';
    if (p.ts >= 0.35 || p.c.isSiff) return 'mid';
    return 'low';
  }

  // 좌석 상태
  M.seatState = function (cgv) {
    if (!cgv || cgv.free == null) return { key: 'unknown', label: '좌석 정보 없음' };
    if (cgv.free <= 0) return { key: 'sold', label: '매진' };
    const ratio = cgv.total ? cgv.free / cgv.total : null;
    if ((ratio != null && ratio <= 0.15) || cgv.free <= 10) return { key: 'low', label: '매진 임박', ratio };
    return { key: 'ok', label: '여유', ratio };
  };

  M.cgvLink = function (cgv) {
    if (cgv && cgv.movNo) return CFG.cgvMovieUrl.replace('{movNo}', encodeURIComponent(cgv.movNo));
    return CFG.cgvBookUrl;
  };

  window.Matcher = M;
})();
