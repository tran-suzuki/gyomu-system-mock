// 検査の申込書と検査票を Excel で出す。検査日を選ぶと、その日に受ける車が得意先ごとに分かれる。
//   申込書 … 得意先ごとに1枚（車の一覧・台数・検査料の合計）
//   検査票 … 車ごとに1枚。車体番号・得意先などは入った状態で、検査員が手で書く所は空欄のまま出す
//
//   YIF.open(date?)            ダイアログを開く
//   YIF.byCustomer(date)       [{ c, list: [{ w, v }] }]（その日に受ける・受けた検査）
//   YIF.sheets(groups, date, { apply, check })  YX.xlsx に渡すシート
window.YIF = (() => {
  const { esc, yen, fmtDate, fmtDateLong, TODAY } = YU;
  const dayOf = (w) => (w.status === 'done' ? w.doneDate : w.dueDate) || '';
  const inspections = () => YD.state.works.filter((w) => YD.isInspection(w.itemCode));

  function byCustomer(date) {
    const map = new Map();
    inspections().filter((w) => dayOf(w) === date).forEach((w) => {
      const v = YD.vehicle(w.vehicleId);
      const c = v && YD.customer(v.customerId);
      if (!c) return;
      if (!map.has(c.id)) map.set(c.id, { c, list: [] });
      map.get(c.id).list.push({ w, v });
    });
    const out = [...map.values()];
    out.forEach((g) => g.list.sort((a, b) => a.v.chassis.localeCompare(b.v.chassis)));
    return out.sort((a, b) => b.list.length - a.list.length || a.c.id.localeCompare(b.c.id));
  }

  const h = (v) => ({ v, s: 'head' });
  const cell = (v) => ({ v, s: 'cell' });
  const mid = (v) => ({ v, s: 'center' });
  const n = (v) => ({ v, s: 'num' });

  function applySheet({ c, list }, date) {
    const co = YD.state.company;
    const rows = [
      { h: 34, cells: [{ v: '検査申込書', s: 'title' }] },
      { cells: [] },
      { h: 22, cells: [h('検査日'), null, cell(`${fmtDateLong(date)}（${YU.weekday(date)}）`), cell(''), h('台数'), n(list.length), cell('台')] },
      { h: 22, cells: [h('得意先'), null, cell(c.name), cell(''), h('申込日'), mid(TODAY.replace(/-/g, '/')), cell('')] },
      { h: 22, cells: [h('申込者'), null, cell(`${co.name} ${co.office}`), cell(''), h('電話'), mid(co.tel), cell('')] },
      { cells: [] },
      { h: 22, cells: ['No.', '車体番号', 'メーカー・車種', '管理番号', '検査の種類', '検査料（税抜）', '備考'].map(h) },
      ...list.map(({ w, v }, i) => ({ h: 22, cells: [mid(i + 1), cell(v.chassis), cell(`${YD.maker(v)} ${YD.modelName(v)}`), cell(v.mgmtNo || ''), mid(w.name), n(w.amount), cell('')] })),
      { h: 24, cells: [h('合計'), h(''), h(''), h(''), h(`${list.length}台`), n(list.reduce((s, x) => s + x.w.amount, 0)), cell('')] },
    ];
    const last = rows.length;
    return {
      name: `申込書 ${c.name}`, cols: [6, 24, 26, 14, 14, 16, 18],
      merges: ['A1:G1', 'A3:B3', 'C3:D3', 'A4:B4', 'C4:D4', 'F4:G4', 'A5:B5', 'C5:D5', 'F5:G5', `A${last}:D${last}`], rows: fixHead(rows),
    };
  }
  // 見出しの欄は A・B の2列を結合している（B は枠だけ）
  const fixHead = (rows) => rows.map((r, i) => (i >= 2 && i <= 4 ? { ...r, cells: r.cells.map((c, k) => (k === 1 ? h('') : c)) } : r));

  // 検査員が手で書く欄。様式が変わったら、ここの並びを直す
  const CHECKS = ['外装（へこみ・キズ・サビ）', '灯火（ヘッドライト・ブレーキランプ）', 'ガラス・ワイパー', 'タイヤ・足まわり', '下回り（オイル漏れ・サビ）', 'エンジン・排気', '車内・シートベルト'];
  function checkSheet({ w, v }, c, date) {
    const pair = (a, av, b, bv) => ({ h: 24, cells: [h(a), cell(av), h(b), cell(bv)] });
    const prev = YD.recheck(v.id);
    return {
      name: `検査票 ${v.chassis}`, cols: [22, 30, 18, 28],
      merges: ['A1:D1', 'B9:C9', ...CHECKS.map((_, i) => `B${10 + i}:C${10 + i}`), `B${12 + CHECKS.length}:D${12 + CHECKS.length}`],
      rows: [
        { h: 34, cells: [{ v: '検査票', s: 'title' }] },
        { cells: [] },
        pair('検査日', `${fmtDateLong(date)}（${YU.weekday(date)}）`, '検査の種類', w.name),
        pair('車体番号', v.chassis, '得意先', c.name),
        pair('メーカー・車種', `${YD.maker(v)} ${YD.modelName(v)}`, '管理番号', v.mgmtNo || ''),
        pair('区分', YD.clsLabel(YD.cls(v)), '置き場所', v.location || (v.onsitePlace ? `出張 ${v.onsitePlace}` : '')),
        pair('前回の不合格', prev ? `${fmtDate(prev.failDate)} ${prev.reason}` : '', '再検査の期限', prev ? fmtDateLong(prev.deadline) : ''),
        { cells: [] },
        { h: 24, cells: [h('見る所'), h('気づいたこと'), h(''), h('良い・悪い')] },
        ...CHECKS.map((x) => ({ h: 30, cells: [cell(x), cell(''), cell(''), cell('')] })),
        { cells: [] },
        { h: 34, cells: [h('結果（合格・不合格）'), cell(''), h('検査員'), cell('')] },
        { h: 60, cells: [h('備考'), cell(''), cell(''), cell('')] },
      ],
    };
  }
  const sheets = (groups, date, { apply = true, check = true } = {}) => [
    ...(apply ? groups.map((g) => applySheet(g, date)) : []),
    ...(check ? groups.flatMap((g) => g.list.map((x) => checkSheet(x, g.c, date))) : []),
  ];

  function open(first) {
    // 指示してある検査のうち、今日から先で検査のある日を押しやすく並べる
    const days = [...new Set(inspections().filter((w) => w.status === 'todo' && w.dueDate >= TODAY).map((w) => w.dueDate))].sort().slice(0, 4);
    let date = first || days.find((d) => d > TODAY) || days[0] || TODAY;
    const off = new Set();
    const paint = (el) => {
      const groups = byCustomer(date);
      const picked = groups.filter((g) => !off.has(g.c.id));
      const cars = picked.reduce((s, g) => s + g.list.length, 0);
      const f = UI.form(el);
      el.querySelectorAll('[data-if-day]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ifDay === date)));
      el.querySelector('[data-if-body]').innerHTML = groups.length ? `
        <div class="tbl-wrap in-gap"><table class="tbl"><thead><tr><th></th><th>得意先</th><th class="num">台数</th><th>車体番号（下5桁）</th><th class="num">検査料（税抜）</th></tr></thead>
        <tbody>${groups.map((g) => `<tr class="${off.has(g.c.id) ? '' : 'sel'}">
          <td><label class="check"><input type="checkbox" data-if-c="${esc(g.c.id)}" ${off.has(g.c.id) ? '' : 'checked'}><span class="sr-only">${esc(g.c.name)}を出す</span></label></td>
          <td class="strong">${esc(g.c.name)}</td><td class="num strong">${g.list.length}台</td>
          <td class="small">${g.list.map((x) => esc(x.v.chassis.slice(-5))).join('、')}</td>
          <td class="num">${yen(g.list.reduce((s, x) => s + x.w.amount, 0))}</td></tr>`).join('')}</tbody></table></div>
        <p class="note in-gap">${f.apply ? `申込書 ${picked.length}枚（得意先ごと）` : ''}${f.apply && f.check ? '・' : ''}${f.check ? `検査票 ${cars}枚（車ごと。検査員が書く所は空欄）` : ''}${f.apply || f.check ? ' を、1つの Excel ファイルに分けて入れます。' : '申込書か検査票を選んでください。'}</p>`
        : UI.empty(`${fmtDate(date)} に受ける検査はありません。「検査を指示する」で予定日を入れると、ここに出ます。`);
      const go = el.querySelector('.modal-foot .btn-primary');
      go.disabled = !cars || !(f.apply || f.check);
    };
    UI.modal({
      title: '申込書・検査票を出す',
      wide: true,
      body: `<div class="form-grid">
          ${UI.field('検査日', UI.input({ name: 'ifDate', type: 'date', value: date }))}
          <div class="field"><span class="field-label">出すもの</span><div class="row">
            <label class="check"><input type="checkbox" name="apply" checked><span>申込書</span></label>
            <label class="check"><input type="checkbox" name="check" checked><span>検査票</span></label></div></div>
        </div>
        ${days.length ? `<div class="pd-chips in-days">${days.map((d) => `<button type="button" class="pd-chip" data-if-day="${d}" aria-pressed="false">${d === TODAY ? '今日' : fmtDate(d)}<small>${byCustomer(d).reduce((s, g) => s + g.list.length, 0)}台</small></button>`).join('')}</div>` : ''}
        <div data-if-body></div>`,
      actions: [{ label: 'やめる' }, {
        label: 'Excel で保存', kind: 'primary', onClick: (close, el) => {
          const f = UI.form(el);
          const groups = byCustomer(date).filter((g) => !off.has(g.c.id));
          const list = sheets(groups, date, f);
          if (!list.length) return false;
          const kind = f.apply && f.check ? '検査申込書・検査票' : f.apply ? '検査申込書' : '検査票';
          YX.xlsx(`${kind}_${date.replace(/-/g, '')}.xlsx`, list);
          UI.toast(`${fmtDate(date)} の${kind}を Excel で保存しました（${list.length}枚）`);
          return true;
        },
      }],
      mount(el) {
        const setDate = (d) => { if (!d) return; date = d; off.clear(); el.querySelector('[name="ifDate"]').value = d; paint(el); };
        el.addEventListener('change', (ev) => {
          const t = ev.target;
          if (t.name === 'ifDate') { setDate(t.value); return; }
          if (t.dataset.ifC) { if (t.checked) off.delete(t.dataset.ifC); else off.add(t.dataset.ifC); }
          paint(el);
        });
        el.querySelectorAll('[data-if-day]').forEach((b) => b.addEventListener('click', () => { setDate(b.dataset.ifDay); if (window.TZ) TZ.pop(b); }));
        paint(el);
      },
    });
  }
  return { open, byCustomer, sheets };
})();
