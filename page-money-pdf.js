// お金の画面（請求書をつくる・請求書の一覧・入金の消し込み）で共通に使う道具。
// 明細の並べ方、紙の請求書（画面と印刷用の HTML）、PDF、入金を記録するダイアログをここにまとめる。
//
//   YMoney.taxOf(小計)                消費税 10%（請求書ごとに1円未満切り捨て。db.js の issueInvoice と同じ）
//   YMoney.dueDateOf(type, 請求日)     支払期限（月末締め = 翌月末 / 都度 = 7日後。issueInvoice と同じ）
//   YMoney.typeBadge(type)            「都度」「月末締め」の札
//   YMoney.typeLabel(type)            '都度払い' | '月末締め'
//   YMoney.typeMark(type)             一覧の行で使う、色の付かない小さな文字の '都度' | '月末締め'（札にしない）
//   YMoney.monthLabel(ym)             '11月分（11/1〜11/30）'
//   YMoney.periodText(inv)            '2026年11月1日〜2026年11月30日'（月末締めのときだけ。ほかは ''）
//   YMoney.groups(works)              明細を車ごとにまとめる → [{ vehicle, chassis, mgmtNo, model, rows: [...] }]
//   YMoney.worksOf(inv)               請求書に載っている作業
//   YMoney.paper(inv)                 紙の請求書の HTML
//   YMoney.doc(inv)                   YX.pdf に渡す帳票
//   YMoney.savePdf(invs, ファイル名?)   1件でも複数でも、1つの PDF にして保存する（Promise）
//   YMoney.paymentDialog(inv)         入金を記録するダイアログ
//   YMoney.removePaymentDialog(inv, i) 記録した入金（inv.payments の i 件目）を確かめてから取り消す
//   YMoney.statusLabel(inv)           '入金済' | '期限切れ' | '一部入金' | '未入金'（札と同じ言葉）
//   YMoney.slash(ymd)                 '2026/11/26'（CSV 用。Excel が日付として読める形）
//   YMoney.mark(key) / flashMarked(root)  記録した行を、描き直したあとの画面で一度だけ光らせる（行に data-mark="key"）
//   YMoney.markKey(invId, i)          入金 i 件目の行の key（請求書の画面・入金の消し込みの両方で同じ）
window.YMoney = (() => {
  const { esc, yen, num, fmtDate, fmtDateLong } = YU;
  const TAX_RATE = 0.1;

  const taxOf = (subtotal) => Math.floor(subtotal * TAX_RATE);
  const dueDateOf = (type, issueDate) => (type === 'monthly'
    ? YU.monthEnd(YU.addDays(YU.monthEnd(issueDate), 1))
    : YU.addDays(issueDate, 7));
  // 請求する月を船積日で決めた請求書か
  const byShip = (inv) => inv.type === 'monthly' && inv.basis === 'ship';
  const shipText = (inv, g) => (byShip(inv) && g.vehicle.shipDate ? `船積 ${fmtDate(g.vehicle.shipDate)}` : '');
  const typeLabel = (type) => (type === 'monthly' ? '月末締め' : '都度払い');
  const typeBadge = (type) => (type === 'monthly' ? UI.badge('月末締め', 'blue') : UI.badge('都度', 'orange'));
  // 一覧の1行ごとに色付きの札を並べると、状態の札（入金済・期限切れ）が埋もれる。種別は文字だけにする
  const typeMark = (type) => `<span class="mn-type">${esc(typeLabel(type))}</span>`;
  const slash = (ymd) => (ymd ? String(ymd).replace(/-/g, '/') : '');

  function monthLabel(ym) {
    const start = `${ym}-01`;
    const end = YU.monthEnd(start);
    const m = Number(ym.slice(5, 7));
    const year = ym.slice(0, 4) === YU.TODAY.slice(0, 4) ? '' : `${ym.slice(0, 4)}年`;
    return `${year}${m}月分（${m}/1〜${m}/${Number(end.slice(8, 10))}）`;
  }
  function periodText(inv) {
    if (!inv.periodFrom || !inv.periodTo) return '';
    return `${fmtDateLong(inv.periodFrom)}〜${fmtDateLong(inv.periodTo)}`;
  }
  function statusLabel(inv) {
    const st = YD.invoiceStatus(inv);
    if (st.status === 'paid') return '入金済';
    if (st.overdue) return '期限切れ';
    return st.status === 'partial' ? '一部入金' : '未入金';
  }

  // 車ごとにまとめる。車は最初の完了日が早い順、車の中は完了日の順。
  function groups(works) {
    const map = new Map();
    works.forEach((w) => {
      const v = YD.vehicle(w.vehicleId) || { id: w.vehicleId, chassis: '', mgmtNo: '' };
      if (!map.has(v.id)) {
        map.set(v.id, { vehicle: v, chassis: v.chassis || '', mgmtNo: v.mgmtNo || '', model: v.modelId ? YD.modelName(v) : '', rows: [] });
      }
      const it = YD.item(w.itemCode);
      map.get(v.id).rows.push({ work: w, name: w.name, doneDate: w.doneDate, qty: w.qty, unit: it ? it.unit : '', unitPrice: w.unitPrice, amount: w.amount });
    });
    const list = [...map.values()];
    list.forEach((g) => g.rows.sort((a, b) => String(a.doneDate).localeCompare(String(b.doneDate)) || a.work.id.localeCompare(b.work.id)));
    return list.sort((a, b) => String(a.rows[0].doneDate).localeCompare(String(b.rows[0].doneDate)) || a.chassis.localeCompare(b.chassis));
  }
  const worksOf = (inv) => inv.workIds.map((id) => YD.work(id)).filter(Boolean);

  function companyLines() {
    const co = YD.state.company;
    return [co.name, co.office, `〒${co.zip} ${co.address}`, `TEL ${co.tel}`, `登録番号 ${co.regNo}`];
  }

  // ---- 紙の請求書（画面・印刷） ----
  function paper(inv) {
    const c = YD.customer(inv.customerId) || { name: '' };
    const co = YD.state.company;
    const showMgmt = !!c.mgmtNo;
    const gs = groups(worksOf(inv));
    const body = gs.map((g) => g.rows.map((r, i) => `
      <tr>
        ${i === 0 ? `<td rowspan="${g.rows.length}" class="inv-car">${UI.chassis(g.chassis)}<div class="inv-model">${esc(g.model)}${shipText(inv, g) ? `<br>${esc(shipText(inv, g))}` : ''}</div></td>
        ${showMgmt ? `<td rowspan="${g.rows.length}" class="nowrap">${esc(g.mgmtNo) || '<span class="muted">（なし）</span>'}</td>` : ''}` : ''}
        <td>${esc(r.name)}</td>
        <td class="nowrap">${fmtDate(r.doneDate)}</td>
        <td class="num">${num(r.qty)}${esc(r.unit)}</td>
        <td class="num">${num(r.unitPrice)}</td>
        <td class="num">${num(r.amount)}</td>
      </tr>`).join('')).join('');
    const period = periodText(inv);
    return `
      <article class="inv-paper" aria-label="請求書 No.${esc(inv.no)}">
        <header class="inv-top">
          <h2 class="inv-title">請求書</h2>
          <dl class="inv-meta">
            <dt>請求番号</dt><dd>${esc(inv.no)}</dd>
            <dt>発行日</dt><dd>${fmtDateLong(inv.issueDate)}</dd>
            <dt>支払期限</dt><dd>${fmtDateLong(inv.dueDate)}</dd>
          </dl>
        </header>
        <div class="inv-parties">
          <div class="inv-to">
            <div class="inv-to-name">${esc(c.name)} 御中</div>
            <p>下記のとおりご請求申し上げます。</p>
            ${period ? `<p class="inv-period">対象期間　${period}（${esc(typeLabel(inv.type))}${byShip(inv) ? '・船積日' : ''}）</p>` : ''}
            <div class="inv-amount"><span>ご請求金額（税込）</span><strong>${yen(inv.total)}</strong></div>
          </div>
          <div class="inv-from">
            <strong>${esc(co.name)}</strong>
            <div>${esc(co.office)}</div>
            <div>〒${esc(co.zip)} ${esc(co.address)}</div>
            <div>TEL ${esc(co.tel)}</div>
            <div class="inv-reg">登録番号 ${esc(co.regNo)}</div>
          </div>
        </div>
        <div class="tbl-wrap">
          <table class="inv-tbl">
            <thead><tr><th>車体番号</th>${showMgmt ? '<th>管理番号</th>' : ''}<th>作業</th><th>完了日</th><th class="num">数量</th><th class="num">単価（円）</th><th class="num">金額（円）</th></tr></thead>
            <tbody>${body || `<tr><td colspan="${showMgmt ? 7 : 6}" class="muted">明細がありません</td></tr>`}</tbody>
          </table>
        </div>
        <div class="inv-bottom">
          <div class="inv-bank">
            <div><b>お振込先</b>　${esc(co.bank)}</div>
            <div>支払期限（${fmtDateLong(inv.dueDate)}）までにお振込みください。</div>
            <div class="muted">明細はすべて消費税10%の対象です。</div>
          </div>
          <table class="inv-sum">
            <tr><th>小計（10%対象）</th><td>${yen(inv.subtotal)}</td></tr>
            <tr><th>消費税（10%）</th><td>${yen(inv.tax)}</td></tr>
            <tr class="inv-sum-total"><th>合計</th><td>${yen(inv.total)}</td></tr>
          </table>
        </div>
      </article>`;
  }

  // ---- 記録した行を光らせる・残りが0円になったら判子を押す ----
  // 状態（入金）は先に確定し、動きは見た目だけ。描き直しは入金の記録と同時に起きるので、記録の前に印を付ける
  let marked = '';
  const markKey = (invId, i) => `pay:${invId}:${i}`;
  function mark(key) {
    marked = key;
    window.setTimeout(() => { if (marked === key) marked = ''; }, 1500);
  }
  function flashMarked(root) {
    if (!marked || !window.TZ) return;
    const key = marked;
    marked = '';
    const el = root.querySelector(`[data-mark="${CSS.escape(key)}"]`);
    if (el) TZ.flash(el);
  }

  // 入金で残りが0円になった請求書に、判子を一度だけ押す（区切りの合図。毎回の入金には出さない）。
  // 押した行は描き直しで消えるので、押す前の位置に画面とは別の枠を置き、判子を見せてから薄く消す。印刷には出ない
  function paidAnchor(invId) {
    const el = document.querySelector(`#main .mn-pay-tbl tr[data-go="#/invoice/${CSS.escape(invId)}"], #main .inv-paper`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return null;
    const paper = el.classList.contains('inv-paper');
    const top = paper ? Math.min(Math.max(r.top + 12, 72), window.innerHeight - 160) : r.top;
    return { left: r.left, top, width: r.width, height: paper ? 140 : r.height };
  }
  function stampPaid(rect) {
    if (!rect || !window.TZ || TZ.reduced()) return;
    const host = document.createElement('div');
    host.className = 'mn-stamp-host';
    Object.assign(host.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    document.body.appendChild(host);
    TZ.stamp(host, '入金済');
    window.setTimeout(() => host.classList.add('is-leaving'), 1000);
    window.setTimeout(() => host.remove(), 1000 + TZ.ms('--tz-t-exit', 220) + 80);
  }

  // ---- PDF ----
  function doc(inv) {
    const c = YD.customer(inv.customerId) || { name: '' };
    const co = YD.state.company;
    const showMgmt = !!c.mgmtNo;
    const rows = [];
    groups(worksOf(inv)).forEach((g) => g.rows.forEach((r) => {
      const cells = [shipText(inv, g) ? `${g.chassis}\n${shipText(inv, g)}` : g.chassis];
      if (showMgmt) cells.push(g.mgmtNo);
      cells.push(r.name, fmtDate(r.doneDate), `${num(r.qty)}${r.unit}`, num(r.unitPrice), num(r.amount));
      rows.push(cells);
    }));
    const head = ['車体番号', ...(showMgmt ? ['管理番号'] : []), '作業', '完了日', '数量', '単価（円）', '金額（円）'];
    const align = ['left', ...(showMgmt ? ['left'] : []), 'left', 'left', 'right', 'right', 'right'];
    const widths = showMgmt ? [2.4, 1.6, 3.2, 1.5, 1.0, 1.8, 1.9] : [2.6, 3.6, 1.6, 1.0, 1.8, 1.9];
    const period = periodText(inv);
    const meta = [['請求番号', inv.no], ['発行日', fmtDateLong(inv.issueDate)], ['支払期限', fmtDateLong(inv.dueDate)]];
    if (period) meta.push(['対象期間', `${period}（${typeLabel(inv.type)}${byShip(inv) ? '・船積日' : ''}）`]);
    meta.push(['ご請求金額', `${yen(inv.total)}（税込）`]);
    return {
      title: '請求書',
      subtitle: inv.type === 'monthly' && inv.periodFrom ? `${YU.fmtMonth(inv.periodFrom.slice(0, 7))}分` : '',
      footer: `${co.name}　請求番号 ${inv.no}`,
      blocks: [
        { type: 'parties', left: [`${c.name} 御中`], right: companyLines() },
        { type: 'text', text: '下記のとおりご請求申し上げます。', size: 22 },
        { type: 'meta', rows: meta },
        { type: 'table', head, rows: rows.length ? rows : [head.map(() => '')], align, widths },
        { type: 'totals', rows: [['小計（10%対象）', yen(inv.subtotal)], ['消費税（10%）', yen(inv.tax)], ['合計', yen(inv.total)]] },
        { type: 'text', text: `お振込先：${co.bank}\n支払期限（${fmtDateLong(inv.dueDate)}）までにお振込みください。\n明細はすべて消費税10%の対象です。`, size: 21 },
      ],
    };
  }

  function fileName(inv) {
    const c = YD.customer(inv.customerId) || { name: '' };
    return `請求書_${inv.no}_${c.name}.pdf`.replace(/[\\/:*?"<>|]/g, '');
  }

  async function savePdf(invs, name) {
    const list = (Array.isArray(invs) ? invs : [invs]).filter(Boolean);
    if (!list.length) return null;
    const filename = name || (list.length === 1 ? fileName(list[0]) : `請求書_${list.length}件_${YU.TODAY}.pdf`);
    try {
      const res = await YX.pdf(filename, list.length === 1 ? doc(list[0]) : list.map(doc));
      UI.toast(`PDF を保存しました（${res.name}）`);
      return res;
    } catch (err) {
      console.error('請求書の PDF を作れませんでした', list.map((i) => i.id), err);
      UI.toast('PDF を作れませんでした。もう一度押してください。', 'red');
      return null;
    }
  }

  // ---- 入金を記録する ----
  function paymentDialog(inv) {
    const st = YD.invoiceStatus(inv);
    const c = YD.customer(inv.customerId) || { name: '' };
    UI.modal({
      title: '入金を記録する',
      body: `
        <dl class="kv mn-kv">
          <dt>得意先</dt><dd>${esc(c.name)}</dd>
          <dt>請求書</dt><dd>No.${esc(inv.no)}（発行 ${fmtDate(inv.issueDate)}・期限 ${fmtDate(inv.dueDate)}）</dd>
          <dt>請求金額</dt><dd>${yen(inv.total)}${st.paid ? `<span class="muted small">（入金済 ${yen(st.paid)}）</span>` : ''}</dd>
          <dt>残り</dt><dd class="strong">${yen(st.balance)}</dd>
        </dl>
        <div class="form-grid mn-pay-form">
          ${UI.field('入金日', UI.input({ name: 'payDate', type: 'date', value: YU.TODAY }))}
          ${UI.field('金額（円）', UI.input({ name: 'payAmount', type: 'number', value: st.balance, attrs: { min: 1, step: 1, inputmode: 'numeric' } }), '通帳に入った金額。残りより少なければ「一部入金」になります')}
          <div class="wide">${UI.field('メモ', UI.input({ name: 'payMemo', placeholder: '通帳の記載（振込名義）など' }))}</div>
        </div>
        <p class="note note-red mn-err" hidden></p>`,
      actions: [
        { label: 'やめる' },
        {
          label: '入金を記録する',
          kind: 'primary',
          onClick: (close, el) => {
            const f = UI.form(el);
            const amount = Number(f.payAmount);
            const err = el.querySelector('.mn-err');
            const fail = (msg) => { err.textContent = msg; err.hidden = false; if (window.TZ) TZ.shake(err); return false; };
            if (!/^\d{4}-\d{2}-\d{2}$/.test(f.payDate || '')) return fail('入金日を入れてください。');
            if (!Number.isInteger(amount) || amount <= 0) return fail('金額を1円以上の整数で入れてください。');
            if (amount > st.balance) return fail(`残り（${yen(st.balance)}）より多い金額です。何枚かの請求書の分がまとめて入金されたときは、「入金の消し込み」の「まとめて入金」を使ってください。`);
            const left = st.balance - amount;
            const anchor = left === 0 ? paidAnchor(inv.id) : null;
            mark(markKey(inv.id, inv.payments.length));
            YD.addPayment(inv.id, { date: f.payDate, amount, memo: (f.payMemo || '').trim() });
            stampPaid(anchor);
            UI.toast(left > 0 ? `${yen(amount)} の入金を記録しました（残り ${yen(left)}）` : `入金を記録しました。No.${inv.no} は入金済みです`);
            return undefined;
          },
        },
      ],
    });
  }

  async function removePaymentDialog(inv, index) {
    const p = inv && inv.payments[index];
    if (!p) return false;
    const c = YD.customer(inv.customerId) || { name: '' };
    const after = YD.invoiceStatus(inv).balance + p.amount;
    const yes = await UI.confirm({
      title: '入金の記録を取り消す',
      message: `${esc(c.name)} の No.${esc(inv.no)} に記録した入金 <b>${yen(p.amount)}</b>（${fmtDate(p.date)}）を取り消します。<br>取り消すと、この請求書の残りは ${yen(Math.min(after, inv.total))} に戻ります。${String(p.memo).includes('まとめて入金') ? '<br>「まとめて入金」で記録した入金です。ほかの請求書に割り当てた分は残るので、必要ならそちらも取り消してください。' : ''}`,
      ok: '取り消す',
      danger: true,
    });
    if (!yes) return false;
    const done = YD.removePayment(inv.id, index);
    UI.toast(done ? `No.${inv.no} の入金 ${yen(p.amount)} を取り消しました` : '取り消せませんでした。画面を開き直してください。', done ? 'ok' : 'red');
    return done;
  }

  return {
    TAX_RATE, taxOf, dueDateOf, typeLabel, typeBadge, typeMark, markKey, mark, flashMarked, monthLabel, periodText, statusLabel, slash,
    groups, worksOf, paper, doc, fileName, savePdf, paymentDialog, removePaymentDialog,
  };
})();
