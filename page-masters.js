// 料金表・マスタ: 料金表・得意先・車種・置き場所の区画・担当者・自社情報を直す画面。
// タブは URL（#/masters/<タブ>）で切り替える。ここには料金表・得意先・車種、残りは page-masters-more.js にある。
//
//   YMS.tab({ id, label, order, sub, render(), mount(page), actions })   タブを足す
//   YMS.dialog({ title, body, wide, mount, save(f, el) })                save が誤りの配列を返すとダイアログは閉じない
window.YMS = (() => {
  const tabs = [];
  const actions = {};
  // 保存した行を、描き直したあとの画面で一度だけ光らせる。行に data-mark="種類:ID" を付け、保存の前に mark を呼ぶ
  let marked = '';
  function mark(key) {
    marked = key;
    window.setTimeout(() => { if (marked === key) marked = ''; }, 1500);
  }
  function flashMarked(page) {
    if (!marked) return;
    const key = marked;
    marked = '';
    const el = page.querySelector(`[data-mark="${CSS.escape(key)}"]`);
    if (el && window.TZ) TZ.flash(el);
  }
  function tab(def) {
    tabs.push(def);
    tabs.sort((a, b) => a.order - b.order);
    Object.assign(actions, def.actions || {});
  }
  function dialog({ title, body, wide = false, mount, save, ok = '保存する' }) {
    UI.modal({
      title, wide, mount,
      body: `<div data-err></div>${body}`,
      actions: [
        { label: 'やめる' },
        {
          label: ok, kind: 'primary', onClick: (close, el) => {
            const errs = save(UI.form(el), el) || [];
            YW.showErr(el, errs);
            if (errs.length) TZ.shake(el.querySelector('[data-err] .note'));
            return errs.length ? false : undefined;
          },
        },
      ],
    });
  }
  const radios = (name, value, options) => `<div class="ms-radios" role="radiogroup">${options.map(([v, l]) => `<label class="check ms-radio"><input type="radio" name="${YU.esc(name)}" value="${YU.esc(v)}" ${String(v) === String(value) ? 'checked' : ''}><span>${YU.esc(l)}</span></label>`).join('')}</div>`;
  const checkbox = (name, checked, label) => `<label class="check"><input type="checkbox" name="${YU.esc(name)}" ${checked ? 'checked' : ''}><span>${YU.esc(label)}</span></label>`;
  const datalist = (id, list) => `<datalist id="${id}">${[...new Set(list)].map((x) => `<option value="${YU.esc(x)}"></option>`).join('')}</datalist>`;
  const editBtn = (act, id) => `<button type="button" class="btn btn-sm btn-ghost" data-act="${act}" data-id="${YU.esc(id)}">直す</button>`;
  const intOf = (s) => (String(s).trim() === '' ? NaN : Number(s));
  const okInt = (n, min = 0) => Number.isInteger(n) && n >= min;
  return { tabs, actions, tab, mark, flashMarked, dialog, radios, checkbox, datalist, editBtn, intOf, okInt };
})();

// タブを押して移ったとき、下線は前のタブの位置から今のタブへ滑る（タブの切り替えは別の画面扱いなので、描き直しの仕組みに頼れない）。
// 見出しとタブの帯は動かさず、中身の箱だけが浮かび上がる
let inkFrom = null;
function slideInk(page) {
  const from = inkFrom;
  inkFrom = null;
  if (!from || !window.TZ || TZ.reduced()) return;
  const ink = page.querySelector('.tab-ink');
  if (!ink) return;
  ['.page-head', '.tabs'].forEach((sel) => { const el = page.querySelector(sel); if (el) el.style.animation = 'none'; });
  const now = ink.getBoundingClientRect();
  const dx = from.left - now.left;
  const sx = now.width ? from.width / now.width : 1;
  if (Math.abs(dx) < 1 && Math.abs(sx - 1) < 0.01) return;
  const curve = getComputedStyle(document.documentElement).getPropertyValue('--tz-ease-move').trim() || 'ease';
  ink.animate([
    { transform: `translateX(${dx}px) scaleX(${sx})`, transformOrigin: 'left center' },
    { transform: 'none', transformOrigin: 'left center' },
  ], { duration: TZ.ms('--tz-t-move', 280), easing: curve });
}

