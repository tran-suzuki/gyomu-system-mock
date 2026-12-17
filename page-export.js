// 本社へ渡すデータ: 期間と中身を選んで CSV に書き出す。本社はまだ Excel なので、
// 1行目に列名、日付は 2026/11/26、金額は数字だけにして、そのまま貼り付けられる形にする。
(() => {
  const { esc, num } = YU;
  const KINDS = [
    ['works', '完了した作業の明細'],
    ['invoices', '請求書の一覧'],
    ['yard', '搬入・搬出の一覧'],
  ];
  // 本社の表に貼り付けやすい列の順と、日付の選び方
  const HINTS = {
    works: '列は本社の表に貼り付けやすいよう「完了日・得意先・車（管理番号・車体番号・メーカー・車種）・作業・金額・請求番号」の順です。作業の完了日で期間を選びます。',
    invoices: '列は本社の表に貼り付けやすいよう「請求番号・発行日・得意先・金額・入金・支払期限」の順です。請求書の発行日で期間を選びます。',
    yard: '列は本社の表に貼り付けやすいよう「日付・搬入か搬出か・得意先・車」の順です。搬入日・搬出日で期間を選びます（出張作業の車は含みません）。',
  };
  const ui = { kind: 'works', mode: 'month', month: YU.TODAY.slice(0, 7), from: YU.monthStart(YU.TODAY), to: YU.TODAY, cust: '' };
  const slash = YMoney.slash;
  const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

  function range() {
    if (ui.mode === 'month') return { from: `${ui.month}-01`, to: YU.monthEnd(`${ui.month}-01`) };
    const a = validDate(ui.from) ? ui.from : YU.monthStart(YU.TODAY);
    const b = validDate(ui.to) ? ui.to : YU.TODAY;
    return a <= b ? { from: a, to: b } : { from: b, to: a };
  }
  const inRange = (d, r) => !!d && d >= r.from && d <= r.to;
  const custName = (id) => (YD.customer(id) || {}).name || '';

  // 選べる月: いちばん古いデータの月から今月まで
  function monthOptions() {
    const s = YD.state;
    const dates = [...s.works.map((w) => w.doneDate), ...s.invoices.map((i) => i.issueDate), ...s.vehicles.map((v) => v.inDate)].filter(Boolean);
    const first = dates.reduce((m, d) => (d < m ? d : m), YU.TODAY).slice(0, 7);
    const list = [];
    for (let ym = YU.TODAY.slice(0, 7); ym >= first; ym = YU.addDays(`${ym}-01`, -1).slice(0, 7)) list.push(ym);
    return list;
  }

  // 列は本社の表に貼るときの並び（左から日付・得意先・車・中身・金額）
  const BUILDERS = {
    works(r) {
      const head = ['完了日', '得意先', '管理番号', '車体番号', 'メーカー', '車種', '作業', '数量', '単価', '金額', '請求番号'];
      const numeric = [7, 8, 9];
      const rows = YD.state.works
        .filter((w) => w.status === 'done' && inRange(w.doneDate, r))
        .map((w) => ({ w, v: YD.vehicle(w.vehicleId) || {} }))
        .filter(({ v }) => !ui.cust || v.customerId === ui.cust)
        .sort((a, b) => a.w.doneDate.localeCompare(b.w.doneDate) || custName(a.v.customerId).localeCompare(custName(b.v.customerId), 'ja') || String(a.v.chassis).localeCompare(String(b.v.chassis)) || a.w.id.localeCompare(b.w.id))
        .map(({ w, v }) => {
          const inv = w.invoiceId ? YD.invoice(w.invoiceId) : null;
          return [slash(w.doneDate), custName(v.customerId), v.mgmtNo || '', v.chassis || '', v.modelId ? YD.maker(v) : '', v.modelId ? YD.modelName(v) : '', w.name, w.qty, w.unitPrice, w.amount, inv ? inv.no : ''];
        });
      return { head, rows, numeric, file: '作業明細', sumCol: 9 };
    },
    invoices(r) {
      const head = ['請求番号', '発行日', '得意先', '請求のしかた', '対象期間（から）', '対象期間（まで）', '小計', '消費税', '合計', '入金済', '残り', '支払期限', '状態'];
      const numeric = [6, 7, 8, 9, 10];
      const rows = YD.state.invoices
        .filter((inv) => inRange(inv.issueDate, r) && (!ui.cust || inv.customerId === ui.cust))
        .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.no.localeCompare(b.no))
        .map((inv) => {
          const st = YD.invoiceStatus(inv);
          return [inv.no, slash(inv.issueDate), custName(inv.customerId), YMoney.typeLabel(inv.type), slash(inv.periodFrom), slash(inv.periodTo), inv.subtotal, inv.tax, inv.total, st.paid, st.balance, slash(inv.dueDate), YMoney.statusLabel(inv)];
        });
      return { head, rows, numeric, file: '請求書一覧', sumCol: 8 };
    },
    yard(r) {
      const head = ['日付', '区分', '得意先', '管理番号', '車体番号', 'メーカー', '車種', '搬入日', '搬出日', '置き場所'];
      const events = [];
      YD.state.vehicles.forEach((v) => {
        if (v.kind === 'onsite' || v.status === 'onsite' || v.status === 'planned') return;
        if (ui.cust && v.customerId !== ui.cust) return;
        if (inRange(v.inDate, r)) events.push({ date: v.inDate, type: '搬入', v });
        if (v.status === 'out' && inRange(v.outDate, r)) events.push({ date: v.outDate, type: '搬出', v });
      });
      const rows = events
        .sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === '搬入' ? -1 : 1) || custName(a.v.customerId).localeCompare(custName(b.v.customerId), 'ja') || a.v.chassis.localeCompare(b.v.chassis))
        .map(({ date, type, v }) => [slash(date), type, custName(v.customerId), v.mgmtNo || '', v.chassis, YD.maker(v), YD.modelName(v), slash(v.inDate), v.status === 'out' ? slash(v.outDate) : '', v.status === 'in' ? (v.location || '') : '']);
      return { head, rows, numeric: [], file: '搬入搬出' };
    },
  };

  function build() {
    const r = range();
    return { ...BUILDERS[ui.kind](r), r };
  }
  const periodName = (r) => (ui.mode === 'month' ? r.from.slice(0, 7) : `${r.from.replace(/-/g, '')}-${r.to.replace(/-/g, '')}`);

  App.page('export', {
    title: '本社へ渡すデータ',
    render() {
      const months = monthOptions();
      if (!months.includes(ui.month)) ui.month = months[0];
      const data = build();
      const preview = data.rows.slice(0, 20);
      const custs = YD.state.customers;
      const sum = data.sumCol !== undefined ? data.rows.reduce((s, row) => s + Number(row[data.sumCol] || 0), 0) : null;
      const periodText = `${YU.fmtDateLong(data.r.from)}〜${YU.fmtDateLong(data.r.to)}`;

      return `
        ${UI.head({ title: '本社へ渡すデータ', sub: '期間と中身を選んで CSV で保存します。Excel でそのまま開けて、本社の表に貼り付けられます。' })}
        ${UI.card({
          title: '書き出す中身と期間',
          body: `
            ${UI.tabs(KINDS.map(([v, l]) => [v, l]), ui.kind, 'kind')}
            <div class="form-grid">
              ${UI.field('期間の選び方', UI.select({ name: 'exMode', value: ui.mode, options: [['month', '月で選ぶ'], ['range', '日付の範囲で選ぶ']] }))}
              ${ui.mode === 'month'
                ? UI.field('月', UI.select({ name: 'exMonth', value: ui.month, options: months.map((m) => [m, YU.fmtMonth(m)]) }))
                : `${UI.field('から', UI.input({ name: 'exFrom', type: 'date', value: ui.from }))}${UI.field('まで', UI.input({ name: 'exTo', type: 'date', value: ui.to }))}`}
              ${UI.field('得意先', UI.select({ name: 'exCustomer', value: ui.cust, blank: 'すべての得意先', options: custs.map((c) => [c.id, c.name]) }))}
            </div>
            <p class="note note-blue mn-gap">${HINTS[ui.kind]}1行目に列名を入れ、日付は 2026/11/26 の形、金額は円やカンマを付けない数字だけにしています。</p>`,
        })}
        <section class="card flush mn-gap16">
          <div class="card-head">
            <div>
              <h2>${esc(KINDS.find(([v]) => v === ui.kind)[1])}（<span data-key="ex-rows" data-tz-pop>${YU.num(data.rows.length)}</span>行）</h2>
              <p class="card-sub">${periodText}${ui.cust ? `・${esc(custName(ui.cust))}` : ''}${sum !== null ? `・金額の合計 <span class="mn-num" data-key="ex-sum" data-tz-pop>${YU.yen(sum)}</span>${ui.kind === 'works' ? '（税抜）' : '（税込）'}` : ''}。下の表は先頭の${Math.min(20, data.rows.length)}行です。</p>
            </div>
            <div class="card-actions">${UI.btn('CSV で保存（Excel で開けます）', { act: 'csv', kind: 'primary', icon: 'export', attrs: { disabled: !data.rows.length } })}</div>
          </div>
          <div class="card-body">
            ${preview.length ? `<div class="tbl-wrap"><table class="tbl mn-ex-tbl">
              <thead><tr>${data.head.map((h, i) => `<th class="${data.numeric.includes(i) ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead>
              <tbody>${preview.map((row) => `<tr>${row.map((v, i) => (data.numeric.includes(i) ? `<td class="num">${num(v)}</td>` : `<td class="nowrap">${esc(v)}</td>`)).join('')}</tr>`).join('')}</tbody>
            </table></div>
            ${data.rows.length > preview.length ? `<div class="tbl-foot"><span>残り ${YU.num(data.rows.length - preview.length)}行は CSV に入ります</span></div>` : ''}`
              : UI.empty('この期間に書き出すデータはありません。期間か得意先を変えてみてください。')}
          </div>
        </section>`;
    },
    mount(root) {
      const page = root.querySelector('.page');
      page.addEventListener('click', (ev) => {
        const tab = ev.target.closest('[data-tab-kind]');
        if (tab) { ui.kind = tab.dataset.tabKind; App.render(); }
      });
      page.addEventListener('change', (ev) => {
        const t = ev.target;
        const map = { exMode: 'mode', exMonth: 'month', exFrom: 'from', exTo: 'to', exCustomer: 'cust' };
        if (!map[t.name]) return;
        ui[map[t.name]] = t.value;
        App.render();
      });
    },
    actions: {
      csv: () => {
        const data = build();
        if (!data.rows.length) { UI.toast('書き出すデータがありません', 'warn'); return; }
        const cust = ui.cust ? `_${custName(ui.cust)}` : '';
        const name = `${data.file}_${periodName(data.r)}${cust}.csv`.replace(/[\\/:*?"<>|]/g, '');
        const res = YX.csv(name, [data.head, ...data.rows]);
        UI.toast(`${res.name} を保存しました（${YU.num(data.rows.length)}行）`);
        // 保存した一覧の見出しが、一度だけ薄い緑に光る
        const head = document.querySelector('#main .page > .card.flush > .card-head');
        if (head && window.TZ) TZ.flash(head);
      },
    },
  });
})();
