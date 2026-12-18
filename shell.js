// 外枠（左メニュー・上の帯）と、画面の切り替え。
//
// 画面の登録:
//   App.page('vehicles', {
//     title: '車両をさがす',
//     render(params) { return 'HTML' },        // params = { id, query: { q: '...' } }
//     mount(root, params) { ... },             // 描いた直後に呼ばれる（入力欄にイベントを付けるなど）
//     actions: { save(el, ev, root) { ... } }, // data-act="save" のボタンが押されたとき
//   });
//
//   App.go('#/vehicle/V0001')   画面を移る
//   App.render()                今の画面を描き直す（データが変わると自動で呼ばれる）
//   App.params()                今の画面の { name, id, query }
//
// 描き直しても、入力中の欄（id か name で探す）とカーソルの位置、画面のスクロール位置は元に戻す。
//
// 動き（tezawari.js の TZ）:
//   別の画面に移ったときだけ、見出し・札・箱を上から順に浮かび上がらせ、札の数字を数え上げる。
//   同じ画面の描き直し（データが変わっただけ）では入場の動きをやり直さず、data-key の付いた要素だけを
//   前後でつなぐ（メニューとタブの印が滑る・件数が弾む・増えた物が光る・消えた物が滑って消える）。
window.App = (() => {
  const pages = {};
  let current = { name: 'home', id: '', query: {} };
  let navOpen = false;

  function page(name, def) { pages[name] = def; }

  function parse() {
    const raw = (window.location.hash || '#/home').replace(/^#\/?/, '');
    const [path, qs = ''] = raw.split('?');
    const [name = 'home', ...rest] = path.split('/');
    const query = {};
    new URLSearchParams(qs).forEach((v, k) => { query[k] = v; });
    return { name: name || 'home', id: decodeURIComponent(rest.join('/')), query };
  }

  function go(hash) {
    if (window.location.hash === hash) render();
    else window.location.hash = hash;
  }

  function renderNav() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const active = YMENU.parentOf[current.name] || current.name;
    nav.innerHTML = `
      <a class="brand" href="#/home" aria-label="ホームへ">
        <img class="brand-logo" src="img/logo-white.png" alt="KANALOA SHIPPING 業務システム" width="521" height="200">
      </a>
      <nav class="nav-groups" aria-label="メニュー">
        ${YMENU.groups.map((g) => `
          <div class="nav-group">
            ${g.label ? `<div class="nav-label">${YU.esc(g.label)}</div>` : ''}
            ${g.items.map((it) => {
              const n = it.badge ? it.badge() : 0;
              const on = active === it.route;
              return `<a class="nav-item ${on ? 'on' : ''}" href="#/${it.route}" ${on ? 'aria-current="page"' : ''}>
                ${on ? '<span class="nav-ink" data-key="nav-ink" aria-hidden="true"></span>' : ''}
                ${UI.icon(it.icon)}<span class="nav-text">${YU.esc(it.label)}</span>${n ? `<span class="nav-badge nb-${it.tone || 'blue'}" data-key="nav-badge-${it.route}" data-tz-pop>${n}</span>` : ''}
              </a>`;
            }).join('')}
          </div>`).join('')}
      </nav>
      <div class="nav-foot">${YU.esc(YD.state.company.office)}</div>`;
  }

  function renderTop() {
    const top = document.getElementById('top');
    if (!top) return;
    const me = YD.me();
    const def = pages[current.name] || {};
    const online = ['S02', 'S03', 'S11'].filter((id) => id !== me.id).slice(0, 2);
    top.innerHTML = `
      <button type="button" class="icon-btn nav-toggle" data-shell="nav" aria-label="メニューを開く">${UI.icon('menu')}</button>
      <div class="top-title">${YU.esc(typeof def.title === 'function' ? def.title(current) : (def.title || ''))}</div>
      <form class="top-search" data-shell="search" role="search">
        ${UI.icon('search', 16)}
        <input type="search" id="top-q" name="q" placeholder="車体番号の下5桁・得意先名で探す" autocomplete="off" aria-label="車両を探す">
      </form>
      <div class="top-right">
        <span class="top-date">${YU.fmtDateLong(YU.TODAY)}（${YU.weekday(YU.TODAY)}）</span>
        <span class="online" title="いまこのシステムを開いている人">
          ${online.map((id) => UI.avatar(id)).join('')}
          ${UI.avatar(me.id)}
        </span>
        <label class="me-select"><span class="sr-only">操作する人</span>
          <select data-shell="me" aria-label="操作する人">
            <optgroup label="事務所">${YD.state.staff.filter((s) => s.role === 'office').map((s) => `<option value="${s.id}" ${s.id === me.id ? 'selected' : ''}>${YU.esc(s.name)}</option>`).join('')}</optgroup>
            <optgroup label="現場">${YD.state.staff.filter((s) => s.role === 'field').map((s) => `<option value="${s.id}" ${s.id === me.id ? 'selected' : ''}>${YU.esc(s.name)}（${YU.esc(s.team)}）</option>`).join('')}</optgroup>
          </select>
        </label>
        <button type="button" class="icon-btn" data-shell="reset" title="最初の状態に戻す" aria-label="最初の状態に戻す">${UI.icon('reset')}</button>
      </div>`;
  }

  function captureFocus() {
    const el = document.activeElement;
    if (!el || el === document.body || !document.getElementById('main').contains(el)) return null;
    return { id: el.id, name: el.name, start: el.selectionStart, end: el.selectionEnd };
  }
  function restoreFocus(f) {
    if (!f) return;
    const main = document.getElementById('main');
    let el = f.id ? document.getElementById(f.id) : null;
    if (!el && f.name) el = main.querySelector(`[name="${CSS.escape(f.name)}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    try { if (f.start !== null && f.start !== undefined) el.setSelectionRange(f.start, f.end); } catch (err) { /* 選べない欄もある */ }
  }

  // 描き直しの最中にもう一度呼ばれたら、今の描き直しが終わってから1回だけやり直す
  let rendering = false;
  let again = false;
  function render() {
    if (rendering) { again = true; return; }
    rendering = true;
    try { renderNow(); } finally {
      rendering = false;
      if (again) { again = false; setTimeout(render, 0); }
    }
  }
  function renderNow() {
    const main = document.getElementById('main');
    if (!main) return;
    const sameView = main.dataset.view === `${current.name}/${current.id}`;
    const scroll = sameView ? window.scrollY : 0;
    const focus = sameView ? captureFocus() : null;
    const morph = (el, update) => (window.TZ ? TZ.morph(el, update) : update());
    morph(document.getElementById('nav'), renderNav);
    renderTop();
    const def = pages[current.name];
    if (!def) {
      main.innerHTML = `<div class="page">${UI.empty('この画面は見つかりませんでした。左のメニューから選んでください。')}</div>`;
      return;
    }
    let ok = true;
    const paint = () => {
      try {
        main.innerHTML = `<div class="page page-${current.name}">${def.render(current)}</div>`;
        main.dataset.view = `${current.name}/${current.id}`;
        document.body.dataset.page = current.name;
        if (def.mount) def.mount(main, current);
        Symbols3D.mount(main);
      } catch (err) {
        ok = false;
        console.error('画面を表示できませんでした', current, err);
        main.innerHTML = `<div class="page">${UI.empty('画面を表示できませんでした。「最初の状態に戻す」を押すと直ることがあります。')}</div>`;
      }
      window.scrollTo(0, scroll);
      restoreFocus(focus);
      if (window.YPeek) YPeek.sync(); // 右の概要：画面が変わっていたら閉じ、同じ画面なら中身を新しくする
    };
    if (sameView) { morph(main, paint); return; }
    paint();
    if (ok && window.TZ) enterView(main);
  }

  // 別の画面に移ったときの動き。見出し・注意・札・箱を上から順に浮かび上がらせ、札の数字を数え上げる
  function enterView(main) {
    const page = main.querySelector('.page');
    TZ.enter(page, '.page > *, .tiles > *, .card, .tb > section, .tb > .tb-h, .tb-card');
    const step = TZ.ms('--tz-stagger', 35);
    page.querySelectorAll('[data-tz-count]').forEach((el, i) => TZ.countUp(el, { delay: 120 + i * step }));
  }

  function onRoute() {
    current = parse();
    navOpen = false;
    document.body.classList.remove('nav-open');
    render();
    const def = pages[current.name];
    document.title = `${def && def.title ? (typeof def.title === 'function' ? def.title(current) : def.title) : ''}｜業務システム`;
  }

  function bind() {
    document.addEventListener('click', (ev) => {
      const shellBtn = ev.target.closest('[data-shell]');
      if (shellBtn && shellBtn.tagName === 'BUTTON') {
        const what = shellBtn.dataset.shell;
        if (what === 'nav') { navOpen = !navOpen; document.body.classList.toggle('nav-open', navOpen); }
        if (what === 'reset') {
          UI.confirm({ title: '最初の状態に戻す', message: 'この画面で入れた内容をすべて消して、最初の状態に戻します。', ok: '戻す', danger: true })
            .then((yes) => { if (yes) { YD.reset(); UI.toast('最初の状態に戻しました'); } });
        }
        return;
      }
      if (ev.target.closest('.scrim')) { navOpen = false; document.body.classList.remove('nav-open'); return; }
      // 行を1回押す → 右に概要（peek.js）。概要の無い行き先と、data-go の付いたボタンは、そのまま画面を移る
      const goEl = ev.target.closest('[data-go]');
      if (goEl && !ev.target.closest('a, button:not([data-go]), input, select, textarea, label')) {
        if (window.YPeek && goEl.tagName !== 'BUTTON' && YPeek.select(goEl)) return;
        go(goEl.dataset.go);
        return;
      }
      const main = document.getElementById('main');
      const actEl = ev.target.closest('[data-act]');
      if (actEl && main.contains(actEl)) {
        const def = pages[current.name];
        const fn = def && def.actions && def.actions[actEl.dataset.act];
        if (fn) { ev.preventDefault(); fn(actEl, ev, main); }
      }
    });
    // 行を2回押す → 詳細の画面へ移る
    document.addEventListener('dblclick', (ev) => {
      const goEl = ev.target.closest('#main [data-go]');
      if (goEl && !ev.target.closest('a, button, input, select, textarea, label')) go(goEl.dataset.go);
    });
    document.addEventListener('submit', (ev) => {
      const f = ev.target.closest('[data-shell="search"]');
      if (!f) return;
      ev.preventDefault();
      const q = f.querySelector('input').value.trim();
      go(`#/vehicles${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    });
    document.addEventListener('change', (ev) => {
      if (ev.target.matches('[data-shell="me"]')) {
        YD.setMe(ev.target.value);
        UI.toast(`${YD.me().name} さんとして操作します`);
      }
    });
    window.addEventListener('hashchange', onRoute);
    YD.on(() => render());
  }

  function start() {
    const app = document.getElementById('app');
    app.innerHTML = `
      <aside id="nav" class="nav"></aside>
      <div class="scrim" aria-hidden="true"></div>
      <div class="frame">
        <header id="top" class="top"></header>
        <main id="main" class="main" tabindex="-1"></main>
      </div>`;
    bind();
    // 押せる数字の札と、現場の画面の人の札は、指（マウス）の位置にほのかな光が付いてくる
    if (window.TZ) TZ.spotlight('a.tile, .tb-person');
    onRoute();
  }

  return { page, go, render, start, params: () => current };
})();
