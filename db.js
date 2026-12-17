// 画面全体のデータを持つ。変更はすべてここの関数を通し、保存と画面の描き直しを知らせる。
// 保存先はこのブラウザの中だけ（localStorage）。どこにも送らない。
//
// 読む:
//   YD.state                         今のデータ（直接書き換えないこと）
//   YD.customer(id) / vehicle(id) / model(id) / item(code) / staff(id) / invoice(id)
//   YD.me()                          いま操作している人
//   YD.cls(vehicle)                  'car' | 'truck'（車種から決まる）
//   YD.maker(vehicle) / modelName(vehicle)
//   YD.worksOf(vehicleId) / inspectionsOf(vehicleId) / invoicesOf(customerId)
//   YD.priceFor(code, cls, date)     料金表の単価（料金表に無い作業は null）
//   YD.checkAmount(code, cls, unitPrice, qty)  いつもの金額から大きく外れていないか
//   YD.recheck(vehicleId)            再検査の期限 { deadline, daysLeft, reason, failDate, type, days } か null（days は期限の日数）
//   YD.isInspection(code)            検査の作業か（料金表の分類が「検査」）
//   YD.inspectionTypes()             初回の検査の種類（再検査を除く、使っているもの）
//   YD.recheckDays(type)             その検査で不合格になったとき、何日以内に再検査が必要か
//   YD.billDate(work, basis?)        請求する月を決める日付（得意先の決まりで完了日か船積日。決まっていなければ ''）
//   YD.partsOf(workId)               工賃の作業といっしょに入れた部品代
//   YD.attached(work)                工賃の行にまとめて見せる部品代か（件数にも数えない） / attachedOf(work) その一覧 / fullAmount(work) 工賃＋部品代
//   YD.recheckList()                 期限が来ていない再検査の一覧（期限の近い順）
//   YD.unbilled(customerId?)         完了していて、まだ請求書に載っていない作業
//   YD.invoiceStatus(inv)            { paid, balance, status: 'paid'|'partial'|'unpaid', overdue }
//   YD.balanceOf(customerId)         得意先の未入金の合計
//   YD.locationsAll()                区画の一覧（'A-1' など）と、それぞれの台数
//
// 変える（すべて新しいオブジェクトを作って差し替える）:
//   addVehicle(fields) / updateVehicle(id, patch) / updateVehicles(ids, patch, logText) / arrive(id, {date, location})
//   undoShipOut(id, {location}) / removeVehicle(id)（請求書に載った作業がある車は消せない）
//   shipOut(ids, {date, addTransport}) / addWork(vehicleId, fields) / updateWork(id, patch)
//   completeWork(id, {date, staffId}) / reopenWork(id) / removeWork(id)（工賃を変えると、セットの部品代もいっしょに変わる）
//   addInspection(vehicleId, {date, result, reason}) / issueInvoice({customerId, workIds, type, periodFrom, periodTo})
//   cancelInvoice(id) / addPayment(invoiceId, {date, amount, memo}) / removePayment(invoiceId, index)
//   updateWork は請求書に載った作業を変えない（false を返す）
//   importPlanned(rows) / saveItem(item) / saveCustomer(c) / saveModel(m) / saveStaff(s) / saveCompany(c)
//   setMe(staffId) / reset()
//   on(fn)  変わったときに呼ばれる関数を登録
//   batch(fn)  fn の中の変更をまとめて、最後に1回だけ保存・描き直す（まとめて完了・まとめて割り当てなど）
window.YD = (() => {
  const KEY = 'yard-system.state.v1';
  const ME_KEY = 'yard-system.me';
  const listeners = [];
  let state = load();
  let meId = readMe();
  let index = buildIndex(state);

  function load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 2) return parsed; // 前の形で保存した内容は読まず、最初の状態から始める
      }
    } catch (err) {
      console.warn('保存した内容を読み込めませんでした。最初の状態で表示します。', err);
    }
    return YD_DATA.build();
  }
  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('内容を保存できませんでした。再読み込みすると最初の状態に戻ります。', err);
    }
  }
  function readMe() {
    try { return window.localStorage.getItem(ME_KEY) || 'S01'; } catch (err) { return 'S01'; }
  }
  function buildIndex(s) {
    const by = (arr, key = 'id') => new Map(arr.map((x) => [x[key], x]));
    const worksByVehicle = new Map();
    s.works.forEach((w) => {
      if (!worksByVehicle.has(w.vehicleId)) worksByVehicle.set(w.vehicleId, []);
      worksByVehicle.get(w.vehicleId).push(w);
    });
    const insByVehicle = new Map();
    s.inspections.forEach((i) => {
      if (!insByVehicle.has(i.vehicleId)) insByVehicle.set(i.vehicleId, []);
      insByVehicle.get(i.vehicleId).push(i);
    });
    return {
      customer: by(s.customers), vehicle: by(s.vehicles), model: by(s.models), item: by(s.items, 'code'),
      staff: by(s.staff), invoice: by(s.invoices), work: by(s.works), worksByVehicle, insByVehicle,
    };
  }

  function commit(next, logText) {
    const withLog = logText
      ? { ...next, log: [{ at: `${YU.TODAY} ${nowTime()}`, staffId: meId, text: logText }, ...next.log].slice(0, 200) }
      : next;
    state = withLog;
    index = buildIndex(state);
    if (batchDepth > 0) { batchDirty = true; return; }
    save();
    notify();
  }
  function notify() {
    listeners.forEach((fn) => {
      try { fn(state); } catch (err) { console.error('画面の更新で問題が起きました', err); }
    });
  }
  // 何件もまとめて変えるときに使う。中の変更が終わってから1回だけ保存して画面を描き直す
  //   YD.batch(() => ids.forEach((id) => YD.completeWork(id)));
  let batchDepth = 0;
  let batchDirty = false;
  function batch(fn) {
    batchDepth += 1;
    try { return fn(); } finally {
      batchDepth -= 1;
      if (batchDepth === 0 && batchDirty) { batchDirty = false; save(); notify(); }
    }
  }
  function nowTime() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const nextId = (kind, prefix, width) => {
    const n = (state.seq[kind] || 0) + 1;
    return { id: `${prefix}${String(n).padStart(width, '0')}`, seq: { ...state.seq, [kind]: n } };
  };

  // ---- 読む ----
  const customer = (id) => index.customer.get(id) || null;
  const vehicle = (id) => index.vehicle.get(id) || null;
  const model = (id) => index.model.get(id) || null;
  const item = (code) => index.item.get(code) || null;
  const staff = (id) => index.staff.get(id) || null;
  const invoice = (id) => index.invoice.get(id) || null;
  const work = (id) => index.work.get(id) || null;
  const me = () => staff(meId) || state.staff[0];
  const cls = (v) => (model(v.modelId) || {}).cls || 'car';
  const maker = (v) => (model(v.modelId) || {}).maker || '';
  const modelName = (v) => (model(v.modelId) || {}).name || '';
  const worksOf = (vehicleId) => (index.worksByVehicle.get(vehicleId) || []).slice();
  const inspectionsOf = (vehicleId) => (index.insByVehicle.get(vehicleId) || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const invoicesOf = (customerId) => state.invoices.filter((i) => i.customerId === customerId);
  const clsLabel = (c) => (c === 'truck' ? 'トラック' : '乗用車');

  function priceFor(code, c, date = YU.TODAY) {
    const it = item(code);
    if (!it || it.mode !== 'table' || !it.prices) return null;
    const useNext = it.next && date >= it.next.from;
    return (useNext ? it.next.prices : it.prices)[c] ?? null;
  }

  function median(list) {
    if (!list.length) return null;
    const s = list.slice().sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
  }

  // 過去に入れた同じ作業の金額と比べて、桁の打ち間違いのような値を見つける
  function checkAmount(code, c, unitPrice, qty = 1) {
    const warnings = [];
    const past = state.works.filter((w) => w.itemCode === code && cls(vehicle(w.vehicleId) || {}) === c && w.unitPrice > 0);
    const med = median(past.map((w) => w.unitPrice));
    if (med && unitPrice > 0) {
      const ratio = unitPrice / med;
      if (ratio >= 5) warnings.push(`いつもの単価（${YU.yen(med)}前後）の ${Math.round(ratio)} 倍です。0 を打ちすぎていないか確かめてください。`);
      else if (ratio <= 0.2) warnings.push(`いつもの単価（${YU.yen(med)}前後）よりかなり低い金額です。桁が足りていないか確かめてください。`);
    }
    const medQty = median(past.map((w) => w.qty));
    if (medQty && qty >= medQty * 5 && qty >= 10) warnings.push(`数量が ${qty} になっています。いつもは ${medQty} 前後です。`);
    if (unitPrice === 0 && item(code) && item(code).mode === 'manual') warnings.push('金額が 0 円です。');
    return { ok: warnings.length === 0, warnings, median: med, count: past.length };
  }

  // ---- 検査の種類と、再検査の期限 ----
  const isInspection = (code) => (item(code) || {}).cat === '検査';
  const inspectionTypes = () => state.items.filter((it) => it.cat === '検査' && it.code !== 'REI' && it.active !== false);
  function recheckDays(type) {
    const it = state.items.find((x) => x.cat === '検査' && x.name === type);
    return (it && it.recheckDays) || 30;
  }
  // ---- 請求する月を決める日付 ----
  function billDate(w, basis) {
    const v = vehicle(w.vehicleId) || {};
    const b = basis || (customer(v.customerId) || {}).billBasis || 'done';
    return (b === 'ship' ? v.shipDate : w.doneDate) || '';
  }
  const partsOf = (workId) => state.works.filter((w) => w.partOf === workId);
  // 部品代が工賃と同じ状態（指示中・完了・同じ請求書）なら、一覧では工賃の行にまとめて見せる
  function attached(w) {
    if (!w.partOf) return false;
    const p = work(w.partOf);
    return Boolean(p) && p.status === w.status && (p.invoiceId || null) === (w.invoiceId || null);
  }
  const attachedOf = (w) => partsOf(w.id).filter(attached);
  const fullAmount = (w) => w.amount + attachedOf(w).reduce((t, p) => t + p.amount, 0);

  function recheck(vehicleId) {
    const v = vehicle(vehicleId);
    if (!v || !(v.status === 'in' || v.status === 'onsite')) return null;
    const list = inspectionsOf(vehicleId);
    if (!list.length) return null;
    const last = list[list.length - 1];
    if (last.result !== 'fail') return null;
    // 期限は最初に不合格になった日から数える
    let firstFail = last;
    for (let i = list.length - 1; i >= 0 && list[i].result === 'fail'; i -= 1) firstFail = list[i];
    const deadline = firstFail.deadline || YU.addDays(firstFail.date, recheckDays(firstFail.type));
    return {
      deadline, daysLeft: YU.diffDays(YU.TODAY, deadline), reason: last.reason, failDate: firstFail.date, inspectionId: last.id,
      type: firstFail.type, days: YU.diffDays(firstFail.date, deadline),
    };
  }
  function recheckList() {
    return state.vehicles
      .map((v) => ({ vehicle: v, info: recheck(v.id) }))
      .filter((x) => x.info)
      .sort((a, b) => a.info.deadline.localeCompare(b.info.deadline));
  }

  function unbilled(customerId) {
    return state.works.filter((w) => {
      if (w.status !== 'done' || w.invoiceId) return false;
      if (!customerId) return true;
      const v = vehicle(w.vehicleId);
      return v && v.customerId === customerId;
    });
  }

  function invoiceStatus(inv) {
    const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
    const balance = inv.total - paid;
    const status = balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    return { paid, balance: Math.max(0, balance), status, overdue: status !== 'paid' && inv.dueDate < YU.TODAY };
  }
  function balanceOf(customerId) {
    return invoicesOf(customerId).reduce((s, inv) => s + invoiceStatus(inv).balance, 0);
  }
  function overdueOf(customerId) {
    return invoicesOf(customerId).filter((inv) => invoiceStatus(inv).overdue);
  }

  function locationsAll() {
    const counts = new Map();
    state.vehicles.forEach((v) => {
      if (v.status === 'in' && v.location) counts.set(v.location, (counts.get(v.location) || 0) + 1);
    });
    const list = [];
    state.areas.forEach((a) => {
      for (let row = 1; row <= a.rows; row += 1) {
        const code = `${a.code}-${row}`;
        list.push({ code, area: a.code, capacity: a.capacity, count: counts.get(code) || 0 });
      }
    });
    state.spots.forEach((s) => list.push({ code: s.code, area: null, capacity: s.capacity, count: counts.get(s.code) || 0 }));
    return list;
  }

  // ---- 変える ----
  const replace = (arr, id, patch, key = 'id') => arr.map((x) => (x[key] === id ? { ...x, ...patch } : x));

  function addVehicle(fields) {
    const { id, seq } = nextId('vehicle', 'V', 4);
    const v = {
      id, customerId: '', chassis: '', modelId: '', mgmtNo: '', kind: 'yard', status: 'planned',
      plannedDate: null, inDate: null, outDate: null, outPlannedDate: null, shipDate: null, location: '', docChassis: '',
      source: 'manual', onsitePlace: '', memo: '', ...fields,
    };
    commit({ ...state, vehicles: [...state.vehicles, v], seq }, `${v.chassis} を登録しました`);
    return v;
  }
  function updateVehicle(id, patch, logText) {
    const v = vehicle(id);
    commit({ ...state, vehicles: replace(state.vehicles, id, patch) }, logText || (v ? `${v.chassis} の情報を変えました` : null));
  }
  // 何台かの車をまとめて変える（記録は1行）
  function updateVehicles(ids, patch, logText) {
    const set = new Set(ids);
    commit({ ...state, vehicles: state.vehicles.map((v) => (set.has(v.id) ? { ...v, ...patch } : v)) }, logText || `${ids.length}台の情報を変えました`);
  }
  // 搬出を取り消して置いている車に戻す。搬出のときに自動で入れた陸送は、請求前なら取り消す
  function undoShipOut(id, { location = '' } = {}) {
    const v = vehicle(id);
    if (!v || v.status !== 'out') return false;
    const works = state.works.filter((w) => !(w.vehicleId === id && w.itemCode === 'TRP' && w.doneDate === v.outDate && !w.invoiceId && !w.assigneeId));
    commit({ ...state, works, vehicles: replace(state.vehicles, id, { status: 'in', outDate: null, shipDate: null, location }) }, `${v.chassis} の搬出を取り消しました`);
    return true;
  }
  // 間違えて登録した車を消す。請求書に載った作業がある車は消せない
  function removeVehicle(id) {
    const v = vehicle(id);
    if (!v || state.works.some((w) => w.vehicleId === id && w.invoiceId)) return false;
    commit({
      ...state,
      vehicles: state.vehicles.filter((x) => x.id !== id),
      works: state.works.filter((w) => w.vehicleId !== id),
      inspections: state.inspections.filter((i) => i.vehicleId !== id),
    }, `${v.chassis} の登録を消しました`);
    return true;
  }
  function arrive(id, { date = YU.TODAY, location = '' } = {}) {
    const v = vehicle(id);
    commit({ ...state, vehicles: replace(state.vehicles, id, { status: 'in', inDate: date, location }) }, `${v.chassis} が搬入されました（${location || '置き場所未定'}）`);
  }
  function shipOut(ids, { date = YU.TODAY, addTransport = true, shipDate = null } = {}) {
    let { works, seq } = state;
    const set = new Set(ids);
    if (addTransport) {
      ids.forEach((vid) => {
        const v = vehicle(vid);
        const already = works.some((w) => w.vehicleId === vid && w.itemCode === 'TRP');
        if (!v || already) return;
        const n = (seq.work || 0) + 1;
        seq = { ...seq, work: n };
        const unitPrice = priceFor('TRP', cls(v), date) || 0;
        works = [...works, {
          id: `W${String(n).padStart(5, '0')}`, vehicleId: vid, itemCode: 'TRP', name: item('TRP').name, qty: 1, unitPrice, amount: unitPrice,
          status: 'done', instructedDate: date, doneDate: date, dueDate: null, assigneeId: null, note: '', partOf: null, invoiceId: null,
        }];
      });
    }
    const vehicles = state.vehicles.map((v) => (set.has(v.id) ? { ...v, status: 'out', outDate: date, location: '', shipDate: shipDate || v.shipDate || null } : v));
    commit({ ...state, vehicles, works, seq }, `${ids.length}台を搬出しました`);
  }
  function addWork(vehicleId, fields) {
    const { id, seq } = nextId('work', 'W', 5);
    const it = item(fields.itemCode);
    const qty = Number(fields.qty || 1);
    const unitPrice = Number(fields.unitPrice || 0);
    const w = {
      id, vehicleId, itemCode: fields.itemCode, name: fields.name || (it ? it.name : ''), qty, unitPrice, amount: qty * unitPrice,
      status: fields.status || 'todo', instructedDate: fields.instructedDate || YU.TODAY,
      doneDate: fields.status === 'done' ? (fields.doneDate || YU.TODAY) : null,
      dueDate: fields.dueDate || YU.TODAY, assigneeId: fields.assigneeId || null, note: fields.note || '', partOf: fields.partOf || null, invoiceId: null,
    };
    const v = vehicle(vehicleId);
    commit({ ...state, works: [...state.works, w], seq }, `${v ? v.chassis : ''} に「${w.name}」を入れました`);
    return w;
  }
  // 請求書に載った作業は変えない（請求書の金額と合わなくなるため）。変えられたら true
  function updateWork(id, patch, logText) {
    const cur = work(id);
    if (!cur || cur.invoiceId) return false;
    const merged = { ...cur, ...patch };
    const fixed = { ...merged, amount: Number(merged.qty || 0) * Number(merged.unitPrice || 0) };
    commit({ ...state, works: state.works.map((w) => (w.id === id ? fixed : w)) }, logText || null);
    return true;
  }
  function completeWork(id, { date = YU.TODAY, staffId } = {}) {
    const w = work(id);
    if (!w || w.status === 'done') return;
    const v = vehicle(w.vehicleId);
    const who = staffId || w.assigneeId || meId;
    // 工賃の作業を終えたら、セットの部品代も同じ日に完了にする
    const set = new Set([id, ...partsOf(id).filter((p) => p.status === 'todo').map((p) => p.id)]);
    commit({
      ...state,
      works: state.works.map((x) => (set.has(x.id) ? { ...x, status: 'done', doneDate: date, assigneeId: who } : x)),
    }, `${v ? v.chassis : ''} の「${w.name}」を完了にしました`);
  }
  function reopenWork(id) {
    const w = work(id);
    if (!w || w.invoiceId) return;
    const set = new Set([id, ...partsOf(id).filter((p) => !p.invoiceId).map((p) => p.id)]);
    commit({ ...state, works: state.works.map((x) => (set.has(x.id) ? { ...x, status: 'todo', doneDate: null } : x)) }, `「${w.name}」を未完了に戻しました`);
  }
  function removeWork(id) {
    const w = work(id);
    if (!w || w.invoiceId) return;
    const set = new Set([id, ...partsOf(id).filter((p) => !p.invoiceId).map((p) => p.id)]);
    commit({ ...state, works: state.works.filter((x) => !set.has(x.id)) }, `「${w.name}」を取り消しました`);
  }
  function addInspection(vehicleId, { date = YU.TODAY, result, reason = '', type = 'EA検査' }) {
    const { id, seq } = nextId('inspection', 'I', 4);
    const prev = inspectionsOf(vehicleId);
    const recheckFlag = prev.length > 0 && prev[prev.length - 1].result === 'fail';
    const ins = { id, vehicleId, type, date, result, reason, recheck: recheckFlag, deadline: result === 'fail' && !recheckFlag ? YU.addDays(date, recheckDays(type)) : undefined };
    const v = vehicle(vehicleId);
    commit({ ...state, inspections: [...state.inspections, ins], seq }, `${v ? v.chassis : ''} の${type}を「${result === 'pass' ? '合格' : '不合格'}」で記録しました`);
    return ins;
  }
  function issueInvoice({ customerId, workIds, type, periodFrom = null, periodTo = null, issueDate = YU.TODAY, basis = 'done' }) {
    const { id, seq } = nextId('invoice', 'INV', 4);
    const list = workIds.map(work).filter((w) => w && !w.invoiceId);
    const subtotal = list.reduce((s, w) => s + w.amount, 0);
    const tax = Math.floor(subtotal * 0.1);
    const dueDate = type === 'monthly' ? YU.monthEnd(YU.addDays(YU.monthEnd(issueDate), 1)) : YU.addDays(issueDate, 7);
    const no = `${issueDate.slice(2, 4)}${issueDate.slice(5, 7)}-${id.slice(3)}`;
    const inv = { id, no, customerId, type, basis, issueDate, dueDate, periodFrom, periodTo, workIds: list.map((w) => w.id), subtotal, tax, total: subtotal + tax, payments: [] };
    const ids = new Set(inv.workIds);
    const c = customer(customerId);
    commit({
      ...state,
      invoices: [...state.invoices, inv],
      works: state.works.map((w) => (ids.has(w.id) ? { ...w, invoiceId: id } : w)),
      seq,
    }, `${c ? c.name : ''} の請求書 No.${no}（${YU.yen(inv.total)}）を発行しました`);
    return inv;
  }
  function cancelInvoice(id) {
    const inv = invoice(id);
    if (!inv || inv.payments.length) return false;
    commit({
      ...state,
      invoices: state.invoices.filter((x) => x.id !== id),
      works: state.works.map((w) => (w.invoiceId === id ? { ...w, invoiceId: null } : w)),
    }, `請求書 No.${inv.no} を取り消しました`);
    return true;
  }
  function addPayment(invoiceId, { date = YU.TODAY, amount, memo = '' }) {
    const inv = invoice(invoiceId);
    if (!inv) return;
    const payments = [...inv.payments, { date, amount: Number(amount), memo }];
    const c = customer(inv.customerId);
    commit({ ...state, invoices: replace(state.invoices, invoiceId, { payments }) }, `${c ? c.name : ''} から ${YU.yen(amount)} の入金を記録しました（No.${inv.no}）`);
  }
  // 打ち間違えた入金を消す（index は payments の何件目か。0 から数える）
  function removePayment(invoiceId, index) {
    const inv = invoice(invoiceId);
    if (!inv || !inv.payments[index]) return false;
    const removed = inv.payments[index];
    const payments = inv.payments.filter((_, i) => i !== index);
    commit({ ...state, invoices: replace(state.invoices, invoiceId, { payments }) }, `No.${inv.no} の入金 ${YU.yen(removed.amount)}（${YU.fmtDate(removed.date)}）を取り消しました`);
    return true;
  }
  // rows: [{ customerId, chassis, modelId, mgmtNo, plannedDate, memo }]
  function importPlanned(rows, label) {
    let { seq } = state;
    const added = rows.map((row) => {
      const n = (seq.vehicle || 0) + 1;
      seq = { ...seq, vehicle: n };
      return {
        id: `V${String(n).padStart(4, '0')}`, kind: 'yard', status: 'planned', inDate: null, outDate: null, outPlannedDate: null, shipDate: null,
        location: '', docChassis: '', source: 'file', onsitePlace: '', memo: '', mgmtNo: '', ...row,
      };
    });
    commit({ ...state, vehicles: [...state.vehicles, ...added], seq }, label || `入荷予定 ${added.length}台を取り込みました`);
    return added;
  }
  function saveItem(it) {
    const exists = item(it.code);
    const items = exists ? replace(state.items, it.code, it, 'code') : [...state.items, { active: true, next: null, prices: null, ...it }];
    commit({ ...state, items }, `料金表「${it.name}」を${exists ? '更新' : '追加'}しました`);
  }
  function saveCustomer(c) {
    if (c.id && customer(c.id)) {
      const before = customer(c.id);
      const label = (b) => (b === 'monthly' ? '月末締め翌月末払い' : '都度');
      const text = before.billing !== c.billing
        ? `得意先「${c.name}」の請求のしかたを「${label(before.billing)}」から「${label(c.billing)}」に変えました`
        : `得意先「${c.name}」を更新しました`;
      commit({ ...state, customers: replace(state.customers, c.id, c) }, text);
      return customer(c.id);
    }
    const { id, seq } = nextId('customer', 'C', 2);
    const added = { mgmtNo: false, bulk: false, billing: 'each', billBasis: 'done', ...c, id };
    commit({ ...state, customers: [...state.customers, added], seq }, `得意先「${c.name}」を追加しました`);
    return added;
  }
  function saveModel(m) {
    if (m.id && model(m.id)) {
      commit({ ...state, models: replace(state.models, m.id, m) }, `車種「${m.name}」を更新しました`);
      return model(m.id);
    }
    const { id, seq } = nextId('model', 'M', 2);
    const added = { maker: '', cls: 'car', prefix: '', ...m, id };
    commit({ ...state, models: [...state.models, added], seq }, `車種「${m.name}」を追加しました`);
    return added;
  }
  function saveStaff(s) {
    const exists = s.id && staff(s.id);
    const maxNo = Math.max(20, ...state.staff.map((x) => Number(String(x.id).slice(1)) || 0));
    const list = exists ? replace(state.staff, s.id, s) : [...state.staff, { color: '#475569', ...s, id: `S${maxNo + 1}` }];
    commit({ ...state, staff: list }, `担当者「${s.name}」を${exists ? '更新' : '追加'}しました`);
  }
  function saveCompany(c) {
    commit({ ...state, company: { ...state.company, ...c } }, '自社の情報を更新しました');
  }
  function saveAreas(areas, spots) {
    commit({ ...state, areas, spots: spots || state.spots }, '置き場所の区画を更新しました');
  }
  function setMe(staffId) {
    meId = staffId;
    try { window.localStorage.setItem(ME_KEY, staffId); } catch (err) { /* 保存できなくても続ける */ }
    listeners.forEach((fn) => { try { fn(state); } catch (err) { console.error(err); } });
  }
  function reset() {
    try { window.localStorage.removeItem(KEY); } catch (err) { /* 続ける */ }
    state = YD_DATA.build();
    index = buildIndex(state);
    save();
    listeners.forEach((fn) => { try { fn(state); } catch (err) { console.error(err); } });
  }
  function on(fn) { listeners.push(fn); }

  // 別のタブで変えた内容を取り込む
  window.addEventListener('storage', (ev) => {
    if (ev.key !== KEY || !ev.newValue) return;
    try {
      state = JSON.parse(ev.newValue);
      index = buildIndex(state);
      listeners.forEach((fn) => fn(state));
    } catch (err) { console.warn('別のタブの変更を読み込めませんでした', err); }
  });

  return {
    get state() { return state; },
    customer, vehicle, model, item, staff, invoice, work, me, cls, clsLabel, maker, modelName,
    worksOf, inspectionsOf, invoicesOf, isInspection, inspectionTypes, recheckDays, billDate, partsOf, attached, attachedOf, fullAmount, priceFor, median, checkAmount, recheck, recheckList,
    unbilled, invoiceStatus, balanceOf, overdueOf, locationsAll,
    addVehicle, updateVehicle, updateVehicles, undoShipOut, removeVehicle, arrive, shipOut, addWork, updateWork, completeWork, reopenWork, removeWork,
    addInspection, issueInvoice, cancelInvoice, addPayment, removePayment, importPlanned,
    saveItem, saveCustomer, saveModel, saveStaff, saveCompany, saveAreas, setMe, reset, on, batch,
  };
})();
