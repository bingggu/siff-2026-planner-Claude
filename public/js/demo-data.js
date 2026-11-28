// 데모 모드용 가짜 데이터 (?demo=1). 실제 SIFF·CGV 정보가 아니다.
// 실제 사이트와 같은 모양의 HTML을 만들어서 진짜 분석기를 그대로 거치게 한다.
(function () {
  'use strict';
  const U = window.U;
  const CFG = window.SIFF_CONFIG;

  const FEATURES = [
    ['겨울 정류장', 'Winter Bus Stop', '한지원', 98],
    ['물 위의 집', 'House on the Water', '최도윤', 112],
    ['남은 여름', 'Leftover Summer', '박서하', 87],
    ['그림자 연습', 'Shadow Practice', '이연우', 104],
    ['백색소음의 방', 'White Noise Room', '정하람', 91],
    ['먼 곳의 가족', 'Family Far Away', '윤시온', 119],
    ['마지막 상영관', 'The Last Screen', '강민재', 95],
    ['도시의 새', 'Birds of the City', '오유진', 83],
    ['낮은 목소리로', 'In a Low Voice', '문채원', 101],
    ['길 끝의 극장', "Cinema at Road's End", '서준', 89],
  ];
  const SHORTS = [
    ['옥상의 밤', 'Night on the Rooftop', '김다온', 24],
    ['반쯤 열린 문', 'Half-Open Door', '이수아', 18],
    ['수영장 가는 길', 'Way to the Pool', '박하진', 27],
    ['빨래가 마르는 동안', 'While the Laundry Dries', '최은재', 21],
    ['소리를 줍는 사람', 'Sound Collector', '정우림', 30],
    ['열두 번째 이사', 'The Twelfth Move', '한유나', 16],
    ['귤', 'Tangerine', '오세린', 14],
    ['우리의 간격', 'The Space Between Us', '윤도현', 26],
    ['마지막 버스', 'Last Bus', '강예린', 19],
    ['연습실', 'Practice Room', '서지후', 23],
    ['오래된 지도', 'Old Map', '문하율', 28],
    ['겨울잠', 'Hibernation', '배소윤', 17],
    ['새벽 배송', 'Dawn Delivery', '조민서', 22],
    ['언니의 편지', 'Letters from My Sister', '신가온', 25],
    ['파란 의자', 'Blue Chair', '권태오', 15],
    ['고장 난 자전거', 'Broken Bicycle', '황보람', 20],
    ['물고기의 시간', 'Fish Time', '임채윤', 29],
    ['달리는 사람', 'Runner', '송이안', 18],
    ['섬의 끝', 'Edge of the Island', '노은호', 26],
    ['빈 교실', 'Empty Classroom', '유하은', 21],
    ['동전 노래방', 'Coin Karaoke', '전시우', 13],
    ['돌아오지 않는 고양이', "The Cat Who Didn't Return", '양서진', 24],
    ['목욕탕', 'Bathhouse', '구나래', 27],
    ['끝나지 않는 오후', 'Endless Afternoon', '남궁별', 22],
  ];

  const slugOf = (t) => t.replace(/\s+/g, '-');
  const films = {};
  [...FEATURES, ...SHORTS].forEach(([ko, en, dir, rt], i) => {
    films[slugOf(ko)] = { slug: slugOf(ko), ko, en, dir, rt, feature: i < FEATURES.length };
  });
  const S = (i) => slugOf(SHORTS[i][0]);
  const F = (i) => slugOf(FEATURES[i][0]);

  const PROGRAMS = [
    { ko: '본선 단편경쟁 1', en: 'Short Competition 1', films: [S(0), S(1), S(2), S(3)] },
    { ko: '본선 단편경쟁 2', en: 'Short Competition 2', films: [S(4), S(5), S(6), S(7), S(8)] },
    { ko: '본선 단편경쟁 3', en: 'Short Competition 3', films: [S(9), S(10), S(11), S(12)] },
    { ko: '본선 단편경쟁 4', en: 'Short Competition 4', films: [S(13), S(14), S(15), S(16)] },
    { ko: '본선 단편경쟁 5', en: 'Short Competition 5', films: [S(17), S(18), S(19), S(20)] },
    { ko: '본선 장편경쟁 1', en: 'Feature Competition 1', films: [F(0)] },
    { ko: '본선 장편경쟁 2', en: 'Feature Competition 2', films: [F(1)] },
    { ko: '본선 장편경쟁 3', en: 'Feature Competition 3', films: [F(2)] },
    { ko: '본선 장편경쟁 4', en: 'Feature Competition 4', films: [F(3)] },
    { ko: '본선 장편경쟁 5', en: 'Feature Competition 5', films: [F(4)] },
    { ko: '새로운선택 1', en: 'New Choice 1', films: [F(8)] },
    { ko: '새로운선택 2', en: 'New Choice 2', films: [S(21), S(22), S(23)] },
    { ko: '로컬시네마', en: 'Local Cinema', films: [F(9)] },
    { ko: '독립영화 아카이브전', en: 'Independent Film Archive', films: [F(6)] },
    { ko: '해외초청', en: 'International Invitation', films: [F(7)] },
    { ko: '페스티벌 초이스 장편', en: 'Festival Choice Features', films: [F(5)] },
  ];
  const OPENING = { ko: '개막식', en: 'Opening Ceremony', films: [S(6), S(14), S(20)], fixed: true };
  const CLOSING = { ko: '폐막식', en: 'Closing Ceremony', films: [S(0), S(9)], fixed: true };
  const ALLNIGHT = { ko: '올나이트 상영', en: 'All Night Screening', films: [F(1), F(3), F(5)], fixed: true };

  const VENUES = [
    { ko: 'CGV압구정(신관) ART1관', en: 'CGV Apgujeong (New Bldg.) ART 1', site: '0040', hall: 'ART1관', seats: 120 },
    { ko: 'CGV압구정(신관) ART2관', en: 'CGV Apgujeong (New Bldg.) ART 2', site: '0040', hall: 'ART2관', seats: 160 },
    { ko: 'CGV압구정(본관) 3관', en: 'CGV Apgujeong (Main Bldg.) Cinema 3', site: '0040', hall: '3관', seats: 180 },
    { ko: 'CGV압구정(본관) 4관', en: 'CGV Apgujeong (Main Bldg.) Cinema 4', site: '0040', hall: '4관', seats: 130 },
    { ko: 'CGV청담씨네시티 프리미엄관', en: 'CGV Cheongdam Cinecity Premium Cinema', site: '0107', hall: '프리미엄관', seats: 80 },
  ];
  const SLOTS = [630, 790, 950, 1110, 1260];

  function duration(p, gv) {
    const rt = p.films.reduce((a, s) => a + films[s].rt, 0);
    return Math.ceil((rt + (gv ? 25 : 5)) / 5) * 5;
  }

  // 결정적 난수
  function rng(seed) {
    let x = seed >>> 0 || 1;
    return () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
  }

  let schedule = null;
  function buildSchedule() {
    if (schedule) return schedule;
    const days = U.festivalDays();
    const rand = rng(2026);
    const out = [];
    const add = (date, venueIdx, start, p, gv) =>
      out.push({ date, venue: VENUES[venueIdx], start, end: start + (p.fixed ? (p === ALLNIGHT ? 320 : p === OPENING ? 180 : 150) : duration(p, gv)), p, gv });
    add(days[0], 1, 1080, OPENING, false);
    add(days[0], 2, 1170, PROGRAMS[13], true);
    add(days[days.length - 1], 1, 1080, CLOSING, false);
    add(days[3], 4, 1440, ALLNIGHT, false); // 11/28 밤 익일 00:00

    const queue = [];
    PROGRAMS.forEach((p) => [0, 1, 2].forEach(() => queue.push(p)));
    queue.sort(() => rand() - 0.5);
    const mid = days.slice(1, -1);
    const used = new Set();
    let qi = 0;
    let guard = 0;
    while (qi < queue.length && guard++ < 5000) {
      const p = queue[qi];
      const date = mid[Math.floor(rand() * mid.length)];
      const v = Math.floor(rand() * VENUES.length);
      const slot = SLOTS[Math.floor(rand() * SLOTS.length)];
      const key = `${date}|${v}|${slot}`;
      if (used.has(key) || out.some((x) => x.date === date && x.p === p)) continue;
      if (out.filter((x) => x.date === date).length >= 9) continue;
      used.add(key);
      add(date, v, slot, p, rand() < 0.55);
      qi++;
    }
    schedule = out.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    return schedule;
  }

  const filmUrl = (slug) => `https://siff.kr/films/${encodeURIComponent(slug)}/`;
  const esc = U.esc;

  function sessionLi(x) {
    const nd = x.start >= 1440;
    const t = `${nd ? '<em>익일<span>Next day</span></em> ' : ''}${U.hm(x.start)} – ${U.hm(x.end)}`;
    const age = x.p.films.some((s) => films[s].feature) ? (x.p.ko.length % 2 ? '15' : '12') : '12';
    return `<li class="tt-item"><div class="tt-time">${t}</div>
      <h3>${esc(x.p.ko)}<span>${esc(x.p.en)}</span></h3>
      <p class="tt-films">${x.p.films.map((s) => `<a href="${filmUrl(s)}">${esc(films[s].ko)}<span>${esc(films[s].en)}</span></a>`).join(' / ')}</p>
      <ul class="tt-tags">${x.gv ? '<li>GV<span>감독 or 게스트와의 만남</span><span>Guest Visit</span></li>' : ''}<li>${age}<span>${age}세 이상</span></li><li>KE<span>한영자막</span></li></ul></li>`;
  }

  function timetableHtml() {
    const sch = buildSchedule();
    const days = U.festivalDays();
    const panels = days
      .map((d) => {
        const list = sch.filter((x) => x.date === d);
        const byVenue = VENUES.map((v) => [v, list.filter((x) => x.venue === v)]).filter(([, l]) => l.length);
        return `<div class="tt-panel" id="d${U.ymd(d).slice(4)}">${byVenue
          .map(([v, l]) => `<section class="tt-venue"><h2>${esc(v.ko)}<span>${esc(v.en)}</span></h2><ul>${l.map(sessionLi).join('')}</ul></section>`)
          .join('')}</div>`;
      })
      .join('');
    return `<!doctype html><html><head><title>상영시간표 – 데모</title></head><body>
      <header><nav><a href="/">홈</a></nav></header>
      <main><h1>상영시간표</h1>
      <ul class="tt-tabs">${days.map((d) => `<li>${U.shortDate(d).replace(' ', '')}</li>`).join('')}</ul>
      ${panels}</main><footer>데모 데이터</footer></body></html>`;
  }

  function filmHtml(slug) {
    const f = films[slug];
    if (!f) return '<html><body><main><h1>없는 작품</h1></main></body></html>';
    const sch = buildSchedule().filter((x) => x.p.films.includes(slug));
    const rows = sch
      .map(
        (x) => `<li><span>${U.shortDate(x.date).replace(' ', '')}</span><span>${x.start >= 1440 ? '익일 ' : ''}${U.hm(x.start)} – ${U.hm(x.end)}</span><span>${esc(x.venue.ko)}</span>
          <a href="https://siff.kr/screening/timetable/#d${U.ymd(x.date).slice(4)}">${esc(x.p.ko)}</a>${x.gv ? '<ul><li>GV<span>감독 or 게스트와의 만남</span></li></ul>' : ''}</li>`,
      )
      .join('');
    const kind = f.feature ? 'Fiction' : f.rt % 2 ? 'Documentary' : 'Fiction';
    return `<!doctype html><html><head><title>${esc(f.ko)} – 데모</title></head><body><main><article>
      <h1>${esc(f.ko)}<span>${esc(f.en)}</span></h1>
      <p class="info">${esc(f.dir)} | ${CFG.year} | ${kind} | Color | DCP | ${f.rt}min | ${f.feature ? 'World Premiere' : 'Korea Premiere'}</p>
      <div class="ko">
        <h2>SCREENING</h2><ul>${rows}</ul>
        <h2>SYNOPSIS</h2><p>(데모) ${esc(f.ko)}의 줄거리 자리예요. 화면을 확인하려고 만든 가짜 문장이고, 실제로 배포하면 SIFF 공식 사이트의 작품 소개가 여기에 그대로 나와요.</p>
        <h2>DIRECTING INTENTION</h2><p>(데모) 연출 의도가 이 자리에 들어가요.</p>
        <h2>DIRECTOR</h2><p>${esc(f.dir)}</p>
        <h2>STAFF</h2><p>연출 ${esc(f.dir)}</p>
        ${f.rt % 3 === 0 ? '<h2>PROGRAM NOTE</h2><p>(데모) 예심위원의 프로그램 노트가 이 자리에 들어가요.</p>' : ''}
      </div>
      <div class="en"><h2>SYNOPSIS</h2><p>(Demo) The synopsis of ${esc(f.en)} appears here.</p></div>
      </article></main></body></html>`;
  }

  function cgvTitle(p) {
    if (p.films.length === 1) return `SIFF${CFG.year}-${films[p.films[0]].ko}`;
    return `SIFF${CFG.year}-${p.ko.replace(/^본선\s*/, '').replace(/\s+/g, '')}`;
  }

  const OTHER_MOVIES = ['하얀 고래', '시간의 정원', '여름 탐정단'];

  function cgv(iso) {
    const ymd = U.ymd(iso);
    const days = U.festivalDays();
    const open = iso !== days[days.length - 1]; // 마지막 날은 '예매 전'으로 보여 준다
    const bucket = Math.floor(Date.now() / 120000);
    const sch = buildSchedule().filter((x) => x.date === iso);
    const bySite = { '0040': [], '0107': [] };
    sch.forEach((x, i) => {
      if (!open) return;
      if (i === 2 && sch.length > 4) return; // 하나는 CGV에 없는 회차로 둔다
      const h = U.hash(`${x.date}|${x.start}|${x.venue.hall}`);
      const shift = h % 11 === 0 ? 5 : 0; // 가끔 CGV 시각이 몇 분 다르다
      const base = h % 9 === 0 ? 0 : Math.round(((h % 1000) / 1000) * x.venue.seats);
      const free = Math.max(0, base - ((bucket + h) % 4));
      const st = x.start + shift;
      bySite[x.venue.site].push({
        movNo: String(30002000 + (h % 900)),
        title: cgvTitle(x.p),
        hall: x.venue.hall,
        scnsNo: String(10 + VENUES.indexOf(x.venue)).padStart(3, '0'),
        scnSseq: String(i + 1),
        scnYmd: ymd,
        start: `${U.pad(Math.floor(st / 60))}${U.pad(st % 60)}`,
        end: `${U.pad(Math.floor(x.end / 60))}${U.pad(x.end % 60)}`,
        free,
        total: x.venue.seats,
        rating: '12세이상관람가',
        format: '2D',
        siteNo: x.venue.site,
        siteNm: x.venue.site === '0040' ? 'CGV압구정' : 'CGV청담씨네시티',
      });
    });
    // 같은 극장의 일반 상영작 (짝짓기에서 걸러져야 한다)
    if (open)
      ['0040', '0107'].forEach((site, si) =>
        [600, 790, 1110].forEach((st, k) =>
          bySite[site].push({
            movNo: String(30001000 + k),
            title: OTHER_MOVIES[k],
            hall: si ? '5관' : `${6 + k}관`,
            scnsNo: '020',
            scnSseq: String(k + 1),
            scnYmd: ymd,
            start: `${U.pad(Math.floor(st / 60))}${U.pad(st % 60)}`,
            end: `${U.pad(Math.floor((st + 125) / 60))}${U.pad((st + 125) % 60)}`,
            free: 90,
            total: 150,
            rating: '전체관람가',
            format: '2D',
            siteNo: site,
            siteNm: site === '0040' ? 'CGV압구정' : 'CGV청담씨네시티',
          }),
        ),
      );
    const data = {
      fetchedAt: new Date().toISOString(),
      date: ymd,
      theaters: [
        { siteNo: '0040', name: 'CGV압구정', ok: true, status: 200, siteNm: 'CGV압구정', count: bySite['0040'].length, sessions: bySite['0040'] },
        { siteNo: '0107', name: 'CGV청담씨네시티', ok: true, status: 200, siteNm: 'CGV청담씨네시티', count: bySite['0107'].length, sessions: bySite['0107'] },
      ],
    };
    return new Promise((r) => setTimeout(() => r(data), 220));
  }

  function cgvDates() {
    const days = U.festivalDays().slice(0, -1).map(U.ymd);
    return Promise.resolve({ theaters: [{ siteNo: '0040', ok: true, dates: days }, { siteNo: '0107', ok: true, dates: days }] });
  }

  window.DemoData = { timetableHtml, filmHtml, cgv, cgvDates };
})();
