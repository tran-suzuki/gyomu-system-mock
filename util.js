// どの画面からも使う小さな道具。日付の計算・文字のエスケープ・金額の表示。
//
//   YU.TODAY                 画面の「今日」（2026-11-26 木曜日に固定）
//   YU.addDays(ymd, n)       'YYYY-MM-DD' に n 日足す
//   YU.diffDays(a, b)        b - a の日数（a より b が後なら正）
//   YU.fmtDate(ymd)          '11/26(木)'
//   YU.fmtDateLong(ymd)      '2026年11月26日'
//   YU.isWorkday(ymd)        営業日か（日曜・祝日は休み。土曜は営業）
//   YU.monthEnd(ymd)         その月の末日
//   YU.yen(n)                '12,345円'
//   YU.num(n)                '12,345'
//   YU.esc(s)                HTML に埋め込むための置き換え
//   YU.rng(seed)             決まった順に乱数を返す関数（初期データ作り用）
window.YU = (() => {
  const TODAY = '2026-11-26';
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  // 2026年9月〜2027年1月の祝日
  const HOLIDAYS = new Set([
    '2026-09-21', '2026-09-22', '2026-09-23', '2026-10-12', '2026-11-03', '2026-11-23',
    '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-11',
  ]);

  const pad = (n) => String(n).padStart(2, '0');
  const parse = (ymd) => {
    const [y, m, d] = String(ymd).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };
  const ymdOf = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

  function addDays(ymd, n) {
    const d = parse(ymd);
    d.setUTCDate(d.getUTCDate() + n);
    return ymdOf(d);
  }
  function diffDays(a, b) {
    return Math.round((parse(b) - parse(a)) / 86400000);
  }
  function weekday(ymd) { return WEEK[parse(ymd).getUTCDay()]; }
  function isWorkday(ymd) {
    return parse(ymd).getUTCDay() !== 0 && !HOLIDAYS.has(ymd);
  }
  function monthEnd(ymd) {
    const d = parse(ymd);
    return ymdOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
  }
  function monthStart(ymd) { return `${String(ymd).slice(0, 7)}-01`; }
  function fmtDate(ymd) {
    if (!ymd) return '';
    const d = parse(ymd);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${weekday(ymd)})`;
  }
  function fmtDateLong(ymd) {
    if (!ymd) return '';
    const d = parse(ymd);
    return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
  }
  function fmtMonth(ym) {
    const [y, m] = String(ym).split('-').map(Number);
    return `${y}年${m}月`;
  }

  const num = (n) => Number(n || 0).toLocaleString('ja-JP');
  const yen = (n) => `${num(n)}円`;

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

  // 決まった順に 0〜1 の数を返す（mulberry32）。初期データを毎回同じにするため。
  function rng(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.int = (min, max) => min + Math.floor(next() * (max - min + 1));
    next.pick = (arr) => arr[Math.floor(next() * arr.length)];
    next.chance = (p) => next() < p;
    next.weighted = (pairs) => {
      const total = pairs.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [v, w] of pairs) { r -= w; if (r < 0) return v; }
      return pairs[pairs.length - 1][0];
    };
    return next;
  }

  return {
    TODAY, addDays, diffDays, weekday, isWorkday, monthEnd, monthStart,
    fmtDate, fmtDateLong, fmtMonth, num, yen, esc, rng, parse, ymdOf,
  };
})();
