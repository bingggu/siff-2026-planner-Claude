// 공용 도우미 함수
(function () {
  'use strict';
  const CFG = window.SIFF_CONFIG;
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  const U = {};

  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  };

  U.clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  // ---------- 날짜 ----------
  U.pad = (n, w = 2) => String(n).padStart(w, '0');

  U.parseISO = function (iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m, d };
  };

  U.dayNum = function (iso) {
    const { y, m, d } = U.parseISO(iso);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
  };

  U.isoFromDayNum = function (n) {
    const dt = new Date(n * 86400000);
    return `${dt.getUTCFullYear()}-${U.pad(dt.getUTCMonth() + 1)}-${U.pad(dt.getUTCDate())}`;
  };

  U.addDays = (iso, k) => U.isoFromDayNum(U.dayNum(iso) + k);

  U.weekday = function (iso) {
    const { y, m, d } = U.parseISO(iso);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  };

  U.weekdayName = (iso) => WEEK[U.weekday(iso)];

  U.ymd = (iso) => iso.replace(/-/g, '');
  U.isoFromYmd = (ymd) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

  // 11.28 (토)
  U.shortDate = function (iso) {
    const { m, d } = U.parseISO(iso);
    return `${m}.${d} (${U.weekdayName(iso)})`;
  };

  // 11월 28일 토요일
  U.longDate = function (iso) {
    const { m, d } = U.parseISO(iso);
    return `${m}월 ${d}일 ${U.weekdayName(iso)}요일`;
  };

  // 한국 시간 기준 지금
  U.nowKST = function () {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    const iso = `${get('year')}-${get('month')}-${get('day')}`;
    return { iso, min: Number(get('hour')) * 60 + Number(get('minute')) };
  };

  U.festivalDays = function () {
    const out = [];
    for (let n = U.dayNum(CFG.startDate); n <= U.dayNum(CFG.endDate); n++) out.push(U.isoFromDayNum(n));
    return out;
  };

  // ---------- 시각 ----------
  // 분 → '17:30'. 24시 이후는 '00:30'로 보여 주고 따로 익일 표시를 붙인다.
  U.hm = function (min) {
    if (min == null || isNaN(min)) return '';
    const m = ((min % 1440) + 1440) % 1440;
    return `${U.pad(Math.floor(m / 60))}:${U.pad(m % 60)}`;
  };

  U.hhmmToMin = function (s) {
    const d = String(s || '').replace(/[^\d]/g, '');
    if (d.length < 3) return null;
    const v = d.padStart(4, '0');
    return Number(v.slice(0, 2)) * 60 + Number(v.slice(2, 4));
  };

  U.timeRange = function (start, end) {
    const nd = start >= 1440 ? '익일 ' : '';
    return `${nd}${U.hm(start)}–${U.hm(end)}`;
  };

  U.ago = function (ts) {
    if (!ts) return '';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 45) return '방금';
    if (s < 3600) return `${Math.round(s / 60)}분 전`;
    if (s < 86400) return `${Math.round(s / 3600)}시간 전`;
    return `${Math.round(s / 86400)}일 전`;
  };

  // ---------- 극장 ----------
  U.theaterOf = function (text) {
    for (const t of CFG.theaters) if (t.match.test(text || '')) return t.key;
    return 'other';
  };
  U.theaterInfo = (key) => CFG.theaters.find((t) => t.key === key) || { key: 'other', name: '기타', short: '기타' };

  // ---------- 저장소 (사생활 보호 모드 등에서 실패해도 앱이 멈추지 않게) ----------
  U.store = {
    get(key, fallback = null) {
      try {
        const v = localStorage.getItem(key);
        return v == null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    del(key) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* 무시 */
      }
    },
  };

  // ---------- 기타 ----------
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // 동시에 limit개씩만 실행
  U.pool = async function (items, limit, worker) {
    const results = new Array(items.length);
    let i = 0;
    async function run() {
      while (i < items.length) {
        const idx = i++;
        try {
          results[idx] = await worker(items[idx], idx);
        } catch (err) {
          results[idx] = { error: err };
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return results;
  };

  U.hash = function (s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  // 공유 링크용 압축 인코딩
  U.b64url = {
    enc(bytes) {
      let bin = '';
      bytes.forEach((b) => (bin += String.fromCharCode(b)));
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    dec(str) {
      const b = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
      return Uint8Array.from(b, (c) => c.charCodeAt(0));
    },
  };

  U.packText = async function (text) {
    const raw = new TextEncoder().encode(text);
    if (typeof CompressionStream === 'function') {
      try {
        const cs = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        const buf = new Uint8Array(await new Response(cs).arrayBuffer());
        return 'z' + U.b64url.enc(buf);
      } catch {
        /* 압축이 안 되면 그대로 */
      }
    }
    return 'j' + U.b64url.enc(raw);
  };

  U.unpackText = async function (packed) {
    const kind = packed[0];
    const bytes = U.b64url.dec(packed.slice(1));
    if (kind === 'z') {
      const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new TextDecoder().decode(await new Response(ds).arrayBuffer());
    }
    return new TextDecoder().decode(bytes);
  };

  U.download = function (filename, text, type) {
    const blob = new Blob([text], { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  };

  window.U = U;
})();
