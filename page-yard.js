// 置き場所の配置（#/yard）。エリア A〜F の区画（A-1〜A-9 …）ごとの台数と埋まり具合、作業する場所（整備棟など）。
// 区画を押すと、その区画の車の一覧が横（スマホでは下）に出る。「車体番号から場所を探す」で区画を光らせる。
// #/yard?loc=A-1 で区画を選んだ状態、#/yard?q=12345 で探した状態で開く。
(() => {
  const { esc, fmtDate } = YU;
  // auto: 探す欄を変えた直後だけ、見つかった区画を自動で開く
  const st = { sel: '', find: '', picks: new Set(), scroll: false, auto: false };
  let seen = null;
  let lastHit = ''; // 前に光らせた「探した車の区画」（同じ結果のあいだは、描き直しても弾ませ直さない）

  function fromRoute(p) {
    if (p === seen) return;
    seen = p;
    if (p.query.loc) { st.sel = p.query.loc; st.picks.clear(); }
    if (p.query.q !== undefined) { st.find = p.query.q; st.auto = true; }
  }
  const custName = (id) => (YD.customer(id) || {}).name || '';
  const NONE = '__none';

  function level(count, cap) {
    if (!count) return 'vh-lv0';
    const r = count / cap;
    if (r > 1) return 'vh-lv-over';
    if (r === 1) return 'vh-lv5';
    if (r >= 0.8) return 'vh-lv4';
    if (r >= 0.5) return 'vh-lv3';
    return 'vh-lv2';
  }
  function dots(count, cap) {
    const n = Math.max(cap, count);
    let out = '';
    for (let i = 0; i < Math.min(n, 12); i += 1) out += `<i class="${i < count ? (i >= cap ? 'over' : 'on') : ''}"></i>`;
    return `<span class="vh-dots" aria-hidden="true">${out}${n > 12 ? '<b>…</b>' : ''}</span>`;
  }
  function findHits() {
    const t = st.find.trim();
    if (YS.norm(t).length < 3) return [];
    return YS.search(t, { status: 'in' });
  }

  function cell(l, hitLocs, wide = false, label = l.code) {
    const on = st.sel === l.code;
    const hit = hitLocs.has(l.code);
    return `<button type="button" class="vh-cell ${level(l.count, l.capacity)} ${on ? 'on' : ''} ${hit ? 'hit' : ''} ${wide ? 'wide' : ''}" data-loc="${esc(l.code)}" aria-pressed="${on}" aria-label="${esc(label)} ${l.count}台（置ける台数 ${l.capacity}台）${hit ? '・探している車があります' : ''}">
      <span class="vh-cell-code">${esc(label)}</span>
      <span class="vh-cell-n" data-key="cell-n-${esc(l.code)}" data-tz-pop>${l.count}<small>/${l.capacity}</small></span>
      ${dots(l.count, l.capacity)}
      ${on ? '<span class="vh-ring" data-key="yard-ring" data-tz-scale aria-hidden="true"></span>' : ''}
    </button>`;
  }

  // 注意の札（期限・搬出予定など）は得意先の下に並べる。区画の車の欄は幅 440px なので、列を増やすと右が見切れる
  function notes(v) {
    const html = `${YV.notices(v)}${v.outPlannedDate ? ` ${UI.badge(`搬出予定 ${fmtDate(v.outPlannedDate)}`, 'teal')}` : ''}`.trim();
    return html ? `<div class="vh-notes vh-notes-under">${html}</div>` : '';
  }

  function panel(hits) {
    if (!st.sel) {
      return UI.card({
        title: '区画の車',
        body: `<p class="muted">区画を押すと、その区画にある車の一覧がここに出ます。車体番号がわかっているときは、上の「車体番号から場所を探す」に下5桁を入れてください。</p>`,
      });
    }
    const all = YD.locationsAll();
    const l = all.find((x) => x.code === st.sel);
    const list = YD.state.vehicles.filter((v) => v.status === 'in' && (st.sel === NONE ? !v.location : v.location === st.sel))
      .sort((a, b) => String(a.inDate).localeCompare(String(b.inDate)));
    [...st.picks].forEach((id) => { if (!list.some((v) => v.id === id)) st.picks.delete(id); });
    const hitIds = new Set(hits.map((v) => v.id));
    const title = st.sel === NONE ? `置き場所が決まっていない車（${list.length}台）` : `${st.sel} の車（${list.length}台／置ける台数 ${l ? l.capacity : '—'}台）`;
    const rows = list.map((v) => `<tr data-go="#/vehicle/${esc(v.id)}" data-key="yd-${esc(v.id)}" class="${hitIds.has(v.id) ? 'warn' : st.picks.has(v.id) ? 'sel' : ''}">
      <td class="c"><input type="checkbox" data-yd-pick="${esc(v.id)}" ${st.picks.has(v.id) ? 'checked' : ''} aria-label="${esc(v.chassis)} を選ぶ"></td>
      <td>${UI.chassis(v.chassis)}${hitIds.has(v.id) ? ` ${UI.badge('探している車', 'orange')}` : ''}<div class="small muted nowrap">${esc(YD.modelName(v))}・搬入 ${fmtDate(v.inDate)}</div></td>
      <td class="vh-cust">${esc(custName(v.customerId))}${notes(v)}</td></tr>`).join('');
    return UI.card({
      title,
      sub: '行を押すと右に概要、2回押すと詳細が開きます。チェックを付けた車の置き場所をまとめて変えられます。',
      actions: `<button type="button" class="icon-btn" data-act="yd-close" aria-label="一覧を閉じる">${UI.icon('close', 18)}</button>`,
      cls: 'flush vh-yard-panel',
      body: list.length ? `
        <div class="vh-selbar">
          <span class="strong" data-key="yd-selcount" data-tz-pop>選んだ車 ${st.picks.size}台</span>
          <span class="row">${UI.btn(st.picks.size === list.length ? '選ぶのをやめる' : 'すべて選ぶ', { act: 'yd-all', kind: 'quiet' })}
          ${UI.btn('置き場所を変える', { act: 'yd-move', kind: 'primary', icon: 'map', attrs: { disabled: !st.picks.size } })}
          ${UI.btn('CSVで出す', { act: 'yd-csv', icon: 'export' })}</span>
        </div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c">選ぶ</th><th>車体番号・車種</th><th>得意先・注意</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : UI.empty('この区画に車はありません'),
    });
  }

  App.page('yard', {
    title: '置き場所の配置',
    render(p) {
      fromRoute(p);
      const s = YD.state;
      const all = YD.locationsAll();
      const hits = findHits();
      const hitLocs = new Set(hits.map((v) => v.location || NONE));
      // 探した車が1つの区画にまとまっていれば、その区画を開く
      if (st.auto && hits.length && hitLocs.size === 1 && st.sel !== [...hitLocs][0]) { st.sel = [...hitLocs][0]; st.picks.clear(); }
      st.auto = false;
      const stock = s.vehicles.filter((v) => v.status === 'in');
      const capAll = s.areas.reduce((t, a) => t + a.rows * a.capacity, 0);
      const none = stock.filter((v) => !v.location).length;
      const areas = s.areas.map((a) => {
        const cells = all.filter((l) => l.area === a.code);
        const n = cells.reduce((t, l) => t + l.count, 0);
        const cap = cells.reduce((t, l) => t + l.capacity, 0);
        return `<section class="vh-area">
          <div class="vh-area-head"><h3>${esc(a.name)}</h3><span class="small muted">${esc(a.note || '')}</span><span class="vh-area-n" data-key="area-n-${esc(a.code)}" data-tz-pop>${n}<small>/${cap}台</small></span></div>
          <div class="vh-cells">${cells.map((l) => cell(l, hitLocs)).join('')}</div>
        </section>`;
      }).join('');
      const spots = all.filter((l) => !l.area);
      const findList = st.find.trim() ? (hits.length
        ? `<ul class="list-plain vh-findlist">${hits.slice(0, 12).map((v) => `<li class="row-between">
            <span>${UI.chassis(v.chassis)} <span class="small muted">${esc(YD.modelName(v))}・${esc(custName(v.customerId))}</span></span>
            <button type="button" class="btn btn-sm ${st.sel === (v.location || NONE) ? 'btn-primary' : ''}" data-loc="${esc(v.location || NONE)}">${esc(v.location || '未定')}</button></li>`).join('')}</ul>
           ${hits.length > 12 ? `<p class="small muted">ほか ${hits.length - 12}台。番号をもう少し長く入れると絞れます。</p>` : ''}`
        : `<p class="small red vh-gap">${YS.norm(st.find).length < 3 ? '3文字以上入れてください。' : '置いている車の中に見つかりません。入荷予定や搬出済みの車は「車両をさがす」で探してください。'}</p>`) : '';

      return `
        ${UI.head({ title: '置き場所の配置', sub: `置いている車 ${YU.num(stock.length)}台（区画に置ける台数 ${YU.num(capAll)}台）。区画を押すと、その区画の車が出ます。` })}
        <div class="vh-yard">
          <div class="stack">
            ${UI.card({
              body: `<div class="vh-findbox">
                ${UI.field('車体番号から場所を探す', `<div class="vh-searchbox vh-searchbox-sm">${UI.icon('search', 18)}<input id="yd-find" class="vh-search" type="search" value="${esc(st.find)}" placeholder="下5桁などを入れる（例: 28768）" autocomplete="off"></div>`)}
                <div class="vh-legend" aria-label="色の見方">
                  <span><i class="vh-lv0"></i>空</span><span><i class="vh-lv2"></i>半分まで</span><span><i class="vh-lv3"></i>8割まで</span><span><i class="vh-lv4"></i>残りわずか</span><span><i class="vh-lv5"></i>満車</span><span><i class="vh-lv-over"></i>超えている</span>
                </div></div>${findList}`,
            })}
            <div class="vh-areas">${areas}</div>
            <section class="vh-area">
              <div class="vh-area-head"><h3>作業する場所</h3><span class="small muted">整備・板金・検査・撮影の最中の車</span></div>
              <div class="vh-cells vh-cells-spots">${spots.map((l) => cell(l, hitLocs, true)).join('')}
                ${none ? cell({ code: NONE, count: none, capacity: none }, hitLocs, true, '置き場所 未定') : ''}</div>
            </section>
          </div>
          <div class="vh-yard-side">${panel(hits)}</div>
        </div>`;
    },
    mount(root) {
      root.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => {
        st.sel = st.sel === b.dataset.loc && b.classList.contains('vh-cell') ? '' : b.dataset.loc;
        st.picks.clear();
        st.scroll = true;
        App.render();
      }));
      const find = root.querySelector('#yd-find');
      if (find) YV.live(find, (val) => { if (val === st.find) return; st.find = val; st.auto = true; App.render(); });
      root.querySelectorAll('[data-yd-pick]').forEach((c) => c.addEventListener('change', () => {
        if (c.checked) st.picks.add(c.dataset.ydPick); else st.picks.delete(c.dataset.ydPick);
        App.render();
      }));
      const hitNow = [...root.querySelectorAll('.vh-cell.hit')];
      const hitKey = hitNow.map((c) => c.dataset.loc).join('|');
      if (hitKey && hitKey !== lastHit && window.TZ) hitNow.slice(0, 6).forEach((c) => TZ.pop(c));
      lastHit = hitKey;
      // 本文が狭くて一覧が区画の下に回っているときは、区画を押したら一覧まで動かす
      if (st.scroll) {
        st.scroll = false;
        const side = root.querySelector('.vh-yard-side');
        const left = root.querySelector('.vh-yard > .stack');
        if (side && left && side.offsetTop > left.offsetTop + 8) side.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    },
    actions: {
      'yd-close'() { st.sel = ''; st.picks.clear(); App.render(); },
      'yd-all'() {
        const list = YD.state.vehicles.filter((v) => v.status === 'in' && (st.sel === NONE ? !v.location : v.location === st.sel));
        if (st.picks.size === list.length) st.picks.clear(); else list.forEach((v) => st.picks.add(v.id));
        App.render();
      },
      async 'yd-move'() {
        const list = [...st.picks].map(YD.vehicle).filter(Boolean);
        if (await YV.moveVehicles(list)) st.picks.clear();
        App.render();
      },
      'yd-csv'() {
        const list = YD.state.vehicles.filter((v) => v.status === 'in' && (st.sel === NONE ? !v.location : v.location === st.sel));
        YV.exportCsv(`区画_${st.sel === NONE ? '未定' : st.sel}`, list);
      },
    },
  });
})();
