// 作業の指示と完了: 事務所で全部の作業を見て、指示・担当の割り当て・完了を入れる画面。
// 検査の画面・現場の画面からも使う道具（担当の選び方・置き場所の並び順・作業を指示するダイアログ）を YW にまとめる。
//
//   YW.staffSelect(name, value, opts)   担当者の選択欄（現場はチームごと、事務所は最後）
//   YW.itemSelect(name, value)           作業の選択欄（料金表の分類ごと）
//   YW.defaultAssignee(itemCode)         作業の分類に合うチームで、指示中の作業がいちばん少ない人
//   YW.locKey(vehicle) / locText(vehicle) 歩いて回る順の並び替えキー / 置き場所の表示
//   YW.instruct(init)                    「作業を指示する」ダイアログ。init = { chassis, itemCode, dueDate, assigneeId, note, onDone }
//   YW.showErr(el, list)                 ダイアログの上に入力の誤りを出す（出したとき、誤りの文を小さく揺らす）
window.YW = (() => {
  const { esc, yen, fmtDate, TODAY } = YU;
  const TEAM_OF_CAT = { 検査: '検査', 板金: '板金', 整備: '整備', 撮影: '撮影', 陸送: '陸送', その他: '整備' };
  // 検査で不合格になる理由と、直すときにふつう入れる作業
  const FAIL_REASONS = [['バンパーへこみ', 'BAN'], ['ドアのへこみ・キズ', 'BAN'], ['下回りのサビ', 'RPR'], ['ヘッドライト不点灯', 'PRT'], ['オイル漏れ', 'RPR'], ['フロントガラスのヒビ', 'PRT']];
  const FIX_ITEMS = ['BAN', 'RPR', 'PRT'];
  const isInspection = (code) => YD.isInspection(code);
  // 検査の記録に残す種類の名前（再検査・EA検査・その他の検査 など。料金表の名前と同じ）
  const inspectionName = (code) => (code === 'REI' ? '再検査' : (YD.item(code) || {}).name || 'EA検査');
  const catOf = (w) => (YD.item(w.itemCode) || {}).cat || 'その他';
  const openCount = (staffId) => YD.state.works.filter((w) => w.status === 'todo' && w.assigneeId === staffId).length;
  const customerName = (v) => (YD.customer(v.customerId) || {}).name || '';

  function defaultAssignee(itemCode) {
    const team = TEAM_OF_CAT[(YD.item(itemCode) || {}).cat];
    const members = YD.state.staff.filter((s) => s.role === 'field' && s.team === team);
    if (!members.length) return '';
    return members.slice().sort((a, b) => openCount(a.id) - openCount(b.id))[0].id;
  }

  function staffSelect(name, value, { blank = '担当を決めない', attrs = '' } = {}) {
    const field = YD.state.staff.filter((s) => s.role === 'field');
    const teams = [...new Set(field.map((s) => s.team))];
    const opt = (s) => `<option value="${esc(s.id)}" ${s.id === value ? 'selected' : ''}>${esc(s.name)}（${esc(s.team)}）</option>`;
    return `<select class="sel" name="${esc(name)}" ${attrs}>
      ${blank ? `<option value="">${esc(blank)}</option>` : ''}
      ${teams.map((t) => `<optgroup label="現場・${esc(t)}">${field.filter((s) => s.team === t).map(opt).join('')}</optgroup>`).join('')}
      <optgroup label="事務所">${YD.state.staff.filter((s) => s.role === 'office').map(opt).join('')}</optgroup>
    </select>`;
  }

  function itemSelect(name, value, { attrs = '', only = null } = {}) {
    const items = YD.state.items.filter((it) => (it.active !== false || it.code === value) && (!only || only.includes(it.code)));
    const cats = [...new Set(items.map((it) => it.cat))];
    return `<select class="sel" name="${esc(name)}" ${attrs}>
      ${only ? '' : '<option value="">作業を選ぶ</option>'}
      ${cats.map((c) => `<optgroup label="${esc(c)}">${items.filter((it) => it.cat === c).map((it) => `<option value="${esc(it.code)}" ${it.code === value ? 'selected' : ''}>${esc(it.name)}${it.mode === 'manual' ? '（金額を入れる）' : ''}</option>`).join('')}</optgroup>`).join('')}
    </select>`;
  }

  // 歩いて回る順: A-1, A-2 … F-9、整備棟などの特別な場所、出張、まだ入っていない車
  function locKey(v) {
    if (!v) return '9';
    const loc = v.location || '';
    const m = loc.match(/^([A-Z]+)-(\d+)$/);
    const areaIdx = m ? YD.state.areas.findIndex((a) => a.code === m[1]) : -1;
    if (areaIdx >= 0) return `1${String(areaIdx).padStart(3, '0')}${m[2].padStart(4, '0')}`;
    const spotIdx = YD.state.spots.findIndex((s) => s.code === loc);
    if (spotIdx >= 0) return `2${String(spotIdx).padStart(3, '0')}`;
    if (v.kind === 'onsite' || v.status === 'onsite') return `3${v.onsitePlace || ''}`;
    return '4';
  }
  function locText(v) {
    if (!v) return '';
    if (v.kind === 'onsite' || v.status === 'onsite') return `出張（${v.onsitePlace || '得意先の場所'}）`;
    if (v.status === 'planned') return '入荷予定';
    if (v.status === 'out') return '搬出済';
    return v.location || '置き場所未定';
  }

  // 表の置き場所の欄。出張は場所の名前が長いので2行にする
  function locCell(v) {
    if (v && (v.kind === 'onsite' || v.status === 'onsite')) return `${UI.badge('出張', 'purple')}<div class="small muted">${esc(v.onsitePlace || '')}</div>`;
    return `<span class="nowrap">${esc(locText(v))}</span>`;
  }

  // 下5桁などで車を探す。搬出済みの車には作業を指示しないので外す。
  function findForWork(text) {
    return YS.multi(text).map(({ input, hits }) => {
      const live = hits.filter((v) => v.status !== 'out');
      return { input, key: YS.norm(input), hits: live, outOnly: !live.length && hits.length > 0 };
    });
  }

  function showErr(el, list) {
    const box = el.querySelector('[data-err]');
    if (!box) return;
    box.innerHTML = list.length ? `<div class="note note-red">${list.map(esc).join('<br>')}</div>` : '';
    if (!list.length) return;
    box.scrollIntoView({ block: 'nearest' });
    if (window.TZ) TZ.shake(box.firstElementChild); // 保存を押して誤りが見つかったときだけ、誤りの文を小さく揺らす
  }

  const vline = (v) => `${UI.chassis(v.chassis)} <span class="muted">${esc(YD.modelName(v))}・${esc(customerName(v))}・${esc(locText(v))}</span>`;

  function instruct(init = {}) {
    let picks = {};
    let whoTouched = Boolean(init.assigneeId);
    const firstWho = init.assigneeId || (init.itemCode ? defaultAssignee(init.itemCode) : '');
    const body = `
      <div data-err></div>
      ${UI.field('車体番号（下5桁でよい）', `<textarea class="inp wk-chassis" name="chassis" rows="3" placeholder="例: 12345&#10;23456">${esc(init.chassis || '')}</textarea>`, '改行や読点で区切ると、何台でも同じ作業をまとめて指示できます')}
      <ul class="list-plain wk-hits" data-hits></ul>
      <div class="form-grid wk-form">
        ${UI.field('作業', itemSelect('item', init.itemCode || ''))}
        ${UI.field('数量', UI.input({ name: 'qty', type: 'number', value: 1, attrs: { min: 1, step: 1, inputmode: 'numeric' } }))}
        ${UI.field('単価（円・税抜）', UI.input({ name: 'price', type: 'number', attrs: { min: 0, step: 1, inputmode: 'numeric' } }), '<span data-price-hint></span>')}
        ${UI.field('担当', staffSelect('assignee', firstWho))}
        ${UI.field('予定日', UI.input({ name: 'due', type: 'date', value: init.dueDate || TODAY }))}
        <div class="wide">${UI.field('メモ（現場の画面に出ます）', UI.input({ name: 'note', value: init.note || '', placeholder: '例: 右のドアのキズ' }))}</div>
      </div>
      ${YWP.html()}
      <div data-info></div>`;

    function resolve(el) {
      const f = UI.form(el);
      const rows = findForWork(f.chassis);
      const chosen = [];
      rows.forEach((r) => {
        if (r.hits.length === 1) chosen.push(r.hits[0]);
        else if (r.hits.length > 1 && picks[r.key]) { const v = YD.vehicle(picks[r.key]); if (v) chosen.push(v); }
      });
      const vehicles = [...new Map(chosen.map((v) => [v.id, v])).values()];
      return { f, rows, vehicles, it: YD.item(f.item), part: YWP.read(el) };
    }
    const unitOf = (f, it, v) => {
      if (!it) return 0;
      if (it.mode === 'table') return YD.priceFor(it.code, YD.cls(v), f.due || TODAY) ?? 0;
      return Math.round(Number(f.price || 0));
    };
    function warningsOf(f, it, vehicles, part) {
      if (!it) return [];
      const qty = Number(f.qty || 1);
      const classes = [...new Set((vehicles.length ? vehicles : [{ modelId: '' }]).map((v) => YD.cls(v)))];
      const out = [];
      classes.forEach((c) => {
        const unit = it.mode === 'table' ? (YD.priceFor(it.code, c, f.due || TODAY) ?? 0) : Math.round(Number(f.price || 0));
        const res = YD.checkAmount(it.code, c, unit, qty);
        // 指示の時点では金額が決まっていないことがあるので、0円の注意は出さない
        res.warnings.filter((w) => unit > 0 || !w.includes('0 円')).concat(YWP.warnings(part, c)).forEach((w) => out.push(classes.length > 1 ? `${YD.clsLabel(c)}: ${w}` : w));
      });
      return [...new Set(out)];
    }
    function hitsHtml(rows) {
      return rows.map((r) => {
        if (r.hits.length === 1) return `<li class="wk-hit ok">${UI.icon('check', 16)}${vline(r.hits[0])}</li>`;
        if (r.hits.length > 1) {
          return `<li class="wk-hit pick"><span>「${esc(r.input)}」に合う車が ${r.hits.length}台あります</span>
            <select class="sel" data-pick="${esc(r.key)}"><option value="">どの車か選ぶ</option>
            ${r.hits.slice(0, 30).map((v) => `<option value="${esc(v.id)}" ${picks[r.key] === v.id ? 'selected' : ''}>${esc(v.chassis)}・${esc(YD.modelName(v))}・${esc(locText(v))}</option>`).join('')}</select></li>`;
        }
        const why = r.key.length < 3 ? 'は短すぎます。下5桁を入れてください' : r.outOnly ? 'は搬出済みの車です' : 'に合う車が見つかりません';
        return `<li class="wk-hit bad">${UI.icon('alert', 16)}<span>「${esc(r.input)}」${why}</span></li>`;
      }).join('');
    }
    function update(el, { hits = true } = {}) {
      const { f, rows, vehicles, it } = resolve(el);
      YWP.paint(el, it, { qty: Number(f.qty || 1), labor: it ? vehicles.reduce((s, v) => s + unitOf(f, it, v) * Number(f.qty || 1), 0) : 0, cars: vehicles.length });
      const part = YWP.read(el);
      if (hits) el.querySelector('[data-hits]').innerHTML = hitsHtml(rows);
      const price = el.querySelector('[name="price"]');
      const hint = el.querySelector('[data-price-hint]');
      if (it && it.mode === 'table') {
        price.disabled = true;
        price.value = '';
        price.placeholder = '料金表から自動で入ります';
        const due = f.due || TODAY;
        const revised = it.next && due >= it.next.from;
        hint.innerHTML = `乗用車 ${yen(YD.priceFor(it.code, 'car', due))}／トラック ${yen(YD.priceFor(it.code, 'truck', due))}${revised ? `（${fmtDate(it.next.from)}からの新しい金額）` : ''}`;
      } else {
        price.disabled = false;
        price.placeholder = it ? '例: 20000' : '';
        hint.innerHTML = it ? '毎回入れる作業です。決まっていなければ空のままでよく、完了にするときに入れられます。' : '';
      }
      const info = [];
      if (vehicles.length && it) {
        const total = vehicles.reduce((s, v) => s + unitOf(f, it, v) * Number(f.qty || 1), 0) + (part ? (part.price * part.qty || 0) * vehicles.length : 0);
        info.push(`<div class="note note-blue">${vehicles.length}台に「${esc(it.name)}」${part ? `と部品代（${esc(part.name)}）` : ''}を指示します。金額の合計 ${yen(total)}（税抜）</div>`);
        const dup = vehicles.filter((v) => YD.worksOf(v.id).some((w) => w.itemCode === it.code && w.status === 'todo'));
        if (dup.length) info.push(`<div class="note note-warn">同じ作業がすでに指示中の車があります: ${dup.map((v) => esc(v.chassis.slice(-5))).join('、')}</div>`);
      }
      const warns = warningsOf(f, it, vehicles, part);
      if (warns.length) info.push(`<div class="note note-warn">${UI.icon('alert', 16)} ${warns.map(esc).join('<br>')}</div>`);
      el.querySelector('[data-info]').innerHTML = info.join('');
    }

    function save(el, close) {
      const { f, rows, vehicles, it, part } = resolve(el);
      const errs = YWP.errors(part);
      if (!rows.length) errs.push('車体番号を入れてください。');
      const bad = rows.filter((r) => !r.hits.length).map((r) => r.input);
      if (bad.length) errs.push(`見つからない車体番号があります（${bad.join('、')}）。直すか消してください。`);
      const unpicked = rows.filter((r) => r.hits.length > 1 && !picks[r.key]).map((r) => r.input);
      if (unpicked.length) errs.push(`「${unpicked.join('、')}」はどの車か選んでください。`);
      if (!it) errs.push('作業を選んでください。');
      const qty = Number(f.qty);
      if (!Number.isInteger(qty) || qty < 1) errs.push('数量は1以上の整数で入れてください。');
      if (!f.due) errs.push('予定日を入れてください。');
      if (it && it.mode === 'manual' && f.price !== '' && !(Number(f.price) >= 0)) errs.push('単価は0以上の数で入れてください。');
      showErr(el, errs);
      if (errs.length) return;
      const run = () => {
        YD.batch(() => vehicles.forEach((v) => {
          const w = YD.addWork(v.id, {
            itemCode: it.code, qty, unitPrice: unitOf(f, it, v), dueDate: f.due, assigneeId: f.assignee || null, note: f.note.trim(), instructedDate: TODAY,
          });
          YWP.add(v.id, w, part);
        }));
        close();
        UI.toast(`${vehicles.length}台に「${it.name}」${part ? `と部品代（${part.name}）` : ''}を指示しました`);
        if (init.onDone) init.onDone(vehicles);
      };
      const warns = warningsOf(f, it, vehicles, part);
      if (!warns.length) { run(); return; }
      UI.confirm({ title: '金額と数量を確かめてください', message: `${warns.map(esc).join('<br>')}<br><br>このまま指示しますか。`, ok: 'このまま指示する' })
        .then((yes) => { if (yes) run(); });
    }

    UI.modal({
      title: '作業を指示する',
      wide: true,
      body,
      actions: [
        { label: 'やめる', kind: 'ghost' },
        { label: '指示する', kind: 'primary', onClick: (close, el) => { save(el, close); return false; } },
      ],
      mount(el) {
        el.addEventListener('input', (ev) => update(el, { hits: ev.target.name === 'chassis' }));
        el.addEventListener('change', (ev) => {
          const t = ev.target;
          if (t.matches('[data-pick]')) picks = { ...picks, [t.dataset.pick]: t.value };
          if (t.name === 'assignee') whoTouched = true;
          if (t.name === 'item' && !whoTouched) el.querySelector('[name="assignee"]').value = defaultAssignee(t.value);
          if (t.name === 'item') YWP.pick(el, YD.item(t.value), Number(UI.form(el).qty || 1));
          update(el, { hits: t.name === 'chassis' });
        });
        YWP.pick(el, YD.item(init.itemCode), 1);
        update(el);
        if (init.chassis) el.querySelector('[name="item"]').focus();
      },
    });
  }

  return {
    TEAM_OF_CAT, FAIL_REASONS, FIX_ITEMS, isInspection, inspectionName, catOf, customerName, defaultAssignee,
    staffSelect, itemSelect, locKey, locText, locCell, findForWork, showErr, instruct, vline,
  };
})();

