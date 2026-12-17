// 最初に入っているデータを作る。乱数の種を固定しているので、何度作っても同じ内容になる。
// 社名・人名・車体番号はすべてこの画面のために作ったもの。
//
//   YD_DATA.build()  →  画面全体の状態（db.js が保存して使う）
window.YD_DATA = (() => {
  const { TODAY, addDays, isWorkday, monthEnd } = YU;

  const company = {
    name: '株式会社KS整備サービス',
    office: '整備事業所',
    zip: '000-0000',
    address: '港町1丁目2-3',
    tel: '000-0000-0000',
    regNo: 'T0000000000000',
    bank: '〇〇銀行 本店営業部 普通 0000000',
  };

  // role: office = 事務所 / field = 現場
  const staff = [
    { id: 'S01', name: '山田 美咲', role: 'office', team: '事務', color: '#1F5FAD' },
    { id: 'S02', name: '佐藤 由紀', role: 'office', team: '事務', color: '#7A4CC2' },
    { id: 'S03', name: '高橋 恵', role: 'office', team: '事務', color: '#C2410C' },
    { id: 'S11', name: '伊藤 健', role: 'field', team: '検査', color: '#0F766E' },
    { id: 'S12', name: '渡辺 大輔', role: 'field', team: '板金', color: '#B45309' },
    { id: 'S13', name: '中村 翔', role: 'field', team: '整備', color: '#4D7C0F' },
    { id: 'S14', name: '小林 拓也', role: 'field', team: '撮影', color: '#BE185D' },
    { id: 'S15', name: '加藤 誠', role: 'field', team: '陸送', color: '#0369A1' },
    { id: 'S16', name: '吉田 隆', role: 'field', team: '陸送', color: '#475569' },
  ];

  // billing: monthly = 月末締め翌月末払い / each = 作業が終わるたびに請求（都度）
  // mgmtNo: 請求書に得意先の管理番号を載せる / bulk: メールで入荷予定のファイルが届く
  // billBasis: 請求する月を決める日付。done = 作業の完了日（ふつう） / ship = 船積日
  const customers = [
    { id: 'C01', name: 'アオミ・オートトレード', billing: 'monthly', mgmtNo: true, bulk: true, mgmtPrefix: 'AO-', weight: 22 },
    { id: 'C02', name: 'ミナテック商会', billing: 'monthly', mgmtNo: true, bulk: true, mgmtPrefix: 'MT', weight: 18 },
    { id: 'C03', name: 'コウホク輸出', billing: 'monthly', mgmtNo: false, bulk: false, weight: 10 },
    { id: 'C04', name: 'サクラ・カーエクスポート', billing: 'monthly', mgmtNo: false, bulk: false, weight: 9 },
    { id: 'C05', name: 'トーワ・モータートレード', billing: 'each', mgmtNo: false, bulk: false, weight: 7 },
    { id: 'C06', name: 'ホクト貿易', billing: 'each', mgmtNo: false, bulk: false, weight: 4, note: '未入金が続いたため都度払いに変更。入金を確かめてから書類を渡す。' },
    { id: 'C07', name: 'アイランドカーズ', billing: 'each', mgmtNo: true, bulk: false, mgmtPrefix: 'IC-', weight: 5 },
    { id: 'C08', name: 'チューキョー・オートサービス', billing: 'monthly', mgmtNo: false, bulk: false, weight: 8 },
    { id: 'C09', name: 'ヤマトカー輸出', billing: 'monthly', mgmtNo: false, bulk: false, weight: 6 },
    { id: 'C10', name: 'ブルーライン貿易', billing: 'each', mgmtNo: false, bulk: false, weight: 4 },
    { id: 'C11', name: 'シンエイ・オート', billing: 'each', mgmtNo: false, bulk: false, weight: 3 },
    { id: 'C12', name: 'グランツ・モータース', billing: 'monthly', mgmtNo: true, bulk: false, mgmtPrefix: 'G', weight: 4 },
  ].map(({ weight, ...c }) => ({ ...c, billBasis: c.id === 'C09' ? 'ship' : 'done' }));
  const customerWeights = [22, 18, 10, 9, 7, 4, 5, 8, 6, 4, 3, 4];

  // cls: car = 乗用車（普通・軽） / truck = トラック
  const models = [
    ['M01', 'アクア', 'トヨタ', 'car', 'NHP10', 7, 9],
    ['M02', 'プリウス', 'トヨタ', 'car', 'ZVW30', 7, 9],
    ['M03', 'プリウス', 'トヨタ', 'car', 'ZVW50', 7, 5],
    ['M04', 'ハイエース', 'トヨタ', 'car', 'TRH200', 7, 8],
    ['M05', 'ランドクルーザープラド', 'トヨタ', 'car', 'TRJ150', 7, 5],
    ['M06', 'カローラフィールダー', 'トヨタ', 'car', 'NZE161', 7, 5],
    ['M07', 'ヴィッツ', 'トヨタ', 'car', 'NSP130', 7, 4],
    ['M08', 'ノア', 'トヨタ', 'car', 'ZRR70', 7, 4],
    ['M09', 'ダイナ', 'トヨタ', 'truck', 'XZU710', 7, 2],
    ['M10', 'ノート', '日産', 'car', 'E12', 6, 5],
    ['M11', 'セレナ', '日産', 'car', 'C26', 6, 3],
    ['M12', 'キャラバン', '日産', 'car', 'VR2E26', 6, 3],
    ['M13', 'エクストレイル', '日産', 'car', 'NT31', 6, 3],
    ['M14', 'アトラス', '日産', 'truck', 'SZ5F24', 6, 1],
    ['M15', 'フィット', 'ホンダ', 'car', 'GK3', 7, 4],
    ['M16', 'フリード', 'ホンダ', 'car', 'GB3', 7, 3],
    ['M17', 'ステップワゴン', 'ホンダ', 'car', 'RK1', 7, 2],
    ['M18', 'エブリイ', 'スズキ', 'car', 'DA17V', 6, 4],
    ['M19', 'キャリイ', 'スズキ', 'car', 'DA16T', 6, 3],
    ['M20', 'キャンター', '三菱ふそう', 'truck', 'FBA20', 6, 3],
    ['M21', 'ファイター', '三菱ふそう', 'truck', 'FK61F', 6, 1],
    ['M22', 'エルフ', 'いすゞ', 'truck', 'NKR85', 7, 3],
    ['M23', 'フォワード', 'いすゞ', 'truck', 'FRR90', 7, 1],
    ['M24', 'デュトロ', '日野', 'truck', 'XZU605', 7, 2],
    ['M25', 'レンジャー', '日野', 'truck', 'FC9J', 6, 1],
    ['M26', 'デミオ', 'マツダ', 'car', 'DJ3FS', 6, 2],
    ['M27', 'ボンゴ', 'マツダ', 'truck', 'SKP2T', 6, 2],
    ['M28', 'フォレスター', 'スバル', 'car', 'SJ5', 6, 2],
    ['M29', 'デリカD:5', '三菱', 'car', 'CV5W', 7, 2],
    ['M30', 'パジェロ', '三菱', 'car', 'V98W', 6, 1],
  ];
  const modelList = models.map(([id, name, maker, cls, prefix]) => ({ id, name, maker, cls, prefix }));

  // 置き場所の区画。A〜F の各エリアに列が 9 本、1 列に 10 台まで。
  const areas = ['A', 'B', 'C', 'D', 'E', 'F'].map((code, i) => ({
    code, name: `${code}エリア`, rows: 9, capacity: 10, note: i < 2 ? '事務所側' : i < 4 ? '中央' : '奥（トラック可）',
  }));
  const spots = [
    { code: '整備棟', capacity: 6 },
    { code: '板金ブース', capacity: 4 },
    { code: '検査ライン', capacity: 3 },
    { code: '撮影スペース', capacity: 2 },
  ];

  // mode: table = 料金表の金額が自動で入る / manual = 金額を手で入れる
  // recheckDays: この検査で不合格になったとき、何日以内に再検査が必要か（検査の種類ごとに決める）
  // part: 工賃といっしょに入れる部品代の作業 / isPart: 部品代そのもの（工賃とセットで入れる）
  const items = [
    { code: 'EA', name: 'EA検査', cat: '検査', mode: 'table', unit: '台', prices: { car: 6000, truck: 9000 }, recheckDays: 30 },
    { code: 'IN2', name: 'その他の検査', cat: '検査', mode: 'table', unit: '台', prices: { car: 5000, truck: 8000 }, recheckDays: 14 },
    { code: 'REI', name: '再検査', cat: '検査', mode: 'table', unit: '台', prices: { car: 4000, truck: 6000 } },
    { code: 'TRP', name: '陸送（港まで）', cat: '陸送', mode: 'table', unit: '台', prices: { car: 8000, truck: 18000 }, next: { from: '2026-12-01', prices: { car: 8500, truck: 19000 } } },
    { code: 'TRX', name: '陸送（港以外）', cat: '陸送', mode: 'manual', unit: '台' },
    { code: 'TIW', name: 'タイヤ交換 工賃', cat: '整備', mode: 'table', unit: '本', prices: { car: 1500, truck: 3000 }, part: 'TIP' },
    { code: 'TIP', name: 'タイヤ本体', cat: '整備', mode: 'manual', unit: '本', isPart: true },
    { code: 'BTW', name: 'バッテリー交換 工賃', cat: '整備', mode: 'table', unit: '個', prices: { car: 2000, truck: 3000 }, part: 'BTP' },
    { code: 'BTP', name: 'バッテリー本体', cat: '整備', mode: 'manual', unit: '個', isPart: true },
    { code: 'PTS', name: '部品代', cat: '整備', mode: 'manual', unit: '個', isPart: true },
    { code: 'PRT', name: '部品交換', cat: '整備', mode: 'manual', unit: '式' },
    { code: 'RPR', name: '修理', cat: '整備', mode: 'manual', unit: '式' },
    { code: 'BAN', name: '板金塗装', cat: '板金', mode: 'manual', unit: '式' },
    { code: 'PHB', name: '板金時の写真撮影', cat: '撮影', mode: 'table', unit: '回', prices: { car: 0, truck: 0 } },
    { code: 'P40', name: '商品化撮影 40カット', cat: '撮影', mode: 'table', unit: '台', prices: { car: 3000, truck: 3000 } },
    { code: 'P60', name: '商品化撮影 60カット', cat: '撮影', mode: 'table', unit: '台', prices: { car: 4500, truck: 4500 } },
    { code: 'WSH', name: '洗車', cat: 'その他', mode: 'table', unit: '台', prices: { car: 2500, truck: 5000 } },
    { code: 'CLN', name: '室内清掃', cat: 'その他', mode: 'table', unit: '台', prices: { car: 4000, truck: 6000 } },
  ].map((it) => ({ next: null, prices: null, active: true, ...it }));

  const MANUAL_AMOUNTS = {
    TRX: [12000, 15000, 15000, 18000, 22000],
    TIP: [6000, 7500, 8000, 8000, 9500, 12000],
    BTP: [9800, 12000, 14000],
    PRT: [3000, 4500, 6000, 8000, 12000, 15000],
    RPR: [5000, 8000, 12000, 15000, 18000, 25000, 40000],
    BAN: [9000, 12000, 15000, 18000, 20000, 20000, 25000, 30000, 35000, 45000],
  };
  const FAIL_REASONS = [
    ['バンパーへこみ', 'BAN'], ['ドアのへこみ・キズ', 'BAN'], ['下回りのサビ', 'RPR'],
    ['ヘッドライト不点灯', 'PRT'], ['オイル漏れ', 'RPR'], ['フロントガラスのヒビ', 'PRT'],
  ];

  function build() {
    const r = YU.rng(20261126);
    const pickModel = () => {
      const m = r.weighted(models.map((row) => [row, row[6]]));
      return m;
    };
    const pickCustomer = () => r.weighted(customers.map((c, i) => [c, customerWeights[i]]));
    const usedChassis = new Set();
    const chassisFor = (m) => {
      for (;;) {
        const digits = m[5];
        let serial = '';
        for (let i = 0; i < digits; i += 1) serial += String(r.int(0, 9));
        const ch = `${m[4]}-${serial}`;
        if (!usedChassis.has(ch)) { usedChassis.add(ch); return ch; }
      }
    };
    // 今日より前の営業日を、新しい日ほど多めに選ぶ
    const pastWorkday = (maxBack, minBack = 0) => {
      for (;;) {
        const back = minBack + Math.floor(Math.pow(r(), 1.35) * (maxBack - minBack + 1));
        const d = addDays(TODAY, -back);
        if (isWorkday(d)) return d;
      }
    };
    const nextWorkday = (d, n = 1) => {
      let cur = d;
      let left = n;
      while (left > 0) { cur = addDays(cur, 1); if (isWorkday(cur)) left -= 1; }
      return cur;
    };
    const fieldOf = (team) => staff.filter((s) => s.team === team).map((s) => s.id);

    const vehicles = [];
    const works = [];
    const inspections = [];
    let vSeq = 0;
    let wSeq = 0;
    let iSeq = 0;
    const mgmtSeq = {};

    const newVehicle = (base) => {
      vSeq += 1;
      const m = base.model || pickModel();
      const c = base.customer || pickCustomer();
      let mgmtNo = '';
      if (c.mgmtNo) {
        mgmtSeq[c.id] = (mgmtSeq[c.id] || 4100 + r.int(0, 300)) + r.int(1, 3);
        mgmtNo = `${c.mgmtPrefix}${mgmtSeq[c.id]}`;
      }
      const chassis = chassisFor(m);
      const v = {
        id: `V${String(vSeq).padStart(4, '0')}`,
        customerId: c.id,
        chassis,
        modelId: m[0],
        mgmtNo,
        kind: 'yard',
        status: 'in',
        plannedDate: null,
        inDate: null,
        outDate: null,
        outPlannedDate: null,
        shipDate: null,
        location: '',
        docChassis: chassis,
        source: c.bulk ? 'file' : 'manual',
        onsitePlace: '',
        memo: '',
        ...base.fields,
      };
      vehicles.push(v);
      return { v, m, c };
    };
    const addWork = (v, cls, code, opts) => {
      wSeq += 1;
      const it = items.find((x) => x.code === code);
      const qty = opts.qty || 1;
      let unitPrice;
      if (it.mode === 'table') {
        const useNext = it.next && opts.date && opts.date >= it.next.from;
        unitPrice = (useNext ? it.next.prices : it.prices)[cls];
      } else {
        unitPrice = opts.unitPrice ?? r.pick(MANUAL_AMOUNTS[code] || [10000]);
        if (code === 'TIP' && cls === 'truck') unitPrice = r.pick([18000, 22000, 26000]);
      }
      const w = {
        id: `W${String(wSeq).padStart(5, '0')}`,
        vehicleId: v.id,
        itemCode: code,
        name: it.name,
        qty,
        unitPrice,
        amount: unitPrice * qty,
        status: opts.done ? 'done' : 'todo',
        instructedDate: opts.instructed || opts.date,
        doneDate: opts.done ? opts.date : null,
        dueDate: opts.done ? null : (opts.due || null),
        assigneeId: opts.assignee || null,
        note: opts.note || '',
        partOf: null,
        invoiceId: null,
      };
      works.push(w);
      return w;
    };
    const addInspection = (v, data) => {
      iSeq += 1;
      const ins = { id: `I${String(iSeq).padStart(4, '0')}`, vehicleId: v.id, type: 'EA検査', reason: '', ...data };
      inspections.push(ins);
      return ins;
    };

    // 1台分の作業の流れを作る。end までに終わったものは完了、それ以降は指示中。
    const lifecycle = (v, m, c, start, end, opts = {}) => {
      const cls = m[3];
      let day = start;
      const step = (n) => { day = nextWorkday(day, n); return day; };
      const doneBy = (d) => d <= end;
      const assign = (team) => r.pick(fieldOf(team));
      const todoDue = (d) => (d < TODAY ? TODAY : d);

      if (r.chance(0.18) && c.id !== 'C06') {
        const d = step(r.int(0, 2));
        addWork(v, cls, 'WSH', { date: d, done: doneBy(d), assignee: assign('整備'), due: todoDue(d) });
      }
      if (r.chance(0.08)) {
        const d = step(r.int(0, 2));
        addWork(v, cls, 'TIW', { date: d, done: doneBy(d), qty: 4, assignee: assign('整備'), due: todoDue(d) });
        addWork(v, cls, 'TIP', { date: d, done: doneBy(d), qty: 4, assignee: assign('整備'), due: todoDue(d) });
      }
      if (r.chance(0.05)) {
        const d = step(r.int(0, 2));
        addWork(v, cls, 'BTW', { date: d, done: doneBy(d), assignee: assign('整備'), due: todoDue(d) });
        addWork(v, cls, 'BTP', { date: d, done: doneBy(d), assignee: assign('整備'), due: todoDue(d) });
      }
      if ((c.id === 'C01' || c.id === 'C02' || c.id === 'C07') && r.chance(0.35)) {
        const d = step(r.int(0, 2));
        addWork(v, cls, r.chance(0.6) ? 'P40' : 'P60', { date: d, done: doneBy(d), assignee: 'S14', due: todoDue(d) });
      }
      if (r.chance(0.04)) {
        const d = step(r.int(0, 3));
        addWork(v, cls, 'CLN', { date: d, done: doneBy(d), assignee: assign('整備'), due: todoDue(d) });
      }
      if (opts.inspect) {
        const d = opts.failDate || step(r.int(1, 4));
        if (!doneBy(d)) {
          addWork(v, cls, 'EA', { date: d, done: false, assignee: 'S11', due: todoDue(d) });
        } else {
          const fail = opts.forceFail || r.chance(0.12);
          addWork(v, cls, 'EA', { date: d, done: true, assignee: 'S11' });
          if (!fail) {
            addInspection(v, { date: d, result: 'pass' });
          } else {
            const [reason, fix] = r.pick(FAIL_REASONS);
            const failDay = d;
            addInspection(v, { date: failDay, result: 'fail', reason, deadline: addDays(failDay, 30) });
            const fixDay = nextWorkday(failDay, r.int(2, 6));
            if (fix === 'BAN') {
              addWork(v, cls, 'PHB', { date: failDay, done: true, assignee: 'S12', note: reason });
            }
            const fixDone = doneBy(fixDay) && !opts.keepOpen;
            addWork(v, cls, fix, { date: fixDay, done: fixDone, assignee: fix === 'BAN' ? 'S12' : 'S13', note: reason, due: todoDue(fixDay) });
            if (fixDone) {
              const re = nextWorkday(fixDay, r.int(1, 3));
              if (doneBy(re)) {
                addWork(v, cls, 'REI', { date: re, done: true, assignee: 'S11' });
                addInspection(v, { date: re, result: 'pass', recheck: true });
              } else {
                addWork(v, cls, 'REI', { date: re, done: false, assignee: 'S11', due: todoDue(re) });
              }
            }
          }
        }
      }
    };

    // 搬出済み（過去70日）
    for (let i = 0; i < 170; i += 1) {
      const outDate = i < 14 ? TODAY : pastWorkday(68, 1);
      const inDate = (() => { for (;;) { const d = addDays(outDate, -r.int(8, 45)); if (isWorkday(d)) return d; } })();
      const { v, m, c } = newVehicle({ fields: { status: 'out', inDate, outDate, location: '' } });
      lifecycle(v, m, c, inDate, outDate, { inspect: r.chance(0.7) });
      if (r.chance(0.92)) addWork(v, m[3], 'TRP', { date: outDate, done: true, assignee: r.pick(fieldOf('陸送')) });
      // 搬出した車の作業は、すべて搬出日までに終わっている
      works.filter((w) => w.vehicleId === v.id && w.status === 'todo').forEach((w) => {
        w.status = 'done';
        w.doneDate = w.instructedDate && w.instructedDate <= outDate ? w.instructedDate : outDate;
        w.dueDate = null;
      });
    }

    // 在庫（置いている車）
    const stock = [];
    for (let i = 0; i < 452; i += 1) {
      const inDate = i < 18 ? TODAY : pastWorkday(80, 1);
      const made = newVehicle({ fields: { status: 'in', inDate } });
      stock.push(made);
    }
    // 再検査の期限が近い車を、決まった数だけ作る（期限切れ1台・7日以内3台・それより先3台）
    const failPlan = [
      { failDate: addDays(TODAY, -31), keepOpen: true },
      { failDate: addDays(TODAY, -28), keepOpen: true },
      { failDate: addDays(TODAY, -26), keepOpen: true },
      { failDate: addDays(TODAY, -25), keepOpen: false },
      { failDate: addDays(TODAY, -24), keepOpen: true },
      { failDate: addDays(TODAY, -15), keepOpen: true },
      { failDate: addDays(TODAY, -12), keepOpen: false },
      { failDate: addDays(TODAY, -8), keepOpen: true },
      { failDate: addDays(TODAY, -4), keepOpen: true },
    ];
    stock.forEach(({ v, m, c }, idx) => {
      const plan = failPlan[idx - 30];
      if (plan) {
        if (YU.diffDays(v.inDate, plan.failDate) < 2) v.inDate = addDays(plan.failDate, -5);
        lifecycle(v, m, c, v.inDate, addDays(TODAY, -1), { inspect: true, forceFail: true, failDate: plan.failDate, keepOpen: plan.keepOpen });
      } else {
        lifecycle(v, m, c, v.inDate, addDays(TODAY, -1), { inspect: r.chance(0.65) });
      }
    });
    // ロケーションを割り当てる（A-1 は 9 台）
    const slots = [];
    areas.forEach((a) => { for (let row = 1; row <= a.rows; row += 1) slots.push({ code: `${a.code}-${row}`, left: a.capacity }); });
    let si = 0;
    stock.forEach(({ v }, idx) => {
      const working = works.some((w) => w.vehicleId === v.id && w.status === 'todo' && ['BAN', 'RPR'].includes(w.itemCode));
      if (working && r.chance(0.5)) { v.location = r.chance(0.5) ? '板金ブース' : '整備棟'; return; }
      if (idx < 18 && r.chance(0.3)) { v.location = '検査ライン'; return; }
      while (slots[si] && (slots[si].left <= (slots[si].code === 'A-1' ? 1 : r.int(0, 2)))) si += 1;
      if (!slots[si]) si = 0;
      v.location = slots[si].code;
      slots[si].left -= 1;
    });
    // 特別な場所（検査ライン・整備棟など）に置ける台数を超えた車は、空いている区画へ移す
    stock.forEach(({ v }) => {
      const spot = spots.find((sp) => sp.code === v.location);
      if (!spot) return;
      spot.used = (spot.used || 0) + 1;
      if (spot.used <= spot.capacity) return;
      const free = slots.find((sl) => sl.left > 0);
      if (free) { v.location = free.code; free.left -= 1; }
    });
    spots.forEach((sp) => { delete sp.used; });
    // 搬出予定（今日・明日）
    stock.filter(({ v }) => v.inDate < addDays(TODAY, -14)).slice(0, 26).forEach(({ v }, i) => {
      v.outPlannedDate = i < 16 ? TODAY : nextWorkday(TODAY, 1);
    });

    // 書類（輸出抹消）の車体番号が得意先の入力と違う車
    [stock[5], stock[61], stock[200]].forEach(({ v }) => {
      v.docChassis = v.chassis.replace(/(\d)(\d)$/, (_, a, b) => `${b}${a}`);
      if (v.docChassis === v.chassis) v.docChassis = v.chassis.replace(/\d$/, (d) => String((Number(d) + 1) % 10));
    });
    // まだ書類が届いていない車
    stock.slice(0, 18).forEach(({ v }, i) => { if (i % 3 === 0) v.docChassis = ''; });

    // 入荷予定（今日の残り12台・明日10台）
    for (let i = 0; i < 22; i += 1) {
      const c = i < 14 ? customers[0] : i < 19 ? customers[1] : customers[2];
      const { v } = newVehicle({ customer: c, fields: { status: 'planned', plannedDate: i < 12 ? TODAY : nextWorkday(TODAY, 1), inDate: null, docChassis: '' } });
      v.source = c.bulk ? 'file' : 'manual';
    }

    // 出張作業（車は動かない）
    for (let i = 0; i < 5; i += 1) {
      const d = pastWorkday(20, 0);
      const c = customers[[3, 4, 7, 2, 8][i]];
      const { v, m } = newVehicle({ customer: c, fields: { kind: 'onsite', status: 'onsite', inDate: d, location: '', onsitePlace: `${c.name} 敷地内`, docChassis: '' } });
      addWork(v, m[3], i % 2 ? 'RPR' : 'BAN', { date: d, done: d < TODAY, assignee: i % 2 ? 'S13' : 'S12', due: TODAY });
      if (i === 0) addWork(v, m[3], 'TIW', { date: d, done: d < TODAY, qty: 4, assignee: 'S13', due: TODAY });
    }

    // 今日の作業の割り振りを整える（指示中の作業は担当者付き）
    works.filter((w) => w.status === 'todo' && !w.dueDate).forEach((w) => { w.dueDate = TODAY; });
    // 予定日を過ぎてしまった作業を少しだけ作る（洗車・清掃・撮影など急がない作業）
    works.filter((w) => w.status === 'todo' && ['WSH', 'CLN', 'P40', 'P60', 'TIW'].includes(w.itemCode) && w.dueDate === TODAY)
      .slice(0, 5).forEach((w, i) => { w.dueDate = addDays(TODAY, -1 - (i % 2)); w.instructedDate = addDays(TODAY, -3 - (i % 2)); });

    // 船積日: 港へ出した車は、搬出の3〜9日後の船に積む。乱数を使わず車の番号から決める（ほかの内容を変えないため）。
    // 出したばかりの車の一部は、まだ船が決まっていない
    vehicles.forEach((v, i) => {
      if (v.status !== 'out') return;
      const byShip = (customers.find((c) => c.id === v.customerId) || {}).billBasis === 'ship';
      const undecided = byShip ? v.outDate >= addDays(TODAY, -7) : v.outDate >= addDays(TODAY, -3) && i % 3 === 0;
      v.shipDate = undecided ? null : addDays(v.outDate, 3 + (i % 7));
    });
    // 工賃と部品代のセット（タイヤ・バッテリー）: 同じ日に入れた部品代を、工賃の作業に結び付ける
    works.forEach((w) => {
      const partCode = (items.find((x) => x.code === w.itemCode) || {}).part;
      if (!partCode) return;
      const p = works.find((x) => x.vehicleId === w.vehicleId && x.itemCode === partCode && x.instructedDate === w.instructedDate && !x.partOf);
      if (p) p.partOf = w.id;
    });

    // ---- 請求書 ----
    const invoices = [];
    let invSeq = 0;
    const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
    const custById = new Map(customers.map((c) => [c.id, c]));
    const issue = (customerId, type, workList, issueDate, period) => {
      invSeq += 1;
      const ym = issueDate.slice(2, 7).replace('-', '');
      const subtotal = workList.reduce((s, w) => s + w.amount, 0);
      const tax = Math.floor(subtotal * 0.1);
      const due = type === 'monthly' ? monthEnd(addDays(monthEnd(issueDate), 1)) : addDays(issueDate, 7);
      const inv = {
        id: `INV${String(invSeq).padStart(4, '0')}`,
        no: `${ym}-${String(invSeq).padStart(4, '0')}`,
        customerId, type, issueDate, dueDate: due,
        periodFrom: period ? period[0] : null, periodTo: period ? period[1] : null,
        workIds: workList.map((w) => w.id), subtotal, tax, total: subtotal + tax, payments: [],
        basis: type === 'monthly' ? (custById.get(customerId).billBasis || 'done') : 'done',
      };
      workList.forEach((w) => { w.invoiceId = inv.id; });
      invoices.push(inv);
      return inv;
    };
    const doneWorks = works.filter((w) => w.status === 'done' && w.amount >= 0);
    const custOf = (w) => custById.get(vehicleById.get(w.vehicleId).customerId);

    // 請求する月を決める日付: 船積日で締める得意先は、その車の船積日。それ以外は作業の完了日
    const billDateOf = (w) => (custOf(w).billBasis === 'ship' ? (vehicleById.get(w.vehicleId).shipDate || '') : w.doneDate);

    // 月末締め: 8月分〜10月分
    ['2026-08', '2026-09', '2026-10'].forEach((ym) => {
      customers.filter((c) => c.billing === 'monthly').forEach((c) => {
        const list = doneWorks.filter((w) => custOf(w).id === c.id && billDateOf(w).startsWith(ym) && !w.invoiceId);
        if (list.length) issue(c.id, 'monthly', list, monthEnd(`${ym}-01`), [`${ym}-01`, monthEnd(`${ym}-01`)]);
      });
    });
    // 都度: 作業が終わった日ごとにまとめて請求（直近2日分はまだ）
    const eachKeys = new Map();
    doneWorks.filter((w) => custOf(w).billing === 'each' && w.doneDate <= addDays(TODAY, -3)).forEach((w) => {
      const key = `${custOf(w).id}|${w.doneDate}`;
      if (!eachKeys.has(key)) eachKeys.set(key, []);
      eachKeys.get(key).push(w);
    });
    [...eachKeys.entries()].sort((a, b) => a[0].split('|')[1].localeCompare(b[0].split('|')[1])).forEach(([key, list]) => {
      const [cid, d] = key.split('|');
      issue(cid, 'each', list, nextWorkday(d, 1));
    });
    invoices.sort((a, b) => a.issueDate.localeCompare(b.issueDate));
    invoices.forEach((inv, i) => {
      inv.id = `INV${String(i + 1).padStart(4, '0')}`;
      inv.no = `${inv.issueDate.slice(2, 4)}${inv.issueDate.slice(5, 7)}-${String(i + 1).padStart(4, '0')}`;
      inv.workIds.forEach((wid) => { const w = works.find((x) => x.id === wid); w.invoiceId = inv.id; });
    });
    // 入金
    invoices.forEach((inv) => {
      // ホクト貿易は10月半ばから11月初めの分が未入金のまま
      const late = inv.customerId === 'C06' && inv.issueDate >= '2026-10-14' && inv.issueDate <= '2026-11-06';
      if (late) return;
      // 入金日は今日より後にならず、日曜・祝日にもならない
      const payDay = (d) => {
        let cur = d > TODAY ? TODAY : d;
        while (!isWorkday(cur)) cur = addDays(cur, -1);
        return cur;
      };
      if (inv.dueDate < TODAY) {
        inv.payments.push({ date: payDay(addDays(inv.dueDate, -r.int(0, 5))), amount: inv.total, memo: '' });
      } else if (inv.type === 'monthly') {
        if (r.chance(0.55)) inv.payments.push({ date: payDay(addDays(TODAY, -r.int(1, 6))), amount: inv.total, memo: '' });
      } else if (r.chance(0.6)) {
        inv.payments.push({ date: payDay(addDays(inv.issueDate, r.int(1, 4))), amount: inv.total, memo: '' });
      }
    });
    // 一部だけ入金された請求書を1件
    const partial = invoices.find((inv) => inv.customerId === 'C10' && inv.payments.length === 0 && inv.total > 20000);
    if (partial) partial.payments.push({ date: addDays(TODAY, -2), amount: Math.floor(partial.total / 2 / 1000) * 1000, memo: '残りは月末に入金予定と連絡あり' });

    // 期限が2週間の検査（その他の検査）で不合格になった車2台と、次の営業日に受ける検査。請求書を作ったあとに足すので、過去の請求は変わらない
    const free = stock.filter(({ v, c }) => c.billing === 'monthly' && c.billBasis !== 'ship' && v.inDate < addDays(TODAY, -12) && !v.outPlannedDate
      && !works.some((w) => w.vehicleId === v.id) && !inspections.some((i) => i.vehicleId === v.id));
    [[addDays(TODAY, -9), '下回りのサビ', 'RPR'], [addDays(TODAY, -2), 'ヘッドライト不点灯', 'PRT']].forEach(([d, reason, fix], i) => {
      const { v, m } = free[i];
      addWork(v, m[3], 'IN2', { date: d, done: true, assignee: 'S11' });
      addInspection(v, { date: d, type: 'その他の検査', result: 'fail', reason, deadline: addDays(d, 14) });
      addWork(v, m[3], fix, { date: d, done: false, unitPrice: 12000, assignee: 'S13', note: reason, due: nextWorkday(TODAY, 1) });
    });
    free.slice(2, 9).forEach(({ v, m }, i) => {
      addWork(v, m[3], i < 5 ? 'EA' : 'IN2', { date: TODAY, done: false, assignee: 'S11', due: nextWorkday(TODAY, 1) });
    });

    const log = [
      { at: `${TODAY} 08:42`, staffId: 'S01', text: 'アオミ・オートトレードの入荷予定 14台をメールのファイルから取り込みました' },
      { at: `${TODAY} 09:05`, staffId: 'S11', text: 'EA検査を3台終えました' },
      { at: `${TODAY} 09:30`, staffId: 'S02', text: 'ホクト貿易に入金の確認を連絡しました' },
      { at: `${addDays(TODAY, -1)} 17:10`, staffId: 'S03', text: '陸送（港まで）の12月からの料金を登録しました' },
      { at: `${addDays(TODAY, -1)} 16:22`, staffId: 'S12', text: '板金塗装を2台終えました' },
    ];

    return {
      version: 2,
      company,
      staff,
      customers,
      models: modelList,
      areas,
      spots,
      items,
      vehicles,
      works,
      inspections,
      invoices,
      log,
      seq: { vehicle: vSeq, work: wSeq, inspection: iSeq, invoice: invoices.length, model: modelList.length, customer: customers.length },
    };
  }

  return { build };
})();
