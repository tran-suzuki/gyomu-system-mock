// 搬入・入荷予定（#/intake）。
//   今日の入荷予定       … 予定日が今日まで（過ぎたものも）の車。「搬入」で置き場所を選んで搬入にする
//   予定にない車を受け付ける … その場で車を登録する（書類の読み取りも使える）
//   入荷予定を取り込む     … 大手の得意先からメールで届く入荷予定のファイル（CSV）を読み込む
(() => {
  const { esc, fmtDate, TODAY } = YU;
  const TABS = ['today', 'walkin', 'import'];
  const COLS = ['管理番号', '車体番号', '車種', '入荷予定日'];
  const st = { tab: 'today', filter: '', picks: new Set(), draft: null, walkErr: null, walkMsg: null, imp: null, impDone: null, impCustomer: '' };
  let seen = null;

  function fromRoute(p) {
    if (p === seen) return;
    seen = p;
    if (TABS.includes(p.query.tab)) st.tab = p.query.tab;
  }
  const custName = (id) => (YD.customer(id) || {}).name || '';
  const pendingToday = () => YD.state.vehicles.filter((v) => v.status === 'planned' && v.plannedDate && v.plannedDate <= TODAY).length;
  // 搬入した直後：数字の札に判子を押す。今日の入荷予定が全部着いた節目だけ、紙吹雪を出す
  async function arriveAndMark(list) {
    const before = pendingToday();
    const done = await YV.arriveVehicles(list);
    if (done) {
      YV.stampAfter('.vh-tiles .tile:nth-child(2)', '搬入');
      if (before > 0 && pendingToday() === 0) YV.celebrate(document.querySelector('.vh-tiles .tile'));
    }
    return done;
  }
  const sortPlanned = (a, b) => String(a.plannedDate).localeCompare(String(b.plannedDate)) || custName(a.customerId).localeCompare(custName(b.customerId)) || String(a.mgmtNo).localeCompare(String(b.mgmtNo));

  // ---- 今日の入荷予定 ----
  function renderToday() {
    const s = YD.state;
    const planned = s.vehicles.filter((v) => v.status === 'planned');
    const base = st.filter ? YS.search(st.filter, { status: 'planned' }) : planned.slice().sort(sortPlanned);
    const today = base.filter((v) => v.plannedDate && v.plannedDate <= TODAY);
    const later = planned.filter((v) => !v.plannedDate || v.plannedDate > TODAY).sort(sortPlanned);
    const arrived = s.vehicles.filter((v) => v.status === 'in' && v.inDate === TODAY).sort((a, b) => b.id.localeCompare(a.id));
    [...st.picks].forEach((id) => { const v = YD.vehicle(id); if (!v || v.status !== 'planned') st.picks.delete(id); });
    const allOn = today.length && today.every((v) => st.picks.has(v.id));
    const rowKey = (v, withPick) => (withPick && st.filter ? '' : `data-key="plan-${esc(v.id)}"`);
    const row = (v, withPick) => `<tr class="${st.picks.has(v.id) ? 'sel' : ''}" ${rowKey(v, withPick)}>
      ${withPick ? `<td class="c"><input type="checkbox" data-in-pick="${esc(v.id)}" ${st.picks.has(v.id) ? 'checked' : ''} aria-label="${esc(v.chassis)} を選ぶ"></td>` : ''}
      <td><a href="#/vehicle/${esc(v.id)}">${UI.chassis(v.chassis)}</a></td>
      <td class="vh-model">${esc(YD.modelName(v))}<div class="small muted">${esc(YD.maker(v))}</div></td>
      <td class="vh-cust">${esc(custName(v.customerId))}</td>
      <td class="nowrap">${v.mgmtNo ? esc(v.mgmtNo) : '<span class="muted">—</span>'}</td>
      <td class="nowrap">${fmtDate(v.plannedDate)} ${v.plannedDate < TODAY ? UI.badge('予定日を過ぎています', 'red') : ''}</td>
      <td>${v.source === 'file' ? UI.badge('ファイル', 'blue') : UI.badge('手入力', 'gray')}</td>
      <td class="nowrap">${UI.btn('搬入', { act: 'arrive', kind: withPick ? 'primary' : 'ghost', icon: 'truckIn', attrs: { 'data-id': v.id } })}</td>
    </tr>`;
    const head = (withPick) => `<thead><tr>${withPick ? `<th class="c"><input type="checkbox" id="in-all" ${allOn ? 'checked' : ''} aria-label="すべて選ぶ"></th>` : ''}<th>車体番号</th><th>車種</th><th>得意先</th><th>管理番号</th><th>入荷予定日</th><th>登録</th><th></th></tr></thead>`;

    const todayCard = UI.card({
      title: '今日の入荷予定',
      sub: '車が着いたら「搬入」を押して、置き場所を選びます。下5桁で絞り込むと早く見つかります。',
      cls: 'flush',
      body: `
        <div class="vh-cardpad">
          <div class="vh-searchbox vh-searchbox-sm">${UI.icon('search', 18)}<input id="in-filter" class="vh-search" type="search" value="${esc(st.filter)}" placeholder="下5桁・得意先・管理番号で絞り込む" autocomplete="off" aria-label="入荷予定を絞り込む"></div>
          <div class="vh-selbar vh-selbar-plain"><span class="strong" data-key="in-selcount" data-tz-pop>選んだ車 ${st.picks.size}台</span>${UI.btn('選んだ車をまとめて搬入する', { act: 'arrive-picked', kind: 'primary', icon: 'truckIn', attrs: { disabled: !st.picks.size } })}</div>
        </div>
        ${today.length ? `<div class="tbl-wrap vh-arrive-tbl"><table class="tbl">${head(true)}<tbody>${today.map((v) => row(v, true)).join('')}</tbody></table></div>`
          : UI.empty(st.filter ? '当てはまる入荷予定はありません。予定にない車なら「予定にない車を受け付ける」から登録してください。' : '今日の入荷予定は、すべて搬入済みです。')}`,
    });
    const laterCard = UI.card({
      title: '明日以降の入荷予定',
      sub: '予定より早く着いたときも、ここから搬入できます。',
      cls: 'flush',
      body: later.length ? `<div class="tbl-wrap"><table class="tbl">${head(false)}<tbody>${later.map((v) => row(v, false)).join('')}</tbody></table></div>` : UI.empty('明日以降の入荷予定はありません'),
    });
    const arrivedCard = UI.card({
      title: `今日搬入した車（${arrived.length}台）`,
      cls: 'flush',
      body: arrived.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>車体番号</th><th>車種</th><th>得意先</th><th>置き場所</th></tr></thead><tbody>
        ${arrived.map((v) => `<tr data-go="#/vehicle/${esc(v.id)}" data-key="arr-${esc(v.id)}"><td>${UI.chassis(v.chassis)}</td><td class="vh-model">${esc(YD.modelName(v))}</td><td class="vh-cust">${esc(custName(v.customerId))}</td>
          <td class="nowrap">${v.location ? esc(v.location) : `<span class="red">未定</span> ${UI.btn('決める', { act: 'place', kind: 'quiet', attrs: { 'data-id': v.id } })}`}</td></tr>`).join('')}
        </tbody></table></div>` : UI.empty('今日はまだ搬入していません'),
    });
    return `<div class="stack">${todayCard}${laterCard}${arrivedCard}</div>`;
  }

  // ---- 予定にない車を受け付ける ----
  const freshDraft = (customerId = '') => ({
    customerId, chassis: '', modelId: '', modelAuto: true, nm: {}, mgmtNo: '', location: '', locTouched: false,
    onsite: false, onsitePlace: '', inDate: TODAY, memo: '', read: null,
  });
  const draft = () => { if (!st.draft) st.draft = freshDraft(); return st.draft; };
  function findDup(chassis) {
    const n = YS.norm(YV.cleanChassis(chassis));
    if (n.length < 6) return null;
    return YD.state.vehicles.find((v) => v.status !== 'out' && YS.norm(v.chassis) === n) || null;
  }
  // 車体番号から車種を自動で選ぶ（車種を手で選んだ後は変えない）
  function applyAuto(d) {
    if (!d.modelAuto) return;
    const m = YV.modelByChassis(d.chassis);
    const s = YV.cleanChassis(d.chassis);
    if (m) { d.modelId = m.id; return; }
    if (s.includes('-') && s.split('-')[0].length >= 2 && s.split('-')[1].length >= 3) {
      d.modelId = '__new';
      d.nm = { ...d.nm, prefix: s.split('-')[0] };
    } else d.modelId = '';
  }
  function renderWalk() {
    const d = draft();
    const s = YD.state;
    const c = YD.customer(d.customerId);
    const m = d.modelId && d.modelId !== '__new' ? YD.model(d.modelId) : null;
    const cls = m ? m.cls : d.modelId === '__new' ? (d.nm.cls || 'car') : 'car';
    const loc = d.locTouched ? d.location : YV.suggestLocation(cls);
    const dup = findDup(d.chassis);
    const head = YV.cleanChassis(d.chassis).split('-')[0];
    let chHint = '型式とハイフンを含めて入れてください（例: NHP10-1234567）。';
    if (dup) {
      chHint = `<span class="red">この車体番号はすでに登録されています（${esc(YV.statusText(dup))}・${esc(custName(dup.customerId))}）。</span> <a href="#/vehicle/${esc(dup.id)}">開く</a>`;
      if (dup.status === 'planned') chHint += ` ${UI.btn('入荷予定のこの車を搬入する', { act: 'arrive', kind: 'quiet', attrs: { 'data-id': dup.id } })}`;
    }
    let mHint = 'メーカーは車種から決まります。';
    if (d.modelAuto && m) mHint = `車体番号の頭「${esc(m.prefix)}」から「${esc(m.maker)} ${esc(m.name)}」を選びました。`;
    if (d.modelAuto && d.modelId === '__new') mHint = `<span class="red">型式「${esc(head)}」は登録にありません。</span>車種を選ぶか、下の欄で新しい車種を追加してください。`;
    const custs = [...s.customers].map((x) => [x.id, x.name]);
    const today = s.vehicles.filter((v) => v.source === 'manual' && !v.plannedDate && v.inDate === TODAY && (v.status === 'in' || v.status === 'onsite')).sort((a, b) => b.id.localeCompare(a.id));
    const msg = st.walkMsg ? `<div class="note note-green row vh-gap16" data-key="walk-msg">${UI.icon('check', 16)}<span><b>${esc(st.walkMsg.chassis)}</b> を受け付けました（${esc(st.walkMsg.place)}）。${st.walkMsg.fixes.length ? `車体番号は決まりに合わせて直しました: ${esc(st.walkMsg.fixes.join(' / '))}` : ''}</span><a class="btn btn-sm btn-quiet" href="#/vehicle/${esc(st.walkMsg.id)}">詳細を開く</a></div>` : '';
    const err = st.walkErr ? `<div class="note note-red vh-gap">${st.walkErr.map(esc).join('<br>')}</div>` : '';

    const form = `<div data-walk>
      <div class="form-grid">
        ${UI.field('得意先', UI.select({ name: 'customerId', value: d.customerId, options: custs, blank: '選んでください', attrs: { id: 'wk-c' } }))}
        ${UI.field(`管理番号${c && c.mgmtNo ? '（この得意先は必須）' : ''}`, UI.input({ name: 'mgmtNo', value: d.mgmtNo, placeholder: c && c.mgmtNo ? `例: ${c.mgmtPrefix || ''}4500` : 'なければ空のまま', attrs: { id: 'wk-mg' } }), c && c.mgmtNo ? '請求書に得意先の管理番号を載せます。' : '')}
        <div class="wide vh-walk-ch">
          ${UI.field('車体番号', `<input class="inp vh-chinp" name="chassis" id="wk-ch" value="${esc(d.chassis)}" placeholder="例: NHP10-1234567" autocomplete="off" autocapitalize="characters">`, chHint)}
          <div class="row vh-gap"><label class="btn btn-ghost vh-filebtn" tabindex="0">${UI.icon('doc', 16)}<span>書類を読み取る</span><input type="file" id="wk-file" accept="image/*,application/pdf" hidden></label>
            <span class="small muted">搬入伝票や輸出抹消の書類を撮った画像から、車体番号を読み取ります。</span></div>
          <div data-walk-read>${d.read ? `<div class="note note-blue small vh-gap">読み取ったままの文字 <code>${esc(d.read.raw)}</code> → <b>${esc(d.read.chassis)}</b>${d.read.fixes.length ? `<br>${d.read.fixes.map(esc).join('<br>')}` : ''}</div>` : ''}</div>
        </div>
        <div class="wide">${YV.modelField(d.modelId, { hint: `<span data-model-hint>${mHint}</span>`, nm: d.nm })}</div>
        <div class="wide"><label class="check"><input type="checkbox" name="onsite" id="wk-onsite" ${d.onsite ? 'checked' : ''}> 出張作業（車は預からず、出張先で作業する）</label></div>
        ${d.onsite ? UI.field('出張先', UI.input({ name: 'onsitePlace', value: d.onsitePlace, placeholder: '例: 得意先の敷地内', attrs: { id: 'wk-op' } }))
          : UI.field('置き場所（ロケーション番号）', `<select class="sel" name="location" id="wk-loc">${YV.locOptions(loc, { cls, blank: 'あとで決める' })}</select>`, cls === 'truck' ? 'トラックは奥（E・F エリア）の空きを先に出しています。' : '空きのある区画を先に出しています。')}
        ${UI.field(d.onsite ? '受付日' : '搬入日', UI.input({ name: 'inDate', type: 'date', value: d.inDate, attrs: { id: 'wk-date', max: TODAY } }))}
        <div class="wide">${UI.field('メモ', UI.input({ name: 'memo', value: d.memo, placeholder: '例: 搬入伝票は紙で受け取り', attrs: { id: 'wk-memo' } }))}</div>
      </div>
      ${err}
      <div class="row vh-gap16">${UI.btn(d.onsite ? '出張作業として受け付ける' : '受け付けて搬入にする', { act: 'walk-save', kind: 'primary', icon: 'check' })}${UI.btn('入力を消す', { act: 'walk-clear', kind: 'quiet' })}</div>
    </div>`;
    return `${msg}<div class="grid g-side">
      ${UI.card({ title: '予定にない車を受け付ける', sub: '事前の連絡なしで着いた車を、その場で登録します。', body: form })}
      ${UI.card({
        title: `今日受け付けた予定にない車（${today.length}台）`,
        cls: 'flush',
        body: today.length ? `<ul class="list-plain vh-cardpad">${today.map((v) => `<li class="row-between" data-key="walk-${esc(v.id)}"><a href="#/vehicle/${esc(v.id)}">${UI.chassis(v.chassis)}</a><span class="small muted">${esc(YD.modelName(v))}・${esc(custName(v.customerId))}・${esc(YV.place(v))}</span></li>`).join('')}</ul>` : UI.empty('まだありません'),
      })}
    </div>`;
  }

  // ---- 入荷予定を取り込む ----
  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const s = String(text).replace(/^﻿/, '');
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      if (quoted) {
        if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',' || ch === '\t') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && s[i + 1] === '\n') i += 1;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  }
  function parseDate(raw) {
    const t = String(raw || '').normalize('NFKC').trim();
    if (!t) return null;
    const pad = (n) => String(n).padStart(2, '0');
    const ok = (y, m, d) => { const s = `${y}-${pad(m)}-${pad(d)}`; return YU.ymdOf(YU.parse(s)) === s ? s : null; };
    let m = t.match(/^(\d{4})[/\-.年](\d{1,2})[/\-.月](\d{1,2})/);
    if (m) return ok(+m[1], +m[2], +m[3]);
    m = t.match(/^(\d{1,2})[/\-.月](\d{1,2})日?$/);
    if (m) {
      const ty = +TODAY.slice(0, 4);
      return ok(+m[1] < +TODAY.slice(5, 7) - 6 ? ty + 1 : ty, +m[1], +m[2]);
    }
    if (/^\d{5}$/.test(t)) return YU.addDays('1899-12-30', Number(t)); // Excel の日付（通し番号）
    return null;
  }
  function buildImport(text, fileName, customerId, received = '') {
    const table = parseCsv(text);
    let idx = { mgmt: 0, chassis: 1, model: 2, date: 3 };
    if (table.length && table[0].some((c) => /車体|車台/.test(c))) {
      const head = table.shift();
      const find = (re, d) => { const i = head.findIndex((c) => re.test(c)); return i >= 0 ? i : d; };
      idx = { mgmt: find(/管理/, 0), chassis: find(/車体|車台/, 1), model: find(/車種|モデル/, 2), date: find(/予定|入荷|日付/, 3) };
    }
    const seenNo = new Set();
    const newModels = {};
    const rows = table.map((r, i) => {
      const chassis = YV.cleanChassis(r[idx.chassis] || '');
      const modelName = String(r[idx.model] || '').trim();
      const dateRaw = r[idx.date] || '';
      const date = parseDate(dateRaw);
      const row = {
        line: i + 1, mgmtNo: String(r[idx.mgmt] || '').trim(), chassis, modelName, plannedDate: date || TODAY,
        dateNote: date ? '' : dateRaw ? `日付「${dateRaw}」が読めないため今日にしました` : '日付が無いため今日にしました',
        modelId: '', newKey: '', dup: null, dupInFile: false, error: '',
      };
      if (!chassis) { row.error = '車体番号がありません'; return row; }
      const n = YS.norm(chassis);
      row.dup = YD.state.vehicles.find((v) => v.status !== 'out' && YS.norm(v.chassis) === n) || null;
      row.dupInFile = seenNo.has(n);
      seenNo.add(n);
      const m = YV.modelByChassis(chassis) || YD.state.models.find((x) => x.name === modelName) || null;
      if (m) row.modelId = m.id;
      else {
        const prefix = chassis.includes('-') ? chassis.split('-')[0] : '';
        row.newKey = `${modelName}|${prefix}`;
        if (!newModels[row.newKey]) newModels[row.newKey] = { name: modelName || prefix || '名前のない車種', prefix, maker: '', cls: 'car' };
      }
      return row;
    });
    return { fileName, received, customerId, rows, newModels, off: new Set() };
  }
  const mailCustomer = () => YD.state.customers.find((c) => c.name === 'ミナテック商会') || YD.state.customers.find((c) => c.bulk) || YD.state.customers[0];
  // メールで届いた入荷予定（Excel から書き出した CSV）の中身
  function mailCsv() {
    const c = mailCustomer();
    const d1 = YV.nextWorkday(TODAY);
    const slash = (d) => d.replace(/-/g, '/');
    const again = YD.state.vehicles.find((v) => v.customerId === c.id && v.status === 'planned') || YD.state.vehicles.find((v) => v.customerId === c.id && v.status === 'in');
    const rows = [
      COLS,
      ['MT4351', 'NHP10-3318204', 'アクア', slash(TODAY)],
      ['MT4352', 'ZVW50-6620417', 'プリウス', slash(TODAY)],
      ['MT4354', 'GK3-1180352', 'フィット', slash(TODAY)],
      ...(again ? [[again.mgmtNo, again.chassis, YD.modelName(again), slash(again.plannedDate || TODAY)]] : []),
      ['MT4356', 'MR52S-104588', 'ハスラー', slash(d1)],
      ['', 'DA17V-552019', 'エブリイ', slash(d1)],
      ['MT4358', 'FBA20-576330', 'キャンター', slash(d1)],
      ['MT4359', 'TRH200-0249117', 'ハイエース', slash(d1)],
    ];
    return rows.map((r) => r.join(',')).join('\r\n');
  }
  const canImport = (r) => !r.error && !r.dup && !r.dupInFile;

  function renderImport() {
    const s = YD.state;
    const bulk = s.customers.filter((c) => c.bulk);
    const custOpts = [...bulk.map((c) => [c.id, `${c.name}（メールで届く）`]), ...s.customers.filter((c) => !c.bulk).map((c) => [c.id, c.name])];
    if (!st.impCustomer) st.impCustomer = (bulk[0] || s.customers[0]).id;
    const done = st.impDone ? `<div class="note note-green row vh-gap16" data-key="imp-done">${UI.icon('check', 16)}<span>${esc(st.impDone.text)}</span>${UI.btn('今日の入荷予定を見る', { act: 'to-today', kind: 'quiet' })}</div>` : '';
    if (!st.imp) {
      const mc = mailCustomer();
      return `${done}${UI.card({
        title: '入荷予定のファイルを読み込む',
        sub: '大手の得意先からメールで届く入荷予定（Excel から CSV で保存したもの）を読み込んで、まとめて入荷予定に入れます。',
        body: `
          <div class="vh-imp-start">
            <div class="vh-imp-row">
              ${UI.field('どの得意先のファイルか', UI.select({ value: st.impCustomer, options: custOpts, attrs: { id: 'in-imp-c' } }))}
              <label class="btn btn-primary vh-filebtn" tabindex="0">${UI.icon('upload', 16)}<span>届いたファイルを選ぶ</span><input type="file" id="in-file" accept=".csv,.txt,text/csv,.xlsx,.xls" hidden></label>
            </div>
            <div class="vh-mail">
              <div class="vh-mail-head small muted">届いているメール</div>
              <div class="vh-mail-row">
                ${UI.icon('doc', 18)}
                <div class="vh-mail-text"><b>${esc(mc.name)}</b>「入荷予定のご連絡」<div class="small muted">${fmtDate(TODAY)} 8:15 受信・添付 入荷予定_${TODAY.slice(5).replace('-', '')}.csv</div></div>
                ${UI.btn('メールで届いたファイルを開く', { act: 'imp-mail', icon: 'upload' })}
              </div>
            </div>
            <div data-imp-progress></div>
            <div class="note small">列の並び: <b>${COLS.join('、')}</b>。1行目が見出しでも、見出しなしでも読めます。Excel のファイルは「名前を付けて保存」で CSV にしてから選んでください。
              <div class="vh-gap">${UI.btn('取り込み用の列の形をダウンロード', { act: 'imp-template', kind: 'quiet', icon: 'export' })}</div></div>
          </div>`,
      })}`;
    }
    const imp = st.imp;
    const cust = YD.customer(imp.customerId);
    const rows = imp.rows.map((r) => ({ ...r, mgmtMissing: !!(cust && cust.mgmtNo && !r.mgmtNo) }));
    const will = rows.filter((r) => canImport(r) && !imp.off.has(r.line));
    const nDup = rows.filter((r) => r.dup || r.dupInFile).length;
    const newKeys = [...new Set(rows.filter((r) => canImport(r) && r.newKey).map((r) => r.newKey))];
    const nMg = rows.filter((r) => canImport(r) && r.mgmtMissing).length;
    const judge = (r) => {
      const b = [];
      if (r.error) b.push(UI.badge(r.error, 'red'));
      if (r.dup) b.push(`${UI.badge('重複', 'red')} <span class="small muted">登録済み（${esc(YV.statusText(r.dup))}）</span> <a class="small" href="#/vehicle/${esc(r.dup.id)}">開く</a>`);
      else if (r.dupInFile) b.push(`${UI.badge('重複', 'red')} <span class="small muted">ファイルの中に同じ番号があります</span>`);
      if (canImport(r) && r.newKey) b.push(UI.badge('新しい車種', 'purple'));
      if (canImport(r) && r.mgmtMissing) b.push(UI.badge('管理番号なし', 'amber'));
      if (!b.length) b.push(UI.badge('取り込める', 'green'));
      return b.join(' ');
    };
    const modelCell = (r) => {
      if (r.modelId) { const m = YD.model(r.modelId); return `<span class="nowrap">${esc(m.name)}</span><div class="small muted">${esc(m.maker)}</div>`; }
      return `${esc(r.modelName || '—')}<div class="small muted">登録にない車種</div>`;
    };
    const nmBox = newKeys.length ? `<div class="note note-blue vh-gap16"><div class="strong">新しい車種（取り込むと車種の一覧に足します）</div>
      ${newKeys.map((k) => { const nm = imp.newModels[k]; return `<div class="vh-nm-row"><span class="strong">${esc(nm.name)}</span><span class="small muted">型式 ${esc(nm.prefix || 'なし')}</span>
        <input class="inp" data-nm="${esc(k)}" data-nm-f="maker" value="${esc(nm.maker)}" placeholder="メーカー（例: スズキ）" aria-label="${esc(nm.name)} のメーカー">
        <select class="sel" data-nm="${esc(k)}" data-nm-f="cls" aria-label="${esc(nm.name)} の区分"><option value="car" ${nm.cls === 'car' ? 'selected' : ''}>乗用車</option><option value="truck" ${nm.cls === 'truck' ? 'selected' : ''}>トラック</option></select></div>`; }).join('')}</div>` : '';
    return `${done}${UI.card({
      title: `取り込む前の確認: ${imp.fileName}`,
      sub: `${imp.received ? `${esc(imp.received)}・` : ''}${rows.length}行。重複している車は取り込みません。`,
      body: `
        <div class="vh-imp-row">
          ${UI.field('どの得意先のファイルか', UI.select({ value: imp.customerId, options: custOpts, attrs: { id: 'in-imp-c2' } }))}
          <div class="vh-imp-sum">
            <span data-key="imp-will" data-tz-pop>${UI.badge(`取り込む ${will.length}台`, 'green')}</span>
            <span data-key="imp-dup" data-tz-pop>${UI.badge(`重複 ${nDup}台`, nDup ? 'red' : 'gray')}</span>
            <span data-key="imp-newmodel" data-tz-pop>${UI.badge(`新しい車種 ${newKeys.length}`, newKeys.length ? 'purple' : 'gray')}</span>
            <span data-key="imp-nomg" data-tz-pop>${UI.badge(`管理番号なし ${nMg}台`, nMg ? 'amber' : 'gray')}</span>
          </div>
        </div>
        ${nMg ? `<p class="note note-warn small vh-gap">${esc(cust.name)} は請求書に管理番号が必要です。管理番号のない車は、取り込んだあと車両の詳細で入れてください。</p>` : ''}
        ${nmBox}
        <div class="tbl-wrap vh-gap16"><table class="tbl">
          <thead><tr><th class="c">取り込む</th><th class="num">行</th><th>管理番号</th><th>車体番号</th><th>車種</th><th>入荷予定日</th><th>判定</th></tr></thead>
          <tbody>${rows.map((r) => `<tr class="${!canImport(r) ? 'danger' : imp.off.has(r.line) ? '' : 'sel'}">
            <td class="c"><input type="checkbox" data-imp-line="${r.line}" ${canImport(r) && !imp.off.has(r.line) ? 'checked' : ''} ${canImport(r) ? '' : 'disabled'} aria-label="${r.line}行目を取り込む"></td>
            <td class="num muted">${r.line}</td>
            <td class="nowrap">${r.mgmtNo ? esc(r.mgmtNo) : '<span class="muted">—</span>'}</td>
            <td>${r.chassis ? UI.chassis(r.chassis) : '<span class="muted">—</span>'}</td>
            <td>${modelCell(r)}</td>
            <td class="nowrap">${fmtDate(r.plannedDate)}${r.dateNote ? `<div class="small red">${esc(r.dateNote)}</div>` : ''}</td>
            <td>${judge(r)}</td></tr>`).join('')}</tbody>
        </table></div>
        <div class="row vh-gap16">${UI.btn(`${will.length}台を取り込む`, { act: 'imp-run', kind: 'primary', icon: 'check', attrs: { disabled: !will.length } })}${UI.btn('やめる', { act: 'imp-cancel' })}</div>`,
    })}`;
  }

  function decode(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (err) {
      try { return new TextDecoder('shift_jis').decode(buf); } catch (e2) { return new TextDecoder().decode(buf); }
    }
  }

  App.page('intake', {
    title: '搬入・入荷予定',
    render(p) {
      fromRoute(p);
      const s = YD.state;
      const planned = s.vehicles.filter((v) => v.status === 'planned' && v.plannedDate && v.plannedDate <= TODAY).length;
      const arrived = s.vehicles.filter((v) => v.status === 'in' && v.inDate === TODAY).length;
      const tomorrow = YV.nextWorkday(TODAY);
      const nextN = s.vehicles.filter((v) => v.status === 'planned' && v.plannedDate === tomorrow).length;
      let body = '';
      if (st.tab === 'today') body = renderToday();
      if (st.tab === 'walkin') body = renderWalk();
      if (st.tab === 'import') body = renderImport();
      return `
        ${UI.head({ title: '搬入・入荷予定', sub: '入荷予定の車が着いたら搬入にします。予定にない車もここで受け付けます。' })}
        <div class="tiles vh-tiles">
          ${YV.tile({ label: '今日の入荷予定（まだ着いていない）', value: planned, unit: '台', tone: 'blue', icon: 'truckIn' }, 'in-tile-planned')}
          ${YV.tile({ label: '今日搬入した車', value: arrived, unit: '台', tone: 'teal', icon: 'check' }, 'in-tile-arrived')}
          ${YV.tile({ label: `${fmtDate(tomorrow)} の入荷予定`, value: nextN, unit: '台', tone: 'purple', icon: 'clock' }, 'in-tile-next')}
        </div>
        ${UI.tabs([['today', '今日の入荷予定', planned], ['walkin', '予定にない車を受け付ける'], ['import', '入荷予定を取り込む']], st.tab, 'in')}
        ${body}`;
    },
    mount(root) {
      root.querySelectorAll('[data-tab-in]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tabIn; App.render(); }));
      root.querySelectorAll('.vh-filebtn').forEach((l) => l.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); l.querySelector('input').click(); }
      }));
      // 今日の入荷予定
      const fl = root.querySelector('#in-filter');
      if (fl) YV.live(fl, (val) => { if (val === st.filter) return; st.filter = val; App.render(); });
      root.querySelectorAll('[data-in-pick]').forEach((c) => c.addEventListener('change', () => {
        if (c.checked) st.picks.add(c.dataset.inPick); else st.picks.delete(c.dataset.inPick);
        App.render();
      }));
      const all = root.querySelector('#in-all');
      if (all) all.addEventListener('change', () => {
        root.querySelectorAll('[data-in-pick]').forEach((c) => { if (all.checked) st.picks.add(c.dataset.inPick); else st.picks.delete(c.dataset.inPick); });
        App.render();
      });
      // 予定にない車
      const walk = root.querySelector('[data-walk]');
      if (walk) {
        const d = draft();
        const ch = walk.querySelector('#wk-ch');
        YV.live(ch, (val) => { if (val === d.chassis) return; d.chassis = val; d.read = null; applyAuto(d); App.render(); });
        walk.querySelector('#wk-c').addEventListener('change', (ev) => { d.customerId = ev.target.value; App.render(); });
        YV.bindModelField(walk, (val) => { d.modelId = val; d.modelAuto = false; App.render(); });
        const keep = { 'wk-mg': 'mgmtNo', 'wk-op': 'onsitePlace', 'wk-date': 'inDate', 'wk-memo': 'memo' };
        Object.entries(keep).forEach(([id, key]) => { const el = walk.querySelector(`#${id}`); if (el) el.addEventListener('input', () => { d[key] = el.value; }); });
        ['vh-nm-name', 'vh-nm-maker', 'vh-nm-prefix', 'vh-nm-cls'].forEach((id) => {
          const el = walk.querySelector(`#${id}`);
          if (el) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => { d.nm = { ...d.nm, [id.replace('vh-nm-', '')]: el.value }; if (el.tagName === 'SELECT') App.render(); });
        });
        const lc = walk.querySelector('#wk-loc');
        if (lc) lc.addEventListener('change', () => { d.location = lc.value; d.locTouched = true; });
        walk.querySelector('#wk-onsite').addEventListener('change', (ev) => { d.onsite = ev.target.checked; App.render(); });
        const file = walk.querySelector('#wk-file');
        file.addEventListener('change', async () => {
          const f = file.files[0];
          if (!f) return;
          await YV.progress(walk.querySelector('[data-walk-read]'), ['画像を読み込んでいます', '文字を読み取っています', '車体番号の決まりで確かめています'], 1500);
          const r = YV.readDocument(f, null);
          d.chassis = r.chassis;
          d.read = r;
          applyAuto(d);
          UI.toast(`車体番号 ${r.chassis} を読み取りました`);
          App.render();
        });
      }
      // 取り込み
      const ic = root.querySelector('#in-imp-c');
      if (ic) ic.addEventListener('change', () => { st.impCustomer = ic.value; });
      const ic2 = root.querySelector('#in-imp-c2');
      if (ic2) ic2.addEventListener('change', () => { st.imp.customerId = ic2.value; App.render(); });
      const inFile = root.querySelector('#in-file');
      if (inFile) inFile.addEventListener('change', async () => {
        const f = inFile.files[0];
        if (!f) return;
        if (/\.xlsx?$/i.test(f.name)) { UI.toast('Excel のファイルは「名前を付けて保存」で CSV にしてから選んでください', 'warn'); return; }
        const text = decode(await f.arrayBuffer());
        await YV.progress(root.querySelector('[data-imp-progress]'), ['ファイルを読み込んでいます', '登録済みの車と照らし合わせています'], 1200);
        st.impDone = null;
        st.imp = buildImport(text, f.name, st.impCustomer, `${fmtDate(TODAY)} に選んだファイル`);
        if (!st.imp.rows.length) { st.imp = null; UI.toast('ファイルに車が見つかりませんでした。列の並びを確かめてください', 'warn'); }
        App.render();
      });
      root.querySelectorAll('[data-imp-line]').forEach((c) => c.addEventListener('change', () => {
        const line = Number(c.dataset.impLine);
        if (c.checked) st.imp.off.delete(line); else st.imp.off.add(line);
        App.render();
      }));
      root.querySelectorAll('[data-nm]').forEach((el) => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        st.imp.newModels[el.dataset.nm] = { ...st.imp.newModels[el.dataset.nm], [el.dataset.nmF]: el.value };
      }));
    },
    actions: {
      arrive(el) { const v = YD.vehicle(el.dataset.id); if (v) arriveAndMark([v]); },
      async 'arrive-picked'() {
        const list = [...st.picks].map(YD.vehicle).filter(Boolean);
        if (await arriveAndMark(list)) st.picks.clear();
        App.render();
      },
      place(el) { const v = YD.vehicle(el.dataset.id); if (v) YV.moveVehicles([v]); },
      'walk-clear'() { st.draft = freshDraft(draft().customerId); st.walkErr = null; App.render(); },
      'walk-save'(el, ev, root) {
        const d = draft();
        const f = UI.form(root.querySelector('[data-walk]'));
        const c = YD.customer(f.customerId);
        const fixed = YV.fixChassis(f.chassis);
        const errs = [];
        if (!c) errs.push('得意先を選んでください。');
        if (!fixed.chassis) errs.push('車体番号を入れてください。');
        else if (!/^[A-Z0-9]{2,}-?[0-9]{4,}$/.test(fixed.chassis)) errs.push('車体番号の形を確かめてください（例: NHP10-1234567）。');
        const dup = findDup(fixed.chassis);
        if (dup) errs.push(`車体番号 ${fixed.chassis} はすでに登録されています（${YV.statusText(dup)}）。`);
        const m = YV.readModel(f);
        if (m.error) errs.push(m.error);
        if (c && c.mgmtNo && !String(f.mgmtNo).trim()) errs.push(`${c.name} は管理番号が必要です。`);
        if (d.onsite && !String(f.onsitePlace || '').trim()) errs.push('出張先を入れてください。');
        if (!f.inDate || f.inDate > TODAY) errs.push('日付は今日までの日付を入れてください。');
        if (errs.length) {
          st.walkErr = errs;
          App.render();
          if (window.TZ) TZ.shake(root.querySelector('[data-walk] .note-red')); // 欄の近くに残る誤りの文を、小さく揺らす
          return;
        }
        st.walkErr = null;
        const location = d.onsite ? '' : (f.location || '');
        const v = YD.batch(() => YD.addVehicle({
          customerId: c.id, chassis: fixed.chassis, modelId: YV.commitModel(m), mgmtNo: String(f.mgmtNo).trim(),
          kind: d.onsite ? 'onsite' : 'yard', status: d.onsite ? 'onsite' : 'in', inDate: f.inDate, location,
          onsitePlace: d.onsite ? String(f.onsitePlace).trim() : '', memo: String(f.memo || '').trim(), source: 'manual',
          docChassis: d.read ? fixed.chassis : '',
        }));
        st.walkMsg = { id: v.id, chassis: v.chassis, place: d.onsite ? `出張: ${v.onsitePlace}` : (location ? `置き場所 ${location}` : '置き場所は未定'), fixes: fixed.fixes };
        st.draft = freshDraft(c.id);
        UI.toast(`${v.chassis} を受け付けました`);
        App.render();
      },
      async 'imp-mail'(el, ev, root) {
        const c = mailCustomer();
        await YV.progress(root.querySelector('[data-imp-progress]'), ['メールの添付ファイルを開いています', '登録済みの車と照らし合わせています'], 1400);
        st.impDone = null;
        st.imp = buildImport(mailCsv(), `入荷予定_${TODAY.slice(5).replace('-', '')}.csv`, c.id, `${c.name} から ${fmtDate(TODAY)} 8:15 に受信`);
        App.render();
      },
      'imp-template'() {
        YX.csv('入荷予定_取り込み用.csv', [COLS]);
        UI.toast('取り込み用の列の形をダウンロードしました');
      },
      'imp-cancel'() { st.imp = null; App.render(); },
      'imp-run'() {
        const imp = st.imp;
        const cust = YD.customer(imp.customerId);
        const rows = imp.rows.filter((r) => canImport(r) && !imp.off.has(r.line));
        if (!rows.length) { UI.toast('取り込む車がありません', 'warn'); return; }
        const nToday = rows.filter((r) => r.plannedDate <= TODAY).length;
        st.imp = null;
        st.impDone = { text: `${cust.name} の入荷予定 ${rows.length}台を取り込みました（今日まで ${nToday}台・明日以降 ${rows.length - nToday}台）。` };
        YD.batch(() => {
          const created = {};
          Object.entries(imp.newModels).forEach(([key, nm]) => {
            if (rows.some((r) => r.newKey === key)) created[key] = YD.saveModel({ name: nm.name, maker: String(nm.maker || '').trim(), cls: nm.cls, prefix: nm.prefix }).id;
          });
          YD.importPlanned(rows.map((r) => ({
            customerId: imp.customerId, chassis: r.chassis, modelId: r.modelId || created[r.newKey], mgmtNo: r.mgmtNo, plannedDate: r.plannedDate, memo: '',
          })), `${cust.name} の入荷予定 ${rows.length}台をファイルから取り込みました（${imp.fileName}）`);
        });
        UI.toast(`${rows.length}台を取り込みました`);
        // ファイルの全件が入ったときだけ紙吹雪（重複などで一部が残ったときは出さない）
        if (rows.length === imp.rows.length) YV.celebrate(document.querySelector('[data-key="imp-done"]'));
      },
      'to-today'() { st.tab = 'today'; st.impDone = null; App.render(); },
    },
  });
})();
