/*
 * tezawari.js — 素の HTML + JavaScript の画面に「手ざわり」を足す小さな道具。依存なし。MIT。
 * 動きの長さと曲線は tezawari.css の変数（--tz-*）から読む。先に tezawari.css を読み込んでおく。
 *
 *   TZ.reduced()                   OS で「動きを減らす」が選ばれていれば true（このときは何も動かさない）
 *   TZ.enter(root, selector)       画面に入ったときだけ呼ぶ。合う要素を上から順に、少しずつずらして浮かび上がらせる。
 *                                    入れ子で両方合うときは内側だけを動かす
 *   TZ.morph(container, update)    update() で中身を描き直す前後を data-key で突き合わせて、
 *                                    ・位置が変わった要素は、元の位置から今の位置へ滑らせる（data-tz-scale があれば幅も）
 *                                    ・増えた要素は光らせ、消えた要素は写しを置いて滑らせて消す（増減が3つ以下のときだけ）
 *                                    ・data-tz-pop の要素は、文字が変わったら弾ませる
 *                                    同じ data-key が2つ以上ある要素は対象にしない。絞り込みで出入りする行には付けない
 *   TZ.countUp(el, { delay, from }) el の中の最初の数字を from（なければ 0）から数え上げる。最後は必ず元の文字に戻す
 *                                    （TZ.morph は data-tz-pop の数字が変わると、前の値から今の値へ回して弾ませる）
 *   TZ.pop(el) / TZ.flash(el) / TZ.shake(el)   一度だけ 弾む / 光る / 揺れる
 *   TZ.leave(el, cls, varName)     cls を付け、varName の時間がたったら el を取り除く。終わりの合図は待たない → Promise
 *   TZ.originFrom(el, from)        el が拡大して出てくる起点を、from（押したボタン）の位置にする
 *   TZ.stamp(el, text)             el に判子（済・合格など）を押す。直後に el が消えると、写しが判子を見せてから滑って消える
 *   TZ.confetti(from)              from（要素か位置）から紙吹雪を出す。「今日の分が全部終わった」のような節目にだけ使う
 *   TZ.spotlight(selector)         合う要素に指（マウス）を乗せると、指の位置を --tz-mx / --tz-my に入れる（光を付いてこさせる）
 */
