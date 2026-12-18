// 入金の消し込み: 通帳に入った入金を請求書に記録する。
// 請求書ごとに記録するほか、同じ得意先の何枚かの請求書に1回で振り込まれたときは「まとめて入金」で
// 古い請求書から順に割り当てる。期限を過ぎた得意先には、書類を渡す前に入金を確かめるよう注意を出す。
(() => {
  const { esc, yen, fmtDate } = YU;
  const ui = { overdueOnly: false, cust: '', picked: new Set() };

  // 最初の1件にチェックを付けたときだけ、まとめて入金の帯を浮かび上がらせる（同じ画面の描き直しでは入場をやり直さない）
  const riseBulk = (had) => {
    if (had || !ui.picked.size || !window.TZ) return;
    TZ.enter(document.getElementById('main'), '.mn-bulk', { max: 0 });
  };

  const openInvoices = () => YD.state.invoices
    .map((inv) => ({ inv, st: YD.invoiceStatus(inv) }))
    .filter((x) => x.st.status !== 'paid')
    .sort((a, b) => a.inv.dueDate.localeCompare(b.inv.dueDate) || a.inv.issueDate.localeCompare(b.inv.issueDate) || a.inv.no.localeCompare(b.inv.no));
  const oldestFirst = (a, b) => a.issueDate.localeCompare(b.issueDate) || a.no.localeCompare(b.no);

  function daysLabel(due) {
    const d = YU.diffDays(YU.TODAY, due);
    if (d < 0) return `<span class="days late">${-d}日過ぎ</span>`;
    if (d === 0) return '<span class="days soon">今日まで</span>';
    return `<span class="${d <= 3 ? 'days soon' : 'muted'}">あと${d}日</span>`;
  }

  // 古い請求書から順に割り当てる。足りない分は最後の請求書が一部入金になる。
  function allocate(invs, amount) {
    let left = amount;
    const rows = invs.map((inv) => {
      const bal = YD.invoiceStatus(inv).balance;
      const a = Math.max(0, Math.min(bal, left));
      left -= a;
      return { inv, bal, a, after: a === 0 ? 'そのまま' : a === bal ? '入金済' : '一部入金' };
    });
    return { rows, extra: left };
  }

  function bulkDialog(invs) {
    const list = invs.slice().sort(oldestFirst);
    const c = YD.customer(list[0].customerId) || { name: '' };
    const totalBal = list.reduce((s, i) => s + YD.invoiceStatus(i).balance, 0);
    const draw = (el) => {
      const amount = Number(el.querySelector('[name="bulkAmount"]').value);
      const ok = Number.isInteger(amount) && amount > 0;
      const { rows, extra } = allocate(list, ok ? amount : 0);
      el.querySelector('[data-bulk-rows]').innerHTML = rows.map((r) => `
        <tr class="${r.a ? 'sel' : ''}">
          <td class="nowrap">No.${esc(r.inv.no)}</td><td class="nowrap">${fmtDate(r.inv.issueDate)}</td>
          <td class="num">${yen(r.bal)}</td><td class="num strong">${r.a ? yen(r.a) : '—'}</td>
          <td>${r.after === '入金済' ? UI.badge('入金済', 'green') : r.after === '一部入金' ? UI.badge(`一部入金（残り ${yen(r.bal - r.a)}）`, 'amber') : '<span class="muted">今回は入金なし</span>'}</td>
        </tr>`).join('');
      const err = el.querySelector('.mn-err');
      const msg = !ok ? '金額を1円以上の整数で入れてください。'
        : extra > 0 ? `選んだ請求書の残りの合計（${yen(totalBal)}）より ${yen(extra)} 多い金額です。ほかの請求書の分も入っていないか確かめ、その請求書にもチェックを付けてください。` : '';
      err.textContent = msg;
      err.hidden = !msg;
      el.querySelector('[data-mact="1"]').disabled = !!msg;
    };
    UI.modal({
      title: 'まとめて入金を記録する',
      wide: true,
      body: `
        <dl class="kv mn-kv">
          <dt>得意先</dt><dd>${esc(c.name)}</dd>
          <dt>選んだ請求書</dt><dd>${list.length}件・残りの合計 ${yen(totalBal)}</dd>
        </dl>
        <div class="form-grid mn-pay-form">
          ${UI.field('入金日', UI.input({ name: 'bulkDate', type: 'date', value: YU.TODAY }))}
          ${UI.field('通帳に入った合計額（円）', UI.input({ name: 'bulkAmount', type: 'number', value: totalBal, attrs: { min: 1, step: 1, inputmode: 'numeric' } }))}
          <div class="wide">${UI.field('メモ', UI.input({ name: 'bulkMemo', placeholder: '通帳の記載（振込名義）など' }), '各請求書のメモに「まとめて入金」と合計額も残します')}</div>
        </div>
        <h3 class="mn-h3">割り当て（古い請求書から順に）</h3>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>請求番号</th><th>発行日</th><th class="num">残り</th><th class="num">今回の入金</th><th>入金後</th></tr></thead>
          <tbody data-bulk-rows></tbody>
        </table></div>
        <p class="note note-red mn-err mn-gap" hidden></p>`,
      actions: [
        { label: 'やめる' },
        {
          label: '入金を記録する',
          kind: 'primary',
          onClick: (close, el) => {
            const f = UI.form(el);
            const amount = Number(f.bulkAmount);
            const err = el.querySelector('.mn-err');
            if (!/^\d{4}-\d{2}-\d{2}$/.test(f.bulkDate || '')) { err.textContent = '入金日を入れてください。'; err.hidden = false; if (window.TZ) TZ.shake(err); return false; }
            const { rows, extra } = allocate(list, amount);
            if (!Number.isInteger(amount) || amount <= 0 || extra > 0) { draw(el); if (window.TZ) TZ.shake(err); return false; }
            const memo = `${(f.bulkMemo || '').trim()}${f.bulkMemo && f.bulkMemo.trim() ? ' ' : ''}（まとめて入金 ${yen(amount)}）`;
            const done = rows.filter((r) => r.a > 0);
            done.forEach((r) => YD.addPayment(r.inv.id, { date: f.bulkDate, amount: r.a, memo }));
            ui.picked.clear();
            UI.toast(`${c.name} の入金 ${yen(amount)} を${done.length}件の請求書に記録しました`);
            return undefined;
          },
        },
      ],
      mount: (el) => {
        el.addEventListener('input', (ev) => { if (ev.target.name === 'bulkAmount') draw(el); });
        draw(el);
      },
    });
  }

  App.page('payments', {
    title: '入金の消し込み',
    render() {
      const open = openInvoices();
      const openIds = new Set(open.map((x) => x.inv.id));
      ui.picked.forEach((id) => { if (!openIds.has(id)) ui.picked.delete(id); });
      if (ui.cust && !open.some((x) => x.inv.customerId === ui.cust)) ui.cust = '';
      const shown = open.filter((x) => (!ui.overdueOnly || x.st.overdue) && (!ui.cust || x.inv.customerId === ui.cust));
      const overdue = open.filter((x) => x.st.overdue);
      const month = YU.TODAY.slice(0, 7);
      const allPays = YD.state.invoices.flatMap((inv) => inv.payments.map((p, i) => ({ inv, p, i })));
      const monthPays = allPays.filter((x) => x.p.date.startsWith(month));
      const picked = open.filter((x) => ui.picked.has(x.inv.id));
      const pickedCust = new Set(picked.map((x) => x.inv.customerId));
      const custList = [...new Set(open.map((x) => x.inv.customerId))].map((id) => YD.customer(id)).filter(Boolean);

      // 得意先ごとの未入金
      const byCust = custList.map((c) => {
        const mine = open.filter((x) => x.inv.customerId === c.id);
        const od = mine.filter((x) => x.st.overdue);
        return { c, count: mine.length, balance: YD.balanceOf(c.id), odCount: od.length, odAmount: od.reduce((s, x) => s + x.st.balance, 0), oldest: mine[0].inv.dueDate };
      }).sort((a, b) => b.odAmount - a.odAmount || a.oldest.localeCompare(b.oldest));
      const odCust = byCust.filter((x) => x.odCount);

      // 絞り込み中の行には data-key を付けない（絞り込むたびに行が滑らないように）
      const keyed = !ui.cust && !ui.overdueOnly;
      const rows = shown.map(({ inv, st }) => {
        const c = YD.customer(inv.customerId) || { name: '' };
        return `<tr data-go="#/invoice/${inv.id}" ${keyed ? `data-key="pay-${inv.id}"` : ''} class="${st.overdue ? 'danger' : ui.picked.has(inv.id) ? 'sel' : ''}">
          <td><label class="check"><input type="checkbox" id="pp-${inv.id}" data-pick="${inv.id}" ${ui.picked.has(inv.id) ? 'checked' : ''}><span class="sr-only">No.${esc(inv.no)} を選ぶ</span></label></td>
          <td class="nowrap">${fmtDate(inv.dueDate)}<span class="small mn-block">${daysLabel(inv.dueDate)}</span></td>
          <td class="mn-pay-cust">${esc(c.name)}<span class="small muted mn-block">${esc(YMoney.typeLabel(inv.type))}</span></td>
          <td class="nowrap"><a href="#/invoice/${inv.id}">${esc(inv.no)}</a><span class="small muted mn-block">発行 ${fmtDate(inv.issueDate)}</span></td>
          <td class="num">${yen(inv.total)}</td>
          <td class="num strong"><span ${keyed ? `data-key="pay-left-${inv.id}" data-tz-pop` : ''}>${yen(st.balance)}</span>${st.paid ? `<span class="small muted mn-block">入金済 ${yen(st.paid)}</span>` : ''}</td>
          <td>${UI.invoiceBadge(inv)}</td>
          <td><button type="button" class="btn btn-ghost btn-sm" data-act="pay" data-id="${inv.id}">入金を記録</button></td>
        </tr>`;
      }).join('');

      const bulkBar = picked.length ? `
        <div class="mn-bulk">
          <span>チェックした請求書 <b>${picked.length}</b>件・残りの合計 <b>${yen(picked.reduce((s, x) => s + x.st.balance, 0))}</b></span>
          ${pickedCust.size > 1 ? '<span class="small red">まとめて入金は、同じ得意先の請求書だけを選んでください。</span>' : ''}
          <span class="spacer"></span>
          ${UI.btn('選択を外す', { act: 'clear', kind: 'quiet' })}
          ${UI.btn('まとめて入金', { act: 'bulk', kind: 'primary', icon: 'yen', attrs: { disabled: pickedCust.size !== 1 } })}
        </div>` : '<p class="small muted mn-bulk-hint">同じ得意先の請求書にチェックを付けると、通帳に1回で入った金額を「まとめて入金」で古い請求書から順に割り当てられます。</p>';

      // 札の数字は data-key を付けた span に入れる。描き直しで値が変わると、前の値から今の値へ回って弾む
      const tileNum = (key, n) => `<span data-key="${key}" data-tz-pop>${YU.num(n)}</span>`;
      const recent = allPays.slice().sort((a, b) => b.p.date.localeCompare(a.p.date) || b.inv.no.localeCompare(a.inv.no) || b.i - a.i).slice(0, 12);

      return `
        ${UI.head({ title: '入金の消し込み', sub: '通帳で入金を確かめたら、ここで請求書に記録します。支払期限の早い順に並んでいます。' })}
        ${odCust.length ? `<div class="note note-red row mn-notes">${UI.icon('alert', 16)}<span>支払期限を過ぎた請求書がある得意先: ${odCust.map((x) => `<b>${esc(x.c.name)}</b>（${x.odCount}件・${yen(x.odAmount)}）`).join('、')}。入金を確かめてから書類（検査証明書・輸出抹消）を渡してください。</span></div>` : ''}
        <div class="tiles">
          ${UI.tile({ label: '入金待ち', value: tileNum('pay-t-open', open.reduce((s, x) => s + x.st.balance, 0)), unit: '円', tone: 'blue', icon: 'yen', sub: `請求書 ${open.length}件` })}
          ${UI.tile({ label: '支払期限を過ぎたもの', value: tileNum('pay-t-late', overdue.reduce((s, x) => s + x.st.balance, 0)), unit: '円', tone: overdue.length ? 'red' : 'green', icon: overdue.length ? 'alert' : 'check', sub: `${overdue.length}件・${odCust.length}社` })}
          ${UI.tile({ label: `${Number(month.slice(5))}月に入った入金`, value: tileNum('pay-t-month', monthPays.reduce((s, x) => s + x.p.amount, 0)), unit: '円', tone: 'green', icon: 'check', sub: `${monthPays.length}件` })}
        </div>
        <section class="card flush">
            <div class="card-head">
              <div><h2>入金待ちの請求書</h2><p class="card-sub">${shown.length}件・残りの合計 ${yen(shown.reduce((s, x) => s + x.st.balance, 0))}</p></div>
              <div class="card-actions mn-pay-filters">
                ${UI.select({ name: 'payCustomer', value: ui.cust, blank: 'すべての得意先', options: custList.map((c) => [c.id, c.name]), attrs: { 'aria-label': '得意先で絞り込む' } })}
                <label class="check small nowrap"><input type="checkbox" id="pay-overdue" data-overdue ${ui.overdueOnly ? 'checked' : ''}><span>期限を過ぎたものだけ</span></label>
              </div>
            </div>
            <div class="card-body">
              ${bulkBar}
              ${shown.length ? `<div class="tbl-wrap"><table class="tbl mn-pay-tbl">
                <thead><tr><th></th><th>支払期限</th><th>得意先</th><th>請求番号</th><th class="num">金額（税込）</th><th class="num">残り</th><th>状態</th><th></th></tr></thead>
                <tbody>${rows}</tbody></table></div>` : UI.empty(ui.overdueOnly ? '支払期限を過ぎた請求書はありません' : '入金待ちの請求書はありません')}
            </div>
          </section>
        <div class="grid g2 mn-gap16">
            ${UI.card({
              title: '得意先ごとの未入金',
              sub: '押すと、その得意先の入金待ちの請求書にチェックが付きます',
              cls: 'flush',
              body: byCust.length ? `<ul class="list-plain mn-custs">${byCust.map((x) => `
                <li class="${x.odCount ? 'mn-od' : ''} ${ui.cust === x.c.id ? 'on' : ''}">
                  ${ui.cust === x.c.id ? '<span class="mn-cink" data-key="pc-ink" aria-hidden="true"></span>' : ''}
                  <button type="button" class="mn-cust-btn" data-act="pickCust" data-id="${x.c.id}" aria-pressed="${ui.cust === x.c.id}">
                    <span class="row-between"><span class="strong">${esc(x.c.name)}</span><span class="strong">${yen(x.balance)}</span></span>
                    <span class="row-between small"><span>${YMoney.typeMark(x.c.billing)}　請求書 ${x.count}件</span>${x.odCount ? `<span class="red strong">期限切れ ${x.odCount}件・${yen(x.odAmount)}</span>` : `<span class="muted">いちばん早い期限 ${fmtDate(x.oldest)}</span>`}</span>
                  </button>
                </li>`).join('')}</ul>` : UI.empty('未入金の得意先はありません'),
            })}
            ${UI.card({
              title: '最近記録した入金',
              sub: '打ち間違えた入金は「取り消す」で消せます',
              cls: 'flush',
              body: recent.length ? `<div class="tbl-wrap"><table class="tbl">
                <thead><tr><th>入金日</th><th>得意先</th><th class="num">金額</th><th></th></tr></thead>
                <tbody>${recent.map(({ inv, p, i }) => `<tr data-go="#/invoice/${inv.id}" data-mark="${YMoney.markKey(inv.id, i)}"><td class="nowrap">${fmtDate(p.date)}</td><td>${esc((YD.customer(inv.customerId) || {}).name)}<span class="small muted mn-block">No.${esc(inv.no)}${p.memo ? `・${esc(p.memo)}` : ''}</span></td><td class="num">${yen(p.amount)}</td><td class="mn-unpay"><button type="button" class="btn btn-quiet btn-sm" data-act="unpay" data-id="${inv.id}" data-idx="${i}" aria-label="${fmtDate(p.date)} の入金 ${yen(p.amount)} を取り消す">取り消す</button></td></tr>`).join('')}</tbody>
              </table></div>` : UI.empty('まだ入金の記録はありません'),
            })}
        </div>`;
    },
    mount(root) {
      const page = root.querySelector('.page');
      YMoney.flashMarked(root);
      page.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t.name === 'payCustomer') { ui.cust = t.value; App.render(); return; }
        if (t.dataset.overdue !== undefined) { ui.overdueOnly = t.checked; App.render(); return; }
        if (t.dataset.pick) {
          const had = ui.picked.size > 0;
          if (t.checked) ui.picked.add(t.dataset.pick); else ui.picked.delete(t.dataset.pick);
          App.render();
          riseBulk(had);
        }
      });
    },
    actions: {
      pay: (el) => { const inv = YD.invoice(el.dataset.id); if (inv) YMoney.paymentDialog(inv); },
      unpay: (el) => { const inv = YD.invoice(el.dataset.id); if (inv) YMoney.removePaymentDialog(inv, Number(el.dataset.idx)); },
      clear: () => { ui.picked.clear(); App.render(); },
      pickCust: (el) => {
        ui.cust = el.dataset.id;
        const had = ui.picked.size > 0;
        ui.picked = new Set(openInvoices().filter((x) => x.inv.customerId === ui.cust).map((x) => x.inv.id));
        App.render();
        riseBulk(had);
        const tbl = document.querySelector('.mn-pay-tbl');
        // 動きを減らす設定では、滑らせずにすぐ移る
        if (tbl) tbl.closest('.card').scrollIntoView({ behavior: window.TZ && TZ.reduced() ? 'auto' : 'smooth', block: 'start' });
      },
      bulk: () => {
        const invs = openInvoices().filter((x) => ui.picked.has(x.inv.id)).map((x) => x.inv);
        if (!invs.length) return;
        if (new Set(invs.map((i) => i.customerId)).size !== 1) { UI.toast('まとめて入金は、同じ得意先の請求書だけを選んでください', 'warn'); return; }
        bulkDialog(invs);
      },
    },
  });
})();
