// 一覧の行の「のぞき窓」（右の概要）。
//   行を1回押す → 画面は移らず、右に概要を出す。押した行に印（.is-peek）を付ける
//   ↑↓        → 概要を開いているとき、同じ表の前後の行へ印を移す（入力欄で打っているときは動かない）
//   Enter / 行を2回押す / 概要の「詳細を開く」 → 詳細の画面へ移る
//   Esc / ×   → 閉じる。別の画面に移ると閉じる。同じ画面の描き直しでは開いたまま、中身だけ新しくする
// 指で触る端末には「2回押す」が無いので、1回で概要を出し、「詳細を開く」で移る。
//
//   YPeek.canPeek(hash)   その行き先に概要があるか（#/vehicle/… #/invoice/… #/billing?c=…）
//   YPeek.select(rowEl)   行を選んで概要を出す（shell.js が行を押したときに呼ぶ）
//   YPeek.sync()          描き直しのあとに呼ぶ（印を付け直し、中身を新しくする。画面が変わっていたら閉じる）
window.YPeek = (() => {
  const { esc, fmtDate, yen } = YU;
  let st = null; // { go, view } 開いていないときは null
  let panel = null;
  let lastHtml = '';

  const viewKey = () => { const p = App.params(); return `${p.name}/${p.id}`; };
  const kindOf = (go) => {
    if (/^#\/vehicle\/[^/?]+$/.test(go || '')) return 'vehicle';
    if (/^#\/invoice\/[^/?]+$/.test(go || '')) return 'invoice';
    if (/^#\/billing\?c=[^&]+$/.test(go || '')) return 'billing';
    return '';
  };
  const canPeek = (go) => Boolean(kindOf(go));
  const idOf = (go) => decodeURIComponent(go.split('/').pop());

  // ---- 中身 ----
  const kv = (rows) => `<dl class="peek-kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;

  function vehicleView(v) {
    const c = YD.customer(v.customerId) || {};
    const works = YD.worksOf(v.id);
    const todo = works.filter((w) => w.status === 'todo' && !YD.attached(w));
    const unbilled = works.filter((w) => w.status === 'done' && !w.invoiceId);
    const re = YD.recheck(v.id);
    const overdue = YD.overdueOf(v.customerId);
    const notes = [];
    if (re) notes.push(`<p class="note ${re.daysLeft < 0 ? 'note-red' : 'note-warn'}">再検査の期限 ${fmtDate(re.deadline)}（${re.daysLeft < 0 ? `${-re.daysLeft}日過ぎています` : re.daysLeft === 0 ? '今日まで' : `あと${re.daysLeft}日`}）・${esc(re.reason)}</p>`);
    if (overdue.length) notes.push(`<p class="note note-red">この得意先に支払期限を過ぎた請求書が ${overdue.length}件あります。入金を確かめてから書類を渡してください。</p>`);
    if (YV.docState(v) === 'ng') notes.push('<p class="note note-warn">書類（輸出抹消）の車体番号が、得意先から届いた番号と違います。</p>');
    if (v.memo) notes.push(`<p class="note">メモ: ${esc(v.memo)}</p>`);
    const doc = { ok: UI.badge('一致', 'green'), ng: UI.badge('番号違い', 'red'), none: UI.badge('まだ届いていない', 'gray') }[YV.docState(v)] || '';
    const place = v.status === 'in' ? esc(v.location || '未定') : v.kind === 'onsite' || v.status === 'onsite' ? `出張先: ${esc(v.onsitePlace || '入っていません')}` : '—';
    return {
      kicker: '車両',
      title: UI.chassis(v.chassis),
      sub: `${esc(YD.maker(v))} ${esc(YD.modelName(v))}`,
      body: `${notes.join('')}
        ${kv([
          ['得意先', esc(c.name || '')],
          ['状態', UI.vehicleStatus(v)],
          ['置き場所', place],
          ['搬入日', v.inDate ? fmtDate(v.inDate) : v.plannedDate ? `予定 ${fmtDate(v.plannedDate)}` : '—'],
          ['搬出日', v.outDate ? fmtDate(v.outDate) : v.outPlannedDate ? `予定 ${fmtDate(v.outPlannedDate)}` : '—'],
          ['書類の車体番号', doc],
        ])}
        <h3 class="peek-h">指示中の作業 <span class="muted">${todo.length}件</span></h3>
        ${todo.length ? `<ul class="peek-list">${todo.slice(0, 6).map((w) => `<li><span>${esc(w.name)}</span><span class="peek-list-side">${w.dueDate ? `<span class="${w.dueDate < YU.TODAY ? 'red' : 'muted'}">${fmtDate(w.dueDate)}</span>` : ''}${UI.avatar(w.assigneeId)}</span></li>`).join('')}</ul>` : '<p class="muted small">ありません</p>'}
        ${unbilled.length ? `<p class="peek-foot-note">完了して請求していない作業 ${unbilled.length}件（${yen(unbilled.reduce((t, w) => t + w.amount, 0))}・税抜）</p>` : ''}`,
      open: '詳細を開く',
    };
  }

  function invoiceView(inv) {
    const c = YD.customer(inv.customerId) || {};
    const s = YD.invoiceStatus(inv);
    return {
      kicker: '請求書',
      title: `No.${esc(inv.no)}`,
      sub: `${esc(c.name || '')} ${UI.invoiceBadge(inv)}`,
      body: `${s.overdue ? `<p class="note note-red">支払期限（${fmtDate(inv.dueDate)}）を過ぎています。残り ${yen(s.balance)}</p>` : ''}
        ${kv([
          ['請求日', fmtDate(inv.issueDate)],
          ['支払期限', fmtDate(inv.dueDate)],
          ['請求のしかた', inv.type === 'monthly' ? `月末締め${inv.periodFrom ? `（${fmtDate(inv.periodFrom)}〜${fmtDate(inv.periodTo)}）` : ''}` : '都度'],
          ['作業', `${inv.workIds.length}件`],
          ['合計（税込）', `<b class="peek-money">${yen(inv.total)}</b>`],
          ['入金済み', yen(s.paid)],
          ['残り', s.balance ? `<b class="red">${yen(s.balance)}</b>` : '0円'],
        ])}
        <h3 class="peek-h">入金 <span class="muted">${inv.payments.length}回</span></h3>
        ${inv.payments.length ? `<ul class="peek-list">${inv.payments.map((p) => `<li><span>${fmtDate(p.date)}${p.memo ? ` <span class="muted small">${esc(p.memo)}</span>` : ''}</span><span class="peek-list-side">${yen(p.amount)}</span></li>`).join('')}</ul>` : '<p class="muted small">まだありません</p>'}`,
      open: '請求書を開く',
    };
  }

  function billingView(cid) {
    const c = YD.customer(cid) || {};
    const list = YD.unbilled(cid);
    const sum = list.reduce((t, w) => t + w.amount, 0);
    const cars = new Set(list.map((w) => w.vehicleId)).size;
    return {
      kicker: 'まだ請求していない作業',
      title: esc(c.name || ''),
      sub: c.billing === 'monthly' ? UI.badge('月末締め', 'blue') : UI.badge('都度', 'orange'),
      body: `${kv([
          ['作業', `${list.length}件（${cars}台）`],
          ['金額（税抜）', `<b class="peek-money">${yen(sum)}</b>`],
          ['入金待ち', yen(YD.balanceOf(cid))],
        ])}
        <h3 class="peek-h">作業 <span class="muted">金額の大きい順</span></h3>
        <ul class="peek-list">${list.slice().sort((a, b) => b.amount - a.amount).slice(0, 8).map((w) => {
          const v = YD.vehicle(w.vehicleId) || {};
          return `<li><span><b>${esc(String(v.chassis || '').slice(-5))}</b> ${esc(w.name)}</span><span class="peek-list-side">${yen(w.amount)}</span></li>`;
        }).join('')}</ul>`,
      open: '請求書をつくる',
    };
  }

  function viewOf(go) {
    const kind = kindOf(go);
    if (kind === 'vehicle') { const v = YD.vehicle(idOf(go)); return v ? vehicleView(v) : null; }
    if (kind === 'invoice') { const inv = YD.invoice(idOf(go)); return inv ? invoiceView(inv) : null; }
    if (kind === 'billing') { const cid = new URLSearchParams(go.split('?')[1]).get('c'); return YD.customer(cid) ? billingView(cid) : null; }
    return null;
  }

  // ---- 窓 ----
  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement('aside');
    panel.className = 'peek';
    panel.id = 'peek';
    panel.setAttribute('aria-label', '選んだ行の概要');
    panel.setAttribute('aria-hidden', 'true');
    panel.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-peek-close]')) { close(); return; }
      if (ev.target.closest('[data-peek-open]') && st) App.go(st.go);
    });
    document.body.appendChild(panel);
    return panel;
  }

  function paint(swap) {
    const view = st && viewOf(st.go);
    if (!view) { close(); return; }
    const html = `
      <div class="peek-head">
        <div class="peek-head-text">
          <div class="peek-kicker">${esc(view.kicker)}</div>
          <h2 class="peek-title" aria-live="polite">${view.title}</h2>
          <div class="peek-sub">${view.sub}</div>
        </div>
        <button type="button" class="icon-btn" data-peek-close aria-label="閉じる" title="閉じる（Esc）">${UI.icon('close')}</button>
      </div>
      <div class="peek-body">${view.body}</div>
      <div class="peek-foot">
        <button type="button" class="btn btn-primary" data-peek-open>${esc(view.open)}${UI.icon('arrowRight', 16)}</button>
        <p class="peek-keys">↑↓ で前後の行・Enter で開く・Esc で閉じる</p>
      </div>`;
    if (html === lastHtml) return;
    lastHtml = html;
    const p = ensurePanel();
    p.innerHTML = html;
    if (swap && window.TZ && !TZ.reduced()) {
      const body = p.querySelector('.peek-body');
      const head = p.querySelector('.peek-head-text');
      [head, body].forEach((el) => el.classList.add('peek-swap'));
    }
  }

  function mark() {
    const main = document.getElementById('main');
    main.querySelectorAll('[data-go].is-peek').forEach((el) => el.classList.remove('is-peek'));
    if (!st) return null;
    const row = [...main.querySelectorAll('[data-go]')].find((el) => el.dataset.go === st.go);
    if (row) row.classList.add('is-peek');
    return row;
  }

  function show(go, { swap = true, scroll = false } = {}) {
    const wasOpen = Boolean(st);
    st = { go, view: viewKey() };
    paint(wasOpen && swap);
    const p = ensurePanel();
    p.classList.add('open');
    p.setAttribute('aria-hidden', 'false');
    document.body.classList.add('peek-open');
    const row = mark();
    if (row && scroll) row.scrollIntoView({ block: 'nearest' }); // ↑↓で移ったときだけ、見える所まで送る
  }

  function select(rowEl) {
    if (!rowEl || !canPeek(rowEl.dataset.go)) return false;
    show(rowEl.dataset.go, { swap: !st || st.go !== rowEl.dataset.go });
    return true;
  }

  function close() {
    st = null;
    lastHtml = '';
    if (panel) { panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true'); }
    document.body.classList.remove('peek-open');
    mark();
  }

  function sync() {
    if (!st) return;
    if (st.view !== viewKey()) { close(); return; }
    paint(false);
    mark();
  }

  // ---- キーボード ----
  function typing() {
    const el = document.activeElement;
    return Boolean(el && (el.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)));
  }
  function move(step) {
    const row = mark();
    if (!row || !row.parentElement) return;
    const rows = [...row.parentElement.children].filter((el) => el.dataset && canPeek(el.dataset.go) && el.offsetParent !== null);
    const next = rows[rows.indexOf(row) + step];
    if (next) show(next.dataset.go, { scroll: true });
  }
  document.addEventListener('keydown', (ev) => {
    if (!st || ev.defaultPrevented || ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (document.querySelector('.modal-wrap:not(.is-leaving)') || typing()) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); move(ev.key === 'ArrowDown' ? 1 : -1); return; }
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    if (ev.key === 'Enter' && !(document.activeElement && document.activeElement.closest('button, a'))) { ev.preventDefault(); App.go(st.go); }
  });
  // 2回押すと文字が選ばれて青くなるのを防ぐ
  document.addEventListener('mousedown', (ev) => {
    if (ev.detail > 1 && ev.target.closest && ev.target.closest('#main [data-go]')) ev.preventDefault();
  });

  return { canPeek, select, sync, close };
})();