window.TZ = (() => {
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => Boolean(mq && mq.matches);
  const timers = new WeakMap();

  // '300ms' や '.3s' のような CSS の変数を、ミリ秒の数にする（el を渡すと、その要素で上書きした値を読む）
  function ms(name, fallback, el = document.documentElement) {
    const raw = getComputedStyle(el).getPropertyValue(name).trim();
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) return fallback;
    if (raw.endsWith('ms')) return n;
    return raw.endsWith('s') ? n * 1000 : n;
  }
  const curve = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  // cls を付け直して最初から一度だけ再生し、時間がたったら外す（終わりの合図には頼らない）
  function once(el, cls, varName, fallback, extra = []) {
    if (!el || !el.isConnected || reduced()) return;
    el.classList.remove(cls);
    void el.offsetWidth; // 付け直したことをブラウザに気づかせる
    el.classList.add(cls, ...extra);
    const map = timers.get(el) || {};
    clearTimeout(map[cls]);
    const id = setTimeout(() => el.classList.remove(cls, ...extra), ms(varName, fallback) + 50);
    timers.set(el, { ...map, [cls]: id });
  }
  const pop = (el) => once(el, 'tz-pop', '--tz-t-pop', 320);
  const shake = (el) => once(el, 'tz-shake', '--tz-t-shake', 360);
  function flash(el) {
    if (!el || !el.isConnected) return;
    const host = el.tagName !== 'TR' && getComputedStyle(el).position === 'static' ? ['tz-flash-host'] : [];
    once(el, 'tz-flash', '--tz-t-flash', 1200, host);
  }

  function enter(root, selector, { max = 6 } = {}) {
    if (!root || reduced()) return [];
    const all = [...root.querySelectorAll(selector)].slice(0, 80);
    const items = all.filter((el) => !all.some((o) => o !== el && el.contains(o)));
    const step = ms('--tz-stagger', 35);
    items.forEach((el, i) => {
      el.style.setProperty('--tz-i', String(Math.min(i, max)));
      el.classList.add('tz-rise');
    });
    // 動き終わったら外す（transform が残ると、重なりや position: sticky に影響することがある）
    const total = ms('--tz-t-enter', 300) + step * Math.min(items.length, max) + 80;
    setTimeout(() => items.forEach((el) => { el.classList.remove('tz-rise'); el.style.removeProperty('--tz-i'); }), total);
    return items;
  }

  function countUp(el, { delay = 0, duration, from = 0 } = {}) {
    if (!el || reduced()) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && !/\d/.test(node.nodeValue)) node = walker.nextNode();
    if (!node) return;
    const original = node.nodeValue;
    const m = original.match(/\d[\d,]*/);
    const target = Number(m[0].replace(/,/g, ''));
    if (!Number.isFinite(target) || target === from) return;
    const comma = m[0].includes(',') || target >= 1000;
    const fmt = (n) => original.slice(0, m.index) + (comma ? n.toLocaleString('ja-JP') : String(n)) + original.slice(m.index + m[0].length);
    const time = duration || ms('--tz-t-count', 700);
    let done = false;
    const finish = () => { if (!done) { done = true; node.nodeValue = original; } };
    node.nodeValue = fmt(from);
    let start = 0;
    const tick = (now) => {
      if (done || !node.isConnected) return;
      if (!start) start = now;
      const p = Math.min(1, (now - start) / time);
      if (p >= 1) { finish(); return; }
      node.nodeValue = fmt(Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3))));
      requestAnimationFrame(tick);
    };
    setTimeout(() => requestAnimationFrame(tick), delay);
    // 裏のタブなどで描画が止まっても、決まった時間で必ず元の数字に戻す
    setTimeout(finish, delay + time + 400);
  }

  function leave(el, cls = 'is-leaving', varName = '--tz-t-exit', fallback = 200) {
    return new Promise((resolve) => {
      if (!el) { resolve(); return; }
      if (reduced() || !el.isConnected) { el.remove(); resolve(); return; }
      el.classList.add(cls);
      setTimeout(() => { el.remove(); resolve(); }, ms(varName, fallback, el));
    });
  }

  function originFrom(el, from) {
    if (!el || !from || from === document.body || !from.getBoundingClientRect) return;
    const b = from.getBoundingClientRect();
    if (!b.width && !b.height) return;
    const a = el.getBoundingClientRect();
    el.style.transformOrigin = `${Math.round(b.left + b.width / 2 - a.left)}px ${Math.round(b.top + b.height / 2 - a.top)}px`;
  }

  // ---- 描き直しの前後をつなぐ ----
  function keyed(container) {
    const map = new Map();
    const dup = new Set();
    container.querySelectorAll('[data-key]').forEach((el) => {
      const k = el.getAttribute('data-key');
      if (map.has(k)) dup.add(k); else map.set(k, el);
    });
    dup.forEach((k) => map.delete(k));
    return map;
  }

  // 消えた要素の親と同じ要素を、描き直したあとの中から探す（写しを置く場所）
  function sameParent(parent, container) {
    if (!parent) return null;
    const key = parent.getAttribute && parent.getAttribute('data-key');
    if (key) return container.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (typeof parent.className !== 'string' || !parent.className.trim()) return null;
    const sel = parent.tagName.toLowerCase() + parent.className.trim().split(/\s+/).map((c) => `.${CSS.escape(c)}`).join('');
    return container.querySelector(sel);
  }

  function ghost(oldEl, rect, container) {
    if (oldEl.tagName === 'TR' || !rect.width || !rect.height) return; // 表の行は表の外に出すと崩れるので写さない
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    const g = oldEl.cloneNode(true);
    [g, ...g.querySelectorAll('*')].forEach((n) => ['id', 'name', 'for', 'data-key', 'data-act', 'data-go'].forEach((a) => n.removeAttribute(a)));
    g.setAttribute('aria-hidden', 'true');
    g.setAttribute('inert', '');
    g.classList.add('tz-ghost');
    Object.assign(g.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    (sameParent(oldEl.parentElement, container) || container).appendChild(g);
    leave(g, 'is-leaving', '--tz-t-exit', 220);
  }

  function morph(container, update, { limit = 3, maxMoves = 40 } = {}) {
    if (!container || reduced()) { update(); return; }
    const before = keyed(container);
    if (!before.size) { update(); return; }
    const vh = window.innerHeight;
    const rects = new Map();
    const texts = new Map();
    before.forEach((el, k) => {
      if (el.hasAttribute('data-tz-pop')) texts.set(k, el.textContent);
      const r = el.getBoundingClientRect();
      if (r.bottom > -vh && r.top < vh * 2) rects.set(k, r);
    });
    update();
    const after = keyed(container);
    texts.forEach((t, k) => {
      const el = after.get(k);
      if (!el || el.textContent === t) return;
      const old = numberIn(t);
      if (old !== null && numberIn(el.textContent) !== null) countUp(el, { from: old, duration: 420 });
      pop(el);
    });
    const added = [...after.keys()].filter((k) => !before.has(k));
    const removed = [...before.keys()].filter((k) => !after.has(k));
    let moves = 0;
    after.forEach((el, k) => {
      const r0 = rects.get(k);
      if (!r0 || moves >= maxMoves) return;
      const r1 = el.getBoundingClientRect();
      const dx = r0.left - r1.left;
      const dy = r0.top - r1.top;
      const sx = el.hasAttribute('data-tz-scale') && r1.width ? r0.width / r1.width : 1;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) return;
      if (Math.abs(dy) > vh) return; // 画面の外から飛んでくる動きはしない
      moves += 1;
      el.animate([
        { transform: `translate(${dx}px, ${dy}px) scaleX(${sx})`, transformOrigin: 'left center' },
        { transform: 'none', transformOrigin: 'left center' },
      ], { duration: ms('--tz-t-move', 280), easing: curve('--tz-ease-move', 'ease') });
    });
    if (added.length + removed.length > limit) return; // 一度にたくさん変わったとき（絞り込み・初期化）は光らせない
    removed.forEach((k) => { if (rects.has(k)) ghost(before.get(k), rects.get(k), container); });
    added.forEach((k) => flash(after.get(k)));
  }

  function numberIn(text) {
    const m = String(text).match(/\d[\d,]*/);
    return m ? Number(m[0].replace(/,/g, '')) : null;
  }

  // ---- 判子・紙吹雪・指に付いてくる光 ----
  function stamp(el, text) {
    if (!el || reduced()) return;
    const s = document.createElement('span');
    s.className = 'tz-stamp';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = text;
    el.classList.add('tz-stamped');
    if (getComputedStyle(el).position === 'static') el.classList.add('tz-flash-host');
    el.appendChild(s);
  }

  function confetti(from, { count = 28 } = {}) {
    if (reduced()) return;
    const r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : from;
    const x = r ? r.left + (r.width || 0) / 2 : window.innerWidth / 2;
    const y = r ? r.top + (r.height || 0) / 2 : window.innerHeight / 2;
    const layer = document.createElement('div');
    layer.className = 'tz-confetti';
    layer.setAttribute('aria-hidden', 'true');
    const colors = (getComputedStyle(document.documentElement).getPropertyValue('--tz-confetti') || '#1E5BB8,#E8892B,#1C7A4A,#D99A1E,#0E6E73').split(',').map((c) => c.trim());
    let longest = 0;
    for (let i = 0; i < count; i += 1) {
      const p = document.createElement('i');
      p.style.background = colors[i % colors.length];
      p.style.left = `${x}px`;
      p.style.top = `${y}px`;
      layer.appendChild(p);
      const angle = (-90 + (Math.random() - 0.5) * 140) * (Math.PI / 180);
      const speed = 140 + Math.random() * 180;
      const dx = Math.cos(angle) * speed;
      const dy = Math.sin(angle) * speed;
      const spin = (Math.random() - 0.5) * 720;
      const time = 900 + Math.random() * 500;
      longest = Math.max(longest, time);
      p.animate([
        { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${dx * 1.3}px, ${dy + 260}px) rotate(${spin}deg)`, opacity: 0 },
      ], { duration: time, easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'both' });
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), longest + 100);
  }

  let spotSel = '';
  function spotlight(selector) {
    if (spotSel) { spotSel = `${spotSel}, ${selector}`; return; }
    spotSel = selector;
    let frame = 0;
    document.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse' || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const el = ev.target.closest && ev.target.closest(spotSel);
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--tz-mx', `${Math.round(ev.clientX - r.left)}px`);
        el.style.setProperty('--tz-my', `${Math.round(ev.clientY - r.top)}px`);
      });
    }, { passive: true });
  }

  return { reduced, enter, morph, countUp, pop, flash, shake, leave, originFrom, stamp, confetti, spotlight, ms };
})();
