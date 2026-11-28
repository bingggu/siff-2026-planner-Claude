// 화면 구성과 동작
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const U = window.U;
  const M = window.Matcher;
  const D = window.Data;
  const St = window.Store;
  const G = window.Grid;
  const esc = U.esc;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  const S = {
    tt: null,
    ttAt: 0,
    ttStale: false,
    ttError: null,
    ttLoading: false,
    progress: null,
    date: null,
    mounted: null, // 현재 그려진 화면 ('day:2026-11-28', 'plan' …)
    filters: { q: '', theater: 'all', section: 'all', gv: false, seats: false },
    match: new Map(),
    matchLoading: new Set(),
    mobileTab: 'list',
    planView: 'grid',
    calendarOpen: false,
    cgvDates: null,
    sheet: null,
    sheetPushed: false,
    lastFocus: null,
    debug: { raw: null, theaters: null },
  };

  const SECTION_LABELS = {
    SYNOPSIS: '시놉시스',
    'DIRECTING INTENTION': '연출 의도',
    "DIRECTOR'S NOTE": '연출 의도',
    DIRECTOR: '감독',
    STAFF: '스태프',
    CAST: '출연',
    'PROGRAM NOTE': '프로그램 노트',
    FILMOGRAPHY: '필모그래피',
    FESTIVALS: '영화제 상영',
  };

  // ---------- 공통 ----------
  const festivalDays = () => {
    const set = new Set(U.festivalDays());
    if (S.tt) S.tt.days.forEach((d) => set.add(d));
    return [...set].sort();
  };

  function defaultDate() {
    const days = festivalDays();
    const today = U.nowKST().iso;
    if (days.includes(today)) return today;
    return U.dayNum(today) < U.dayNum(days[0]) ? days[0] : days[days.length - 1];
  }

  const sessionById = (id) => (S.tt ? S.tt.sessions.find((s) => s.id === id) : null);
  const sessionsOf = (iso) => (S.tt ? S.tt.sessions.filter((s) => s.date === iso) : []);
  const matchOf = (s) => {
    const r = S.match.get(s.date);
    return r ? r.bySession.get(s.id) || null : undefined;
  };
  const thClass = (key) => (key === 'apgujeong' ? 'apg' : key === 'cheongdam' ? 'chd' : 'etc');

  function isPast(s) {
    const now = U.nowKST();
    return U.dayNum(s.date) * 1440 + s.end < U.dayNum(now.iso) * 1440 + now.min;
  }

  let toastTimer = null;
  function toast(msg, { warn = false, action = null } = {}) {
    const el = $('#toast');
    el.className = 'toast show' + (warn ? ' warn' : '');
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : ''}`;
    if (action) $('.toast-act', el).onclick = () => {
      action.fn();
      el.className = 'toast';
    };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = 'toast'), action ? 6000 : 3200);
  }

  // ---------- 라우팅 ----------
  function parseRoute() {
    const parts = location.hash
      .replace(/^#\/?/, '')
      .split('/')
      .map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return p;
        }
      });
    const r = { view: 'day', date: null, sheet: null };
    if (parts[0] === 'plan') {
      r.view = 'plan';
      if (parts[1] === 'item' && parts[2]) r.sheet = { type: 'item', id: parts[2] };
      if (parts[1] === 'film' && parts[2]) r.sheet = { type: 'film', slug: parts[2] };
    } else if (parts[0] === 'debug') r.view = 'debug';
    else if (parts[0] === 'import') {
      r.view = 'import';
      r.code = parts.slice(1).join('/');
    } else {
      if (parts[0] === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || '')) r.date = parts[1];
      if (parts[2] === 'film' && parts[3]) r.sheet = { type: 'film', slug: parts[3] };
      if (parts[2] === 'item' && parts[3]) r.sheet = { type: 'item', id: parts[3] };
    }
    return r;
  }

  const enc = encodeURIComponent;
  const dayHash = (iso) => `#/day/${iso}`;
  function baseHash() {
    const r = parseRoute();
    return r.view === 'plan' ? '#/plan' : dayHash(S.date || defaultDate());
  }

  // 주소를 바꾸되 뒤로 가기 기록은 남기지 않는다
  function replaceRoute(hash) {
    try {
      history.replaceState(null, '', hash);
      render();
    } catch {
      location.replace(hash); // hashchange가 다시 그린다
    }
  }

  function openSheetRoute(suffix) {
    S.lastFocus = document.activeElement;
    if (window.__PREVIEW) return replaceRoute(baseHash() + suffix); // 미리보기 틀 안에서는 기록을 쌓지 않는다
    S.sheetPushed = true;
    location.hash = baseHash() + suffix;
  }

  function closeSheet() {
    if (S.sheetPushed) {
      S.sheetPushed = false;
      history.back(); // 휴대폰 '뒤로' 버튼과 같은 동작
    } else replaceRoute(baseHash());
  }

  // ---------- 그리기 ----------
  function render() {
    const r = parseRoute();
    $$('.topnav a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.nav === (r.view === 'import' ? 'plan' : r.view)));
    if (r.view === 'import') {
      S.mounted = 'import';
      renderImport(r.code);
      renderSheet(null);
      return;
    }
    if (r.view === 'debug') {
      if (S.mounted !== 'debug') mountDebug();
      paintDebug();
      renderSheet(null);
      return;
    }
    if (r.view === 'plan') {
      if (S.mounted !== 'plan') mountPlan();
      paintPlan();
    } else {
      const days = festivalDays();
      let date = r.date;
      if (!date || !days.includes(date)) {
        date = days.includes(S.date) ? S.date : defaultDate();
        try {
          history.replaceState(null, '', dayHash(date) + (r.sheet ? location.hash.replace(/^#\/day\/[^/]*/, '') : ''));
        } catch {
          /* 주소 정리는 못 해도 화면은 그린다 */
        }
      }
      if (S.date !== date) S.calendarOpen = false;
      S.date = date;
      if (S.mounted !== 'day:' + date) mountDay(date);
      paintDay();
      if (S.tt) ensureMatch(date);
    }
    renderSheet(r.sheet);
  }

  function repaint() {
    if (S.mounted && S.mounted.startsWith('day:')) paintDay();
    else if (S.mounted === 'plan') paintPlan();
    else if (S.mounted === 'debug') paintDebug();
    paintSheet();
  }

  // ---------- 날짜별 화면 ----------
  function mountDay(date) {
    S.mounted = 'day:' + date;
    const sections = S.tt ? S.tt.sections : [];
    $('#view').innerHTML = `
    <section class="day" aria-labelledby="day-title">
      <div class="day-head">
        <div class="date-pick">
          <button type="button" class="date-btn" data-act="toggle-cal" aria-haspopup="dialog" aria-expanded="false" id="date-btn">
            <span class="date-big" id="day-title">${esc(U.longDate(date))}</span>
            <span class="chev" aria-hidden="true"></span>
          </button>
          <div class="date-steps">
            <button type="button" data-act="date-step" data-step="-1" aria-label="전날">‹</button>
            <button type="button" data-act="date-step" data-step="1" aria-label="다음 날">›</button>
          </div>
          <div class="cal-pop" id="cal-pop" role="dialog" aria-label="날짜 고르기" hidden></div>
        </div>
        <p class="day-meta" id="day-meta"></p>
      </div>
      <nav class="date-strip" id="date-strip" aria-label="날짜 바로 가기"></nav>
      <div class="seg" role="tablist" aria-label="보기 전환">
        <button type="button" role="tab" data-act="tab" data-tab="list" id="tab-list"></button>
        <button type="button" role="tab" data-act="tab" data-tab="mine" id="tab-mine"></button>
      </div>
      <div class="day-cols" id="day-cols">
        <div class="col-list">
          <div class="filters">
            <label class="search">
              <span class="sr">작품 검색</span>
              <input type="search" id="q" placeholder="작품·감독 이름으로 찾기" value="${esc(S.filters.q)}" autocomplete="off">
            </label>
            <div class="chips" role="group" aria-label="걸러 보기">
              <button type="button" class="chip" data-act="filter-theater" data-v="all">전체 극장</button>
              ${CFG.theaters.map((t) => `<button type="button" class="chip chip-${thClass(t.key)}" data-act="filter-theater" data-v="${t.key}">${esc(t.short)}</button>`).join('')}
              <button type="button" class="chip" data-act="filter-gv">GV</button>
              <button type="button" class="chip" data-act="filter-seats">남은 좌석</button>
              <label class="chip chip-select"><span class="sr">섹션</span>
                <select id="section">
                  <option value="all">모든 섹션</option>
                  ${sections.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
                </select>
              </label>
            </div>
          </div>
          <div class="seat-bar" id="seat-bar" aria-live="polite"></div>
          <div id="sess-list"></div>
        </div>
        <aside class="col-mine" aria-labelledby="mine-title">
          <div class="mine-head">
            <h2 id="mine-title">이 날 내 시간표</h2>
            <a href="#/plan" class="link">전체 시간표</a>
          </div>
          <div id="mine-grid"></div>
        </aside>
      </div>
    </section>`;
    const q = $('#q');
    q.addEventListener('input', () => {
      S.filters.q = q.value;
      paintList();
    });
    const sec = $('#section');
    sec.value = sections.includes(S.filters.section) ? S.filters.section : 'all';
    sec.addEventListener('change', () => {
      S.filters.section = sec.value;
      paintList();
    });
  }

  function paintDay() {
    if (!S.mounted || !S.mounted.startsWith('day:')) return;
    const date = S.date;
    const sessions = sessionsOf(date);
    const mine = St.byDate(date);
    const filmCount = new Set(sessions.flatMap((s) => s.films.map((f) => f.slug))).size;

    $('#day-meta').innerHTML = S.tt
      ? `<span>${sessions.length}회차</span><span>작품 ${filmCount}편</span>${S.ttStale ? '<span class="warn-text">저장해 둔 시간표를 보여 주고 있어요</span>' : ''}`
      : '';
    $('#tab-list').innerHTML = `상영작 <b>${sessions.length}</b>`;
    $('#tab-mine').innerHTML = `내 시간표 <b>${mine.length}</b>`;
    $('#tab-list').setAttribute('aria-selected', S.mobileTab === 'list');
    $('#tab-mine').setAttribute('aria-selected', S.mobileTab === 'mine');
    $('#day-cols').dataset.tab = S.mobileTab;

    $$('[data-act="filter-theater"]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.filters.theater));
    $('[data-act="filter-gv"]').setAttribute('aria-pressed', S.filters.gv);
    $('[data-act="filter-seats"]').setAttribute('aria-pressed', S.filters.seats);

    paintCalendar();
    paintDateStrip();
    paintSeatBar();
    paintList();
    G.renderDay($('#mine-grid'), mine, { date });
  }

  function paintSeatBar() {
    const el = $('#seat-bar');
    if (!el) return;
    if (!S.tt) {
      el.innerHTML = '';
      return;
    }
    const r = S.match.get(S.date);
    const loading = S.matchLoading.has(S.date);
    const errs = [];
    if (r && r.error) errs.push(r.error);
    if (r)
      for (const th of r.theaters || [])
        if (!th.ok) errs.push(`${th.name}: ${th.error || '불러오지 못함'}`);
    const when = r ? `CGV 기준 ${U.ago(r.at)}` : '좌석 정보를 불러오는 중';
    el.innerHTML = `<span class="seat-when">${loading ? '좌석 새로 확인 중…' : esc(when)}</span>
      <button type="button" class="link" data-act="refresh-seats" ${loading ? 'disabled' : ''}>새로고침</button>
      ${errs.length ? `<p class="seat-err">${errs.map(esc).join('<br>')} <a href="#/debug" class="link">진단</a></p>` : ''}`;
  }

  function norm(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, '');
  }

  function filterSessions(list) {
    const f = S.filters;
    const q = norm(f.q);
    return list.filter((s) => {
      if (f.theater !== 'all' && s.venue.theater !== f.theater) return false;
      if (f.section !== 'all' && s.section !== f.section) return false;
      if (f.gv && !s.tags.some((t) => t.key === 'gv')) return false;
      if (f.seats) {
        const m = matchOf(s);
        if (m && m.cgv && m.cgv.free != null && m.cgv.free <= 0) return false;
      }
      if (q) {
        const hay = [s.program.ko, s.program.en];
        s.films.forEach((fl) => {
          const sum = D.summary(fl.slug);
          hay.push(fl.title, fl.titleEn, sum && sum.director);
        });
        if (!norm(hay.join(' ')).includes(q)) return false;
      }
      return true;
    });
  }

  function seatHtml(s) {
    const m = matchOf(s);
    const r = S.match.get(s.date);
    if (m === undefined) {
      return S.matchLoading.has(s.date) ? '<span class="seat seat-wait">좌석 확인 중</span>' : '';
    }
    if (!m) {
      const thErr = r && r.theaters.find((t) => U.theaterOf(t.name) === s.venue.theater && !t.ok);
      if (thErr || (r && r.error)) return '<span class="seat seat-none">CGV 오류</span>';
      return '<span class="seat seat-none" title="CGV에 아직 예매가 열리지 않았거나 회차가 달라요">CGV 회차 없음</span>';
    }
    const c = m.cgv;
    const st = M.seatState(c);
    const txt = st.key === 'sold' ? '매진' : c.free == null ? '좌석 정보 없음' : c.total ? `잔여 ${c.free}/${c.total}` : `잔여 ${c.free}석`;
    const ratio = c.total && c.free != null ? Math.max(0, Math.min(1, c.free / c.total)) : null;
    return `<span class="seat seat-${st.key}"${ratio != null ? ` style="--r:${ratio.toFixed(3)}"` : ''}>${esc(txt)}</span>`;
  }

  function cgvNameHtml(s) {
    const m = matchOf(s);
    if (!m) return '';
    const conf =
      m.confidence === 'high'
        ? ''
        : `<span class="conf conf-${m.confidence}" title="시작 ${m.dt}분 차이 · 제목 유사도 ${m.titleScore}">${m.confidence === 'mid' ? '확인 권장' : '추정'}</span>`;
    return `<p class="cgv-name">CGV 예매 이름 <b>${esc(m.cgv.title || '(제목 없음)')}</b> <span class="muted">${esc(m.cgv.hall || '')}</span> ${conf}</p>`;
  }

  function tagsHtml(s) {
    return s.tags
      .filter((t) => t.key !== 'sub')
      .map((t) => `<span class="tag${t.key === 'gv' || t.key === 'talk' ? ' tag-gv' : ''}">${esc(t.label)}</span>`)
      .join('');
  }

  function filmMetaText(slug) {
    const sum = D.summary(slug);
    if (!sum) return '';
    const parts = [];
    if (sum.director) parts.push(sum.director);
    if (sum.runtime) parts.push(`${sum.runtime}분`);
    return parts.join(' | ');
  }

  function thumbHtml(f) {
    const sum = D.summary(f.slug);
    if (sum && sum.thumb) return `<img class="thumb" src="${esc(sum.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
    return `<span class="thumb thumb-none" aria-hidden="true">${esc((f.title || '?').slice(0, 1))}</span>`;
  }

  function sessionHtml(s) {
    const item = St.get(s.id);
    const past = isPast(s);
    const bundle = s.films.length > 1;
    const th = thClass(s.venue.theater);
    return `<li class="sess${item ? ' in-plan' : ''}${past ? ' is-past' : ''}">
      <div class="sess-stub">
        ${s.nextDay ? '<em>익일</em>' : ''}<b>${U.hm(s.start)}</b><span>${U.hm(s.end)}</span>
      </div>
      <div class="sess-body">
        <p class="sess-prog"><span class="prog">${esc(s.program.ko)}</span>${bundle ? `<span class="bundle">${s.films.length}편 묶음</span>` : ''}</p>
        <ul class="films">
          ${s.films
            .map(
              (f) => `<li><button type="button" class="film" data-act="open-film" data-slug="${esc(f.slug)}">
                <span class="thumb-wrap" data-thumb="${esc(f.slug)}">${thumbHtml(f)}</span>
                <span class="film-txt">
                  <span class="film-title">${esc(f.title)}${item && item.picks.includes(f.slug) ? '<span class="pick" title="보고 싶은 작품으로 고름">고름</span>' : ''}</span>
                  ${f.titleEn ? `<span class="film-en">${esc(f.titleEn)}</span>` : ''}
                  <span class="film-meta" data-meta="${esc(f.slug)}">${esc(filmMetaText(f.slug))}</span>
                </span></button></li>`,
            )
            .join('')}
        </ul>
        <p class="sess-meta"><span class="venue v-${th}">${esc(s.venue.short || '상영관 미상')}</span>${tagsHtml(s)}${seatHtml(s)}</p>
        ${cgvNameHtml(s)}
      </div>
      <div class="sess-act">
        <button type="button" class="btn-add${item ? ' on' : ''}" data-act="toggle-session" data-id="${esc(s.id)}"
          aria-pressed="${!!item}" aria-label="${esc(`${U.hm(s.start)} ${s.program.ko} ${item ? '시간표에서 빼기' : '시간표에 담기'}`)}">${item ? '담음' : '담기'}</button>
      </div>
    </li>`;
  }

  function paintList() {
    const el = $('#sess-list');
    if (!el) return;
    if (!S.tt) {
      el.innerHTML = S.ttError
        ? `<div class="state state-err"><p><b>SIFF 시간표를 불러오지 못했어요.</b></p><p>${esc(S.ttError)}</p>
            <p><button type="button" class="btn" data-act="reload-tt">다시 시도</button> <a class="link" href="#/debug">진단 보기</a></p></div>`
        : `<div class="state"><p>SIFF 공식 시간표를 불러오는 중…</p>${S.progress ? `<p class="muted">작품 페이지 확인 ${S.progress.d}/${S.progress.n}</p>` : ''}</div>`;
      return;
    }
    const all = sessionsOf(S.date);
    const list = filterSessions(all);
    let html = '';
    if (!all.length) html = '<div class="state"><p>이 날은 상영 회차가 없어요.</p></div>';
    else if (!list.length)
      html = `<div class="state"><p>조건에 맞는 회차가 없어요.</p><p><button type="button" class="btn" data-act="reset-filters">필터 지우기</button></p></div>`;
    else html = `<ol class="sessions">${list.map(sessionHtml).join('')}</ol>`;

    // 검색어가 있으면 다른 날 상영도 알려 준다
    if (S.filters.q.trim()) {
      const q = norm(S.filters.q);
      const hits = new Map();
      for (const s of S.tt.sessions) {
        if (s.date === S.date) continue;
        for (const f of s.films) {
          const sum = D.summary(f.slug);
          if (norm(`${f.title} ${f.titleEn} ${(sum && sum.director) || ''} ${s.program.ko}`).includes(q)) {
            if (!hits.has(f.slug)) hits.set(f.slug, { f, dates: new Set() });
            hits.get(f.slug).dates.add(s.date);
          }
        }
      }
      if (hits.size) {
        html += `<div class="other-days"><h3>다른 날 상영</h3><ul>${[...hits.values()]
          .slice(0, 20)
          .map(
            ({ f, dates }) =>
              `<li><button type="button" class="link" data-act="open-film" data-slug="${esc(f.slug)}">${esc(f.title)}</button>
               ${[...dates].sort().map((d) => `<a href="${dayHash(d)}" class="day-link">${esc(U.shortDate(d))}</a>`).join('')}</li>`,
          )
          .join('')}</ul></div>`;
      }
    }

    // CGV에는 있는데 SIFF 시간표와 짝이 안 맞은 회차
    const r = S.match.get(S.date);
    if (r && r.unmatchedCgv.length && !S.filters.q) {
      html += `<div class="other-days"><h3>CGV에만 보이는 SIFF 회차</h3>
        <p class="muted">SIFF 시간표와 시각이 달라 짝짓지 못했어요. 시간 변경일 수 있어요.</p>
        <ul>${r.unmatchedCgv
          .map(
            (c) => `<li><b>${esc(U.hm(U.hhmmToMin(c.start)))}</b> ${esc(c.title)} <span class="muted">${esc(U.theaterInfo(c.theater).short)} ${esc(c.hall)}</span>
              <span class="seat seat-${M.seatState(c).key}">${c.free == null ? '' : c.free <= 0 ? '매진' : `잔여 ${c.free}${c.total ? '/' + c.total : '석'}`}</span></li>`,
          )
          .join('')}</ul></div>`;
      }
    el.innerHTML = html;
    prefetchFilms(list);
  }

  // ---------- 날짜 달력 ----------
  function paintCalendar() {
    const pop = $('#cal-pop');
    const btn = $('#date-btn');
    if (!pop) return;
    pop.hidden = !S.calendarOpen;
    btn.setAttribute('aria-expanded', S.calendarOpen);
    if (!S.calendarOpen) return;
    const days = festivalDays();
    const first = days[0];
    const last = days[days.length - 1];
    const start = U.addDays(first, -U.weekday(first));
    const end = U.addDays(last, 6 - U.weekday(last));
    const counts = {};
    St.all().forEach((it) => (counts[it.date] = (counts[it.date] || 0) + 1));
    const cgvOpen = S.cgvDates;
    const today = U.nowKST().iso;
    let cells = '';
    for (let n = U.dayNum(start); n <= U.dayNum(end); n++) {
      const d = U.isoFromDayNum(n);
      const inFest = days.includes(d);
      const wd = U.weekday(d);
      const cnt = counts[d] || 0;
      const closed = inFest && cgvOpen && !cgvOpen.has(U.ymd(d));
      const cls = ['cal-d', wd === 0 ? 'sun' : wd === 6 ? 'sat' : '', d === S.date ? 'is-sel' : '', d === today ? 'is-today' : '', closed ? 'is-closed' : '']
        .filter(Boolean)
        .join(' ');
      cells += inFest
        ? `<button type="button" class="${cls}" data-act="pick-date" data-date="${d}" aria-label="${esc(U.longDate(d))}${cnt ? `, 담은 회차 ${cnt}개` : ''}${closed ? ', CGV 예매 정보 없음' : ''}"${d === S.date ? ' aria-current="date"' : ''}>
            <b>${U.parseISO(d).d}</b>${cnt ? `<i>${cnt}</i>` : ''}</button>`
        : `<span class="${cls} is-off" aria-hidden="true"><b>${U.parseISO(d).d}</b></span>`;
    }
    const { m: m1 } = U.parseISO(first);
    const { m: m2 } = U.parseISO(last);
    pop.innerHTML = `<p class="cal-title">${CFG.year}년 ${m1}월${m2 !== m1 ? `–${m2}월` : ''}</p>
      <div class="cal-grid">${['일', '월', '화', '수', '목', '금', '토'].map((w, i) => `<span class="cal-w${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${w}</span>`).join('')}${cells}</div>
      <p class="cal-legend"><i></i>담은 회차 수${cgvOpen ? ' <span class="closed-mark"></span>CGV 예매 전' : ''}</p>`;
  }

  // 넓은 화면(태블릿 가로)용 날짜 줄: 한 번에 눌러 이동
  function paintDateStrip() {
    const el = $('#date-strip');
    if (!el) return;
    const counts = {};
    St.all().forEach((it) => (counts[it.date] = (counts[it.date] || 0) + 1));
    const today = U.nowKST().iso;
    el.innerHTML = festivalDays()
      .map((d) => {
        const wd = U.weekday(d);
        const cls = ['ds', wd === 0 ? 'sun' : wd === 6 ? 'sat' : '', d === S.date ? 'is-sel' : '', d === today ? 'is-today' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-act="pick-date" data-date="${d}"${d === S.date ? ' aria-current="date"' : ''}
          aria-label="${esc(U.longDate(d))}${counts[d] ? `, 담은 회차 ${counts[d]}개` : ''}">
          <b>${U.parseISO(d).d}</b><span>${U.weekdayName(d)}</span>${counts[d] ? `<i>${counts[d]}</i>` : ''}</button>`;
      })
      .join('');
  }

  function goDate(iso) {
    S.calendarOpen = false;
    location.hash = dayHash(iso);
  }

  // ---------- 작품 정보 미리 불러오기 (목록에 감독·러닝타임 표시) ----------
  const prefetchQueue = new Map();
  const prefetchFailed = new Set();
  let prefetching = false;
  function prefetchFilms(list) {
    for (const s of list)
      for (const f of s.films) if (!D.summary(f.slug) && !prefetchFailed.has(f.slug)) prefetchQueue.set(f.slug, f);
    if (!prefetching) runPrefetch();
  }
  async function runPrefetch() {
    prefetching = true;
    while (prefetchQueue.size) {
      const batch = [...prefetchQueue.values()].slice(0, 2);
      batch.forEach((f) => prefetchQueue.delete(f.slug));
      await Promise.all(batch.map((f) => D.getFilm(f.slug, f.url).then(() => updateFilmMeta(f), () => prefetchFailed.add(f.slug))));
      await U.sleep(D.demo ? 0 : 250);
    }
    prefetching = false;
  }
  function updateFilmMeta(f) {
    const sel = CSS.escape(f.slug);
    $$(`[data-meta="${sel}"]`).forEach((n) => (n.textContent = filmMetaText(f.slug)));
    $$(`[data-thumb="${sel}"]`).forEach((n) => (n.innerHTML = thumbHtml(f)));
  }

  // ---------- 좌석 짝짓기 ----------
  // 그리는 함수 안에서 부를 때는 이걸 쓴다 (그리기가 끝난 뒤에 조회 시작)
  function ensureMatchLater(dates) {
    const need = [...new Set(dates)].filter((d) => {
      const have = S.match.get(d);
      return !S.matchLoading.has(d) && !(have && Date.now() - have.at < 55 * 1000);
    });
    if (need.length) setTimeout(() => need.forEach((d) => ensureMatch(d)), 0);
  }

  async function ensureMatch(iso, { force = false } = {}) {
    if (!S.tt || S.matchLoading.has(iso)) return;
    const have = S.match.get(iso);
    if (have && !force && Date.now() - have.at < 55 * 1000) return;
    S.matchLoading.add(iso);
    repaint();
    try {
      const res = await D.matchDay(iso, sessionsOf(iso), { force });
      S.match.set(iso, res);
      res.bySession.forEach((m, id) => St.has(id) && St.rememberCgv(id, m.cgv));
    } catch (err) {
      S.match.set(iso, { date: iso, at: Date.now(), bySession: new Map(), unmatchedCgv: [], theaters: [], error: String(err.message || err) });
    } finally {
      S.matchLoading.delete(iso);
      repaint();
    }
  }

  // ---------- 담기 / 빼기 ----------
  function addSession(s, pickSlug) {
    const conflicts = St.conflictsOf(s);
    const pick = pickSlug || (s.films.length === 1 ? s.films[0].slug : null);
    St.add(s, pick);
    const m = matchOf(s);
    if (m) St.rememberCgv(s.id, m.cgv);
    if (conflicts.length) {
      const c = conflicts[0];
      toast(`담았어요. ${c.program.ko} (${U.timeRange(c.start, c.end)})와 시간이 겹쳐요`, { warn: true });
    } else toast(`${U.shortDate(s.date)} 시간표에 담았어요`);
  }

  function removeItem(id) {
    const it = St.get(id);
    if (!it) return;
    St.remove(id);
    toast('시간표에서 뺐어요', {
      action: { label: '되돌리기', fn: () => St.importObject({ items: [it] }, 'merge') },
    });
  }

  // ---------- 시트 (작품 / 회차) ----------
  function renderSheet(sheet) {
    const root = $('#sheet-root');
    if (!sheet) {
      if (root.innerHTML) {
        root.innerHTML = '';
        document.body.classList.remove('sheet-open');
        if (S.lastFocus && document.contains(S.lastFocus)) S.lastFocus.focus();
      }
      S.sheet = null;
      return;
    }
    const same = S.sheet && S.sheet.type === sheet.type && (S.sheet.slug === sheet.slug && S.sheet.id === sheet.id);
    S.sheet = sheet;
    document.body.classList.add('sheet-open');
    if (!same) {
      root.innerHTML = `<div class="scrim" data-act="close-sheet"></div>
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
          <div class="sheet-bar">
            <button type="button" class="sheet-close" data-act="close-sheet" aria-label="닫기"><span aria-hidden="true">×</span></button>
            <div class="sheet-bar-links" id="sheet-links"></div>
          </div>
          <div class="sheet-body" id="sheet-body"></div>
        </div>`;
      $('.sheet-close', root).focus();
      if (sheet.type === 'film') loadFilmSheet(sheet.slug);
      if (sheet.type === 'item') loadItemSheet(sheet.id);
    }
    paintSheet();
  }

  function paintSheet() {
    if (!S.sheet || !$('#sheet-body')) return;
    if (S.sheet.type === 'film') paintFilmSheet();
    else paintItemSheet();
  }

  const filmCache = new Map();

  function filmSessions(slug) {
    if (!S.tt) return [];
    const f = S.tt.films[slug];
    if (f) return f.sessionIds.map(sessionById).filter(Boolean);
    return [];
  }

  function loadFilmSheet(slug) {
    filmCache.set(slug, filmCache.get(slug) || { loading: true });
    D.getFilm(slug, S.tt && S.tt.films[slug] ? S.tt.films[slug].url : null)
      .then((film) => filmCache.set(slug, { film }))
      .catch((err) => filmCache.set(slug, { error: String(err.message || err) }))
      .finally(() => S.sheet && S.sheet.slug === slug && paintSheet());
    [...new Set(filmSessions(slug).map((s) => s.date))].forEach((d) => ensureMatch(d));
  }

  function sessionRowHtml(s, { focusSlug } = {}) {
    const item = St.get(s.id);
    const m = matchOf(s);
    const others = s.films.filter((f) => f.slug !== focusSlug);
    const past = isPast(s);
    return `<li class="srow${s.date === S.date ? ' is-today-sel' : ''}${past ? ' is-past' : ''}${item ? ' in-plan' : ''}">
      <div class="srow-when"><b>${esc(U.shortDate(s.date))}</b><span>${esc(U.timeRange(s.start, s.end))}</span></div>
      <div class="srow-what">
        <p><span class="venue v-${thClass(s.venue.theater)}">${esc(s.venue.short)}</span>${tagsHtml(s)}${seatHtml(s)}</p>
        <p class="srow-prog">${esc(s.program.ko)}${s.films.length > 1 ? ` <span class="bundle">${s.films.length}편 묶음</span>` : ''}</p>
        ${others.length && focusSlug ? `<p class="srow-with">함께 상영 ${others.map((f) => `<button type="button" class="link" data-act="open-film" data-slug="${esc(f.slug)}" data-replace="1">${esc(f.title)}</button>`).join('')}</p>` : ''}
        ${cgvNameHtml(s)}
      </div>
      <div class="srow-act">
        <button type="button" class="btn${item ? ' on' : ' primary'}" data-act="toggle-session" data-id="${esc(s.id)}" ${focusSlug ? `data-slug="${esc(focusSlug)}"` : ''}>${item ? '담음 · 빼기' : '시간표에 담기'}</button>
        <a class="btn ghost" href="${esc(M.cgvLink(m && m.cgv))}" target="_blank" rel="noopener noreferrer">CGV에서 예매</a>
      </div>
    </li>`;
  }

  function paintFilmSheet() {
    const slug = S.sheet.slug;
    const state = filmCache.get(slug) || { loading: true };
    const base = S.tt && S.tt.films[slug];
    const film = state.film;
    const title = (film && film.title) || (base && base.title) || slug;
    const titleEn = (film && film.titleEn) || (base && base.titleEn) || '';
    const url = (film && film.url) || (base && base.url) || CFG.siffOrigin + window.SiffParse.filmPath(slug);
    $('#sheet-links').innerHTML = `<a class="link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">SIFF 공식 페이지</a>`;

    let sessions = filmSessions(slug);
    if (!sessions.length && film && film.screenings.length) {
      // 시간표에 없는 작품: 작품 페이지의 상영 일정으로 보여 준다
      sessions = window.SiffParse.buildFromFilms([film]).sessions;
    }
    const loadingSeats = sessions.some((s) => S.matchLoading.has(s.date));
    if (S.tt && sessions.length) ensureMatchLater(sessions.map((s) => s.date));

    let detail = '';
    if (state.loading) detail = '<p class="muted">작품 정보를 불러오는 중…</p>';
    else if (state.error) detail = `<p class="seat-err">작품 정보를 불러오지 못했어요: ${esc(state.error)}</p>`;
    else if (film) {
      const stills = film.stills.slice(0, 8);
      detail = `
        ${stills.length ? `<div class="stills">${stills.map((src) => `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">`).join('')}</div>` : ''}
        ${film.sections
          .map((sec) => {
            const label = SECTION_LABELS[sec.label.toUpperCase()] || sec.label;
            const ko = sec.ko || sec.en;
            const en = sec.ko && sec.en ? sec.en : null;
            return `<section class="fs"><h3>${esc(label)}</h3><div class="fs-body">${ko.html}</div>
              ${en ? `<details class="fs-en"><summary>English</summary><div class="fs-body">${en.html}</div></details>` : ''}</section>`;
          })
          .join('')}
        ${film.videos.length ? `<p>${film.videos.map((v) => `<a class="btn ghost" href="${esc(v)}" target="_blank" rel="noopener noreferrer">영상 보기</a>`).join(' ')}</p>` : ''}
        <p class="source">작품 정보 출처: <a class="link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">서울독립영화제 공식 사이트</a></p>`;
    }

    $('#sheet-body').innerHTML = `
      <header class="film-head">
        <h2 class="film-h" id="sheet-title">${esc(title)}</h2>
        ${titleEn ? `<p class="film-h-en">${esc(titleEn)}</p>` : ''}
        ${film && film.infoLine ? `<p class="film-info">${esc(film.infoLine)}</p>` : ''}
      </header>
      <section class="film-sess" aria-labelledby="fs-sess">
        <div class="sec-head"><h3 id="fs-sess">회차와 남은 좌석</h3>
          <button type="button" class="link" data-act="refresh-film-seats" ${loadingSeats ? 'disabled' : ''}>${loadingSeats ? '확인 중…' : '좌석 새로고침'}</button></div>
        ${sessions.length ? `<ol class="srows">${sessions.map((s) => sessionRowHtml(s, { focusSlug: slug })).join('')}</ol>` : '<p class="muted">상영 회차 정보를 찾지 못했어요.</p>'}
        ${bundleNote(sessions, slug)}
      </section>
      <div class="film-detail">${detail}</div>`;
  }

  function bundleNote(sessions, slug) {
    const b = sessions.find((s) => s.films.length > 1);
    if (!b) return '';
    return `<p class="bundle-note">이 작품은 <b>${esc(b.program.ko)}</b> 묶음(${b.films.length}편)으로 상영돼요. 시간표에는 묶음 전체 시간이 들어가요.</p>`;
  }

  function loadItemSheet(id) {
    const it = St.get(id) || sessionById(id);
    if (it) ensureMatch(it.date);
  }

  function paintItemSheet() {
    const id = S.sheet.id;
    const it = St.get(id);
    const s = sessionById(id);
    const base = it || s;
    if (!base) {
      $('#sheet-body').innerHTML = '<p class="muted">이 회차를 찾을 수 없어요.</p>';
      return;
    }
    const conflicts = St.conflictsOf(base);
    const m = s ? matchOf(s) : null;
    const remembered = it && it.cgv;
    $('#sheet-links').innerHTML = `<a class="link" href="${dayHash(base.date)}" data-act="goto-day" data-date="${base.date}">이 날 상영작 보기</a>`;
    $('#sheet-body').innerHTML = `
      <header class="film-head">
        <p class="eyebrowless">${esc(U.longDate(base.date))} ${esc(U.timeRange(base.start, base.end))}</p>
        <h2 class="film-h" id="sheet-title">${esc(base.program.ko)}</h2>
        <p><span class="venue v-${thClass(base.venue.theater)}">${esc(base.venue.short)}</span>${s ? tagsHtml(s) + seatHtml(s) : ''}</p>
        ${m ? cgvNameHtml(s) : remembered ? `<p class="cgv-name">CGV 예매 이름 <b>${esc(remembered.title)}</b></p>` : ''}
      </header>
      ${it && it.missing ? '<p class="seat-err">최신 SIFF 시간표에서 이 회차를 찾지 못했어요. 시간이 바뀌었는지 확인하세요.</p>' : ''}
      ${conflicts.length ? `<p class="seat-err">시간이 겹치는 회차: ${conflicts.map((c) => `${esc(c.program.ko)} (${esc(U.timeRange(c.start, c.end))})`).join(', ')}</p>` : ''}
      <section class="film-sess"><div class="sec-head"><h3>상영작</h3>${it && base.films.length > 1 ? '<span class="muted">보고 싶은 작품을 골라 두면 블록에 제목이 나와요</span>' : ''}</div>
        <ul class="item-films">${base.films
          .map(
            (f) => `<li>
              <button type="button" class="film" data-act="open-film" data-slug="${esc(f.slug)}">
                <span class="film-txt"><span class="film-title">${esc(f.title)}</span>${f.titleEn ? `<span class="film-en">${esc(f.titleEn)}</span>` : ''}
                <span class="film-meta" data-meta="${esc(f.slug)}">${esc(filmMetaText(f.slug))}</span></span></button>
              ${it && base.films.length > 1 ? `<button type="button" class="chip" data-act="toggle-pick" data-id="${esc(id)}" data-slug="${esc(f.slug)}" aria-pressed="${it.picks.includes(f.slug)}">${it.picks.includes(f.slug) ? '고름' : '고르기'}</button>` : ''}
            </li>`,
          )
          .join('')}</ul>
      </section>
      <div class="item-actions">
        ${it ? `<button type="button" class="btn${it.booked ? ' on' : ' primary'}" data-act="toggle-booked" data-id="${esc(id)}" aria-pressed="${it.booked}">${it.booked ? '예매완료 (취소하려면 누르기)' : '예매완료로 표시'}</button>` : `<button type="button" class="btn primary" data-act="toggle-session" data-id="${esc(id)}">시간표에 담기</button>`}
        <a class="btn ghost" href="${esc(M.cgvLink((m && m.cgv) || remembered))}" target="_blank" rel="noopener noreferrer">CGV에서 예매</a>
        ${it ? `<button type="button" class="btn danger" data-act="remove-item" data-id="${esc(id)}">시간표에서 빼기</button>` : ''}
      </div>`;
  }

  // ---------- 전체 시간표 ----------
  function mountPlan() {
    S.mounted = 'plan';
    $('#view').innerHTML = `
    <section class="plan" aria-labelledby="plan-title">
      <div class="plan-head">
        <h1 class="plan-title" id="plan-title">내 ${esc(CFG.shortName)} 시간표</h1>
        <p class="plan-stats" id="plan-stats"></p>
      </div>
      <div class="plan-tools">
        <div class="seg seg-inline" role="tablist" aria-label="보기 방식">
          <button type="button" role="tab" data-act="plan-view" data-v="grid">표</button>
          <button type="button" role="tab" data-act="plan-view" data-v="list">목록</button>
        </div>
        <div class="tool-btns">
          <button type="button" class="btn ghost" data-act="share">링크로 보내기</button>
          <button type="button" class="btn ghost" data-act="ics">캘린더 파일</button>
          <button type="button" class="btn ghost" data-act="backup">백업 저장</button>
          <label class="btn ghost file-btn">백업 불러오기<input type="file" accept="application/json,.json" id="restore-file"></label>
        </div>
      </div>
      <div id="plan-body"></div>
      <p class="legend"><span class="lg lg-apg"></span>${esc(U.theaterInfo('apgujeong').name)} <span class="lg lg-chd"></span>${esc(U.theaterInfo('cheongdam').name)} <span class="lg lg-stamp">예매완료</span> <span class="lg lg-conflict"></span>시간 겹침</p>
    </section>`;
    $('#restore-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const n = St.importObject(JSON.parse(await file.text()), 'merge');
        toast(`백업에서 ${n}개 회차를 합쳤어요`);
      } catch (err) {
        toast('백업 파일을 읽지 못했어요: ' + err.message, { warn: true });
      }
      e.target.value = '';
    });
  }

  function paintPlan() {
    if (S.mounted !== 'plan') return;
    const items = St.all();
    const booked = items.filter((i) => i.booked).length;
    let conflicts = 0;
    items.forEach((a, i) => items.slice(i + 1).forEach((b) => a.date === b.date && a.start < b.end && b.start < a.end && conflicts++));
    $('#plan-stats').innerHTML = items.length
      ? `<span>${items.length}회차</span><span>예매완료 ${booked}</span>${conflicts ? `<span class="warn-text">겹침 ${conflicts}곳</span>` : ''}`
      : '<span>아직 담은 회차가 없어요</span>';
    $$('[data-act="plan-view"]').forEach((b) => b.setAttribute('aria-selected', b.dataset.v === S.planView));
    const body = $('#plan-body');
    if (!items.length) {
      body.innerHTML = `<div class="state"><p>날짜별 화면에서 보고 싶은 회차를 <b>담기</b> 하면 여기에 모여요.</p>
        <p><a class="btn primary" href="${dayHash(S.date || defaultDate())}">상영작 보러 가기</a></p></div>`;
      return;
    }
    if (S.planView === 'grid') {
      const prevScroll = $('#fest') ? $('#fest').scrollLeft : null;
      body.innerHTML = '<div class="fest-scroll" id="fest"></div>';
      const fest = $('#fest');
      G.renderFestival(fest, festivalDays(), items, { selected: S.date });
      if (prevScroll != null) fest.scrollLeft = prevScroll;
      else {
        // 오늘(없으면 첫 일정) 칸이 보이도록 가로 스크롤
        const col = $('.fc.is-today', fest) || $$('.fc', fest).find((c) => c.querySelector('.tk'));
        const axis = $('.tt-axis', fest);
        if (col && col.offsetLeft + col.offsetWidth > fest.clientWidth) fest.scrollLeft = col.offsetLeft - (axis ? axis.offsetWidth : 0) - 6;
      }
      return;
    }
    const dates = [...new Set(items.map((i) => i.date))];
    ensureMatchLater(dates);
    body.innerHTML = dates
      .map((d) => {
        const list = items.filter((i) => i.date === d);
        return `<section class="plan-day"><h2><a href="${dayHash(d)}">${esc(U.longDate(d))}</a></h2><ol class="plan-list">
          ${list
            .map((it) => {
              const s = sessionById(it.id);
              const picked = it.films.filter((f) => it.picks.includes(f.slug)).map((f) => f.title);
              return `<li class="pl${it.booked ? ' is-booked' : ''}${St.conflictsOf(it).length ? ' is-conflict' : ''}">
                <span class="pl-time">${esc(U.timeRange(it.start, it.end))}</span>
                <button type="button" class="pl-main" data-act="open-item" data-id="${esc(it.id)}">
                  <span class="pl-title">${esc(picked.length ? picked.join(', ') : it.program.ko)}</span>
                  ${picked.length ? `<span class="muted">${esc(it.program.ko)}</span>` : ''}
                </button>
                <span class="venue v-${thClass(it.venue.theater)}">${esc(it.venue.short)}</span>
                ${s ? seatHtml(s) : ''}
                <button type="button" class="chip" data-act="toggle-booked" data-id="${esc(it.id)}" aria-pressed="${it.booked}">${it.booked ? '예매완료' : '예매 전'}</button>
              </li>`;
            })
            .join('')}</ol></section>`;
      })
      .join('');
  }

  async function sharePlan() {
    if (!St.count()) return toast('담은 회차가 없어요', { warn: true });
    const code = await St.toShareCode();
    const url = `${location.origin}${location.pathname}#/import/${code}`;
    try {
      if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
        await navigator.share({ title: `${CFG.shortName} 내 시간표`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast('링크를 복사했어요. 다른 기기에서 열면 시간표를 가져올 수 있어요');
    } catch {
      if (window.__PREVIEW) toast('미리보기에서는 복사가 막혀 있어요. 배포한 사이트에서는 동작해요', { warn: true });
      else window.prompt('이 링크를 복사하세요', url);
    }
  }

  // ---------- 가져오기 ----------
  async function renderImport(code) {
    const view = $('#view');
    view.innerHTML = '<section class="plan"><div class="state"><p>링크의 시간표를 읽는 중…</p></div></section>';
    try {
      const obj = await St.fromShareCode(code);
      const n = (obj.items || []).length;
      const dates = [...new Set((obj.items || []).map((i) => i.date))].sort();
      view.innerHTML = `<section class="plan"><div class="state">
        <h1 class="plan-title">시간표 가져오기</h1>
        <p>링크에 회차 <b>${n}개</b>가 들어 있어요${dates.length ? ` (${esc(U.shortDate(dates[0]))}${dates.length > 1 ? ` ~ ${esc(U.shortDate(dates[dates.length - 1]))}` : ''})` : ''}.</p>
        <p>지금 이 기기에는 ${St.count()}개가 담겨 있어요.</p>
        <p class="btn-row"><button type="button" class="btn primary" data-act="import" data-mode="merge">합치기</button>
        <button type="button" class="btn ghost" data-act="import" data-mode="replace">링크 내용으로 바꾸기</button>
        <a class="btn ghost" href="#/plan">취소</a></p></div></section>`;
      S.pendingImport = obj;
    } catch (err) {
      view.innerHTML = `<section class="plan"><div class="state state-err"><p>링크를 읽지 못했어요. 주소가 잘리지 않았는지 확인하세요.</p><p class="muted">${esc(err.message)}</p></div></section>`;
    }
  }

  // ---------- 진단 ----------
  function mountDebug() {
    S.mounted = 'debug';
    $('#view').innerHTML = `<section class="debug" aria-labelledby="dbg-title">
      <h1 class="plan-title" id="dbg-title">진단</h1>
      <p class="muted">데이터가 이상하게 보이면 여기서 원인을 확인하세요. 이 화면 내용을 복사해서 물어보면 고치기 쉬워요.</p>
      <div id="dbg-body"></div></section>`;
  }

  function paintDebug() {
    if (S.mounted !== 'debug') return;
    const tt = S.tt;
    const date = S.date || defaultDate();
    const r = S.match.get(date);
    const perDay = tt ? festivalDays().map((d) => [d, tt.sessions.filter((s) => s.date === d).length]) : [];
    const sessions = sessionsOf(date);
    $('#dbg-body').innerHTML = `
      <section class="dbg"><h2>SIFF 시간표</h2>
        ${tt ? `<dl class="kv">
          <dt>출처</dt><dd>${tt.source === 'films' ? '작품 페이지로 재구성' : '시간표 페이지'}</dd>
          <dt>날짜 읽는 방식</dt><dd>${esc(tt.dateStrategy)}</dd>
          <dt>불러온 시각</dt><dd>${esc(new Date(S.ttAt).toLocaleString('ko-KR'))}${S.ttStale ? ' (저장본)' : ''}</dd>
          <dt>회차 / 작품</dt><dd>${tt.stats.sessions} / ${tt.stats.films}</dd></dl>
          <table class="dbg-t"><tr>${perDay.map(([d]) => `<th>${esc(U.shortDate(d))}</th>`).join('')}</tr><tr>${perDay.map(([, n]) => `<td>${n}</td>`).join('')}</tr></table>
          ${tt.warnings.length ? `<ul class="warns">${tt.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="ok-text">경고 없음</p>'}` : `<p>${S.ttError ? esc(S.ttError) : '불러오는 중'}</p>`}
        <p class="btn-row"><button type="button" class="btn ghost" data-act="reload-tt">시간표 새로 불러오기</button>
        <button type="button" class="btn ghost" data-act="rebuild-films">작품 페이지 기준으로 다시 만들기</button>
        <button type="button" class="btn ghost" data-act="clear-cache">저장된 캐시 지우기</button></p>
        ${S.progress ? `<p class="muted">작품 페이지 확인 ${S.progress.d}/${S.progress.n}</p>` : ''}
      </section>
      <section class="dbg"><h2>CGV 연결 (${esc(U.shortDate(date))})</h2>
        ${r ? `<table class="dbg-t"><tr><th>극장</th><th>상태</th><th>회차</th><th>CGV 극장명</th><th>메모</th></tr>
          ${(r.theaters || []).map((t) => `<tr><td>${esc(t.name)} (${esc(t.siteNo)})</td><td class="${t.ok ? 'ok-text' : 'warn-text'}">${t.ok ? '정상' : '실패 ' + esc(t.status)}</td><td>${t.count ?? '-'}</td><td>${esc(t.siteNm || '')}</td><td>${esc(t.error || t.warning || '')}</td></tr>`).join('')}</table>
          ${r.error ? `<p class="warn-text">${esc(r.error)}</p>` : ''}` : '<p>확인 중…</p>'}
        <p class="btn-row"><button type="button" class="btn ghost" data-act="debug-raw">CGV 원본 응답 필드 보기</button></p>
        ${S.debug.raw ? `<pre class="raw">${esc(S.debug.raw)}</pre>` : ''}
        <form class="find-theater" data-form="find-theater"><label>극장 코드 찾기 <input name="q" placeholder="예: 압구정" required></label> <button class="btn ghost">찾기</button></form>
        ${S.debug.theaters ? `<pre class="raw">${esc(S.debug.theaters)}</pre>` : ''}
      </section>
      <section class="dbg"><h2>짝짓기 결과 (${esc(U.shortDate(date))})</h2>
        <table class="dbg-t"><tr><th>SIFF</th><th>CGV</th><th>차이</th><th>신뢰도</th></tr>
        ${sessions
          .map((s) => {
            const m = matchOf(s);
            return `<tr><td>${esc(U.hm(s.start))} ${esc(s.venue.short)}<br>${esc(s.program.ko)} (${s.films.length}편)</td>
              <td>${m ? `${esc(U.hm(U.hhmmToMin(m.cgv.start)))} ${esc(m.cgv.hall)}<br>${esc(m.cgv.title)}<br>잔여 ${m.cgv.free ?? '?'} / ${m.cgv.total ?? '?'}` : '<span class="warn-text">없음</span>'}</td>
              <td>${m ? m.dt + '분' : ''}</td><td>${m ? esc(m.confidence) + ` (제목 ${m.titleScore}, 관 ${m.hallScore})` : ''}</td></tr>`;
          })
          .join('')}</table>
        ${r && r.unmatchedCgv.length ? `<h3>짝 없는 CGV SIFF 회차</h3><ul>${r.unmatchedCgv.map((c) => `<li>${esc(c.start)} ${esc(c.title)} ${esc(c.hall)} (${esc(c.theaterName)})</li>`).join('')}</ul>` : ''}
      </section>
      <section class="dbg"><h2>버전</h2><p class="muted">${D.demo ? '데모 모드 (가짜 데이터)' : '실제 데이터'} · 내 시간표 ${St.count()}개 저장됨</p></section>`;
    if (S.tt) ensureMatchLater([date]);
  }

  function refocus(act, id) {
    requestAnimationFrame(() => {
      const el = $(`[data-act="${act}"][data-id="${CSS.escape(id)}"]`);
      if (el) el.focus({ preventScroll: true });
    });
  }

  // ---------- 이벤트 ----------
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]');
    if (S.calendarOpen && !e.target.closest('.date-pick')) {
      S.calendarOpen = false;
      paintCalendar();
    }
    if (!t) return;
    const act = t.dataset.act;
    const id = t.dataset.id;
    switch (act) {
      case 'open-film': {
        e.preventDefault();
        const suffix = `/film/${enc(t.dataset.slug)}`;
        if (parseRoute().sheet) {
          // 시트 안에서 다른 작품으로 넘어갈 때는 기록을 쌓지 않는다 (뒤로 가기 = 시트 닫기)
          replaceRoute(baseHash() + suffix);
        } else openSheetRoute(suffix);
        break;
      }
      case 'open-item': {
        const r = parseRoute();
        if (r.sheet) replaceRoute(baseHash() + `/item/${enc(id)}`);
        else openSheetRoute(`/item/${enc(id)}`);
        break;
      }
      case 'close-sheet':
        closeSheet();
        break;
      case 'goto-day':
        e.preventDefault();
        S.sheetPushed = false;
        location.hash = dayHash(t.dataset.date);
        break;
      case 'toggle-session': {
        const s = sessionById(id);
        if (St.has(id)) removeItem(id);
        else if (s) addSession(s, t.dataset.slug);
        if (e.detail === 0) refocus('toggle-session', id); // 키보드로 눌렀을 때
        break;
      }
      case 'toggle-booked': {
        const on = St.toggleBooked(id);
        toast(on ? '예매완료로 표시했어요' : '예매 전으로 바꿨어요');
        if (e.detail === 0) refocus('toggle-booked', id);
        break;
      }
      case 'toggle-pick':
        St.togglePick(id, t.dataset.slug);
        break;
      case 'remove-item':
        removeItem(id);
        closeSheet();
        break;
      case 'toggle-cal':
        S.calendarOpen = !S.calendarOpen;
        if (S.calendarOpen && !S.cgvDates) {
          D.getCgvDates().then((r) => {
            if (!r || !r.theaters) return;
            const set = new Set();
            r.theaters.forEach((th) => (th.dates || []).forEach((d) => set.add(d)));
            if (set.size) S.cgvDates = set;
            paintCalendar();
          });
        }
        paintCalendar();
        if (S.calendarOpen) {
          const sel = $('.cal-d.is-sel') || $('.cal-d');
          if (sel) sel.focus();
        }
        break;
      case 'pick-date':
        goDate(t.dataset.date);
        break;
      case 'date-step': {
        const days = festivalDays();
        const i = days.indexOf(S.date) + Number(t.dataset.step);
        if (i >= 0 && i < days.length) goDate(days[i]);
        break;
      }
      case 'tab':
        S.mobileTab = t.dataset.tab;
        paintDay();
        break;
      case 'filter-theater':
        S.filters.theater = t.dataset.v;
        paintDay();
        break;
      case 'filter-gv':
        S.filters.gv = !S.filters.gv;
        paintDay();
        break;
      case 'filter-seats':
        S.filters.seats = !S.filters.seats;
        paintDay();
        break;
      case 'reset-filters':
        S.filters = { q: '', theater: 'all', section: 'all', gv: false, seats: false };
        if ($('#q')) $('#q').value = '';
        if ($('#section')) $('#section').value = 'all';
        paintDay();
        break;
      case 'refresh-seats':
        ensureMatch(S.date, { force: true });
        break;
      case 'refresh-film-seats':
        [...new Set(filmSessions(S.sheet.slug).map((s) => s.date))].forEach((d) => ensureMatch(d, { force: true }));
        break;
      case 'plan-view':
        S.planView = t.dataset.v;
        paintPlan();
        break;
      case 'share':
        sharePlan();
        break;
      case 'ics':
      case 'backup':
        if (window.__PREVIEW) return toast('미리보기에서는 파일 저장이 막혀 있어요. 배포한 사이트에서는 동작해요', { warn: true });
        if (act === 'backup') {
          U.download(`siff${CFG.year}-plan-backup.json`, JSON.stringify(St.exportObject(), null, 1), 'application/json');
          break;
        }
        if (!St.count()) return toast('담은 회차가 없어요', { warn: true });
        U.download(`siff${CFG.year}-my-timetable.ics`, St.toIcs(), 'text/calendar;charset=utf-8');
        toast('캘린더 파일을 저장했어요. 열면 휴대폰·구글 캘린더에 추가돼요');
        break;
      case 'import': {
        if (!S.pendingImport) return;
        const n = St.importObject(S.pendingImport, t.dataset.mode);
        S.pendingImport = null;
        toast(`${n}개 회차를 가져왔어요`);
        location.hash = '#/plan';
        break;
      }
      case 'reload-tt':
        loadTimetable(true);
        break;
      case 'rebuild-films':
        rebuildFromFilms();
        break;
      case 'clear-cache':
        D.clearCaches();
        S.match.clear();
        toast('캐시를 지웠어요. 내 시간표는 그대로예요');
        loadTimetable(true);
        break;
      case 'debug-raw': {
        S.debug.raw = '불러오는 중…';
        paintDebug();
        try {
          const j = D.demo ? await window.DemoData.cgv(S.date || defaultDate()) : await (await fetch(`/api/cgv/schedule?date=${U.ymd(S.date || defaultDate())}&debug=1`)).json();
          S.debug.raw = JSON.stringify(
            j.theaters.map((t) => ({ name: t.name, ok: t.ok, status: t.status, error: t.error, snippet: t.snippet, rawTopKeys: t.rawTopKeys, rawKeys: t.rawKeys, rawSample: t.rawSample })),
            null,
            1,
          );
        } catch (err) {
          S.debug.raw = '실패: ' + err.message;
        }
        paintDebug();
        break;
      }
      default:
        break;
    }
  });

  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-form="find-theater"]');
    if (!f) return;
    e.preventDefault();
    const q = new FormData(f).get('q');
    S.debug.theaters = '찾는 중…';
    paintDebug();
    try {
      const j = await (await fetch(`/api/cgv/theaters?q=${encodeURIComponent(q)}`)).json();
      S.debug.theaters = JSON.stringify(j, null, 1);
    } catch (err) {
      S.debug.theaters = '실패: ' + err.message;
    }
    paintDebug();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (S.calendarOpen) {
      S.calendarOpen = false;
      paintCalendar();
      $('#date-btn') && $('#date-btn').focus();
    } else if (S.sheet) closeSheet();
  });

  // 시트 안에서 Tab 키가 밖으로 나가지 않게
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !S.sheet) return;
    const sheet = $('.sheet');
    if (!sheet) return;
    const f = $$('a[href],button:not([disabled]),input,select,summary,[tabindex]:not([tabindex="-1"])', sheet).filter((n) => n.offsetParent !== null);
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  window.addEventListener('hashchange', () => {
    if (!parseRoute().sheet) S.sheetPushed = false;
    render();
  });

  St.onChange(() => {
    repaint();
    if (S.calendarOpen) paintCalendar();
  });

  // ---------- 불러오기 ----------
  async function loadTimetable(force) {
    S.ttLoading = true;
    S.ttError = null;
    repaint();
    try {
      const r = await D.getTimetable({
        force,
        onProgress: (d, n) => {
          S.progress = { d, n };
          repaint();
        },
      });
      S.tt = r.data;
      S.ttAt = r.savedAt;
      S.ttStale = !!r.stale;
      if (r.error) S.ttError = String(r.error.message || r.error);
      St.syncWithTimetable(S.tt);
    } catch (err) {
      S.ttError = String(err.message || err);
    } finally {
      S.ttLoading = false;
      S.progress = null;
      S.mounted = null; // 섹션 목록 등이 바뀌었을 수 있으니 다시 짓는다
      render();
    }
  }

  async function rebuildFromFilms() {
    if (!S.tt || !S.tt.films) return;
    const films = Object.values(S.tt.films).map((f) => ({ slug: f.slug, url: f.url }));
    try {
      const data = await D.rebuildFromFilms(films, (d, n) => {
        S.progress = { d, n };
        paintDebug();
      });
      S.progress = null;
      if (!data.sessions.length) throw new Error('작품 페이지에서도 회차를 찾지 못했어요');
      S.tt = data;
      S.ttAt = Date.now();
      U.store.set('siff2026.timetable.v1', { savedAt: S.ttAt, demo: D.demo, data });
      S.match.clear();
      toast(`작품 페이지 기준으로 ${data.sessions.length}회차를 만들었어요`);
    } catch (err) {
      S.progress = null;
      toast('재구성 실패: ' + err.message, { warn: true });
    }
    S.mounted = null;
    render();
  }

  // 화면이 보일 때만 좌석을 주기적으로 새로 확인
  setInterval(() => {
    if (document.hidden || !S.tt) return;
    if (S.mounted && S.mounted.startsWith('day:')) ensureMatch(S.date, { force: true });
  }, CFG.seatRefreshSec * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.tt && S.mounted && S.mounted.startsWith('day:')) ensureMatch(S.date);
  });
  // '방금 / 3분 전' 글자 갱신
  setInterval(() => !document.hidden && paintSeatBar(), 30 * 1000);

  // 시작
  if (D.demo) document.documentElement.classList.add('is-demo');
  render();
  loadTimetable(false);

  if ('serviceWorker' in navigator && !window.__FORCE_DEMO && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
