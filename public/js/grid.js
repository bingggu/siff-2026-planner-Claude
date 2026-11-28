// 에브리타임식 세로 시간표 그리기 (하루 / 영화제 전체)
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const U = window.U;
  const G = {};
  const esc = U.esc;

  // 겹치는 블록끼리 칸을 나눠 나란히 놓는다
  G.layout = function (items) {
    const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
    const out = new Map();
    let cluster = [];
    let clusterEnd = -1;
    const flush = () => {
      const cols = [];
      for (const it of cluster) {
        let c = cols.findIndex((end) => end <= it.start);
        if (c < 0) {
          cols.push(it.end);
          c = cols.length - 1;
        } else cols[c] = it.end;
        out.set(it.id, { col: c });
      }
      for (const it of cluster) out.get(it.id).cols = cols.length;
      cluster = [];
    };
    for (const it of sorted) {
      if (cluster.length && it.start >= clusterEnd) flush();
      cluster.push(it);
      clusterEnd = Math.max(clusterEnd, it.end);
    }
    if (cluster.length) flush();
    return out;
  };

  function hourRange(items) {
    let lo = 10 * 60;
    let hi = 22 * 60;
    for (const it of items) {
      lo = Math.min(lo, Math.floor(it.start / 60) * 60);
      hi = Math.max(hi, Math.ceil(it.end / 60) * 60);
    }
    return { lo, hi: Math.min(hi, 30 * 60) };
  }

  function axisHtml(lo, hi) {
    let h = '';
    for (let m = lo; m <= hi; m += 60) {
      const label = m >= 1440 ? `익일 ${U.pad((m - 1440) / 60)}` : U.pad(m / 60);
      h += `<div class="ax-h" style="--t:${(m - lo) / 60}"><span>${label}</span></div>`;
    }
    return h;
  }

  function linesHtml(lo, hi) {
    let h = '';
    for (let m = lo; m <= hi; m += 60) h += `<div class="gl" style="--t:${(m - lo) / 60}"></div>`;
    return h;
  }

  function blockTitle(it) {
    const picked = it.films.filter((f) => (it.picks || []).includes(f.slug)).map((f) => f.title);
    if (picked.length) return { main: picked.join(', '), sub: it.films.length > 1 || picked[0] !== it.program.ko ? it.program.ko : '' };
    if (it.films.length === 1 && it.films[0].title) return { main: it.films[0].title, sub: it.program.ko };
    return { main: it.program.ko, sub: it.films.length > 1 ? `${it.films.length}편 묶음` : '' };
  }

  function blockHtml(it, lay, lo, opts) {
    const { main, sub } = blockTitle(it);
    const th = it.venue.theater === 'apgujeong' ? 'apg' : it.venue.theater === 'cheongdam' ? 'chd' : 'etc';
    const conflict = opts.conflicts && opts.conflicts.has(it.id);
    const cls = ['tk', `tk-${th}`, it.booked ? 'is-booked' : '', conflict ? 'is-conflict' : '', it.missing ? 'is-missing' : '']
      .filter(Boolean)
      .join(' ');
    const dur = it.end - it.start;
    const compact = opts.compact || dur < 70;
    const label = `${U.timeRange(it.start, it.end)} ${main} ${it.venue.short}${it.booked ? ' 예매완료' : ''}${conflict ? ' 시간 겹침' : ''}`;
    return `<button type="button" class="${cls}" data-act="open-item" data-id="${esc(it.id)}"
      style="--top:${(it.start - lo) / 60};--dur:${dur / 60};--col:${lay.col};--cols:${lay.cols}"
      aria-label="${esc(label)}">
      <span class="tk-stub">${esc(U.hm(it.start))}</span>
      <span class="tk-main">${esc(main)}</span>
      ${!compact && sub ? `<span class="tk-sub">${esc(sub)}</span>` : ''}
      <span class="tk-venue">${esc(opts.compact ? U.theaterInfo(it.venue.theater).short : it.venue.short)}</span>
      ${it.booked ? '<span class="tk-stamp" aria-hidden="true">예매완료</span>' : ''}
      ${conflict ? '<span class="tk-flag" aria-hidden="true">겹침</span>' : ''}
    </button>`;
  }

  // 극장을 옮겨야 하는데 여유가 짧은 구간
  function travelWarnings(items, lo) {
    const sorted = [...items].sort((a, b) => a.start - b.start);
    let h = '';
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1];
      const b = sorted[i];
      const gap = b.start - a.end;
      if (a.venue.theater !== b.venue.theater && gap >= 0 && gap < CFG.travelWarnMin) {
        h += `<div class="travel" style="--top:${(a.end - lo) / 60}" title="극장 이동 시간이 ${gap}분뿐이에요">이동 ${gap}분</div>`;
      }
    }
    return h;
  }

  function conflictSet(items) {
    const set = new Set();
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.date === b.date && a.start < b.end && b.start < a.end) {
          set.add(a.id);
          set.add(b.id);
        }
      }
    return set;
  }

  G.renderDay = function (el, items, { date } = {}) {
    if (!items.length) {
      el.innerHTML = `<div class="grid-empty">
        <p>이 날 담은 회차가 없어요.</p>
        <p class="muted">상영작 목록에서 <b>담기</b>를 누르면 여기에 시간표 블록으로 들어와요.</p></div>`;
      return;
    }
    const { lo, hi } = hourRange(items);
    const lay = G.layout(items);
    const conflicts = conflictSet(items);
    const now = U.nowKST();
    const nowMin = now.iso === date ? now.min : now.iso === U.addDays(date, 1) && now.min < 360 ? now.min + 1440 : null;
    el.innerHTML = `<div class="tt tt-day" style="--hours:${(hi - lo) / 60}">
      <div class="tt-axis">${axisHtml(lo, hi)}</div>
      <div class="tt-col">
        ${linesHtml(lo, hi)}
        ${nowMin != null && nowMin >= lo && nowMin <= hi ? `<div class="now" style="--top:${(nowMin - lo) / 60}"><span>지금</span></div>` : ''}
        ${items.map((it) => blockHtml(it, lay.get(it.id), lo, { conflicts })).join('')}
        ${travelWarnings(items, lo)}
      </div>
    </div>`;
  };

  G.renderFestival = function (el, days, items, { selected } = {}) {
    const { lo, hi } = hourRange(items);
    const byDate = new Map(days.map((d) => [d, []]));
    items.forEach((it) => byDate.has(it.date) && byDate.get(it.date).push(it));
    const now = U.nowKST();
    const cols = days
      .map((d) => {
        const list = byDate.get(d);
        const lay = G.layout(list);
        const conflicts = conflictSet(list);
        const wd = U.weekday(d);
        return `<div class="fc${d === now.iso ? ' is-today' : ''}${d === selected ? ' is-sel' : ''}">
          <a class="fc-head${wd === 0 ? ' sun' : wd === 6 ? ' sat' : ''}" href="#/day/${d}" aria-label="${esc(U.longDate(d))} 날짜별 보기">
            <b>${U.parseISO(d).d}</b><span>${U.weekdayName(d)}</span></a>
          <div class="fc-body">${linesHtml(lo, hi)}${list.map((it) => blockHtml(it, lay.get(it.id), lo, { compact: true, conflicts })).join('')}</div>
        </div>`;
      })
      .join('');
    el.innerHTML = `<div class="tt tt-fest" style="--hours:${(hi - lo) / 60};--days:${days.length}">
      <div class="tt-axis"><div class="fc-head-pad"></div><div class="ax-wrap">${axisHtml(lo, hi)}</div></div>
      <div class="fc-row">${cols}</div>
    </div>`;
  };

  window.Grid = G;
})();
