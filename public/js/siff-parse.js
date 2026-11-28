// SIFF 공식 사이트 HTML 분석기
// 사이트의 CSS 클래스 이름에 기대지 않고, 문서 순서와 글자 패턴(시각, 'CGV…관', 작품 링크)으로
// 회차를 찾는다. 사이트 디자인이 조금 바뀌어도 버틸 수 있게 하려는 것.
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const U = window.U;

  const HANGUL = /[가-힣]/;
  const TIME_ONLY = /^(\d{1,2}):(\d{2})(?:[–—~\-−](\d{1,2}):(\d{2}))?$/;
  const TIME_RANGE = /(\d{1,2}):(\d{2})\s*[–—~\-−]\s*(\d{1,2}):(\d{2})/;
  const NEXT_DAY = /익일|next\s*day/i;
  const DATE_LABEL = /^\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*\(?\s*([월화수목금토일])/;
  const FILM_HREF = /\/films\/[^/?#]+/;
  // 'CGV' 안의 GV는 빼고 찾는다
  const GV_RE = /(?<![A-Za-z])GV(?![A-Za-z])|게스트와의\s*만남|guest\s*visit/i;

  const P = {};
  const clean = U.clean;
  const textOf = (n) => clean(n && n.textContent);

  function parseDoc(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,template,svg,link,meta[http-equiv]').forEach((n) => n.remove());
    return doc;
  }

  function absUrl(href) {
    try {
      return new URL(href, CFG.siffOrigin + '/').href;
    } catch {
      return '';
    }
  }

  P.slugFromUrl = function (u) {
    try {
      const m = new URL(u, CFG.siffOrigin + '/').pathname.match(/\/films\/([^/]+)/);
      return m ? decodeURIComponent(m[1]).normalize('NFC') : '';
    } catch {
      return '';
    }
  };

  P.filmPath = function (slug) {
    return '/films/' + encodeURIComponent(slug) + '/';
  };

  // ---------- 한/영 제목 나누기 ----------
  function segments(el) {
    const out = [];
    el.childNodes.forEach((n) => {
      const t = clean(n.textContent);
      if (t) out.push({ node: n, text: t });
    });
    return out;
  }

  P.splitBilingual = function (el) {
    const full = textOf(el);
    let segs = segments(el);
    let guard = 0;
    while (segs.length === 1 && segs[0].node.nodeType === 1 && guard++ < 4) segs = segments(segs[0].node);
    if (segs.length >= 2) {
      const last = segs[segs.length - 1].text;
      if (!HANGUL.test(last) && /[A-Za-z]/.test(last)) {
        const ko = clean(segs.slice(0, -1).map((s) => s.text).join(' '));
        if (ko && HANGUL.test(ko)) return { ko, en: last };
      }
      return { ko: full, en: '' };
    }
    return P.splitText(full);
  };

  P.splitText = function (full) {
    const m = full.match(/^(.*[가-힣][^A-Za-z가-힣]*?)\s*([A-Z][^가-힣]*)$/);
    if (m && m[1].trim() && m[2].trim().length >= 2) return { ko: m[1].trim(), en: m[2].trim() };
    return { ko: full, en: '' };
  };

  // ---------- 시각 ----------
  function timeOnlyText(t) {
    return t.replace(/익일/g, '').replace(/next\s*day/gi, '').replace(/\s+/g, '');
  }
  function isTimeOnly(t) {
    return TIME_ONLY.test(timeOnlyText(t));
  }

  // loose=true: 다른 글자와 섞여 있어도 시각을 찾는다 (작품 페이지용)
  P.parseTime = function (text, loose) {
    let nextDay = NEXT_DAY.test(text);
    const m =
      timeOnlyText(text).match(TIME_ONLY) ||
      text.match(TIME_RANGE) ||
      (loose ? text.match(/(\d{1,2}):(\d{2})/) : null);
    if (!m) return null;
    let start = Number(m[1]) * 60 + Number(m[2]);
    let end = m[3] != null ? Number(m[3]) * 60 + Number(m[4]) : null;
    const endKnown = end != null;
    if (end == null) end = start + 120;
    // 새벽 6시 전에 시작하는 회차는 전날 밤 심야 상영으로 본다 (CGV도 24시 이후로 표기)
    if (start < 360) nextDay = true;
    if (nextDay && start < 1440) {
      start += 1440;
      end += 1440;
    }
    while (end <= start) end += 1440;
    return { start, end, endKnown, nextDay: start >= 1440 };
  };

  // 시각 글자가 든 가장 바깥 요소(시각만 들어 있는 범위 안에서)
  function timeCarrier(textNode) {
    let best = isTimeOnly(clean(textNode.nodeValue)) ? textNode : null;
    let el = textNode.parentElement;
    for (let i = 0; i < 4 && el; i++) {
      if (/^(H[1-6]|A|BODY|MAIN)$/.test(el.tagName)) break;
      const t = textOf(el);
      if (t.length > 60 || !isTimeOnly(t)) break;
      best = el;
      el = el.parentElement;
    }
    return best;
  }

  // ---------- 날짜 표시 찾기 ----------
  function inferYear(month) {
    const start = U.parseISO(CFG.startDate);
    return month < start.m - 6 ? start.y + 1 : start.y;
  }

  function isoFrom(month, day) {
    month = Number(month);
    day = Number(day);
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
    return `${inferYear(month)}-${U.pad(month)}-${U.pad(day)}`;
  }

  function dateFromToken(v) {
    if (!v) return null;
    v = String(v).trim().replace(/^#/, '');
    let m = v.match(/^(?:d|day|date|tab)[-_]?(\d{2})(\d{2})$/i);
    if (m) return isoFrom(m[1], m[2]);
    m = v.match(/^(?:d|day|date|tab)?[-_]?20\d{2}[-_.]?(\d{2})[-_.]?(\d{2})$/i);
    if (m) return isoFrom(m[1], m[2]);
    return null;
  }

  function idMarker(el) {
    return el.id ? dateFromToken(el.id) : null;
  }

  // 탭 패널처럼 내용을 감싸는 요소에 붙은 data-* 날짜
  function dataMarker(el) {
    if (!/^(DIV|SECTION|ARTICLE|UL|OL|TABLE|TBODY)$/.test(el.tagName)) return null;
    for (const a of el.attributes) {
      if (!a.name.startsWith('data-')) continue;
      const d = dateFromToken(a.value);
      if (d && el.querySelector('h2,h3,h4')) return d;
    }
    return null;
  }

  function dateLabel(text) {
    const m = text.match(DATE_LABEL);
    return m ? isoFrom(m[1], m[2]) : null;
  }

  // ---------- 상영관 ----------
  function isVenueText(t) {
    return /CGV/.test(t) && /(압구정|청담|Apgujeong|Cheongdam|관)/.test(t) && t.length < 120;
  }

  P.parseVenue = function (input) {
    let ko;
    let en = '';
    if (typeof input === 'string') {
      ko = clean(input);
    } else {
      const sp = P.splitBilingual(input);
      ko = sp.ko || textOf(input);
      en = sp.en;
    }
    const second = ko.indexOf('CGV', 3);
    if (second > 0) {
      if (!en) en = ko.slice(second).trim();
      ko = ko.slice(0, second).trim();
    }
    const theater = U.theaterOf(ko + ' ' + en);
    const building = (ko.match(/\((신관|본관)\)/) || [])[1] || '';
    const hall = ko
      .replace(/^CGV\s*/, '')
      .replace(/^(압구정|청담\s*씨네시티|청담)/, '')
      .replace(/\((신관|본관)\)/, '')
      .trim();
    const info = U.theaterInfo(theater);
    const short = [theater === 'other' ? ko : info.short, building, hall].filter(Boolean).join(' ');
    return { name: ko, nameEn: en, theater, building, hall, short };
  };

  // ---------- 표시(태그) ----------
  P.normTag = function (t) {
    t = clean(t);
    if (!t) return null;
    if (GV_RE.test(t)) return { key: 'gv', label: 'GV' };
    if (/시네토크|cine\s*talk|^CT(?![a-z])/i.test(t)) return { key: 'talk', label: '시네토크' };
    if (/스페셜\s*토크|special\s*talk|^ST(?![a-z])/i.test(t)) return { key: 'talk', label: '스페셜토크' };
    if (/마스터\s*클래스|master\s*class/i.test(t)) return { key: 'talk', label: '마스터클래스' };
    if (/라이브|공연|live/i.test(t)) return { key: 'event', label: '공연' };
    const age = t.match(/(\d{2})\s*세/);
    if (age) return { key: 'age', label: `${age[1]}세+` };
    if (/청소년\s*관람\s*불가/.test(t)) return { key: 'age', label: '청불' };
    if (/전체\s*관람|^G$|^ALL$/i.test(t)) return { key: 'age', label: '전체' };
    const sub = t.match(/^(KE|EK|KN|K|E|N)(?=[가-힣A-Z(]|$)/);
    if (sub) return { key: 'sub', label: sub[1] };
    return { key: 'etc', label: t.length > 14 ? t.slice(0, 13) + '…' : t };
  };

  function addTag(session, raw) {
    const tag = P.normTag(raw);
    if (!tag) return;
    if (!session.tags.some((x) => x.label === tag.label)) session.tags.push(tag);
  }

  // ---------- 시간표 페이지 ----------
  function nextSkipping(walker) {
    for (;;) {
      if (walker.nextSibling()) return walker.currentNode;
      if (!walker.parentNode()) return null;
    }
  }

  function collectEvents(root, loose) {
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const events = [];
    const carriers = new Set();
    let node = walker.currentNode;
    while (node) {
      let skip = false;
      if (node.nodeType === 1) {
        const el = node;
        const tag = el.tagName;
        const marker = idMarker(el) || dataMarker(el);
        if (marker) events.push({ type: 'day', date: marker, el });
        if (/^H[1-6]$/.test(tag)) {
          const t = textOf(el);
          const dl = t.length < 30 ? dateLabel(t) : null;
          if (dl) events.push({ type: 'dayHeading', date: dl, el });
          else if (isVenueText(t)) events.push({ type: 'venue', el });
          else if (tag === 'H1' || tag === 'H2') events.push({ type: 'break', el });
          else if (t) {
            events.push({ type: 'program', el });
            // 제목 자체가 작품 링크인 경우(장편 단독 상영 등)
            el.querySelectorAll('a[href*="/films/"]').forEach((a) => events.push({ type: 'film', el: a }));
          }
          skip = true;
        } else if (tag === 'A' && FILM_HREF.test(el.getAttribute('href') || '')) {
          events.push({ type: 'film', el });
          skip = true;
        } else if (tag === 'LI') {
          events.push({ type: 'li', el });
          const t = textOf(el);
          if (t.length < 30) {
            const dl = dateLabel(t);
            if (dl) events.push({ type: 'dateLabel', date: dl, el });
          }
        } else if (loose && /^(DIV|P|STRONG|SPAN|DT|TH|CAPTION|B)$/.test(tag) && el.children.length <= 3) {
          const t = textOf(el);
          if (/^CGV/.test(t) && isVenueText(t) && !TIME_RANGE.test(t)) {
            events.push({ type: 'venue', el });
            skip = true;
          }
        } else if (/^(BUTTON|SPAN|DIV|A)$/.test(tag) && el.children.length <= 3) {
          const t = textOf(el);
          if (t.length < 30) {
            const dl = dateLabel(t);
            if (dl) events.push({ type: 'dateLabel', date: dl, el });
          }
        }
      } else if (node.nodeType === 3) {
        const v = node.nodeValue;
        if (v && /\d{1,2}:\d{2}/.test(v)) {
          const carrier = timeCarrier(node);
          if (carrier && !carriers.has(carrier)) {
            carriers.add(carrier);
            const time = P.parseTime(textOf(carrier));
            if (time) events.push({ type: 'time', el: carrier, time });
          }
        }
      }
      node = skip ? nextSkipping(walker) : walker.nextNode();
    }
    return events;
  }

  function newSession(time, ctx, el) {
    return {
      dateA: ctx.dayA,
      dateB: ctx.dayB,
      date: null,
      start: time.start,
      end: time.end,
      endKnown: time.endKnown,
      nextDay: time.nextDay,
      venue: ctx.venue,
      program: null,
      films: [],
      tags: [],
      _el: el,
    };
  }

  // 시각 요소 바로 앞에 '익일' 표시가 따로 붙어 있는지
  function hasNextDayMark(carrier) {
    const el = carrier.nodeType === 1 ? carrier : carrier.parentElement;
    const prev = (carrier.nodeType === 1 ? carrier : carrier).previousSibling;
    const cands = [prev, el && el.previousElementSibling];
    return cands.some((n) => n && textOf(n).length < 24 && NEXT_DAY.test(textOf(n)));
  }

  function sessionsFromEvents(events) {
    const ctx = { dayA: null, dayB: null, venue: null };
    const sessions = [];
    let cur = null;
    let pending = null; // 시각보다 먼저 나온 프로그램 제목
    for (const ev of events) {
      switch (ev.type) {
        case 'day':
          ctx.dayA = ev.date;
          cur = null;
          pending = null;
          break;
        case 'dayHeading':
          ctx.dayB = ev.date;
          cur = null;
          pending = null;
          break;
        case 'venue':
          ctx.venue = P.parseVenue(ev.el);
          cur = null;
          pending = null;
          break;
        case 'break':
          ctx.venue = null;
          cur = null;
          pending = null;
          break;
        case 'time': {
          let time = ev.time;
          if (!time.nextDay && hasNextDayMark(ev.el)) time = P.parseTime('익일 ' + textOf(ev.el));
          cur = newSession(time, ctx, ev.el);
          if (pending) {
            cur.program = pending;
            pending = null;
          }
          sessions.push(cur);
          break;
        }
        case 'program': {
          const sp = P.splitBilingual(ev.el);
          if (cur && cur.films.length === 0) {
            if (!cur.program) cur.program = sp;
            else if (!cur.program.en && !HANGUL.test(sp.ko)) cur.program.en = sp.ko; // 영문 제목이 따로 있는 경우
          } else {
            pending = sp;
            if (cur && cur.films.length) cur = null; // 작품 목록 뒤에 나온 제목 = 다음 회차 또는 회차 밖
          }
          break;
        }
        case 'film':
          if (cur) {
            const f = filmFromLink(ev.el);
            if (f.slug && !cur.films.some((x) => x.slug === f.slug)) cur.films.push(f);
          }
          break;
        case 'li':
          if (cur) {
            const el = ev.el;
            const t = textOf(el);
            if (t && t.length <= 90 && !/\d{1,2}:\d{2}/.test(t) && !el.querySelector('a[href*="/films/"],h2,h3,h4')) {
              addTag(cur, P.splitBilingual(el).ko || t);
            }
          }
          break;
        default:
          break;
      }
    }
    return sessions;
  }

  function filmFromLink(a) {
    const url = absUrl(a.getAttribute('href') || '');
    const sp = P.splitBilingual(a);
    return { slug: P.slugFromUrl(url), url, title: sp.ko, titleEn: sp.en };
  }

  // 탭 패널에 id가 없을 때: 회차들을 감싸는 공통 부모의 자식 순서 = 날짜 탭 순서로 본다
  function assignByPanelOrder(sessions, labelDates) {
    if (!sessions.length || labelDates.length < 2) return false;
    const chains = sessions.map((s) => {
      const chain = [];
      for (let n = s._el.nodeType === 1 ? s._el : s._el.parentElement; n; n = n.parentElement) chain.unshift(n);
      return chain;
    });
    let depth = 0;
    for (;;) {
      const n = chains[0][depth];
      if (!n || !chains.every((c) => c[depth] === n)) break;
      depth++;
    }
    const panels = [];
    const idx = chains.map((c) => {
      const p = c[depth];
      let i = panels.indexOf(p);
      if (i < 0) {
        panels.push(p);
        i = panels.length - 1;
      }
      return i;
    });
    if (panels.length !== labelDates.length) return false;
    sessions.forEach((s, i) => (s.date = labelDates[idx[i]]));
    return true;
  }

  function distinct(arr) {
    return [...new Set(arr.filter(Boolean))];
  }

  P.parseTimetable = function (html) {
    const doc = parseDoc(html);
    const root = doc.querySelector('main') || doc.body;
    root.querySelectorAll('header,footer,nav').forEach((n) => {
      // 머리말·꼬리말은 버리되, 혹시 시간표를 감싸고 있으면 남긴다
      if (!n.querySelector('a[href*="/films/"]')) n.remove();
    });

    let events = collectEvents(root, false);
    if (!events.some((e) => e.type === 'venue')) events = collectEvents(root, true);
    const sessions = sessionsFromEvents(events);
    const warnings = [];

    // 날짜 정하기: id 표시 → 날짜 제목 → 탭 순서
    const datesA = distinct(sessions.map((s) => s.dateA));
    const datesB = distinct(sessions.map((s) => s.dateB));
    const labelDates = distinct(events.filter((e) => e.type === 'dateLabel').map((e) => e.date));
    let strategy = 'none';
    if (datesA.length >= 2) {
      sessions.forEach((s) => (s.date = s.dateA));
      strategy = 'id';
    } else if (datesB.length >= 2) {
      sessions.forEach((s) => (s.date = s.dateB));
      strategy = 'heading';
    } else if (assignByPanelOrder(sessions, labelDates)) {
      strategy = 'panel';
    } else if (datesA.length === 1 || datesB.length === 1) {
      // 한 날짜만 들어 있는 페이지
      sessions.forEach((s) => (s.date = s.dateA || s.dateB));
      strategy = datesA.length ? 'id' : 'heading';
    }

    const dated = sessions.filter((s) => s.date);
    const undated = sessions.length - dated.length;
    if (undated) warnings.push(`날짜를 알 수 없는 회차 ${undated}개를 뺐어요`);
    const noVenue = dated.filter((s) => !s.venue).length;
    if (noVenue) warnings.push(`상영관을 알 수 없는 회차 ${noVenue}개`);

    const allFilmLinks = [];
    const seenFilm = new Set();
    root.querySelectorAll('a[href*="/films/"]').forEach((a) => {
      const f = filmFromLink(a);
      if (f.slug && !seenFilm.has(f.slug)) {
        seenFilm.add(f.slug);
        allFilmLinks.push(f);
      }
    });

    const result = P.finalize(dated, {
      source: 'timetable',
      strategy,
      warnings,
      extraDays: distinct([...events.filter((e) => e.type === 'day').map((e) => e.date), ...labelDates]),
    });
    result.allFilms = allFilmLinks;
    result.stats.rawSessions = sessions.length;
    result.stats.events = events.length;
    return result;
  };

  // 회차 목록을 정리해서 앱이 쓰는 모양으로 만든다
  P.finalize = function (sessions, meta) {
    const byId = new Map();
    for (const s of sessions) {
      const venue = s.venue || P.parseVenue('');
      const program = s.program && s.program.ko ? s.program : { ko: (s.films[0] && s.films[0].title) || '상영', en: '' };
      const hallKey = (venue.building + venue.hall).replace(/\s+/g, '').toLowerCase() || 'x';
      const id = `${s.date}@${U.pad(s.start, 4)}@${venue.theater}-${hallKey}`;
      const prev = byId.get(id);
      if (prev) {
        for (const f of s.films) if (!prev.films.some((x) => x.slug === f.slug)) prev.films.push(f);
        for (const t of s.tags) if (!prev.tags.some((x) => x.label === t.label)) prev.tags.push(t);
        continue;
      }
      byId.set(id, {
        id,
        date: s.date,
        start: s.start,
        end: s.end,
        endKnown: s.endKnown !== false,
        nextDay: s.start >= 1440,
        venue,
        program: { ko: program.ko, en: program.en || '' },
        section: sectionOf(program.ko),
        films: s.films.map((f) => ({ slug: f.slug, url: f.url, title: f.title, titleEn: f.titleEn })),
        tags: s.tags,
      });
    }
    const list = [...byId.values()].sort(
      (a, b) => U.dayNum(a.date) - U.dayNum(b.date) || a.start - b.start || a.venue.short.localeCompare(b.venue.short),
    );
    const films = {};
    for (const s of list) {
      for (const f of s.films) {
        if (!films[f.slug]) films[f.slug] = { slug: f.slug, url: f.url, title: f.title, titleEn: f.titleEn, sessionIds: [] };
        films[f.slug].sessionIds.push(s.id);
      }
    }
    // 회차가 있는 날 + (영화제 기간 안의) 탭 날짜. 공지 속 날짜가 섞여 들어오지 않게 기간으로 거른다.
    const lo = U.dayNum(CFG.startDate);
    const hi = U.dayNum(CFG.endDate);
    const extra = (meta.extraDays || []).filter((d) => U.dayNum(d) >= lo && U.dayNum(d) <= hi);
    const days = distinct([...list.map((s) => s.date), ...extra]).sort();
    return {
      version: 1,
      parsedAt: new Date().toISOString(),
      source: meta.source,
      dateStrategy: meta.strategy,
      days,
      sessions: list,
      films,
      sections: distinct(list.map((s) => s.section)),
      warnings: meta.warnings || [],
      stats: { sessions: list.length, films: Object.keys(films).length },
    };
  };

  function sectionOf(programTitle) {
    return clean(String(programTitle || '').replace(/\s*\d+\s*$/, '')) || '기타';
  }
  P.sectionOf = sectionOf;

  // ---------- 작품 상세 페이지 ----------
  const SAFE_TAGS = new Set([
    'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE',
    'FIGURE', 'FIGCAPTION', 'IMG', 'A', 'SPAN', 'DIV', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH',
    'DL', 'DT', 'DD', 'SMALL', 'SUP', 'SUB', 'HR',
  ]);
  const DROP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|FORM|INPUT|BUTTON|SELECT|TEXTAREA|OBJECT|EMBED|SVG|CANVAS|NAV|HEADER|FOOTER|TEMPLATE|LINK|META)$/;

  function safeUrl(u) {
    if (!u || !String(u).trim()) return '';
    const a = absUrl(String(u).trim());
    return /^https?:\/\//i.test(a) ? a : '';
  }

  function videoLink(src) {
    const u = safeUrl(src);
    let m = u.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/);
    if (m) return `https://www.youtube.com/watch?v=${m[1]}`;
    m = u.match(/player\.vimeo\.com\/video\/(\d+)/);
    if (m) return `https://vimeo.com/${m[1]}`;
    return '';
  }

  // 허용한 태그·속성만 남겨서 다시 만든다 (스크립트·이벤트 속성 제거)
  function sanitizeInto(src, out, doc) {
    src.childNodes.forEach((n) => {
      if (n.nodeType === 3) {
        out.appendChild(doc.createTextNode(n.nodeValue));
        return;
      }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (DROP_TAGS.test(tag)) return;
      if (tag === 'IFRAME') {
        const v = videoLink(n.getAttribute('src') || n.getAttribute('data-src') || '');
        if (v) {
          const a = doc.createElement('a');
          a.href = v;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.className = 'video-link';
          a.textContent = '영상 보기';
          out.appendChild(a);
        }
        return;
      }
      let el;
      if (tag === 'H1' || tag === 'H2') el = doc.createElement('h4');
      else if (SAFE_TAGS.has(tag)) el = doc.createElement(tag.toLowerCase());
      else {
        sanitizeInto(n, out, doc); // 모르는 태그는 껍데기만 벗긴다
        return;
      }
      if (tag === 'A') {
        const href = safeUrl(n.getAttribute('href') || '');
        if (href) {
          el.setAttribute('href', href);
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      } else if (tag === 'IMG') {
        const src = safeUrl(n.getAttribute('data-src') || n.getAttribute('data-lazy-src') || n.getAttribute('src') || '');
        if (!src || /^data:/i.test(src)) return;
        el.setAttribute('src', src);
        const srcset = n.getAttribute('data-srcset') || n.getAttribute('srcset');
        if (srcset) {
          const fixed = srcset
            .split(',')
            .map((part) => {
              const [u, w] = part.trim().split(/\s+/);
              const su = safeUrl(u);
              return su ? `${su}${w ? ' ' + w : ''}` : '';
            })
            .filter(Boolean)
            .join(', ');
          if (fixed) {
            el.setAttribute('srcset', fixed);
            el.setAttribute('sizes', '(max-width: 640px) 100vw, 560px');
          }
        }
        el.setAttribute('alt', n.getAttribute('alt') || '');
        el.setAttribute('loading', 'lazy');
        el.setAttribute('decoding', 'async');
        el.setAttribute('referrerpolicy', 'no-referrer');
      } else if (tag === 'TD' || tag === 'TH') {
        ['colspan', 'rowspan'].forEach((k) => n.hasAttribute(k) && el.setAttribute(k, n.getAttribute(k)));
      }
      sanitizeInto(n, el, doc);
      out.appendChild(el);
    });
  }

  function sanitizeFragment(frag) {
    const doc = document.implementation.createHTMLDocument('');
    const box = doc.createElement('div');
    sanitizeInto(frag, box, doc);
    // 빈 껍데기 정리
    box.querySelectorAll('p,div,span,li').forEach((n) => {
      if (!n.textContent.trim() && !n.querySelector('img,a.video-link')) n.remove();
    });
    return box.innerHTML.trim();
  }

  function rangeFragment(doc, startNode, endNode, root) {
    const r = doc.createRange();
    if (startNode) r.setStartAfter(startNode);
    else r.setStart(root, 0);
    if (endNode) r.setEndBefore(endNode);
    else r.setEnd(root, root.childNodes.length);
    return r.cloneContents();
  }

  function hangulRatio(t) {
    const letters = (t.match(/[가-힣A-Za-z]/g) || []).length;
    return letters ? (t.match(/[가-힣]/g) || []).length / letters : 0;
  }

  // 작품 페이지의 'SCREENING' 항목: timetable/#d1126 링크를 기준으로 읽는다
  function screeningsOf(root) {
    const out = [];
    root.querySelectorAll('a[href*="timetable"]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      const hm = href.match(/#(.+)$/);
      const date = hm ? dateFromToken(hm[1]) : null;
      if (!date) return;
      let box = a.parentElement;
      let picked = null;
      for (let i = 0; i < 5 && box; i++) {
        if (box.querySelectorAll('a[href*="timetable"][href*="#"]').length > 1) break; // 다른 회차까지 넘어가지 않게
        if (/\d{1,2}:\d{2}/.test(textOf(box))) {
          picked = box;
          break;
        }
        box = box.parentElement;
      }
      if (!picked) return;
      const text = textOf(picked);
      const time = P.parseTime(text, true);
      if (!time) return;
      const program = P.splitBilingual(a);
      const tm = text.match(TIME_RANGE) || text.match(/\d{1,2}:\d{2}/);
      let after = tm ? text.slice(tm.index + tm[0].length) : text;
      const at = program.ko ? after.indexOf(program.ko) : -1;
      let venueText = at > 0 ? after.slice(0, at) : (after.match(/CGV.*?(관|Cinema\s*\d+|ART\s*\d+)/) || [''])[0];
      venueText = clean(venueText.replace(/익일|next\s*day/gi, ''));
      const tags = [];
      if (GV_RE.test(text)) tags.push({ key: 'gv', label: 'GV' });
      const age = text.match(/(\d{2})\s*세/);
      if (age) tags.push({ key: 'age', label: `${age[1]}세+` });
      out.push({ date, ...time, venueText, venue: P.parseVenue(venueText), program, tags, ko: HANGUL.test(text) });
    });
    // 한국어/영어 중복 제거 (한국어 항목 우선)
    const seen = new Map();
    for (const s of out.sort((a, b) => Number(b.ko) - Number(a.ko))) {
      const key = `${s.date}|${s.start}|${s.venue.theater}`;
      if (!seen.has(key)) seen.set(key, s);
    }
    return [...seen.values()].sort((a, b) => U.dayNum(a.date) - U.dayNum(b.date) || a.start - b.start);
  }

  P.parseFilm = function (html, url) {
    const doc = parseDoc(html);
    const h1 = doc.querySelector('main h1, article h1, h1');
    const ogTitle = (doc.querySelector('meta[property="og:title"]') || {}).content || doc.title || '';
    const title = h1 ? P.splitBilingual(h1) : P.splitText(clean(ogTitle.split(/[–|-]/)[0]));
    const ogImage = safeUrl((doc.querySelector('meta[property="og:image"]') || {}).content || '');

    // 본문 범위: h1을 포함하면서 h2 소제목들을 품은 가장 작은 요소
    let root = h1 ? h1.parentElement : doc.body;
    while (root && root !== doc.body && root.querySelectorAll('h2').length < 2) root = root.parentElement;
    if (!root) root = doc.body;
    root.querySelectorAll('nav,footer,aside,form,header').forEach((n) => {
      // 작품 제목·소제목을 품은 머리말은 본문이므로 남긴다
      if (n.querySelector('h1,h2') || (h1 && n.contains(h1))) return;
      n.remove();
    });

    const h2s = [...root.querySelectorAll('h2')].filter((h) => !h1 || !h.contains(h1));
    const first = h2s[0] || null;
    const introFrag = rangeFragment(doc, h1 && root.contains(h1) ? h1 : null, first, root);
    const introText = clean(introFrag.textContent);

    // 정보 줄: '감독 | 2026 | Fiction | Color | DCP | 32min | ...'
    let infoLine = '';
    const holder = doc.createElement('div'); // 분석용 문서에 만들어야 이미지를 미리 불러오지 않는다
    holder.appendChild(introFrag.cloneNode(true));
    holder.querySelectorAll('p,div,li,span').forEach((n) => {
      const t = clean(n.textContent);
      if (!infoLine && t.includes('|') && /(\d+\s*(min|분))|20\d\d/.test(t) && t.length < 200) infoLine = t;
    });
    if (!infoLine) {
      const m = introText.match(/[^|]{1,60}(\|[^|]{1,40}){3,}/);
      if (m) infoLine = clean(m[0]);
    }
    const parts = infoLine.split('|').map(clean);
    const runtime = Number((infoLine.match(/(\d+)\s*(?:min|분)/i) || [])[1]) || null;
    const director = parts[0] && !/^\d/.test(parts[0]) ? parts[0] : '';

    // 소제목별 내용 (같은 제목이 두 번 나오면 한국어/영어로 나눈다)
    const sectionsMap = new Map();
    h2s.forEach((h, i) => {
      const label = clean(h.textContent).replace(/\s+/g, ' ');
      const frag = rangeFragment(doc, h, h2s[i + 1] || null, root);
      const text = clean(frag.textContent);
      const html = sanitizeFragment(frag);
      if (!html && !text) return;
      const key = label.toUpperCase();
      const entry = sectionsMap.get(key) || { label, ko: null, en: null };
      const item = { html, text };
      if (hangulRatio(text) >= 0.2) {
        if (!entry.ko) entry.ko = item;
        else if (!entry.en) entry.en = item;
      } else if (!entry.en) entry.en = item;
      else if (!entry.ko) entry.ko = item;
      sectionsMap.set(key, entry);
    });
    const sections = [...sectionsMap.values()].filter((s) => !/^SCREENING|상영\s*일정/i.test(s.label));

    const stills = [];
    root.querySelectorAll('img').forEach((img) => {
      const src = safeUrl(img.getAttribute('data-src') || img.getAttribute('src') || '');
      if (src && !stills.includes(src) && !/logo|icon|favicon/i.test(src)) stills.push(src);
    });
    const videos = [];
    root.querySelectorAll('iframe').forEach((f) => {
      const v = videoLink(f.getAttribute('src') || f.getAttribute('data-src') || '');
      if (v && !videos.includes(v)) videos.push(v);
    });

    let thumb = '';
    const firstImg = root.querySelector('img[srcset], img');
    if (firstImg) {
      const srcset = firstImg.getAttribute('srcset') || firstImg.getAttribute('data-srcset') || '';
      const cands = srcset
        .split(',')
        .map((p) => p.trim().split(/\s+/))
        .map(([u, w]) => ({ u: safeUrl(u || ''), w: parseInt(w, 10) || 0 }))
        .filter((c) => c.u && c.w >= 200)
        .sort((a, b) => a.w - b.w);
      thumb = (cands[0] && cands[0].u) || safeUrl(firstImg.getAttribute('data-src') || firstImg.getAttribute('src') || '');
    }

    return {
      slug: P.slugFromUrl(url),
      url,
      title: title.ko,
      titleEn: title.en,
      infoLine,
      director,
      runtime,
      image: ogImage || stills[0] || '',
      thumb: thumb || ogImage || '',
      introHtml: sanitizeFragment(rangeFragment(doc, h1 && root.contains(h1) ? h1 : null, first, root)),
      sections,
      stills,
      videos,
      screenings: screeningsOf(root),
      parsedAt: new Date().toISOString(),
    };
  };

  // 시간표에서 날짜를 못 읽었을 때: 작품 페이지들의 상영 일정으로 회차표를 다시 만든다
  P.buildFromFilms = function (filmDetails) {
    const sessions = [];
    for (const f of filmDetails) {
      if (!f || !f.screenings) continue;
      for (const sc of f.screenings) {
        sessions.push({
          date: sc.date,
          start: sc.start,
          end: sc.end,
          endKnown: sc.endKnown,
          venue: sc.venue,
          program: sc.program,
          films: [{ slug: f.slug, url: f.url, title: f.title, titleEn: f.titleEn }],
          tags: sc.tags || [],
        });
      }
    }
    return P.finalize(sessions, { source: 'films', strategy: 'film-pages', warnings: [] });
  };

  window.SiffParse = P;
})();
