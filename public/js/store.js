// 내 시간표 저장소 (이 기기의 브라우저 저장소에 자동 저장)
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const U = window.U;
  const KEY = 'siff2026.plan.v1';
  const listeners = new Set();

  let plan = load();

  function load() {
    const p = U.store.get(KEY);
    if (p && p.v === 1 && p.items) return p;
    return { v: 1, items: {}, updatedAt: 0 };
  }

  function save() {
    plan.updatedAt = Date.now();
    U.store.set(KEY, plan);
    listeners.forEach((fn) => fn());
  }

  function snapshot(session) {
    return {
      id: session.id,
      date: session.date,
      start: session.start,
      end: session.end,
      nextDay: session.start >= 1440,
      venue: {
        name: session.venue.name,
        short: session.venue.short,
        theater: session.venue.theater,
        building: session.venue.building,
        hall: session.venue.hall,
      },
      program: { ko: session.program.ko, en: session.program.en || '' },
      films: session.films.map((f) => ({ slug: f.slug, title: f.title, titleEn: f.titleEn || '', url: f.url || '' })),
    };
  }

  const S = {};

  S.onChange = (fn) => listeners.add(fn);

  S.all = function () {
    return Object.values(plan.items).sort((a, b) => U.dayNum(a.date) - U.dayNum(b.date) || a.start - b.start);
  };

  S.byDate = (iso) => S.all().filter((it) => it.date === iso);
  S.has = (id) => !!plan.items[id];
  S.get = (id) => plan.items[id] || null;
  S.count = () => Object.keys(plan.items).length;

  // 이미 담긴 회차에 작품을 더 고르면 고른 작품만 추가된다
  S.add = function (session, pickSlug) {
    const prev = plan.items[session.id];
    const item = prev ? { ...prev, ...snapshot(session) } : { ...snapshot(session), picks: [], booked: false, addedAt: Date.now(), cgv: null };
    if (pickSlug && !item.picks.includes(pickSlug)) item.picks.push(pickSlug);
    plan.items[session.id] = item;
    save();
    return item;
  };

  S.remove = function (id) {
    delete plan.items[id];
    save();
  };

  S.toggleBooked = function (id) {
    const it = plan.items[id];
    if (!it) return;
    it.booked = !it.booked;
    save();
    return it.booked;
  };

  S.togglePick = function (id, slug) {
    const it = plan.items[id];
    if (!it) return;
    it.picks = it.picks.includes(slug) ? it.picks.filter((s) => s !== slug) : [...it.picks, slug];
    save();
  };

  // 마지막으로 짝지어진 CGV 회차 이름을 기억해 둔다 (오프라인에서도 보이게)
  S.rememberCgv = function (id, cgv) {
    const it = plan.items[id];
    if (!it || !cgv) return;
    const next = { title: cgv.title, movNo: cgv.movNo, hall: cgv.hall, siteNo: cgv.siteNo };
    if (JSON.stringify(it.cgv) === JSON.stringify(next)) return;
    it.cgv = next;
    U.store.set(KEY, plan); // 화면을 다시 그릴 필요는 없다
  };

  // 최신 SIFF 시간표와 비교해서 바뀐 회차를 찾는다
  S.syncWithTimetable = function (tt) {
    if (!tt || !tt.sessions) return [];
    const ids = new Set(tt.sessions.map((s) => s.id));
    const missing = [];
    let changed = false;
    for (const it of Object.values(plan.items)) {
      const s = ids.has(it.id) ? tt.sessions.find((x) => x.id === it.id) : null;
      if (!s) {
        missing.push(it);
        if (!it.missing) {
          it.missing = true;
          changed = true;
        }
      } else {
        const fresh = snapshot(s);
        if (it.missing || it.end !== fresh.end || JSON.stringify(it.films) !== JSON.stringify(fresh.films)) {
          Object.assign(it, fresh, { missing: false });
          changed = true;
        }
      }
    }
    if (changed) save();
    return missing;
  };

  function overlaps(a, b) {
    return a.date === b.date && a.start < b.end && b.start < a.end;
  }

  S.conflictsOf = function (itemOrSession) {
    return S.all().filter((x) => x.id !== itemOrSession.id && overlaps(x, itemOrSession));
  };

  // ---------- 내보내기 / 가져오기 ----------
  S.exportObject = () => ({ app: 'siff-planner', v: 1, exportedAt: new Date().toISOString(), items: S.all() });

  S.importObject = function (obj, mode) {
    if (!obj || !Array.isArray(obj.items)) throw new Error('시간표 파일 형식이 아니에요');
    if (mode === 'replace') plan.items = {};
    let n = 0;
    for (const it of obj.items) {
      if (!it || !it.id || !it.date || it.start == null) continue;
      const prev = plan.items[it.id];
      plan.items[it.id] = prev
        ? { ...prev, picks: [...new Set([...(prev.picks || []), ...(it.picks || [])])], booked: prev.booked || !!it.booked }
        : { picks: [], booked: false, addedAt: Date.now(), cgv: null, ...it };
      n++;
    }
    save();
    return n;
  };

  S.toShareCode = async function () {
    const slim = S.all().map((it) => ({ ...it, cgv: null, addedAt: undefined }));
    return U.packText(JSON.stringify({ app: 'siff-planner', v: 1, items: slim }));
  };

  S.fromShareCode = async function (code) {
    return JSON.parse(await U.unpackText(code));
  };

  // ---------- 캘린더(.ics) ----------
  function icsEscape(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  }

  function fold(line) {
    // 한 줄 75바이트 제한 (UTF-8 기준)
    const enc = new TextEncoder();
    const out = [];
    let cur = '';
    for (const ch of line) {
      if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
        out.push(cur);
        cur = ch;
      } else cur += ch;
    }
    out.push(cur);
    return out.join('\r\n ');
  }

  function icsTime(iso, min) {
    const d = U.addDays(iso, Math.floor(min / 1440));
    const m = ((min % 1440) + 1440) % 1440;
    return `${U.ymd(d)}T${U.pad(Math.floor(m / 60))}${U.pad(m % 60)}00`;
  }

  S.toIcs = function () {
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SIFF Planner//KO',
      'CALSCALE:GREGORIAN',
      `X-WR-CALNAME:${icsEscape(CFG.shortName + ' 내 시간표')}`,
      'X-WR-TIMEZONE:Asia/Seoul',
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Seoul',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0900',
      'TZOFFSETTO:+0900',
      'TZNAME:KST',
      'END:STANDARD',
      'END:VTIMEZONE',
    ];
    for (const it of S.all()) {
      const picked = it.films.filter((f) => it.picks.includes(f.slug)).map((f) => f.title);
      const title = picked.length ? `${picked.join(', ')} (${it.program.ko})` : it.program.ko;
      const desc = [
        `프로그램: ${it.program.ko}`,
        `상영작: ${it.films.map((f) => f.title).join(', ')}`,
        it.booked ? '예매 완료' : '예매 전',
        it.cgv && it.cgv.title ? `CGV 예매명: ${it.cgv.title}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${U.hash(it.id)}-${U.ymd(it.date)}@siff-planner`,
        `DTSTAMP:${now}`,
        `DTSTART;TZID=Asia/Seoul:${icsTime(it.date, it.start)}`,
        `DTEND;TZID=Asia/Seoul:${icsTime(it.date, it.end)}`,
        fold(`SUMMARY:${icsEscape((it.booked ? '' : '[예매 전] ') + title)}`),
        fold(`LOCATION:${icsEscape(it.venue.name)}`),
        fold(`DESCRIPTION:${icsEscape(desc)}`),
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  };

  window.Store = S;
})();