App.page('masters', {
  title: '料金表・マスタ',
  render(params) {
    const cur = YMS.tabs.find((t) => t.id === params.id) || YMS.tabs[0];
    return `${UI.head({ title: '料金表・マスタ', sub: cur.sub })}
      ${UI.tabs(YMS.tabs.map((t) => [t.id, t.label]), cur.id, 'ms')}
      ${cur.render()}`;
  },
  mount(root, params) {
    const page = root.querySelector('.page');
    slideInk(page);
    page.querySelectorAll('[data-tab-ms]').forEach((b) => b.addEventListener('click', () => {
      // 画面を移る前に、今の下線の位置を覚えておく（移ったあと、その位置から滑らせる）
      const ink = page.querySelector('.tab-ink');
      inkFrom = ink ? ink.getBoundingClientRect() : null;
      window.setTimeout(() => { inkFrom = null; }, 800);
      App.go(`#/masters/${b.dataset.tabMs}`);
    }));
    const cur = YMS.tabs.find((t) => t.id === params.id) || YMS.tabs[0];
    if (cur.mount) cur.mount(page);
    YMS.flashMarked(page);
  },
  actions: YMS.actions,
});

// ---- 料金表 ----
(() => {
  const { esc, yen, fmtDate, TODAY } = YU;
  // 改定日を過ぎていれば、改定後の金額が今の金額
  const applied = (it) => Boolean(it.next && it.next.from <= TODAY);
  const nowPrices = (it) => (applied(it) ? it.next.prices : it.prices) || {};
  let saved = ''; // 保存した作業。描き直したあとで、その行を光らせる

  function row(it) {
    const p = nowPrices(it);
    const table = it.mode === 'table';
    let next = '<span class="muted">なし</span>';
    if (table && it.next && !applied(it)) next = `${UI.badge(`${fmtDate(it.next.from)}から`, 'orange')} <span class="nowrap">乗用車 ${yen(it.next.prices.car)}／トラック ${yen(it.next.prices.truck)}</span>`;
    else if (table && applied(it)) next = `<span class="muted">${fmtDate(it.next.from)}に改定済み</span>`;
    return `<tr class="${it.active === false ? 'ms-off' : ''}" data-code="${esc(it.code)}">
      <td class="strong ms-name">${esc(it.name)}${it.active === false ? ` ${UI.badge('使っていない', 'gray')}` : ''}${it.cat === '検査' && it.code !== 'REI' ? `<div class="small muted">再検査は${YD.recheckDays(it.name)}日以内</div>` : ''}</td>
      <td class="nowrap">${esc(it.cat)}</td>
      <td>${table ? '<span class="ms-mode">料金表の金額で自動</span>' : '<span class="ms-mode is-manual">毎回手で入れる</span>'}</td>
      <td class="num">${table ? `<span data-key="pr-car-${esc(it.code)}" data-tz-pop>${yen(p.car)}</span>` : '<span class="muted">毎回入れる</span>'}</td>
      <td class="num">${table ? `<span data-key="pr-truck-${esc(it.code)}" data-tz-pop>${yen(p.truck)}</span>` : '<span class="muted">毎回入れる</span>'}</td>
      <td class="nowrap">${esc(it.unit)}</td>
      <td>${next}</td>
      <td>${YMS.editBtn('itemEdit', it.code)}</td>
    </tr>`;
  }

  function itemDialog(code) {
    const it = code ? YD.item(code) : null;
    const cur = it ? nowPrices(it) : {};
    const next = it && it.next && !applied(it) ? it.next : null;
    const mode = it ? it.mode : 'table';
    const tomorrow = YU.addDays(TODAY, 1);
    const n = (name, value) => UI.input({ name, type: 'number', value: value ?? '', attrs: { min: 0, step: 1, inputmode: 'numeric' } });
    YMS.dialog({
      title: it ? `料金表を直す（${it.name}）` : '料金表に作業を足す',
      wide: true,
      body: `
        <div class="form-grid pd-grid-top">
          ${UI.field('作業名', UI.input({ name: 'name', value: it ? it.name : '', placeholder: '例: ワックスがけ' }))}
          ${UI.field('分類', `${UI.input({ name: 'cat', value: it ? it.cat : '', attrs: { list: 'ms-cats' } })}${YPD.chips('cat', ['検査', '整備', '板金', '撮影', '陸送', 'その他'])}`)}
          ${UI.field('単位', `${UI.input({ name: 'unit', value: it ? it.unit : '台', attrs: { list: 'ms-units' } })}${YPD.chips('unit', ['台', '本', '個', '式', '回'])}`)}
        </div>
        ${YMS.datalist('ms-cats', YD.state.items.map((x) => x.cat))}${YMS.datalist('ms-units', ['台', '本', '個', '式', '回', ...YD.state.items.map((x) => x.unit)])}
        <div class="ms-block">
          <div class="field-label">金額の入れ方</div>
          ${YPD.mode(mode)}
        </div>
        <div data-table-only class="ms-block">
          <div class="form-grid pd-grid-3 pd-rise">
            ${UI.field('乗用車（普通・軽）の金額（円・税抜）', `${n('car', cur.car)}${YPD.diff('car')}`)}
            ${UI.field('トラックの金額（円・税抜）', `${n('truck', cur.truck)}${YPD.diff('truck')}`)}
          </div>
          <div class="pd-rise">
            <h3 class="ms-h3">料金の改定予定</h3>
            <p class="small muted">値上げ・値下げが決まったら、日付と新しい金額を入れておきます。その日からの作業には新しい金額が自動で入ります。空のままなら改定はありません。</p>
          </div>
          <div class="form-grid pd-grid-3 pd-rise">
            ${UI.field('改定日', UI.input({ name: 'nextFrom', type: 'date', value: next ? next.from : '', attrs: { min: tomorrow } }))}
            ${UI.field('新しい金額・乗用車（円）', n('nextCar', next ? next.prices.car : ''))}
            ${UI.field('新しい金額・トラック（円）', n('nextTruck', next ? next.prices.truck : ''))}
          </div>
          <div class="pd-daterow pd-rise"><span class="small muted">よく使う改定日</span>${YPD.dateChips('nextFrom')}</div>
          ${YPD.timeline()}
        </div>
        <div class="ms-block" data-recheck hidden>
          <div class="form-grid pd-grid-3">${UI.field('再検査の期限（不合格の日から何日以内）', `${n('recheckDays', it && it.recheckDays ? it.recheckDays : 30)}${YPD.chips('recheckDays', ['14', '28', '30'])}`, '2週間は14、4週間は28です。期限の7日前から、ホームと検査の画面で知らせます。')}</div>
        </div>
        <div class="ms-block">${YPD.switchbox('active', it ? it.active !== false : true, '作業を指示するときの一覧に出す')}</div>`,
      mount(el) {
        YPD.wire(el, { cur: it && it.mode === 'table' ? cur : {} });
        // 再検査の期限は、分類が「検査」の作業だけに出す（再検査そのものは、最初の検査の期限に従う）
        const showDays = () => { el.querySelector('[data-recheck]').hidden = code === 'REI' || el.querySelector('[name="cat"]').value.trim() !== '検査'; };
        el.addEventListener('input', showDays);
        showDays();
      },
      save(f) {
        const errs = [];
        const name = f.name.trim();
        if (!name) errs.push('作業名を入れてください。');
        if (name && YD.state.items.some((x) => x.name === name && x.code !== code)) errs.push(`「${name}」はもう料金表にあります。`);
        if (!f.cat.trim()) errs.push('分類を入れてください。');
        if (!f.unit.trim()) errs.push('単位を入れてください。');
        const table = f.mode === 'table';
        const car = YMS.intOf(f.car);
        const truck = YMS.intOf(f.truck);
        if (table && (!YMS.okInt(car) || !YMS.okInt(truck))) errs.push('乗用車とトラックの金額を、0以上の整数で入れてください。');
        const nc = YMS.intOf(f.nextCar);
        const nt = YMS.intOf(f.nextTruck);
        const hasNext = table && (f.nextFrom || f.nextCar !== '' || f.nextTruck !== '');
        if (hasNext) {
          if (!f.nextFrom) errs.push('改定日を入れてください（改定しないときは、改定の欄を3つとも空にします）。');
          else if (f.nextFrom <= TODAY) errs.push('改定日は明日以降の日付を入れてください。今日からの金額を変えるときは、上の金額を直します。');
          if (!YMS.okInt(nc) || !YMS.okInt(nt)) errs.push('新しい金額を、乗用車・トラックとも0以上の整数で入れてください。');
        }
        const isIns = f.cat.trim() === '検査' && code !== 'REI';
        const days = YMS.intOf(f.recheckDays);
        if (isIns && !YMS.okInt(days, 1)) errs.push('再検査の期限の日数を、1以上の整数で入れてください。');
        if (errs.length) return errs;
        let newCode = code;
        if (!newCode) {
          let i = 1;
          while (YD.item(`X${String(i).padStart(2, '0')}`)) i += 1;
          newCode = `X${String(i).padStart(2, '0')}`;
        }
        saved = newCode;
        YD.saveItem({
          ...(it || {}), code: newCode, name, cat: f.cat.trim(), unit: f.unit.trim(), mode: table ? 'table' : 'manual',
          prices: table ? { car, truck } : null,
          next: hasNext ? { from: f.nextFrom, prices: { car: nc, truck: nt } } : null,
          active: f.active,
          ...(isIns ? { recheckDays: days } : {}),
        });
        UI.toast(hasNext ? `「${name}」を保存しました。${fmtDate(f.nextFrom)}から新しい金額になります` : `「${name}」を保存しました`);
        return [];
      },
    });
  }

  YMS.tab({
    id: 'prices', label: '料金表', order: 1,
    sub: '作業の値段を決めておくと、作業を指示したときに金額が自動で入ります。値段が変わるときは、改定日と新しい金額を前もって登録できます。',
    render() {
      const items = YD.state.items;
      const pending = items.filter((it) => it.mode === 'table' && it.next && !applied(it));
      return UI.card({
        title: `料金表（${items.length}件）`,
        sub: '車種の区分は「乗用車（普通・軽）」と「トラック」の2つです。金額はすべて税抜です。',
        actions: UI.btn('作業を足す', { act: 'itemAdd', kind: 'primary', icon: 'plus' }),
        cls: 'flush',
        body: `${pending.length ? `<div class="ms-pad"><div class="note note-blue">改定予定があります: ${pending.map((it) => `${esc(it.name)}（${fmtDate(it.next.from)}から）`).join('、')}</div></div>` : ''}
          <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>作業名</th><th>分類</th><th>金額の入れ方</th><th class="num">乗用車</th><th class="num">トラック</th><th>単位</th><th>料金の改定予定</th><th></th></tr></thead>
          <tbody>${items.map(row).join('')}</tbody></table></div>`,
      });
    },
    mount(page) {
      if (!saved) return;
      const row = page.querySelector(`tr[data-code="${CSS.escape(saved)}"]`);
      saved = '';
      if (row) TZ.flash(row);
    },
    actions: {
      itemEdit(el) { itemDialog(el.dataset.id); },
      itemAdd() { itemDialog(''); },
    },
  });
})();

