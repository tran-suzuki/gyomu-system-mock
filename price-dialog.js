// 料金表のダイアログ（料金表を直す・作業を足す）の、押して楽しい部品。page-masters.js の itemDialog が使う。
//
//   YPD.mode(value)                    金額の入れ方を、2枚の大きな札で選ぶ（選んだ札へ枠が滑る）
//   YPD.chips(target, list)            押すと入力欄 target にその言葉が入るボタンの列（分類・単位）
//   YPD.dateChips(target)              改定日によく使う日（来月1日・1か月後・1月1日・4月1日）を一押しで入れる
//   YPD.diff(name)                     金額の欄の下に、税込の金額と「今との差」を出す場所
//   YPD.timeline()                     改定日と新しい金額を入れると、「今 → 改定日から」の見通しを出す場所
//   YPD.switchbox(name, checked, label) 一覧に出す・出さないの切り替え（入/切のつまみ）
//   YPD.wire(el, { cur })              上の部品を動かす。cur は今の金額（{ car, truck }。新しい作業なら空）
//
// 動きは操作の結果だけ（選んだ・入れた・変わった）。動かすのは transform と opacity。動きを減らす設定では最後の状態をすぐ出す。
window.YPD = (() => {
  const { esc, yen, fmtDate, addDays, TODAY } = YU;
  const taxIn = (n) => n + Math.floor(n * 0.1);
  const intOf = (s) => (String(s).trim() === '' ? NaN : Number(s));
  const valid = (n) => Number.isInteger(n) && n >= 0;

  function mode(value) {
    const opt = (v, icon, title, note) => `<label class="pd-opt">
        <input type="radio" name="mode" value="${v}" ${value === v ? 'checked' : ''}>
        <span class="pd-opt-ic">${UI.icon(icon, 20)}</span>
        <span class="pd-opt-t"><b>${esc(title)}</b><small>${esc(note)}</small></span>
      </label>`;
    return `<div class="pd-choice" role="radiogroup" aria-label="金額の入れ方" data-v="${esc(value)}">
        <span class="pd-choice-ink" aria-hidden="true"></span>
        ${opt('table', 'list', '料金表の金額が自動で入る', '検査・陸送など、値段が決まっている作業')}
        ${opt('manual', 'wrench', '毎回手で入れる', '修理・板金・タイヤ本体など')}
      </div>`;
  }

  const chips = (target, list) => `<div class="pd-chips" data-pd-target="${esc(target)}">${[...new Set(list)].map((x) => `<button type="button" class="pd-chip" data-pd-v="${esc(x)}" aria-pressed="false">${esc(x)}</button>`).join('')}</div>`;

  // 今日から1か月後（月末をまたぐときは、次の月の末日）
  function monthLater() {
    const first = addDays(YU.monthEnd(TODAY), 1);
    const end = YU.monthEnd(first);
    const same = `${first.slice(0, 8)}${TODAY.slice(8)}`;
    return same > end ? end : same;
  }

  function dateChips(target) {
    const [y, m] = TODAY.split('-').map(Number);
    const ymd = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-01`;
    const nextMonth = m === 12 ? ymd(y + 1, 1) : ymd(y, m + 1);
    const jan = ymd(y + 1, 1);
    const apr = m < 4 ? ymd(y, 4) : ymd(y + 1, 4);
    const days = [['来月1日', nextMonth], ['1か月後', monthLater()], ['1月1日', jan], ['4月1日', apr]]
      .filter(([, d], i, all) => all.findIndex(([, x]) => x === d) === i && d > TODAY);
    return `<div class="pd-chips pd-chips-date" data-pd-target="${esc(target)}">${days.map(([label, d]) => `<button type="button" class="pd-chip" data-pd-v="${d}" aria-pressed="false">${esc(label)}<small>${fmtDate(d)}</small></button>`).join('')}</div>`;
  }

  const diff = (name) => `<div class="pd-diff" data-pd-diff="${esc(name)}" aria-live="polite"></div>`;
  const timeline = () => '<div class="pd-timeline" data-pd-timeline aria-live="polite"></div>';
  const switchbox = (name, checked, label) => `<label class="pd-switch"><input type="checkbox" role="switch" name="${esc(name)}" ${checked ? 'checked' : ''}><span class="pd-switch-track" aria-hidden="true"><span class="pd-switch-knob"></span></span><span>${esc(label)}</span></label>`;

  // 差の札：上がる・下がる・同じ
  const kindOf = (now, next) => (next > now ? 'up' : next < now ? 'down' : 'same');
  function delta(now, next) {
    const d = next - now;
    if (!d) return '<span class="pd-d same" data-k="d">今と同じ</span>';
    const pct = now ? `（${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) / now * 1000) / 10}%）` : '';
    return `<span class="pd-d ${kindOf(now, next)}" data-k="d">${d > 0 ? '+' : '−'}${yen(Math.abs(d))}${pct}</span>`;
  }

  // 中身を入れ替え、印（data-pop）を付けた所のうち、前と変わった所だけを弾ませる。打っている途中の数字は弾ませない
  function swap(box, html) {
    const old = {};
    box.querySelectorAll('[data-pop]').forEach((e) => { old[e.dataset.pop] = e.dataset.popV; });
    box.innerHTML = html;
    box.querySelectorAll('[data-pop]').forEach((e) => {
      const k = e.dataset.pop;
      if (k in old && old[k] !== e.dataset.popV) TZ.pop(e);
    });
  }

  function wire(el, { cur = {} } = {}) {
    const form = () => UI.form(el);
    const input = (name) => el.querySelector(`[name="${name}"]`);
    const set = (name, v) => {
      const box = input(name);
      if (!box) return;
      box.value = v;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    };

    // 金額の入れ方：選んだ札へ枠が滑る。料金表の欄は、出すときだけ下から浮かび上がる
    const choice = el.querySelector('.pd-choice');
    const tableOnly = el.querySelector('[data-table-only]');
    const paintMode = (first) => {
      const v = form().mode;
      choice.dataset.v = v;
      const hide = v !== 'table';
      if (tableOnly.hidden !== hide) {
        tableOnly.hidden = hide;
        if (!hide && !first) TZ.enter(tableOnly, '.pd-rise', { max: 4 });
      }
    };

    // 押すと入る言葉のボタン：今の欄の言葉と同じボタンに印を付ける
    const paintChips = () => el.querySelectorAll('.pd-chips').forEach((row) => {
      const val = (input(row.dataset.pdTarget) || {}).value || '';
      row.querySelectorAll('.pd-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pdV === val)));
    });
    el.querySelectorAll('.pd-chip').forEach((b) => b.addEventListener('click', () => {
      set(b.parentElement.dataset.pdTarget, b.dataset.pdV);
      TZ.pop(b);
      input(b.parentElement.dataset.pdTarget).focus({ preventScroll: true });
    }));

    // 金額の欄の下：税込と、今との差。上がる・下がる・同じが切り替わったときだけ、差の札が弾む
    const paintDiff = (name) => {
      const box = el.querySelector(`[data-pd-diff="${name}"]`);
      if (!box) return;
      const n = intOf(form()[name]);
      const now = cur[name];
      const kind = valid(n) && valid(now) ? kindOf(now, n) : '';
      const html = valid(n)
        ? `<span class="pd-tax">税込 <b>${yen(taxIn(n))}</b></span>${kind ? ` <span data-pop="d" data-pop-v="${kind}">${delta(now, n)}</span>` : ''}`
        : '';
      swap(box, html);
    };

    // 改定の見通し：改定日と新しい金額がそろったら、下から浮かび上がる。改定日や上げ下げが変わったら、その札が弾む
    const paintTimeline = () => {
      const box = el.querySelector('[data-pd-timeline]');
      if (!box) return;
      const f = form();
      const nc = intOf(f.nextCar);
      const nt = intOf(f.nextTruck);
      const nowCar = intOf(f.car);
      const nowTruck = intOf(f.truck);
      const ready = f.nextFrom && f.nextFrom > TODAY && (valid(nc) || valid(nt));
      const was = box.childElementCount > 0;
      if (!ready) { box.innerHTML = ''; return; }
      const line = (k, label, now, next) => (valid(next) ? `<div class="pd-tl-row">
          <span class="pd-tl-k">${label}</span>
          <span class="pd-tl-now">${valid(now) ? yen(now) : '—'}</span>
          <span class="pd-tl-arrow" aria-hidden="true">${UI.icon('arrowRight', 16)}</span>
          <span class="pd-tl-new">${yen(next)}</span>
          ${valid(now) ? `<span data-pop="${k}" data-pop-v="${kindOf(now, next)}">${delta(now, next)}</span>` : ''}
        </div>` : '');
      const html = `<div class="pd-tl-head">${UI.icon('clock', 16)}<span><b data-pop="from" data-pop-v="${esc(f.nextFrom)}">${fmtDate(f.nextFrom)}</b>からの作業に、新しい金額が入ります</span></div>
        ${f.nextFrom < monthLater() ? `<p class="note note-warn pd-soon">得意先へのお知らせから改定日まで、1か月ありません（1か月後は ${fmtDate(monthLater())}）。日付を確かめてください。</p>` : ''}
        ${line('car', '乗用車', nowCar, nc)}${line('truck', 'トラック', nowTruck, nt)}`;
      swap(box, html);
      if (!was) TZ.enter(box, '.pd-tl-head, .pd-tl-row', { max: 3 });
    };

    const paintAll = (first) => {
      paintMode(first);
      paintChips();
      paintDiff('car');
      paintDiff('truck');
      paintTimeline();
    };
    el.addEventListener('input', () => paintAll(false));
    el.addEventListener('change', () => paintAll(false));
    paintAll(true);
  }

  return { mode, chips, dateChips, diff, timeline, switchbox, wire };
})();
