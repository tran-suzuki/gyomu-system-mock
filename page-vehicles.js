// 車両をさがす（#/vehicles）。検索欄は1つで、1台探すのも何台かまとめて探すのもここで行う。
// 先頭の YV は、車両まわりの画面（詳細・搬入・搬出・置き場所の配置）で共通に使う道具。
// ダイアログ（置き場所・搬出予定日・車種の欄・作業を入れる）は page-vehicle-work.js にある。
//
//   YV.cleanChassis(text)         全角→半角・大文字・空白を除く（ハイフンは残す）
//   YV.statusText(v)              状態を文字で（CSV 用）
//   YV.docState(v)                書類（輸出抹消）の車体番号: 'ok' 一致 | 'ng' 違う | 'none' まだ届いていない
//   YV.recheckText(v)             再検査の期限を短い文で（無ければ ''）
//   YV.notices(v)                 注意の札（再検査の期限・書類の番号違い）の HTML
//   YV.todoCounts()               車ごとの終わっていない作業の数（Map）
//   YV.place(v)                   置き場所の文字（出張なら出張先）
//   YV.exportCsv(name, list)      車の一覧を CSV で落とす
//   YV.modelByChassis(chassis)    車体番号の頭（型式）から車種を探す
//   YV.fixChassis(text)           車体番号の決まりで 0/O・1/I を直す → { chassis, fixes, model }
//   YV.readDocument(file, known)  書類の画像から車体番号を読み取る → { raw, chassis, fixes, model }
//   YV.progress(box, steps, ms)   box に進み具合の帯を出し、終わったら resolve する Promise
//   YV.live(el, fn)               入力のたびに fn(値) を呼ぶ。日本語の変換中は確定まで待つ
//   YV.lastListHash               最後に開いていた「車両をさがす」の URL（詳細から戻るとき用）
//   YV.tile(opts, key)            UI.tile の数字を、描き直しのたびに前の値から今の値へ回して弾ませる札にする
//   YV.stampAfter(selector, text) 描き直しのあとで、合う箱に判子を押す。1.2秒で消える（搬入・搬出・検査の合格など）
//   YV.celebrate(from)            今日の分が全部終わった節目だけ、紙吹雪を出す
window.YV = Object.assign(window.YV || {}, (() => {
  const { esc } = YU;

  const cleanChassis = (s) => String(s ?? '').normalize('NFKC').toUpperCase().replace(/[‐ー―−]/g, '-').replace(/\s+/g, '');

  function statusText(v) {
    if (v.kind === 'onsite' || v.status === 'onsite') return '出張';
    if (v.status === 'planned') return '入荷予定';
    if (v.status === 'out') return '搬出済';
    if (v.outPlannedDate) return `搬出予定 ${YU.fmtDate(v.outPlannedDate)}`;
    return '在庫';
  }

  // 0とO、1とI、ハイフンの有無は同じものとして比べる
  function docState(v) {
    if (!v.docChassis) return 'none';
    return YS.norm(v.docChassis) === YS.norm(v.chassis) ? 'ok' : 'ng';
  }

  function recheckText(v, info = YD.recheck(v.id)) {
    if (!info) return '';
    if (info.daysLeft < 0) return `再検査 期限を${-info.daysLeft}日過ぎています`;
    if (info.daysLeft === 0) return '再検査 今日まで';
    return `再検査 あと${info.daysLeft}日`;
  }

  function notices(v) {
    const out = [];
    const info = YD.recheck(v.id);
    if (info) out.push(UI.badge(recheckText(v, info), info.daysLeft <= 7 ? 'red' : 'amber'));
    if (docState(v) === 'ng') out.push(UI.badge('書類の番号違い', 'red'));
    return out.join(' ');
  }

  function todoCounts() {
    const m = new Map();
    YD.state.works.forEach((w) => { if (w.status === 'todo' && !YD.attached(w)) m.set(w.vehicleId, (m.get(w.vehicleId) || 0) + 1); });
    return m;
  }

  function place(v) {
    if (v.kind === 'onsite' || v.status === 'onsite') return `出張（${v.onsitePlace || '出張先が入っていません'}）`;
    if (v.status === 'in') return v.location || '未定';
    return '';
  }

  function exportCsv(name, list) {
    if (!list.length) { UI.toast('書き出す車がありません', 'warn'); return; }
    const todo = todoCounts();
    const head = ['車体番号', 'メーカー', '車種', '区分', '得意先', '管理番号', '状態', '置き場所', '入荷予定日', '搬入日', '搬出予定日', '搬出日', '出張先', '終わっていない作業', '書類の車体番号', '注意'];
    const rows = list.map((v) => {
      const c = YD.customer(v.customerId) || {};
      const warn = [recheckText(v), docState(v) === 'ng' ? '書類の番号違い' : ''].filter(Boolean).join(' / ');
      return [
        v.chassis, YD.maker(v), YD.modelName(v), YD.clsLabel(YD.cls(v)), c.name || '', v.mgmtNo, statusText(v),
        v.status === 'in' ? (v.location || '未定') : '', v.plannedDate || '', v.inDate || '', v.outPlannedDate || '', v.outDate || '',
        v.onsitePlace || '', todo.get(v.id) || 0, v.docChassis || '', warn,
      ];
    });
    YX.csv(`${name}_${YU.TODAY.replace(/-/g, '')}.csv`, [head, ...rows]);
    UI.toast(`${list.length}台を CSV で書き出しました`);
  }

  function modelByChassis(text) {
    const s = cleanChassis(text);
    if (!s) return null;
    const models = YD.state.models.filter((m) => m.prefix);
    if (s.includes('-')) {
      const head = YS.norm(s.split('-')[0]);
      return models.find((m) => YS.norm(m.prefix) === head) || null;
    }
    // ハイフンなしで打ったときは、頭が型式と同じで後ろに番号が続くものを探す（長い型式を優先）
    const n = YS.norm(s);
    return models.filter((m) => n.startsWith(YS.norm(m.prefix)) && n.length >= YS.norm(m.prefix).length + 5)
      .sort((a, b) => b.prefix.length - a.prefix.length)[0] || null;
  }

  // 車体番号は「型式-製造番号」。製造番号は数字だけなので O は 0、I は 1 と決まる。型式は登録している車種に合わせる。
  function fixChassis(text) {
    const s = cleanChassis(text);
    const fixes = [];
    if (!s.includes('-')) return { chassis: s, fixes, model: modelByChassis(s) };
    const [head, ...rest] = s.split('-');
    let serial = rest.join('');
    const o = (serial.match(/O/g) || []).length;
    const i = (serial.match(/[IL]/g) || []).length;
    serial = serial.replace(/O/g, '0').replace(/[IL]/g, '1');
    if (o) fixes.push(`ハイフンの後ろ（製造番号）は数字だけなので、「O」を「0」に直しました（${o}か所）`);
    if (i) fixes.push(`ハイフンの後ろ（製造番号）の「I」を「1」に直しました（${i}か所）`);
    const model = YD.state.models.find((m) => m.prefix && YS.norm(m.prefix) === YS.norm(head)) || null;
    let fixedHead = head;
    if (model && model.prefix !== head) {
      fixes.push(`型式「${head}」を、登録している車種の型式「${model.prefix}」に合わせました`);
      fixedHead = model.prefix;
    }
    return { chassis: `${fixedHead}-${serial}`, fixes, model };
  }

  function hashOf(s) {
    let h = 2166136261;
    for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function newChassis(r) {
    const models = YD.state.models.filter((m) => m.prefix);
    for (let k = 0; k < 50; k += 1) {
      const m = r.pick(models);
      const same = YD.state.vehicles.find((v) => v.modelId === m.id);
      const len = (same && (same.chassis.split('-')[1] || '').length) || 7;
      let serial = String(r.int(1, 9));
      while (serial.length < len) serial += String(r.int(0, 9));
      const ch = `${m.prefix}-${serial}`;
      if (!YD.state.vehicles.some((v) => YS.norm(v.chassis) === YS.norm(ch))) return ch;
    }
    return `${models[0].prefix}-${String(Date.now()).slice(-7)}`;
  }
  // 書類の画像から車体番号を読み取る。known は届いているはずの番号（無ければ新しく来た車の番号）。
  // コピーを重ねた書類では 0 と O、1 と I が見分けにくく、読み取ったままの文字はそう読めてしまうことがある。
  function readDocument(file, known) {
    const r = YU.rng(hashOf(`${file ? file.name : ''}|${file ? file.size : 0}|${known || ''}`));
    const target = cleanChassis(known) || newChassis(r);
    const [head, ...rest] = target.split('-');
    const chars = [...rest.join('-')];
    const cand = chars.map((ch, i) => (ch === '0' || ch === '1' ? i : -1)).filter((i) => i >= 0);
    const swap = new Set(cand.filter(() => r.chance(0.4)));
    if (!swap.size && cand.length) swap.add(cand[0]);
    const rawSerial = chars.map((ch, i) => (swap.has(i) ? (ch === '0' ? 'O' : 'I') : ch)).join('');
    const rawHead = /0/.test(head) && r.chance(0.5) ? head.replace('0', 'O') : head;
    const raw = rest.length ? `${rawHead}-${rawSerial}` : rawHead;
    return { raw, ...fixChassis(raw) };
  }

  function progress(box, steps, ms = 1500) {
    return new Promise((resolve) => {
      if (!box) { setTimeout(resolve, ms); return; }
      box.innerHTML = `<div class="vh-progress" role="status" aria-live="polite">
        <div class="row-between small"><span data-step>${esc(steps[0])}</span><span data-pct>0%</span></div>
        <div class="progress"><span style="transform:scaleX(0)"></span></div></div>`;
      const bar = box.querySelector('.progress > span');
      const stepEl = box.querySelector('[data-step]');
      const pctEl = box.querySelector('[data-pct]');
      const t0 = Date.now();
      const timer = setInterval(() => {
        const p = Math.min(1, (Date.now() - t0) / ms);
        bar.style.transform = `scaleX(${p.toFixed(3)})`;
        pctEl.textContent = `${Math.round(p * 100)}%`;
        stepEl.textContent = steps[Math.min(steps.length - 1, Math.floor(p * steps.length))];
        if (p >= 1) { clearInterval(timer); setTimeout(resolve, 200); }
      }, 60);
    });
  }

  function live(el, fn) {
    el.addEventListener('input', (ev) => { if (!ev.isComposing) fn(el.value); });
    el.addEventListener('compositionend', () => fn(el.value));
  }

  // ---- 手ざわり（tezawari）：搬入・搬出・検査などの「終わった」を見せる道具 ----
  // 数字の札。data-key と data-tz-pop を付けると、描き直しのとき TZ.morph が前の値から今の値へ回して弾ませる
  function tile(opts, key) {
    return UI.tile(opts).replace('class="tile-value" data-tz-count', `class="tile-value" data-tz-count data-key="${esc(key)}" data-tz-pop`);
  }
  // 描き直しで箱が入れ替わっても消えないよう、描き直しのあとで押す。状態は先に確定済みで、判子は見た目だけ
  function stampAfter(selector, text) {
    if (!window.TZ || TZ.reduced()) return;
    const host = document.querySelector(selector);
    if (!host) return;
    TZ.stamp(host, text);
    const mark = host.querySelector(':scope > .tz-stamp');
    setTimeout(() => {
      if (!mark) return;
      mark.classList.add('is-out');
      setTimeout(() => { mark.remove(); host.classList.remove('tz-stamped'); }, TZ.ms('--tz-t-dialog-out', 160) + 40);
    }, TZ.ms('--tz-t-flash', 1200));
  }
  // 節目（今日の分が全部終わった）だけ、一度出す
  function celebrate(from) {
    if (window.TZ) TZ.confetti(from || document.querySelector('.vh-tiles .tile'), { count: 40 });
  }

  return {
    cleanChassis, statusText, docState, recheckText, notices, todoCounts, place, exportCsv,
    modelByChassis, fixChassis, readDocument, progress, live, tile, stampAfter, celebrate, lastListHash: '#/vehicles',
  };
})());

// ---- 車両をさがす ----
// 検索欄は1つ。入れた中身で探し方が変わる。
//   ・改行・カンマ・読点・タブで2つ以上に区切ってある、または空白で区切った言葉がすべて車体番号らしい
//       → 入れた番号ごとに1台ずつ探す（見つかった／見つかりません／候補が複数）
//   ・それ以外（例「トヨタ 12345」）→ 言葉をすべて満たす車の一覧
// 状態・得意先・メーカー・置き場所・注意の絞り込みは、どちらにも効く。
(() => {
  const { esc, fmtDate } = YU;
  const PER = 50;
  const MAX_ROWS = 6;
  const MAX_CAND = 20;
  const STATUS = [['', 'すべて'], ['in', '在庫'], ['planned', '入荷予定'], ['onsite', '出張'], ['out', '搬出済']];
  const NOTES = [['ng', '書類の車体番号が違う車'], ['nodoc', '書類がまだ届いていない車'], ['recheck', '再検査待ちの車']];
  // picks: 1台ずつ探した結果で、チェックを付けた／外した車（車ID → true/false）
  const st = { q: '', status: '', customerId: '', maker: '', area: '', note: '', page: 0, hideOut: true, picks: new Map() };
  let seen = null;

  // 画面を開き直したとき（URL が変わったとき）だけ、URL の条件を読み直す
  function fromRoute(p) {
    if (p === seen) return;
    seen = p;
    const q = p.query || {};
    st.q = q.q || '';
    st.status = STATUS.some(([k]) => k && k === q.status) ? q.status : '';
    st.customerId = q.c || '';
    st.maker = q.maker || '';
    st.area = q.area || '';
    st.note = NOTES.some(([k]) => k === q.doc) ? q.doc : '';
    st.page = 0;
  }
  // 今の条件を URL に書いておく（詳細から戻ったとき同じ結果が出るように）
  function syncUrl() {
    const p = new URLSearchParams();
    [['q', st.q], ['status', st.status], ['c', st.customerId], ['maker', st.maker], ['area', st.area], ['doc', st.note]]
      .forEach(([k, v]) => { if (v) p.set(k, v); });
    const qs = p.toString();
    const hash = `#/vehicles${qs ? `?${qs}` : ''}`;
    YV.lastListHash = hash;
    try { window.history.replaceState(null, '', hash); } catch (err) { /* URL を書けなくても検索は続ける */ }
  }

  // 入れた中身を、1台ずつ探す番号に分ける。1台ずつ探す形でなければ null
  function splitNumbers(text) {
    const s = String(text || '').normalize('NFKC').trim();
    if (!s) return null;
    const parts = s.split(/[\n\r,、\t;]+/).map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 2) return parts;
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.every((w) => YS.isChassisLike(w))) return words;
    return null;
  }

  function noteOk(v) {
    if (st.note === 'ng') return YV.docState(v) === 'ng';
    if (st.note === 'nodoc') return v.status !== 'out' && YV.docState(v) === 'none';
    if (st.note === 'recheck') return !!YD.recheck(v.id);
    return true;
  }
  const filters = () => ({ customerId: st.customerId, maker: st.maker, location: st.area === 'none' ? '' : st.area });
  const extraOk = (v) => (st.area !== 'none' || (v.status === 'in' && !v.location)) && noteOk(v);
  const statusOk = (v) => (st.status ? v.status === st.status : true);

  // ---- 言葉をすべて満たす一覧 ----
  function baseList() { return YS.search(st.q, filters()).filter(extraOk); }
  const currentList = () => baseList().filter(statusOk);

  // ---- 1台ずつ探す ----
  // 状態を選んでいないときは「搬出済の車を除く」が効く
  function multiData(parts) {
    const raw = YS.multi(parts.join('\n'), filters());
    return raw.map((r) => {
      const base = r.hits.filter(extraOk);
      const hits = base.filter((v) => (st.status ? v.status === st.status : !(st.hideOut && v.status === 'out')));
      return { input: r.input, base, hits, hidden: base.length - hits.length, short: YS.norm(r.input).length < 3 };
    });
  }
  const picked = (r, v) => (st.picks.has(v.id) ? st.picks.get(v.id) : r.hits.length === 1);
  function selectedOf(data) {
    const ids = new Set();
    const list = [];
    data.forEach((r) => r.hits.forEach((v) => {
      if (picked(r, v) && !ids.has(v.id)) { ids.add(v.id); list.push(v); }
    }));
    return list;
  }
  const currentSelected = () => { const parts = splitNumbers(st.q); return parts ? selectedOf(multiData(parts)) : []; };

  // 出張の車は、置き場所の欄に「出張」と出張先を小さく出す
  function placeCell(v, place) {
    if (v.kind === 'onsite' || v.status === 'onsite') return `<span class="strong">出張</span><div class="small muted">${esc(v.onsitePlace || '')}</div>`;
    return place ? `<span class="nowrap">${esc(place)}</span>` : '<span class="muted">—</span>';
  }
  function row(v, n) {
    const c = YD.customer(v.customerId) || {};
    let inDay = fmtDate(v.inDate);
    if (v.kind === 'onsite' || v.status === 'onsite') inDay = `<span class="strong">出張</span> <span class="small muted">${fmtDate(v.inDate)}</span>`;
    else if (v.status === 'planned') inDay = `<span class="muted">予定 ${fmtDate(v.plannedDate)}</span>`;
    return `<tr data-go="#/vehicle/${esc(v.id)}">
      <td>${UI.chassis(v.chassis)}</td>
      <td class="vh-model">${esc(YD.modelName(v))}<div class="small muted">${esc(YD.maker(v))}</div></td>
      <td class="vh-cust">${esc(c.name || '')}</td>
      <td class="nowrap">${v.mgmtNo ? esc(v.mgmtNo) : '<span class="muted">—</span>'}</td>
      <td>${UI.vehicleStatus(v)}</td>
      <td class="vh-place">${placeCell(v, YV.place(v))}</td>
      <td class="nowrap">${inDay}</td>
      <td class="num">${n ? UI.badge(`${n}件`, 'amber') : '<span class="muted">なし</span>'}</td>
      <td class="vh-notes">${YV.notices(v)}</td>
    </tr>`;
  }

  function listResult() {
    const base = baseList();
    const list = base.filter(statusOk);
    const pages = Math.max(1, Math.ceil(list.length / PER));
    if (st.page >= pages) st.page = pages - 1;
    const shown = list.slice(st.page * PER, st.page * PER + PER);
    const todo = YV.todoCounts();
    const any = st.q || st.status || st.customerId || st.maker || st.area || st.note;
    const from = list.length ? st.page * PER + 1 : 0;
    const to = Math.min(list.length, (st.page + 1) * PER);
    const body = list.length ? `
      <div class="tbl-wrap"><table class="tbl vh-tbl">
        <thead><tr><th>車体番号</th><th>メーカー・車種</th><th>得意先</th><th>管理番号</th><th>状態</th><th>置き場所</th><th>搬入日</th><th class="num">残りの作業</th><th>注意</th></tr></thead>
        <tbody>${shown.map((v) => row(v, todo.get(v.id) || 0)).join('')}</tbody>
      </table></div>
      <div class="tbl-foot">
        <span>${from}〜${to}台目を表示（全 ${YU.num(list.length)}台）</span>
        ${pages > 1 ? `<span class="row">${UI.btn('前の50台', { act: 'prev', attrs: { disabled: st.page === 0 } })}<span>${st.page + 1} / ${pages}</span>${UI.btn('次の50台', { act: 'next', attrs: { disabled: st.page >= pages - 1 } })}</span>` : ''}
      </div>`
      : UI.empty(any ? '当てはまる車はありません。言葉を減らすか、条件を外してください。' : '登録されている車はありません。');
    const counts = { '': base.length };
    base.forEach((v) => { counts[v.status] = (counts[v.status] || 0) + 1; });
    return {
      counts,
      html: UI.card({
        title: st.q.trim() ? `「${st.q.trim()}」で見つかった車` : '車の一覧',
        sub: st.q.trim() ? '空白で区切った言葉を、すべて満たす車です。行を押すと右に概要が出ます（↑↓で前後の行）。2回押すと詳細が開きます。' : '行を押すと右に概要が出ます（↑↓で前後の行）。2回押すと詳細が開きます。',
        actions: UI.btn('この一覧を CSV で出す', { act: 'csv', icon: 'export', attrs: { disabled: !list.length } }),
        cls: 'flush vh-results',
        body,
      }),
    };
  }

  function multiResult(parts) {
    const data = multiData(parts);
    const sel = selectedOf(data);
    const found = data.filter((r) => r.hits.length === 1).length;
    const many = data.filter((r) => r.hits.length > 1).length;
    const none = data.filter((r) => !r.hits.length).length;
    const cells = (v) => {
      const c = YD.customer(v.customerId) || {};
      return `<td><a href="#/vehicle/${esc(v.id)}">${UI.chassis(v.chassis)}</a></td>
        <td class="vh-model">${esc(YD.modelName(v))}<div class="small muted">${esc(YD.maker(v))}</div></td>
        <td class="vh-cust">${esc(c.name || '')}</td><td>${UI.vehicleStatus(v)}</td>
        <td class="vh-place">${placeCell(v, YV.place(v))}</td><td class="vh-notes">${YV.notices(v)}</td>`;
    };
    const check = (r, v) => `<td class="c"><input type="checkbox" class="vh-pick" data-pick="${esc(v.id)}" ${picked(r, v) ? 'checked' : ''} aria-label="${esc(v.chassis)} を選ぶ"></td>`;
    const groups = data.map((r) => {
      const head = `<td class="strong nowrap">${esc(r.input)}</td>`;
      if (!r.hits.length) {
        let why = '車体番号を確かめてください';
        if (r.short) why = '3文字以上入れてください';
        else if (r.hidden) why = st.status ? `「${STATUS.find(([k]) => k === st.status)[1]}」以外の車が ${r.hidden}台あります（状態の絞り込みを外すと出ます）` : `搬出済の車が ${r.hidden}台あります（「搬出済の車を除く」を外すと出ます）`;
        return `<tbody data-input="${esc(r.input)}"><tr class="danger"><td></td>${head}<td>${UI.badge('見つかりません', 'red')}</td><td colspan="6" class="muted">${esc(why)}</td></tr></tbody>`;
      }
      if (r.hits.length === 1) {
        const v = r.hits[0];
        return `<tbody data-input="${esc(r.input)}"><tr class="${picked(r, v) ? 'sel' : ''}">${check(r, v)}${head}<td>${UI.badge('見つかった', 'green')}</td>${cells(v)}</tr></tbody>`;
      }
      const more = r.hits.length > MAX_CAND ? `<tr><td></td><td></td><td></td><td colspan="6" class="small muted">ほか ${r.hits.length - MAX_CAND}台。番号をもう少し長く入れると絞れます。</td></tr>` : '';
      return `<tbody data-input="${esc(r.input)}"><tr class="warn"><td></td>${head}<td>${UI.badge(`候補が${r.hits.length}台`, 'amber')}</td><td colspan="6" class="muted">当てはまる車にチェックを付けてください</td></tr>
        ${r.hits.slice(0, MAX_CAND).map((v) => `<tr class="vh-cand ${picked(r, v) ? 'sel' : ''}">${check(r, v)}<td></td><td></td>${cells(v)}</tr>`).join('')}${more}</tbody>`;
    }).join('');
    const dis = { disabled: !sel.length };
    const counts = { '': 0 };
    const seenIds = new Set();
    data.forEach((r) => r.base.forEach((v) => {
      if (seenIds.has(v.id)) return;
      seenIds.add(v.id);
      counts[''] += 1;
      counts[v.status] = (counts[v.status] || 0) + 1;
    }));
    return {
      counts,
      html: UI.card({
        title: `${data.length}件の番号を1台ずつ探しました`,
        sub: `見つかった ${found}件 ／ 候補が複数 ${many}件 ／ 見つかりません ${none}件。見つかった車には最初からチェックが付いています。`,
        actions: !st.status ? `<label class="check"><input type="checkbox" id="vh-hideout" ${st.hideOut ? 'checked' : ''}> 搬出済の車を除く</label>` : '',
        cls: 'flush vh-multi-result',
        body: `
          <div class="vh-selbar" id="vh-selbar">
            <span class="strong" data-key="vh-selcount" data-tz-pop>選んだ車 ${sel.length}台</span>
            <span class="row">
              ${UI.btn('搬出予定日を入れる', { act: 'm-outplan', icon: 'clock', attrs: dis })}
              ${UI.btn('置き場所を変える', { act: 'm-move', icon: 'map', attrs: dis })}
              ${UI.btn('CSVで出す', { act: 'm-csv', icon: 'export', attrs: dis })}
              ${UI.btn('この車を搬出する', { act: 'm-ship', icon: 'shipOut', kind: 'primary', attrs: dis })}
            </span>
          </div>
          <div class="tbl-wrap"><table class="tbl vh-mt" id="vh-mt">
            <thead><tr><th class="c">選ぶ</th><th>入れた番号</th><th>結果</th><th>車体番号</th><th>車種</th><th>得意先</th><th>状態</th><th>置き場所</th><th>注意</th></tr></thead>
            ${groups}
          </table></div>`,
      }),
    };
  }

  function render() {
    const s = YD.state;
    const parts = splitNumbers(st.q);
    const result = parts ? multiResult(parts) : listResult();
    const makers = [...new Set(s.models.map((m) => m.maker).filter(Boolean))];
    const areaOpts = [...s.areas.map((a) => [a.code, a.name]), ...s.spots.map((x) => [x.code, x.code]), ['none', '置き場所が決まっていない車']];
    const any = st.q || st.status || st.customerId || st.maker || st.area || st.note;
    const searchCard = UI.card({
      body: `
        <div class="vh-searchbox vh-searchbox-ta">
          ${UI.icon('search', 20)}
          <textarea id="vh-q" class="vh-search" rows="1" placeholder="例: 12345　トヨタ 12345　（何台かは改行かカンマで区切って貼り付け）" autocomplete="off" spellcheck="false" aria-label="車体番号・得意先・車種・管理番号で探す（何台かは改行かカンマで区切る）">${esc(st.q)}</textarea>
        </div>
        <div class="small muted vh-hint">
          <p><b>1台を探す</b>　車体番号は下5桁など一部だけで探せます。空白で区切ると、すべてに当てはまる車だけを出します（例「トヨタ 12345」）。</p>
          <p><b>何台か探す</b>　番号を改行かカンマで区切って貼り付けると、1台ずつの結果になります。</p>
          <p>Enter で探し、1台だけ見つかったらその車を開きます（改行は Shift+Enter）。</p>
        </div>
        <div class="vh-chips" role="group" aria-label="状態で絞り込む">
          ${STATUS.map(([k, l]) => `<button type="button" class="vh-chip ${st.status === k ? 'on' : ''}" data-status="${k}" aria-pressed="${st.status === k}">${esc(l)}<span class="vh-chip-n" data-key="vh-chipn-${k || 'all'}" data-tz-pop>${YU.num(result.counts[k] || 0)}</span></button>`).join('')}
        </div>
        <div class="vh-filters">
          ${UI.field('得意先', UI.select({ value: st.customerId, options: s.customers.map((c) => [c.id, c.name]), blank: 'すべての得意先', attrs: { id: 'vh-f-c', 'data-filter': 'customerId' } }))}
          ${UI.field('メーカー', UI.select({ value: st.maker, options: makers.map((m) => [m, m]), blank: 'すべてのメーカー', attrs: { id: 'vh-f-m', 'data-filter': 'maker' } }))}
          ${UI.field('置き場所', UI.select({ value: st.area, options: areaOpts, blank: 'すべての場所', attrs: { id: 'vh-f-a', 'data-filter': 'area' } }))}
          ${UI.field('注意', UI.select({ value: st.note, options: NOTES, blank: '指定しない', attrs: { id: 'vh-f-n', 'data-filter': 'note' } }))}
          <div class="vh-filters-end">${any ? UI.btn('条件をすべて外す', { act: 'reset', kind: 'quiet', icon: 'close' }) : ''}</div>
        </div>`,
    });
    return `${searchCard}${result.html}`;
  }

  // 何行か貼り付けたら、6行くらいまで欄を伸ばす
  function autosize(el) {
    el.style.height = 'auto';
    const line = parseFloat(getComputedStyle(el).lineHeight) || 26;
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_ROWS + 4)}px`;
    el.style.overflowY = el.scrollHeight > line * MAX_ROWS + 4 ? 'auto' : 'hidden';
  }
  // Enter で探しても1台も出なかったとき、検索欄を小さく揺らす（描き直しで欄が入れ替わるので、描き直しのあとで探す）
  const shakeSearch = () => { if (window.TZ) TZ.shake(document.querySelector('.vh-searchbox')); };
  const scrollToResults = () => {
    const top = document.querySelector('.vh-results, .vh-multi-result');
    if (top) top.scrollIntoView({ block: 'start' });
  };

  App.page('vehicles', {
    title: '車両をさがす',
    render(p) {
      fromRoute(p);
      return `
        ${UI.head({ title: '車両をさがす', sub: '車体番号・得意先・車種・管理番号で探せます。番号を何台分か貼り付けると、1台ずつ探します。' })}
        ${render()}`;
    },
    mount(root) {
      syncUrl();
      const q = root.querySelector('#vh-q');
      if (q) {
        autosize(q);
        q.addEventListener('input', () => autosize(q));
        YV.live(q, (val) => { if (val === st.q) return; st.q = val; st.page = 0; App.render(); });
        q.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
          ev.preventDefault();
          if (q.value !== st.q) { st.q = q.value; st.page = 0; App.render(); }
          const parts = splitNumbers(st.q);
          if (parts) {
            scrollToResults();
            if (multiData(parts).every((r) => !r.hits.length)) shakeSearch(); // 1台も見つからなかった
            return;
          }
          const list = currentList();
          if (list.length === 1) App.go(`#/vehicle/${list[0].id}`);
          else if (!list.length && st.q.trim()) shakeSearch();
        });
      }
      root.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
        st.status = b.dataset.status;
        st.page = 0;
        App.render();
      }));
      root.querySelectorAll('select[data-filter]').forEach((s) => s.addEventListener('change', () => {
        st[s.dataset.filter] = s.value;
        st.page = 0;
        App.render();
      }));
      const ho = root.querySelector('#vh-hideout');
      if (ho) ho.addEventListener('change', () => { st.hideOut = ho.checked; App.render(); });
      root.querySelectorAll('[data-pick]').forEach((c) => c.addEventListener('change', () => {
        st.picks.set(c.dataset.pick, c.checked);
        App.render();
      }));
    },
    actions: {
      reset() {
        Object.assign(st, { q: '', status: '', customerId: '', maker: '', area: '', note: '', page: 0 });
        st.picks.clear();
        App.render();
      },
      prev() { st.page = Math.max(0, st.page - 1); App.render(); scrollToResults(); },
      next() { st.page += 1; App.render(); scrollToResults(); },
      csv() { YV.exportCsv('車両一覧', currentList()); },
      'm-outplan'() { YV.setOutPlanned(currentSelected()); },
      'm-move'() { YV.moveVehicles(currentSelected()); },
      'm-csv'() { YV.exportCsv('探した車', currentSelected()); },
      'm-ship'() {
        const ids = currentSelected().filter((v) => v.status === 'in').map((v) => v.id);
        if (!ids.length) { UI.toast('搬出できるのは置いている車だけです', 'warn'); return; }
        App.go(`#/shipout?add=${ids.join(',')}`);
      },
    },
  });
})();
