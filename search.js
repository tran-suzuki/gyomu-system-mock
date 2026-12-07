// 車両の検索。現場の打ち方に合わせる。
//
//   YS.norm(s)                   全角→半角、大文字、ハイフン・空白を除き、O→0 / I→1 にそろえる
//   YS.search(query, filters)    ふつうの検索。空白で区切った言葉は「すべてを満たす」（例: トヨタ 12345）
//   YS.multi(text)               まとめて検索。改行・読点・カンマで区切った車体番号（下5桁など）を1台ずつ探す
//                                → [{ input, hits: [vehicle...] }]
//   YS.tokens(text)              まとめて検索の入力を区切ったもの
//
// filters = { status: 'in'|'planned'|'out'|'onsite'|'' , customerId, location, maker }
window.YS = (() => {
  function toHalf(s) {
    return String(s ?? '')
      .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/　/g, ' ');
  }
  // 車体番号どうしを比べるための形。0とO、1とIは見分けにくいので同じものとして扱う。
  function norm(s) {
    return toHalf(s).toUpperCase().replace(/[\s\-‐ー－_./]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  }
  function textOf(s) { return toHalf(s).toLowerCase(); }
  const isChassisLike = (t) => /\d{3,}/.test(t) || /^[A-Z0-9-]{4,}$/i.test(t);

  function haystack(v) {
    const c = YD.customer(v.customerId) || {};
    const m = YD.model(v.modelId) || {};
    return textOf([c.name, m.name, m.maker, v.mgmtNo, v.location, v.onsitePlace, v.memo].join(' '));
  }

  function matchToken(v, raw) {
    const t = raw.trim();
    if (!t) return true;
    const n = norm(t);
    if (n && norm(v.chassis).includes(n)) return true;
    if (n && v.mgmtNo && norm(v.mgmtNo).includes(n)) return true;
    return haystack(v).includes(textOf(t));
  }

  function passFilters(v, f = {}) {
    if (f.status && v.status !== f.status) return false;
    if (f.customerId && v.customerId !== f.customerId) return false;
    if (f.location && v.location !== f.location && !String(v.location).startsWith(`${f.location}-`)) return false;
    if (f.maker && YD.maker(v) !== f.maker) return false;
    return true;
  }

  // 末尾が一致するもの（下5桁）を先に、次に新しく入ったものを先に並べる
  function rank(list, words) {
    const nums = words.map(norm).filter((w) => w && /\d/.test(w));
    const score = (v) => (nums.some((n) => norm(v.chassis).endsWith(n)) ? 0 : 1);
    return list.slice().sort((a, b) => score(a) - score(b) || String(b.inDate || b.plannedDate || '').localeCompare(String(a.inDate || a.plannedDate || '')));
  }

  function search(query, filters = {}) {
    const words = toHalf(query).split(/[\s,、]+/).filter(Boolean);
    const list = YD.state.vehicles.filter((v) => passFilters(v, filters) && words.every((w) => matchToken(v, w)));
    return rank(list, words);
  }

  function tokens(text) {
    return toHalf(text).split(/[\n\r,、;；\t]+|\s{2,}/).map((s) => s.trim()).filter(Boolean);
  }

  function multi(text, filters = {}) {
    const seen = new Set();
    return tokens(text).filter((t) => {
      const k = norm(t);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).map((input) => {
      const n = norm(input);
      const hits = n.length < 3 ? [] : YD.state.vehicles.filter((v) => passFilters(v, filters) && norm(v.chassis).includes(n));
      return { input, hits: rank(hits, [input]) };
    });
  }

  return { norm, search, multi, tokens, isChassisLike };
})();