// ---- 得意先 ----
(() => {
  const { esc, yen } = YU;
  // 請求のしかたを切り替えたときに、まだ請求していない作業と発行済みの請求書がどうなるかを知らせる
  function billingChangeNote(c, picked) {
    const works = YD.unbilled(c.id);
    const amount = works.reduce((s, w) => s + w.amount, 0);
    const issued = YD.invoicesOf(c.id).length;
    const where = picked === 'each'
      ? '都度の請求書として、すぐに「請求書をつくる」に出ます'
      : '作業が終わった月ごとにまとめて、月末締めの請求書に載ります';
    const left = works.length
      ? `まだ請求していない作業 ${works.length}件（${yen(amount)}・税抜）は、保存すると${where}。`
      : `いまは、まだ請求していない作業はありません。これから終わる作業は、${picked === 'each' ? '終わるたびに都度の請求書をつくれます' : '月末締めの請求書にまとめて載ります'}。`;
    const kept = issued ? `発行済みの請求書 ${issued}枚は、支払期限も含めてそのままです。` : '';
    return `<p class="note note-blue ms-billing-note">${left}${kept}</p>`;
  }
  function customerDialog(id) {
    const c = id ? YD.customer(id) : null;
    YMS.dialog({
      title: c ? `得意先を直す（${c.name}）` : '得意先を足す',
      body: `
        ${UI.field('得意先の名前', UI.input({ name: 'name', value: c ? c.name : '' }))}
        <div class="ms-block">
          <div class="field-label">請求のしかた</div>
          ${YMS.radios('billing', c ? c.billing : 'each', [['each', '都度（作業が終わるたびに請求）'], ['monthly', '月末締め翌月末払い']])}
          <div data-billing-note></div>
        </div>
        <div class="ms-block" data-basis ${c && c.billing === 'monthly' ? '' : 'hidden'}>
          <div class="field-label">どの日付の月で請求するか</div>
          ${YMS.radios('billBasis', (c && c.billBasis) || 'done', [['done', '作業の完了日'], ['ship', '船積日（船に積んだ月にまとめて請求）']])}
        </div>
        <div class="ms-block ms-checks">
          ${YMS.checkbox('mgmtNo', c ? c.mgmtNo : false, '請求書に得意先の管理番号を載せる')}
          ${YMS.checkbox('bulk', c ? c.bulk : false, '入荷予定のファイル（Excel・CSV）がメールで届く')}
        </div>
        ${UI.field('メモ', `<textarea class="inp" name="note" rows="3" placeholder="例: 入金を確かめてから書類を渡す">${esc(c ? c.note || '' : '')}</textarea>`)}`,
      mount(el) {
        el.querySelectorAll('input[name="billing"]').forEach((r) => r.addEventListener('change', () => { el.querySelector('[data-basis]').hidden = el.querySelector('input[name="billing"]:checked').value !== 'monthly'; }));
        if (!c) return;
        const box = el.querySelector('[data-billing-note]');
        const show = () => {
          const picked = el.querySelector('input[name="billing"]:checked').value;
          box.innerHTML = picked === c.billing ? '' : billingChangeNote(c, picked);
        };
        el.querySelectorAll('input[name="billing"]').forEach((r) => r.addEventListener('change', show));
      },
      save(f) {
        const name = f.name.trim();
        const errs = [];
        if (!name) errs.push('得意先の名前を入れてください。');
        if (name && YD.state.customers.some((x) => x.name === name && x.id !== id)) errs.push(`「${name}」はもう登録されています。`);
        if (errs.length) return errs;
        if (id) YMS.mark(`cust:${id}`);
        YD.saveCustomer({ ...(c || {}), name, billing: f.billing, billBasis: f.billing === 'monthly' ? f.billBasis : 'done', mgmtNo: f.mgmtNo, bulk: f.bulk, note: f.note.trim() });
        UI.toast(`得意先「${name}」を保存しました`);
        return [];
      },
    });
  }

  YMS.tab({
    id: 'customers', label: '得意先', order: 2,
    sub: '請求のしかたや、請求書に管理番号を載せるかどうかを得意先ごとに決めます。',
    render() {
      const list = YD.state.customers;
      const rows = list.map((c) => {
        const bal = YD.balanceOf(c.id);
        const overdue = YD.overdueOf(c.id).length;
        const inYard = YD.state.vehicles.filter((v) => v.customerId === c.id && v.status === 'in').length;
        return `<tr data-key="ms-cust-${esc(c.id)}" data-mark="cust:${esc(c.id)}">
          <td class="strong ms-name">${esc(c.name)}</td>
          <td>${c.billing === 'monthly' ? UI.badge('月末締め翌月末払い', 'blue') : UI.badge('都度', 'orange')}${c.billing === 'monthly' && c.billBasis === 'ship' ? '<div class="small muted">船積日の月で請求</div>' : ''}</td>
          <td>${c.mgmtNo ? UI.badge('載せる', 'teal') : '<span class="muted">—</span>'}</td>
          <td>${c.bulk ? UI.badge('届く', 'teal') : '<span class="muted">—</span>'}</td>
          <td class="ms-memo">${esc(c.note || '')}</td>
          <td class="num">${inYard}台</td>
          <td class="num ${overdue ? 'red strong' : ''}">${yen(bal)}${overdue ? `<div class="small">期限切れ ${overdue}件</div>` : ''}</td>
          <td>${YMS.editBtn('custEdit', c.id)}</td>
        </tr>`;
      }).join('');
      return UI.card({
        title: `得意先（${list.length}社）`,
        sub: '未入金の残りは、発行した請求書のうち入金されていない金額の合計です（税込）。',
        actions: UI.btn('得意先を足す', { act: 'custAdd', kind: 'primary', icon: 'plus' }),
        cls: 'flush',
        body: `<div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>得意先</th><th>請求のしかた</th><th>請求書に管理番号</th><th>入荷予定のファイル</th><th>メモ</th><th class="num">置いている車</th><th class="num">未入金の残り</th><th></th></tr></thead>
          <tbody>${rows}</tbody></table></div>`,
      });
    },
    actions: {
      custEdit(el) { customerDialog(el.dataset.id); },
      custAdd() { customerDialog(''); },
    },
  });
})();

