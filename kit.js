// 画面の部品。どの画面もこれを使って、見た目をそろえる。HTML の文字列を返す関数と、ダイアログ・お知らせ。
//
//   UI.head({ title, sub, actions })          画面の見出し（actions は HTML）
//   UI.card({ title, sub, actions, body, cls }) 白い箱
//   UI.badge(text, tone)                      tone: gray | blue | green | amber | red | purple | teal
//   UI.vehicleStatus(v) / workStatus(w) / invoiceBadge(inv)   状態の札
//   UI.chassis(chassis)                       車体番号（下5桁を太字）
//   UI.tile({ label, value, unit, tone, href, sub, icon, meter })   数字の札（icon=右上のアイコン、meter=0〜100の割合の棒）
//   UI.tabs(list, active, name)               タブ。list = [[値, 表示, 件数?]]。押すと data-tab-<name>="値" のボタン
//   UI.field(label, control, hint)            入力欄のまとまり
//   UI.input({ name, value, type, placeholder, attrs })
//   UI.select({ name, value, options: [[値, 表示]], attrs, blank })
//   UI.btn(label, { act, kind, attrs, icon })  kind: primary | ghost | danger | quiet。act は data-act
//   UI.empty(text)                            何もないときの表示
//   UI.avatar(staffId)                        担当者の丸
//   UI.form(root)                             root の中の [name] を { name: 値 } にする
//   UI.modal({ title, body, wide, actions: [{ label, kind, onClick(close, el) }], mount(el, close), onClose })  → close()
//                                             onClick が false を返すとダイアログは閉じない（入力の誤りを見せるとき）
//   UI.confirm({ title, message, ok, danger }) → Promise<boolean>
//   UI.toast(message, tone)                   右下に数秒だけ出るお知らせ（押すとすぐ消える）
//   UI.icon(name)                             線のアイコン（SVG）
window.UI = (() => {
  const { esc } = YU;

  const ICONS = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
    car: 'M5 16h14M6 16l1.5-5h9L18 16M4 16v3h3v-2M20 16v3h-3v-2M7.5 11L9 7h6l1.5 4',
    arrive: 'M4 15l2 4h12l2-4M12 3v10M8 9l4 4 4-4',
    truckIn: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    shipOut: 'M4 15l2 4h12l2-4M12 3v10M8 7l4-4 4 4',
    map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
    wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
    check: 'M5 12l5 5L20 7',
    clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
    tablet: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
    bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
    yen: 'M7 4l5 7 5-7M12 11v9M8 13h8M8 16h8',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    export: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    plus: 'M12 5v14M5 12h14',
    upload: 'M12 21V9M7 14l5-5 5 5M5 3h14',
    doc: 'M7 3h7l5 5v13H7zM14 3v5h5',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    reset: 'M4 4v6h6M20 20v-6h-6M5.6 15A8 8 0 0 0 19 17M18.4 9A8 8 0 0 0 5 7',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'M6 6l12 12M18 6L6 18',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.1a4 4 0 0 1 0 7.8M22 21v-1a6 6 0 0 0-4-5.6',
    print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z',
    arrowRight: 'M5 12h14M13 6l6 6-6 6',
  };
  function icon(name, size = 18) {
    const d = ICONS[name] || ICONS.list;
    return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  }

  const head = ({ title, sub = '', actions = '' }) => `
    <div class="page-head">
      <div><h1>${esc(title)}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ''}
    </div>`;

  const card = ({ title = '', sub = '', actions = '', body = '', cls = '' }) => `
    <section class="card ${cls}">
      ${title || actions ? `<div class="card-head"><div><h2>${esc(title)}</h2>${sub ? `<p class="card-sub">${sub}</p>` : ''}</div>${actions ? `<div class="card-actions">${actions}</div>` : ''}</div>` : ''}
      <div class="card-body">${body}</div>
    </section>`;

  const badge = (text, tone = 'gray', symbol = '') => `<span class="badge b-${tone}">${symbol ? icon(symbol, 14) : ''}${esc(text)}</span>`;

  function vehicleStatus(v) {
    if (v.kind === 'onsite' || v.status === 'onsite') return badge('出張', 'purple', 'map');
    if (v.status === 'planned') return badge('入荷予定', 'blue', 'arrive');
    if (v.status === 'out') return badge('搬出済', 'gray', 'check');
    if (v.outPlannedDate) return badge(`搬出予定 ${YU.fmtDate(v.outPlannedDate)}`, 'teal', 'shipOut');
    return badge('在庫', 'green', 'car');
  }
  function workStatus(w) {
    if (w.invoiceId) return badge('請求済', 'gray', 'bill');
    if (w.status === 'done') return badge('完了', 'green', 'check');
    if (w.dueDate && w.dueDate < YU.TODAY) return badge('遅れ', 'red', 'alert');
    return badge('指示中', 'amber', 'clock');
  }
  function invoiceBadge(inv) {
    const st = YD.invoiceStatus(inv);
    if (st.status === 'paid') return badge('入金済', 'green', 'check');
    if (st.overdue) return badge('期限切れ', 'red', 'alert');
    if (st.status === 'partial') return badge('一部入金', 'amber', 'yen');
    return badge('未入金', 'blue', 'clock');
  }

  function chassis(ch) {
    const s = String(ch || '');
    const m = s.match(/^(.*?)(\d{5})$/);
    if (!m) return `<span class="chassis">${esc(s)}</span>`;
    return `<span class="chassis">${esc(m[1])}<b>${esc(m[2])}</b></span>`;
  }

  const tile = ({ label, value, unit = '', tone = '', href = '', sub = '', icon: ic = '', meter = null }) => {
    if (meter === 100) { ic = 'check'; tone = 'green'; }
    if (ic === 'truckIn') ic = 'arrive';
    const bar = meter === null ? '' : `<span class="tile-meter" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, meter))}%"></span></span>`;
    const inner = `${ic ? `<span class="tile-ic" aria-hidden="true" data-symbol="${ic}" data-tone="${tone}">${icon(ic, 22)}</span>` : ''}<span class="tile-label">${esc(label)}</span><span class="tile-value" data-tz-count>${value}<small>${esc(unit)}</small></span>${sub ? `<span class="tile-sub">${sub}</span>` : ''}${bar}`;
    return href ? `<a class="tile ${tone ? `t-${tone}` : ''}" href="${href}">${inner}</a>` : `<div class="tile ${tone ? `t-${tone}` : ''}">${inner}</div>`;
  };

  const tabs = (list, active, name = 'tab') => `
    <div class="tabs" role="tablist">
      ${list.map(([val, label, count]) => `<button type="button" role="tab" class="tab ${val === active ? 'on' : ''}" aria-selected="${val === active}" data-tab-${name}="${esc(val)}">${esc(label)}${count !== undefined && count !== null ? `<span class="tab-count" data-key="tabcnt-${esc(name)}-${esc(val)}" data-tz-pop>${esc(count)}</span>` : ''}${val === active ? `<span class="tab-ink" data-key="tabink-${esc(name)}" data-tz-scale aria-hidden="true"></span>` : ''}</button>`).join('')}
    </div>`;

  const field = (label, control, hint = '') => `
    <label class="field"><span class="field-label">${esc(label)}</span>${control}${hint ? `<span class="field-hint">${hint}</span>` : ''}</label>`;

  const attrsOf = (attrs = {}) => Object.entries(attrs).filter(([, v]) => v !== false && v !== null && v !== undefined)
    .map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(' ');

  const input = ({ name = '', value = '', type = 'text', placeholder = '', attrs = {} } = {}) =>
    `<input class="inp" type="${type}" name="${esc(name)}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${attrsOf(attrs)}>`;

  const select = ({ name = '', value = '', options = [], attrs = {}, blank = '' } = {}) => `
    <select class="sel" name="${esc(name)}" ${attrsOf(attrs)}>
      ${blank !== '' && blank !== null ? `<option value="">${esc(blank)}</option>` : ''}
      ${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}
    </select>`;

  const btn = (label, { act = '', kind = 'ghost', attrs = {}, icon: ic = '', type = 'button' } = {}) =>
    `<button type="${type}" class="btn btn-${kind}" ${act ? `data-act="${esc(act)}"` : ''} ${attrsOf(attrs)}>${ic ? icon(ic, 16) : ''}<span>${esc(label)}</span></button>`;

  const empty = (text) => `<div class="empty">${esc(text)}</div>`;

  function avatar(staffId, withName = false) {
    const s = YD.staff(staffId);
    if (!s) return withName ? '<span class="muted">未定</span>' : '';
    const initial = s.name.slice(0, 1);
    return `<span class="avatar-wrap"><span class="avatar" style="background:${esc(s.color)}" title="${esc(s.name)}">${esc(initial)}</span>${withName ? `<span>${esc(s.name)}</span>` : ''}</span>`;
  }

  function form(root) {
    const out = {};
    root.querySelectorAll('[name]').forEach((el) => {
      if (!el.name) return;
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
      else out[el.name] = el.value;
    });
    return out;
  }

  // ---- ダイアログ ----
  let modalCount = 0;
  function modal({ title, body, wide = false, actions = [], mount, onClose }) {
    modalCount += 1;
    const id = `m${modalCount}`;
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `
      <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="${id}-t">
        <div class="modal-head"><h2 id="${id}-t">${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="閉じる">${icon('close')}</button></div>
        <div class="modal-body">${body}</div>
        ${actions.length ? `<div class="modal-foot">${actions.map((a, i) => `<button type="button" class="btn btn-${a.kind || 'ghost'}" data-mact="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
      </div>`;
    const prevFocus = document.activeElement;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      // 閉じる動きを見せてから取り除く。結果（onClose）は動きを待たずにすぐ返す
      if (window.TZ) TZ.leave(wrap, 'is-leaving', '--tz-t-dialog-out', 160); else wrap.remove();
      document.removeEventListener('keydown', onKey);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      if (onClose) onClose();
    };
    const onKey = (ev) => { if (ev.key === 'Escape') close(); };
    wrap.addEventListener('click', (ev) => {
      if (ev.target === wrap || ev.target.closest('[data-close]')) { close(); return; }
      const b = ev.target.closest('[data-mact]');
      if (b) {
        const a = actions[Number(b.dataset.mact)];
        const keep = a.onClick ? a.onClick(close, wrap.querySelector('.modal')) : undefined;
        if (keep !== false) close();
      }
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    const el = wrap.querySelector('.modal');
    if (window.TZ) TZ.originFrom(el, prevFocus); // 押したボタンの所から開く
    if (mount) mount(el, close);
    const first = el.querySelector('input, select, textarea, button.btn-primary');
    if (first) first.focus();
    return close;
  }

  function confirm({ title = '確認', message = '', ok = 'はい', danger = false }) {
    return new Promise((resolve) => {
      let answer = false;
      modal({
        title,
        body: `<p class="confirm-text">${message}</p>`,
        actions: [
          { label: 'やめる', kind: 'ghost' },
          { label: ok, kind: danger ? 'danger' : 'primary', onClick: () => { answer = true; } },
        ],
        // 閉じるボタンや Esc で閉じたときは「やめる」と同じ
        onClose: () => resolve(answer),
      });
    });
  }

  let toastBox = null;
  function toast(message, tone = 'ok') {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'toast-box';
      toastBox.setAttribute('role', 'status');
      toastBox.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastBox);
    }
    const t = document.createElement('div');
    t.className = `toast toast-${tone}`;
    t.innerHTML = `${icon(tone === 'ok' ? 'check' : 'alert', 18)}<span></span>`;
    t.querySelector('span').textContent = message;
    toastBox.appendChild(t);
    // 押すとすぐ消える。押さなければ 3.2 秒で消える
    let gone = false;
    const hide = () => {
      if (gone) return;
      gone = true;
      if (window.TZ) TZ.leave(t, 'out', '--tz-t-toast-out', 180); else t.remove();
    };
    t.addEventListener('click', hide);
    setTimeout(hide, 3200);
  }

  return {
    icon, head, card, badge, vehicleStatus, workStatus, invoiceBadge, chassis, tile, tabs, field,
    input, select, btn, empty, avatar, form, modal, confirm, toast, attrsOf,
  };
})();