(() => {
  const { esc, yen, fmtDate, TODAY } = YU;
  const STATUS = [['todo', '指示中'], ['late', '予定日を過ぎた'], ['unbilled', '完了で未請求'], ['all', 'すべて']];
  const STEP = 150;
  let F = { st: 'todo', who: '', cat: '', q: '', limit: STEP, sel: new Set(), hash: '' };
  let timer = null;
  // 表の行に名前（data-key）を付けると、完了・取り消しで行が減ったとき、下の行が元の位置から詰まってくる。
  // ただし絞り込み（タブ・担当・分類・言葉・表示件数）を変えた描き直しでは、行を滑らせない（打つたびに滑るのを防ぐ）。
  // そのため、絞り込みを変えたときは、描き直しが済んでから名前を付ける
  const FILTER_KEYS = ['st', 'who', 'cat', 'q', 'limit'];
  let quiet = false;
  let deferKeys = false;
  const set = (patch) => { quiet = FILTER_KEYS.some((k) => k in patch); F = { ...F, ...patch }; App.render(); };

  // ホームなどから #/works?st=late&who=S11 で開かれたときは、その条件にする（条件を入れ替えたら true）
  function syncQuery(params) {
    const hash = window.location.hash;
    if (hash === F.hash) return false;
    const q = params.query || {};
    const patch = { hash };
    if (q.st && STATUS.some(([k]) => k === q.st)) patch.st = q.st;
    if (q.who !== undefined) patch.who = q.who;
    if (q.cat !== undefined) patch.cat = q.cat;
    if (q.q !== undefined) patch.q = q.q;
    F = { ...F, ...patch };
    return true;
  }

  const isLate = (w) => w.status === 'todo' && w.dueDate && w.dueDate < TODAY;
  function matchSt(w, st) {
    if (st === 'todo') return w.status === 'todo';
    if (st === 'late') return isLate(w);
    if (st === 'unbilled') return w.status === 'done' && !w.invoiceId;
    return true;
  }
  function matchWho(w, who) {
    if (!who) return true;
    if (who === 'none') return !w.assigneeId;
    if (who.startsWith('team:')) return (YD.staff(w.assigneeId) || {}).team === who.slice(5);
    return w.assigneeId === who;
  }
  function matchWords(w, words) {
    if (!words.length) return true;
    const v = YD.vehicle(w.vehicleId);
    if (!v) return false;
    const ch = YS.norm(v.chassis);
    const mg = YS.norm(v.mgmtNo || '');
    const hay = [YW.customerName(v), YD.modelName(v), w.name, ...YD.attachedOf(w).map((p) => p.name), v.location, w.note].join(' ').toLowerCase();
    return words.every((t) => {
      const n = YS.norm(t);
      return (n && (ch.includes(n) || (mg && mg.includes(n)))) || hay.includes(t.toLowerCase());
    });
  }
  function sortRows(list) {
    const keys = new Map(list.map((w) => [w.id, YW.locKey(YD.vehicle(w.vehicleId))]));
    return list.slice().sort((a, b) => {
      if (a.status !== b.status) return a.status === 'todo' ? -1 : 1;
      if (a.status === 'todo') return String(a.dueDate).localeCompare(String(b.dueDate)) || keys.get(a.id).localeCompare(keys.get(b.id));
      return String(b.doneDate).localeCompare(String(a.doneDate)) || b.id.localeCompare(a.id);
    });
  }
  function filtered() {
    const words = F.q.replace(/　/g, ' ').split(/\s+/).filter(Boolean);
    const base = YD.state.works.filter((w) => !YD.attached(w) && matchWho(w, F.who) && (!F.cat || YW.catOf(w) === F.cat) && matchWords(w, words));
    const counts = Object.fromEntries(STATUS.map(([k]) => [k, base.filter((w) => matchSt(w, k)).length]));
    return { counts, rows: sortRows(base.filter((w) => matchSt(w, F.st))) };
  }
  const selectedIn = (rows) => rows.filter((w) => F.sel.has(w.id));

  function whoSelect() {
    const field = YD.state.staff.filter((s) => s.role === 'field');
    const teams = [...new Set(field.map((s) => s.team))];
    const o = (v, l) => `<option value="${esc(v)}" ${F.who === v ? 'selected' : ''}>${esc(l)}</option>`;
    return `<select class="sel" data-f="who" aria-label="担当">
      ${o('', 'すべての担当')}${o('none', '担当未定')}
      <optgroup label="チーム">${teams.map((t) => o(`team:${t}`, `${t}チーム`)).join('')}</optgroup>
      <optgroup label="人">${YD.state.staff.map((s) => o(s.id, `${s.name}（${s.team}）`)).join('')}</optgroup>
    </select>`;
  }
  function catSelect() {
    const cats = [...new Set(YD.state.items.map((it) => it.cat))];
    return UI.select({ value: F.cat, options: cats.map((c) => [c, c]), blank: 'すべての分類', attrs: { 'data-f': 'cat', 'aria-label': '作業の分類' } });
  }

  function staffSummary() {
    const todo = YD.state.works.filter((w) => w.status === 'todo' && !YD.attached(w));
    const doneToday = YD.state.works.filter((w) => w.status === 'done' && w.doneDate === TODAY && !YD.attached(w));
    const people = YD.state.staff.filter((s) => s.role === 'field' || todo.some((w) => w.assigneeId === s.id));
    // 数字には名前（data-key）を付ける。指示・完了で変わると、前の値から回って弾む。0 の数字は薄くする
    const card = (id, name, sub, avatar, list, done) => {
      const num = (kind, n) => `<b data-key="wkn-${esc(id)}-${kind}" data-tz-pop${n ? '' : ' class="zero"'}>${n}</b>`;
      const late = list.filter(isLate).length;
      const on = F.who === id;
      return `
      <button type="button" class="wk-person ${on ? 'on' : ''}" data-act="who" data-who="${esc(id)}" aria-pressed="${on}">
        ${on ? '<span class="wk-ink" data-key="wk-who-ink" aria-hidden="true"></span>' : ''}
        <span class="row">${avatar}<span><span class="strong">${esc(name)}</span><span class="small muted"> ${esc(sub)}</span></span></span>
        <span class="wk-nums"><span>指示中 ${num('todo', list.length)}</span><span class="${late ? 'late' : ''}">遅れ ${num('late', late)}</span><span>今日完了 ${num('done', done)}</span></span>
      </button>`;
    };
    const cells = people.map((s) => card(s.id, s.name, s.team, UI.avatar(s.id), todo.filter((w) => w.assigneeId === s.id), doneToday.filter((w) => w.assigneeId === s.id).length));
    const none = todo.filter((w) => !w.assigneeId);
    if (none.length) cells.push(card('none', '担当未定', '', '<span class="avatar wk-noone">?</span>', none, 0));
    return cells.join('');
  }

  function rowHtml(w) {
    const v = YD.vehicle(w.vehicleId) || {};
    const it = YD.item(w.itemCode) || {};
    const on = F.sel.has(w.id);
    const date = w.status === 'done'
      ? `<span class="small muted">完了</span> ${fmtDate(w.doneDate)}`
      : `<span class="${isLate(w) ? 'red strong' : ''}">${fmtDate(w.dueDate)}</span>`;
    // 部品代が別に付いている工賃は、合計を出す。部品代がまだなら、その金額を入れるボタンにする
    const parts = YD.attachedOf(w);
    const noPrice = parts.find((p) => !p.amount);
    const full = YD.fullAmount(w);
    const amount = noPrice && !w.invoiceId
      ? `<button type="button" class="btn btn-sm wk-need" data-act="price" data-id="${esc(noPrice.id)}">部品代を入れる</button>`
      : parts.length ? `<span class="strong">${yen(full)}</span><div class="small muted">工賃 ${yen(w.amount)}</div>`
      : it.mode === 'manual' && !w.invoiceId
      ? `<button type="button" class="btn btn-sm ${w.amount ? 'btn-quiet' : 'wk-need'}" data-act="price" data-id="${esc(w.id)}">${w.amount ? yen(w.amount) : '金額を入れる'}</button>`
      : yen(w.amount);
    return `<tr data-go="#/vehicle/${esc(v.id)}" data-wkey="wk-${esc(w.id)}" class="${on ? 'sel' : ''}">
      <td class="c"><label class="wk-ck"><input type="checkbox" data-wid="${esc(w.id)}" ${on ? 'checked' : ''} ${w.invoiceId ? 'disabled' : ''} aria-label="${esc(`${v.chassis} ${w.name} を選ぶ`)}"></label></td>
      <td class="nowrap">${date}</td>
      <td>${UI.chassis(v.chassis)}<div class="small muted">${esc(YW.customerName(v))}</div></td>
      <td class="nowrap">${esc(YD.modelName(v))}</td>
      <td class="wk-loc">${YW.locCell(v)}</td>
      <td class="wk-work">${esc(w.name)}${w.qty > 1 ? ` <span class="muted">×${w.qty}</span>` : ''}${w.note ? `<div class="small muted">${esc(w.note)}</div>` : ''}${YWP.lines(w)}</td>
      <td>${UI.avatar(w.assigneeId, true)}</td>
      <td>${UI.workStatus(w)}</td>
      <td class="num">${amount}</td>
    </tr>`;
  }

  function bulkBar(sel) {
    const todo = sel.filter((w) => w.status === 'todo');
    const done = sel.filter((w) => w.status === 'done' && !w.invoiceId);
    return `<div class="wk-bulk ${sel.length ? 'on' : ''}">
      <span class="wk-bulk-text">${sel.length ? `<b data-key="wk-sel-n" data-tz-pop>${sel.length}件</b>を選んでいます` : '左のチェックで選ぶと、まとめて担当を割り当てたり完了にしたりできます'}</span>
      ${UI.btn('担当を割り当てる', { act: 'assign', icon: 'users', attrs: { disabled: !sel.length } })}
      ${UI.btn('完了にする', { act: 'done', kind: 'primary', icon: 'check', attrs: { disabled: !todo.length } })}
      ${UI.btn('未完了に戻す', { act: 'reopen', attrs: { disabled: !done.length } })}
      ${UI.btn('指示を取り消す', { act: 'remove', kind: 'quiet', attrs: { disabled: !todo.length } })}
      ${sel.length ? UI.btn('選ぶのをやめる', { act: 'clearSel', kind: 'quiet' }) : ''}
    </div>`;
  }

  // ---- ダイアログ ----
  function assignDialog(list) {
    UI.modal({
      title: `${list.length}件の担当を割り当てる`,
      body: `<div data-err></div>${UI.field('担当', YW.staffSelect('who', '', { blank: '担当を外す（未定にする）' }))}`,
      actions: [
        { label: 'やめる' },
        {
          label: '割り当てる', kind: 'primary', onClick: (close, el) => {
            const who = UI.form(el).who || null;
            const name = who ? YD.staff(who).name : '未定';
            F = { ...F, sel: new Set() };
            YD.batch(() => list.flatMap((w) => [...YD.attachedOf(w), w]).forEach((w, i, all) => YD.updateWork(w.id, { assigneeId: who }, i === all.length - 1 ? `${list.length}件の作業の担当を「${name}」にしました` : null)));
            UI.toast(`${list.length}件の担当を「${name}」にしました`);
          },
        },
      ],
    });
  }

  const resultSelect = (w) => `<select class="sel" name="res-${esc(w.id)}" aria-label="検査の結果">
      <option value="pass">合格</option>
      ${YW.FAIL_REASONS.map(([r]) => `<option value="fail:${esc(r)}">不合格（${esc(r)}）</option>`).join('')}
      <option value="fail:その他">不合格（その他）</option>
    </select>`;

  function completeDialog(picked) {
    // 金額の決まっていない部品代があれば、工賃の下に並べて金額を聞く
    const list = picked.flatMap((w) => [w, ...YD.attachedOf(w).filter((p) => !p.amount)]);
    const lines = list.map((w) => {
      const v = YD.vehicle(w.vehicleId) || {};
      const it = YD.item(w.itemCode) || {};
      let extra = '';
      if (YW.isInspection(w.itemCode)) extra = resultSelect(w);
      else if (it.mode === 'manual' && !w.amount) extra = UI.input({ name: `price-${w.id}`, type: 'number', placeholder: '単価（円）', attrs: { min: 0, inputmode: 'numeric', 'aria-label': '単価' } });
      return `<li class="wk-done-line"><div>${UI.chassis(v.chassis)} <span class="strong">${esc(w.name)}</span>${w.qty > 1 ? ` ×${w.qty}` : ''}<div class="small muted">${esc(YD.modelName(v))}・${esc(YW.locText(v))}</div></div>${extra ? `<div class="wk-done-extra">${extra}</div>` : ''}</li>`;
    }).join('');
    const hasIns = list.some((w) => YW.isInspection(w.itemCode));
    const hasPrice = list.some((w) => !YW.isInspection(w.itemCode) && (YD.item(w.itemCode) || {}).mode === 'manual' && !w.amount);
    UI.modal({
      title: `${picked.length}件を完了にする`,
      wide: true,
      body: `<div data-err></div>
        <div class="form-grid">${UI.field('完了日', UI.input({ name: 'date', type: 'date', value: TODAY, attrs: { max: TODAY } }), '請求書には完了日の順に載ります')}</div>
        ${hasIns ? '<p class="note" style="margin-top:12px">検査の作業は結果も選んでください。不合格にすると「検査と再検査の期限」の画面に出ます。</p>' : ''}
        ${hasPrice ? '<p class="note" style="margin-top:12px">金額がまだ入っていない作業は、ここで単価を入れられます（空のままでも完了にできます）。</p>' : ''}
        <ul class="list-plain wk-done-list">${lines}</ul>`,
      actions: [
        { label: 'やめる' },
        {
          label: '完了にする', kind: 'primary', onClick: (close, el) => {
            const f = UI.form(el);
            const errs = [];
            if (!f.date) errs.push('完了日を入れてください。');
            if (f.date > TODAY) errs.push('完了日に今日より後の日付は入れられません。');
            const prices = list.map((w) => [w, f[`price-${w.id}`]]).filter(([, p]) => p !== undefined && p !== '');
            if (prices.some(([, p]) => !(Number(p) >= 0))) errs.push('単価は0以上の数で入れてください。');
            YW.showErr(el, errs);
            if (errs.length) return false;
            const warns = prices.flatMap(([w, p]) => YD.checkAmount(w.itemCode, YD.cls(YD.vehicle(w.vehicleId) || {}), Number(p), w.qty).warnings.map((m) => `${w.name}: ${m}`));
            const run = () => {
              F = { ...F, sel: new Set() };
              YD.batch(() => list.forEach((w) => {
                const p = f[`price-${w.id}`];
                if (p !== undefined && p !== '') YD.updateWork(w.id, { unitPrice: Math.round(Number(p)) });
                const res = f[`res-${w.id}`];
                if (res) YD.addInspection(w.vehicleId, { date: f.date, result: res === 'pass' ? 'pass' : 'fail', reason: res === 'pass' ? '' : res.slice(5), type: YW.inspectionName(w.itemCode) });
                YD.completeWork(w.id, { date: f.date });
              }));
              close();
              UI.toast(`${picked.length}件を完了にしました（完了日 ${fmtDate(f.date)}）`);
            };
            if (!warns.length) { run(); return false; }
            UI.confirm({ title: '金額を確かめてください', message: `${warns.map(esc).join('<br>')}<br><br>このまま完了にしますか。`, ok: 'このまま完了にする' }).then((yes) => { if (yes) run(); });
            return false;
          },
        },
      ],
    });
  }

  function priceDialog(id) {
    const w = YD.work(id);
    if (!w) return;
    const v = YD.vehicle(w.vehicleId) || {};
    const c = YD.cls(v);
    const check = (el) => {
      const f = UI.form(el);
      const res = YD.checkAmount(w.itemCode, c, Math.round(Number(f.price || 0)), Number(f.qty || 1));
      el.querySelector('[data-info]').innerHTML = `${res.median ? `<p class="small muted">これまでの${esc(YD.clsLabel(c))}の「${esc(w.name)}」は ${yen(res.median)} 前後です（${res.count}件）。</p>` : ''}${res.warnings.length ? `<div class="note note-warn">${UI.icon('alert', 16)} ${res.warnings.map(esc).join('<br>')}</div>` : ''}`;
      return res;
    };
    UI.modal({
      title: '金額を入れる',
      body: `<div data-err></div><p style="margin-bottom:12px">${UI.chassis(v.chassis)} <span class="strong">${esc(w.name)}</span> <span class="muted">${esc(YD.modelName(v))}</span></p>
        <div class="form-grid">
          ${UI.field('単価（円・税抜）', UI.input({ name: 'price', type: 'number', value: w.unitPrice || '', attrs: { min: 0, inputmode: 'numeric' } }))}
          ${UI.field('数量', UI.input({ name: 'qty', type: 'number', value: w.qty, attrs: { min: 1, inputmode: 'numeric' } }))}
        </div><div data-info style="margin-top:12px"></div>`,
      mount(el) { el.addEventListener('input', () => check(el)); check(el); },
      actions: [
        { label: 'やめる' },
        {
          label: '保存する', kind: 'primary', onClick: (close, el) => {
            const f = UI.form(el);
            const price = Math.round(Number(f.price));
            const qty = Number(f.qty);
            const errs = [];
            if (f.price === '' || !(price >= 0)) errs.push('単価を0以上の数で入れてください。');
            if (!Number.isInteger(qty) || qty < 1) errs.push('数量は1以上の整数で入れてください。');
            YW.showErr(el, errs);
            if (errs.length) return false;
            const run = () => { YD.updateWork(w.id, { unitPrice: price, qty }, `${v.chassis} の「${w.name}」の金額を ${yen(price * qty)} にしました`); close(); UI.toast(`「${w.name}」の金額を ${yen(price * qty)} にしました`); };
            const res = check(el);
            if (res.ok) { run(); return false; }
            UI.confirm({ title: '金額を確かめてください', message: `${res.warnings.map(esc).join('<br>')}<br><br>このまま保存しますか。`, ok: 'このまま保存する' }).then((yes) => { if (yes) run(); });
            return false;
          },
        },
      ],
    });
  }

  function statusText(w) {
    if (w.invoiceId) return '請求済';
    if (w.status === 'done') return '完了';
    return isLate(w) ? '遅れ' : '指示中';
  }

  App.page('works', {
    title: '作業の指示と完了',
    render(params) {
      const urlChanged = syncQuery(params);
      deferKeys = quiet || urlChanged;
      quiet = false;
      const { counts, rows } = filtered();
      const shown = rows.slice(0, F.limit);
      const sel = selectedIn(rows);
      const selectable = shown.filter((w) => !w.invoiceId);
      const allOn = selectable.length > 0 && selectable.every((w) => F.sel.has(w.id));
      const total = rows.reduce((s, w) => s + YD.fullAmount(w), 0);
      const filtering = F.who || F.cat || F.q;
      const table = rows.length ? `
        <div class="tbl-wrap"><table class="tbl wk-tbl">
          <thead><tr>
            <th class="c"><label class="wk-ck"><input type="checkbox" data-all ${allOn ? 'checked' : ''} aria-label="表示している作業をすべて選ぶ"></label></th>
            <th>予定日</th><th>車体番号</th><th>車種</th><th>置き場所</th><th>作業</th><th>担当</th><th>状態</th><th class="num">金額</th>
          </tr></thead>
          <tbody>${shown.map(rowHtml).join('')}</tbody>
        </table></div>
        <div class="tbl-foot"><span>${rows.length}件のうち ${shown.length}件を表示・金額の合計 ${yen(total)}（税抜）</span>
          ${rows.length > shown.length ? UI.btn(`さらに ${Math.min(STEP, rows.length - shown.length)}件を表示`, { act: 'more', kind: 'quiet' }) : ''}</div>`
        : UI.empty(F.st === 'late' ? '予定日を過ぎた作業はありません' : '条件に合う作業はありません');
      return `
        ${UI.head({
          title: '作業の指示と完了',
          sub: '作業を指示すると現場の画面に出ます。現場で「終わった」を押すと、ここも完了になります。',
          actions: `${UI.btn('表をCSVで保存', { act: 'csv', icon: 'export' })}${UI.btn('作業を指示する', { act: 'open', kind: 'primary', icon: 'plus' })}`,
        })}
        ${UI.card({ title: '担当ごとの件数', sub: '押すとその人の作業だけを表示します。もう一度押すと元に戻ります。', body: `<div class="wk-staff">${staffSummary()}</div>` })}
        <section class="card wk-list">
          <div class="wk-tabs">${UI.tabs(STATUS.map(([k, l]) => [k, l, counts[k]]), F.st, 'wst')}</div>
          <div class="wk-filters">
            <label class="field"><span class="field-label">担当</span>${whoSelect()}</label>
            <label class="field"><span class="field-label">作業の分類</span>${catSelect()}</label>
            <label class="field wk-q"><span class="field-label">言葉</span><input id="wk-q" class="inp" type="search" value="${esc(F.q)}" placeholder="車体番号の下5桁・得意先名" autocomplete="off"></label>
            ${filtering ? UI.btn('条件を消す', { act: 'clear', kind: 'quiet', icon: 'close' }) : ''}
          </div>
          ${bulkBar(sel)}
          ${table}
        </section>`;
    },
    mount(root) {
      const page = root.querySelector('.page');
      // 行の名前付け。絞り込みを変えた描き直しのときは、つなぎ合わせが済んだあとに付ける（次の完了・指示から効く）
      const keyRows = () => page.querySelectorAll('tr[data-wkey]').forEach((tr) => tr.setAttribute('data-key', tr.dataset.wkey));
      if (deferKeys) setTimeout(keyRows, 0); else keyRows();
      page.querySelectorAll('[data-tab-wst]').forEach((b) => b.addEventListener('click', () => set({ st: b.dataset.tabWst, limit: STEP })));
      page.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t.matches('[data-wid]')) {
          const next = new Set(F.sel);
          if (t.checked) next.add(t.dataset.wid); else next.delete(t.dataset.wid);
          set({ sel: next });
        } else if (t.matches('[data-all]')) {
          const ids = filtered().rows.slice(0, F.limit).filter((w) => !w.invoiceId).map((w) => w.id);
          const next = new Set(F.sel);
          ids.forEach((id) => (t.checked ? next.add(id) : next.delete(id)));
          set({ sel: next });
        } else if (t.matches('[data-f]')) {
          set({ [t.dataset.f]: t.value, limit: STEP });
        }
      });
      page.addEventListener('input', (ev) => {
        if (ev.target.id !== 'wk-q') return;
        F = { ...F, q: ev.target.value, limit: STEP };
        quiet = true;
        clearTimeout(timer);
        timer = setTimeout(() => App.render(), 180);
      });
    },
    actions: {
      open() { YW.instruct({ onDone: () => set({ st: 'todo' }) }); },
      who(el) { set({ who: F.who === el.dataset.who ? '' : el.dataset.who, limit: STEP }); },
      clear() { set({ who: '', cat: '', q: '', limit: STEP }); },
      more() { set({ limit: F.limit + STEP }); },
      clearSel() { set({ sel: new Set() }); },
      price(el) { priceDialog(el.dataset.id); },
      assign() {
        const list = selectedIn(filtered().rows).filter((w) => !w.invoiceId);
        if (list.length) assignDialog(list);
      },
      done() {
        const list = selectedIn(filtered().rows).filter((w) => w.status === 'todo');
        if (list.length) completeDialog(list);
      },
      reopen() {
        const list = selectedIn(filtered().rows).filter((w) => w.status === 'done' && !w.invoiceId);
        if (!list.length) return;
        UI.confirm({ title: '未完了に戻す', message: `${list.length}件を指示中に戻します。検査の作業を戻しても、入れた検査の結果は残ります。`, ok: '戻す' }).then((yes) => {
          if (!yes) return;
          F = { ...F, sel: new Set() };
          YD.batch(() => list.forEach((w) => YD.reopenWork(w.id)));
          UI.toast(`${list.length}件を指示中に戻しました`);
        });
      },
      remove() {
        const list = selectedIn(filtered().rows).filter((w) => w.status === 'todo');
        if (!list.length) return;
        UI.confirm({ title: '指示を取り消す', message: `指示中の作業 ${list.length}件を取り消します。現場の画面からも消えます。`, ok: '取り消す', danger: true }).then((yes) => {
          if (!yes) return;
          F = { ...F, sel: new Set() };
          YD.batch(() => list.forEach((w) => YD.removeWork(w.id)));
          UI.toast(`${list.length}件の指示を取り消しました`);
        });
      },
      csv() {
        const { rows } = filtered();
        const head = ['予定日', '完了日', '車体番号', '車種', '得意先', '置き場所', '作業', '数量', '単価', '金額', '担当', '状態', 'メモ'];
        const body = rows.flatMap((w) => [w, ...YD.attachedOf(w)]).map((w) => {
          const v = YD.vehicle(w.vehicleId) || {};
          return [w.dueDate || '', w.doneDate || '', v.chassis, YD.modelName(v), YW.customerName(v), YW.locText(v), w.name, w.qty, w.unitPrice, w.amount, (YD.staff(w.assigneeId) || {}).name || '', statusText(w), w.note];
        });
        YX.csv(`作業一覧_${TODAY}.csv`, [head, ...body]);
        UI.toast(`${rows.length}件をCSVで保存しました`);
      },
    },
  });
})();
