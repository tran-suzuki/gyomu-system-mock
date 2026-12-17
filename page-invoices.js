// 請求書の一覧（#/invoices?m=発行月&c=得意先ID&s=状態）と、1枚の請求書（#/invoice/<id>）。
// 一覧で選んだ請求書はまとめて1つの PDF にできる。請求書の画面からは PDF・印刷・入金の記録・取り消しができる。
(() => {
  const { esc, yen, fmtDate, fmtDateLong } = YU;
  const ui = { picked: new Set(), limit: 100 };
  const STATUS = [
    ['', 'すべて'],
    ['open', '入金待ち（未入金・一部入金・期限切れ）'],
    ['未入金', '未入金'],
    ['一部入金', '一部入金'],
    ['期限切れ', '期限切れ'],
    ['入金済', '入金済'],
  ];

  function filtered(q) {
    return YD.state.invoices
      .filter((inv) => !q.m || inv.issueDate.startsWith(q.m))
      .filter((inv) => !q.c || inv.customerId === q.c)
      .filter((inv) => {
        if (!q.s) return true;
        const label = YMoney.statusLabel(inv);
        return q.s === 'open' ? label !== '入金済' : label === q.s;
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.no.localeCompare(a.no));
  }

  function hashOf(q) {
    const sp = new URLSearchParams();
    ['m', 'c', 's'].forEach((k) => { if (q[k]) sp.set(k, q[k]); });
    const s = sp.toString();
    return `#/invoices${s ? `?${s}` : ''}`;
  }

  App.page('invoices', {
    title: '請求書の一覧',
    render(params) {
      const q = params.query;
      const list = filtered(q);
      const shown = list.slice(0, ui.limit);
      const ids = new Set(YD.state.invoices.map((i) => i.id));
      ui.picked.forEach((id) => { if (!ids.has(id)) ui.picked.delete(id); });
      const months = [...new Set(YD.state.invoices.map((i) => i.issueDate.slice(0, 7)))].sort().reverse();
      const custs = YD.state.customers.filter((c) => YD.state.invoices.some((i) => i.customerId === c.id));
      const sts = list.map((inv) => YD.invoiceStatus(inv));
      const totalAll = list.reduce((s, i) => s + i.total, 0);
      const balAll = sts.reduce((s, st) => s + st.balance, 0);
      const allOn = shown.length > 0 && shown.every((i) => ui.picked.has(i.id));

      const rows = shown.map((inv) => {
        const c = YD.customer(inv.customerId) || { name: '' };
        const st = YD.invoiceStatus(inv);
        return `<tr data-go="#/invoice/${inv.id}" class="${st.overdue ? 'danger' : ui.picked.has(inv.id) ? 'sel' : ''}">
          <td><label class="check"><input type="checkbox" id="ip-${inv.id}" data-pick="${inv.id}" ${ui.picked.has(inv.id) ? 'checked' : ''}><span class="sr-only">No.${esc(inv.no)} を選ぶ</span></label></td>
          <td class="nowrap"><a href="#/invoice/${inv.id}">${esc(inv.no)}</a></td>
          <td class="nowrap">${fmtDate(inv.issueDate)}</td>
          <td class="mn-cust">${esc(c.name)}</td>
          <td>${YMoney.typeMark(inv.type)}</td>
          <td class="num">${yen(inv.total)}</td>
          <td class="num">${st.paid ? yen(st.paid) : '<span class="muted">—</span>'}</td>
          <td class="num ${st.balance ? 'strong' : 'muted'}">${st.balance ? yen(st.balance) : '0円'}</td>
          <td class="nowrap">${fmtDate(inv.dueDate)}</td>
          <td>${st.status === 'paid' ? `<span class="mn-paid">${UI.icon('check', 14)}入金済</span>` : UI.invoiceBadge(inv)}</td>
        </tr>`;
      }).join('');

      return `
        ${UI.head({
          title: '請求書の一覧',
          sub: '行を押すと右に概要が出ます（↑↓で前後の行）。2回押すと請求書が開きます。チェックした請求書は、まとめて1つの PDF にできます。',
          actions: `<a class="btn btn-ghost" href="#/billing">${UI.icon('plus', 16)}<span>請求書をつくる</span></a>`,
        })}
        <section class="card">
          <div class="card-body">
            <div class="form-grid mn-filters">
              ${UI.field('発行月', UI.select({ name: 'invMonth', value: q.m || '', blank: 'すべての月', options: months.map((m) => [m, YU.fmtMonth(m)]) }))}
              ${UI.field('得意先', UI.select({ name: 'invCustomer', value: q.c || '', blank: 'すべての得意先', options: custs.map((c) => [c.id, c.name]) }))}
              ${UI.field('状態', UI.select({ name: 'invStatus', value: q.s || '', options: STATUS }))}
            </div>
          </div>
        </section>
        <section class="card flush mn-gap16">
          <div class="card-head">
            <div><h2><span data-key="il-n" data-tz-pop>${list.length}</span>件</h2><p class="card-sub">請求金額 <span data-key="il-total" data-tz-pop>${yen(totalAll)}</span>・まだ入金されていない分 <span data-key="il-bal" data-tz-pop>${yen(balAll)}</span>（税込）</p></div>
            <div class="card-actions">
              ${ui.picked.size ? `<span class="mn-sel-n">選んだ <span class="mn-num" data-key="il-picked" data-tz-pop>${ui.picked.size}</span>件</span>${UI.btn('選択を外す', { act: 'clear', kind: 'quiet' })}` : ''}
              ${UI.btn(ui.picked.size ? '選んだ請求書を PDF にする' : '請求書を選ぶと PDF にできます', { act: 'pdf', kind: 'primary', icon: 'doc', attrs: { disabled: !ui.picked.size } })}
            </div>
          </div>
          <div class="card-body">
            ${list.length ? `<div class="tbl-wrap"><table class="tbl mn-inv-list">
              <thead><tr>
                <th><label class="check"><input type="checkbox" id="ip-all" data-pick-all ${allOn ? 'checked' : ''}><span class="sr-only">表示している請求書をすべて選ぶ</span></label></th>
                <th>請求番号</th><th>発行日</th><th>得意先</th><th>都度/月末</th><th class="num">金額（税込）</th><th class="num">入金済</th><th class="num">残り</th><th>支払期限</th><th>状態</th>
              </tr></thead>
              <tbody>${rows}</tbody></table></div>
              ${list.length > shown.length ? `<div class="tbl-foot"><span>${shown.length}件を表示しています（全 ${list.length}件）</span>${UI.btn('さらに表示', { act: 'more', kind: 'ghost' })}</div>` : ''}`
              : UI.empty('条件に合う請求書はありません。発行月・得意先・状態を変えてみてください。')}
          </div>
        </section>`;
    },
    mount(root, params) {
      const page = root.querySelector('.page');
      page.addEventListener('change', (ev) => {
        const t = ev.target;
        const q = { ...params.query };
        if (t.name === 'invMonth') { q.m = t.value; ui.limit = 100; App.go(hashOf(q)); return; }
        if (t.name === 'invCustomer') { q.c = t.value; ui.limit = 100; App.go(hashOf(q)); return; }
        if (t.name === 'invStatus') { q.s = t.value; ui.limit = 100; App.go(hashOf(q)); return; }
        if (t.dataset.pick) {
          if (t.checked) ui.picked.add(t.dataset.pick); else ui.picked.delete(t.dataset.pick);
          App.render();
        } else if (t.dataset.pickAll !== undefined) {
          filtered(params.query).slice(0, ui.limit).forEach((inv) => (t.checked ? ui.picked.add(inv.id) : ui.picked.delete(inv.id)));
          App.render();
        }
      });
    },
    actions: {
      more: () => { ui.limit += 100; App.render(); },
      clear: () => { ui.picked.clear(); App.render(); },
      pdf: async (el) => {
        const invs = YD.state.invoices.filter((i) => ui.picked.has(i.id))
          .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.no.localeCompare(b.no));
        if (!invs.length) return;
        el.disabled = true;
        el.querySelector('span').textContent = 'PDF を作っています…';
        await YMoney.savePdf(invs);
        App.render();
      },
    },
  });

  // ---- 1枚の請求書 ----
  App.page('invoice', {
    title: (p) => {
      const inv = YD.invoice(p.id);
      return inv ? `請求書 No.${inv.no}` : '請求書';
    },
    render(params) {
      const inv = YD.invoice(params.id);
      if (!inv) {
        return `${UI.head({ title: '請求書' })}${UI.card({ body: `${UI.empty('この請求書は見つかりませんでした。取り消された可能性があります。')}<div class="row mn-center"><a class="btn btn-ghost" href="#/invoices">請求書の一覧へ</a></div>` })}`;
      }
      const c = YD.customer(inv.customerId) || { name: '' };
      const st = YD.invoiceStatus(inv);
      const works = YMoney.worksOf(inv);
      const lineSum = works.reduce((s, w) => s + w.amount, 0);
      const notes = [];
      if (st.overdue) notes.push(`<p class="note note-red">支払期限（${fmtDate(inv.dueDate)}）を過ぎています。入金を確かめてから、書類（検査証明書・輸出抹消）を渡してください。</p>`);
      if (st.status === 'paid') notes.push(`<p class="note note-green">入金済みです（最後の入金 ${fmtDate(inv.payments[inv.payments.length - 1].date)}）。</p>`);
      if (works.length !== inv.workIds.length || lineSum !== inv.subtotal) {
        notes.push(`<p class="note note-warn">発行したあとに作業の内容が変わっています（明細の合計 ${yen(lineSum)}・請求書の小計 ${yen(inv.subtotal)}）。金額を直すときは、この請求書を取り消して発行し直してください。</p>`);
      }
      const pays = inv.payments.map((p, i) => `<li class="mn-pay-line" data-mark="${YMoney.markKey(inv.id, i)}"><span>${fmtDate(p.date)}${p.memo ? `<span class="small muted mn-block">${esc(p.memo)}</span>` : ''}</span><span class="strong nowrap">${yen(p.amount)}</span><button type="button" class="btn btn-quiet btn-sm" data-act="unpay" data-idx="${i}" aria-label="${fmtDate(p.date)} の入金 ${yen(p.amount)} を取り消す">取り消す</button></li>`).join('');

      return `
        ${UI.head({
          title: `請求書 No.${inv.no}`,
          sub: `${esc(c.name)}・${esc(YMoney.typeLabel(inv.type))}・${UI.invoiceBadge(inv)}`,
          actions: `
            <a class="btn btn-quiet" href="#/invoices">一覧へ戻る</a>
            ${UI.btn('PDF で保存', { act: 'pdf', kind: 'primary', icon: 'doc' })}
            ${UI.btn('印刷', { act: 'print', icon: 'print' })}
            ${st.balance > 0 ? UI.btn('入金を記録', { act: 'pay', icon: 'yen' }) : ''}
            ${inv.payments.length ? '' : UI.btn('取り消す', { act: 'cancel', kind: 'quiet' })}`,
        })}
        ${notes.length ? `<div class="stack mn-notes">${notes.join('')}</div>` : ''}
        <div class="mn-inv-layout">
          <div class="mn-paper-wrap">${YMoney.paper(inv)}</div>
          <aside class="mn-inv-side">
            ${UI.card({
              title: '入金の状況',
              body: `
                <dl class="kv">
                  <dt>請求金額</dt><dd>${yen(inv.total)}</dd>
                  <dt>入金済</dt><dd><span data-key="inv-paid" data-tz-pop>${yen(st.paid)}</span></dd>
                  <dt>残り</dt><dd class="${st.balance ? 'red' : 'green'}"><span data-key="inv-left" data-tz-pop>${yen(st.balance)}</span></dd>
                  <dt>支払期限</dt><dd>${fmtDateLong(inv.dueDate)}</dd>
                </dl>
                ${pays ? `<h3 class="mn-h3">入金の記録</h3><ul class="list-plain">${pays}</ul>` : '<p class="muted mn-gap">まだ入金の記録はありません。</p>'}
                ${st.balance > 0 ? `<div class="mn-gap">${UI.btn('入金を記録', { act: 'pay', kind: 'primary', icon: 'yen' })}</div>` : ''}`,
            })}
            ${UI.card({
              title: '得意先',
              body: `
                <dl class="kv">
                  <dt>請求のしかた</dt><dd>${esc(YMoney.typeLabel(c.billing))}</dd>
                  <dt>未入金の合計</dt><dd>${yen(YD.balanceOf(c.id))}</dd>
                  <dt>期限切れ</dt><dd>${YD.overdueOf(c.id).length}件</dd>
                </dl>
                <div class="row mn-gap"><a class="btn btn-sm btn-ghost" href="#/invoices?c=${c.id}">この得意先の請求書</a></div>
                ${inv.payments.length ? '<p class="small muted mn-gap">入金の記録がある請求書は取り消せません。請求書を取り消すときは、先に入金の記録を取り消してください。</p>' : ''}`,
            })}
          </aside>
        </div>`;
    },
    mount(root) { YMoney.flashMarked(root); },
    actions: {
      // 作っている間は押せなくし、終わったら元に戻す
      pdf: async (el) => {
        const inv = YD.invoice(App.params().id);
        if (!inv) return;
        const label = el.querySelector('span');
        const text = label.textContent;
        el.disabled = true;
        label.textContent = 'PDF を作っています…';
        await YMoney.savePdf(inv);
        if (el.isConnected) { el.disabled = false; label.textContent = text; }
      },
      print: () => window.print(),
      pay: () => { const inv = YD.invoice(App.params().id); if (inv) YMoney.paymentDialog(inv); },
      unpay: (el) => { const inv = YD.invoice(App.params().id); if (inv) YMoney.removePaymentDialog(inv, Number(el.dataset.idx)); },
      cancel: async () => {
        const inv = YD.invoice(App.params().id);
        if (!inv) return;
        const c = YD.customer(inv.customerId) || { name: '' };
        if (inv.payments.length) { UI.toast('入金の記録がある請求書は取り消せません', 'warn'); return; }
        const yes = await UI.confirm({
          title: '請求書を取り消す',
          message: `No.${esc(inv.no)}（${esc(c.name)}・${yen(inv.total)}）を取り消します。<br>載っていた作業 ${inv.workIds.length}件は「請求書をつくる」に戻り、もう一度請求できます。<br>得意先へ送ったあとなら、取り消したことを先方にも伝えてください。`,
          ok: '取り消す',
          danger: true,
        });
        if (!yes) return;
        if (YD.cancelInvoice(inv.id)) {
          UI.toast(`請求書 No.${inv.no} を取り消しました`);
          App.go(`#/billing?c=${inv.customerId}`);
        } else {
          UI.toast('取り消せませんでした。入金の記録がないか確かめてください。', 'red');
        }
      },
    },
  });
})();