// ---- 車種 ----
(() => {
  const { esc } = YU;
  let findQ = '';
  // 車体番号の頭がいちばん長く一致する車種
  function modelOfChassis(chassis) {
    const n = YS.norm(chassis);
    if (!n) return null;
    return YD.state.models.filter((m) => m.prefix && n.startsWith(YS.norm(m.prefix)))
      .sort((a, b) => YS.norm(b.prefix).length - YS.norm(a.prefix).length)[0] || null;
  }
  function finderText(q) {
    if (YS.norm(q).length < 2) return '<span class="muted">車体番号を入れると、どの車種になるかが出ます</span>';
    const m = modelOfChassis(q);
    return m
      ? `${UI.icon('check', 16)} <b>${esc(m.maker)} ${esc(m.name)}</b>（${esc(YD.clsLabel(m.cls))}・頭「${esc(m.prefix)}」）`
      : `<span class="red">合う車種がありません。下の「車種を足す」で登録してください。</span>`;
  }

  function modelDialog(id) {
    const m = id ? YD.model(id) : null;
    YMS.dialog({
      title: m ? `車種を直す（${m.name}）` : '車種を足す',
      body: `
        <div class="form-grid">
          ${UI.field('車種名', UI.input({ name: 'name', value: m ? m.name : '', placeholder: '例: シエンタ' }))}
          ${UI.field('メーカー', UI.input({ name: 'maker', value: m ? m.maker : '', attrs: { list: 'ms-makers' } }))}
          ${UI.field('車体番号の頭', UI.input({ name: 'prefix', value: m ? m.prefix : '', placeholder: '例: NSP170' }), '車体番号のハイフンより前の部分')}
        </div>
        ${YMS.datalist('ms-makers', YD.state.models.map((x) => x.maker))}
        <div class="ms-block"><div class="field-label">区分（料金表の金額が変わります）</div>
          ${YMS.radios('cls', m ? m.cls : 'car', [['car', '乗用車（普通・軽）'], ['truck', 'トラック']])}</div>`,
      save(f) {
        const name = f.name.trim();
        const prefix = f.prefix.trim().toUpperCase();
        const errs = [];
        if (!name) errs.push('車種名を入れてください。');
        if (!prefix) errs.push('車体番号の頭を入れてください。');
        const same = prefix && YD.state.models.find((x) => x.id !== id && YS.norm(x.prefix) === YS.norm(prefix));
        if (same) errs.push(`車体番号の頭「${prefix}」は「${same.name}」で使っています。`);
        if (errs.length) return errs;
        if (id) YMS.mark(`model:${id}`);
        YD.saveModel({ ...(m || {}), name, maker: f.maker.trim(), cls: f.cls, prefix });
        UI.toast(`車種「${name}」を保存しました`);
        return [];
      },
    });
  }

  YMS.tab({
    id: 'models', label: '車種', order: 3,
    sub: '車体番号の頭（例: NHP10）を登録しておくと、車体番号を入れたときに車種が自動で決まります。新しい車種が出てきたら、ここで足してください。',
    render() {
      const counts = new Map();
      YD.state.vehicles.forEach((v) => { if (v.status === 'in') counts.set(v.modelId, (counts.get(v.modelId) || 0) + 1); });
      const rows = YD.state.models.map((m) => `<tr data-key="ms-model-${esc(m.id)}" data-mark="model:${esc(m.id)}">
        <td class="strong nowrap">${esc(m.name)}</td><td class="nowrap">${esc(m.maker)}</td>
        <td>${m.cls === 'truck' ? UI.badge('トラック', 'purple') : UI.badge('乗用車', 'blue')}</td>
        <td><span class="chassis">${esc(m.prefix)}</span></td>
        <td class="num">${counts.get(m.id) || 0}台</td>
        <td>${YMS.editBtn('modelEdit', m.id)}</td>
      </tr>`).join('');
      return `
        ${UI.card({
          title: '車体番号から車種を調べる',
          body: `<div class="ms-finder"><input id="ms-find" class="inp" placeholder="例: NHP10-7712345" autocomplete="off" value="${esc(findQ)}"><div class="ms-finder-out" data-finder>${finderText(findQ)}</div></div>`,
        })}
        ${UI.card({
          title: `車種（${YD.state.models.length}件）`,
          actions: UI.btn('車種を足す', { act: 'modelAdd', kind: 'primary', icon: 'plus' }),
          cls: 'flush',
          body: `<div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>車種名</th><th>メーカー</th><th>区分</th><th>車体番号の頭</th><th class="num">置いている車</th><th></th></tr></thead>
            <tbody>${rows}</tbody></table></div>`,
        })}`;
    },
    mount(page) {
      const inp = page.querySelector('#ms-find');
      if (inp) inp.addEventListener('input', () => { findQ = inp.value; page.querySelector('[data-finder]').innerHTML = finderText(findQ); });
    },
    actions: {
      modelEdit(el) { modelDialog(el.dataset.id); },
      modelAdd() { modelDialog(''); },
    },
  });
})();
