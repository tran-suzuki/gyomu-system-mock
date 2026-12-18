// 検査と再検査の期限: 検査で不合格になった車は、検査の種類ごとに決めた日数（料金表で設定）のうちに再検査が必要。
// 再検査待ちは、期限の近い順・検査日の順・カレンダーの3つの見方を同じ場所で切り替える。
// 期限を過ぎた車は赤、7日以内の車は橙で知らせる。結果を入れると、直す作業と再検査をその場で指示できる。
(() => {
  const { esc, yen, fmtDate, TODAY } = YU;
  const STEP = 60;
  let S = { tab: 'wait', only: '', limit: STEP, hash: '', view: 'deadline', ym: TODAY.slice(0, 7), day: '' };
  // 表の行に名前（data-key）を付けると、結果を入れて行が減ったとき下の行が詰まり、増えた行は光る。
  // ただしタブ・絞り込みを変えた描き直しでは、行を滑らせず光らせない。そのため描き直しが済んでから名前を付ける
  let quiet = false;
  let deferKeys = false;
  const set = (patch) => { quiet = true; S = { ...S, ...patch }; App.render(); };
  const typeOf = (code) => YW.inspectionName(code);
  const codeOf = (type) => (type === '再検査' ? 'REI' : (YD.state.items.find((it) => YD.isInspection(it.code) && it.name === type) || { code: 'EA' }).code);
  const firstType = () => (YD.inspectionTypes()[0] || { name: 'EA検査' }).name;
  const typeBadge = (type) => UI.badge(type, type === '再検査' ? 'purple' : 'teal');
  const leftText = (d) => (d < 0 ? `${-d}日過ぎています` : d === 0 ? '今日まで' : `あと${d}日`);
  const leftTone = (d) => (d < 0 ? 'late' : d <= 7 ? 'soon' : '');
  const sbtn = (label, act, data, kind = 'ghost') => `<button type="button" class="btn btn-sm btn-${kind}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${esc(label)}</button>`;

  function syncQuery(params) {
    const hash = window.location.hash;
    if (hash === S.hash) return false;
    const tab = (params.query || {}).tab;
    S = { ...S, hash, ...(['wait', 'today', 'log'].includes(tab) ? { tab } : {}) };
    return true;
  }

  function addWorkdays(ymd, n) {
    let d = ymd;
    let left = n;
    while (left > 0) { d = YU.addDays(d, 1); if (YU.isWorkday(d)) left -= 1; }
    return d;
  }
  // 次に入れる検査の期限。直前が不合格なら、最初に不合格になった検査の期限のまま。そうでなければ、検査日からその種類の日数。
  function deadlineFor(vehicleId, date, type) {
    const list = YD.inspectionsOf(vehicleId);
    const last = list[list.length - 1];
    if (!last || last.result !== 'fail') return { deadline: YU.addDays(date, YD.recheckDays(type)), first: true, days: YD.recheckDays(type) };
    let first = last;
    for (let i = list.length - 1; i >= 0 && list[i].result === 'fail'; i -= 1) first = list[i];
    const deadline = first.deadline || YU.addDays(first.date, YD.recheckDays(first.type));
    return { deadline, first: false, failDate: first.date, days: YU.diffDays(first.date, deadline) };
  }
  // 不合格のあとに入れた「直す作業」と、指示中の「再検査」
  function followUps(v, failDate) {
    const list = YD.worksOf(v.id);
    const fix = list.filter((w) => YW.FIX_ITEMS.includes(w.itemCode) && (w.status === 'todo' || (w.instructedDate || '') >= failDate))
      .sort((a, b) => String(a.instructedDate).localeCompare(String(b.instructedDate)));
    return { fix: fix[fix.length - 1] || null, re: list.find((w) => w.itemCode === 'REI' && w.status === 'todo') || null };
  }
  const todayList = () => YD.state.works
    .filter((w) => YW.isInspection(w.itemCode) && w.status === 'todo' && w.dueDate && w.dueDate <= TODAY)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)) || YW.locKey(YD.vehicle(a.vehicleId)).localeCompare(YW.locKey(YD.vehicle(b.vehicleId))));

  const vcell = (v) => `${UI.chassis(v.chassis)}<div class="small muted">${esc(YD.modelName(v))}・${esc(YW.customerName(v))}</div>`;

  // 検査日から1週間たっても再検査が済んでいない車は、期限がまだ先でも目立たせる
  const sinceText = (d) => { const n = YU.diffDays(d, TODAY); return `<div class="small ${n >= 7 ? 'in-since' : 'muted'}">${n ? `${n}日前` : '今日'}</div>`; };
  const VIEWS = [['deadline', '期限の近い順'], ['date', '検査日の順'], ['cal', 'カレンダー']];
  const viewBar = () => `<div class="row in-log-filter" role="group" aria-label="再検査待ちの見方">${VIEWS.map(([k, l]) => `<button type="button" class="chip ${S.view === k ? 'on' : ''}" data-act="view" data-k="${k}" aria-pressed="${S.view === k}">${l}</button>`).join('')}</div>`;

  function waitArea(list) {
    if (S.view === 'cal') return viewBar() + calendar(list);
    const rows = S.view === 'date' ? list.slice().sort((a, b) => a.info.failDate.localeCompare(b.info.failDate) || a.info.deadline.localeCompare(b.info.deadline)) : list;
    return viewBar() + waitTable(rows);
  }

  // ---- カレンダー: 再検査の期限と検査の予定を、営業日・休みの日と見比べる ----
  function calendar(wait) {
    const start = `${S.ym}-01`;
    const end = YU.monthEnd(start);
    const lead = ['日', '月', '火', '水', '木', '金', '土'].indexOf(YU.weekday(start));
    const plans = YD.state.works.filter((w) => YW.isInspection(w.itemCode) && w.status === 'todo' && w.dueDate);
    const cells = Array.from({ length: lead }, () => '<span class="in-day blank"></span>');
    for (let d = start; d <= end; d = YU.addDays(d, 1)) {
      const dl = wait.filter((x) => x.info.deadline === d);
      const pl = plans.filter((w) => w.dueDate === d);
      const off = !YU.isWorkday(d);
      const hot = dl.some((x) => x.info.daysLeft <= 7);
      cells.push(`<button type="button" class="in-day ${off ? 'off' : ''} ${d === TODAY ? 'today' : ''} ${d === S.day ? 'on' : ''}" data-act="day" data-d="${d}" aria-pressed="${d === S.day}" aria-label="${fmtDate(d)}${off ? ' 休み' : ''} 再検査の期限 ${dl.length}台 検査の予定 ${pl.length}件">
        <span class="in-day-n">${Number(d.slice(8))}${off ? '<small>休み</small>' : ''}</span>
        ${dl.length ? `<span class="in-ev ${hot ? 'hot' : 'dl'}"><i>期限</i> ${dl.length}台</span>` : ''}
        ${pl.length ? `<span class="in-ev pl"><i>検査</i> ${pl.length}件</span>` : ''}</button>`);
    }
    let below = '<p class="note in-cal-note">日を押すと、その日が期限の車と、検査の予定が下に出ます。</p>';
    if (S.day) {
      const dl = wait.filter((x) => x.info.deadline === S.day);
      const pl = plans.filter((w) => w.dueDate === S.day);
      let prev = S.day;
      while (!YU.isWorkday(prev)) prev = YU.addDays(prev, -1);
      below = `<h3 class="in-cal-h">${fmtDate(S.day)}${YU.isWorkday(S.day) ? '' : '（休みの日）'}</h3>
        ${dl.length && prev !== S.day ? `<p class="note note-warn in-cal-note">期限の日が休みです。前の営業日の ${fmtDate(prev)} までに再検査をしてください。</p>` : ''}
        ${dl.length ? `<h4 class="in-cal-h4">再検査の期限 ${dl.length}台</h4>${waitTable(dl)}` : ''}
        ${pl.length ? `<h4 class="in-cal-h4">検査の予定 ${pl.length}件</h4>${todayTable(pl)}` : ''}
        ${dl.length || pl.length ? '' : UI.empty('この日が期限の車も、検査の予定もありません')}`;
    }
    return `<div class="in-cal">
      <div class="in-cal-head">${UI.btn('前の月', { act: 'month', kind: 'ghost', attrs: { 'data-n': -1 } })}<b>${YU.fmtMonth(S.ym)}</b>${UI.btn('次の月', { act: 'month', kind: 'ghost', attrs: { 'data-n': 1 } })}</div>
      <div class="in-grid">${['日', '月', '火', '水', '木', '金', '土'].map((w) => `<span class="in-wd">${w}</span>`).join('')}${cells.join('')}</div>
    </div>${below}`;
  }

  function waitTable(list) {
    if (!list.length) return UI.empty('再検査を待っている車はありません');
    const rows = list.map(({ vehicle: v, info }) => {
      const fu = followUps(v, info.failDate);
      const fix = fu.fix
        ? `${esc(fu.fix.name)} ${fu.fix.status === 'done' ? UI.badge(`完了 ${fmtDate(fu.fix.doneDate)}`, 'green') : UI.badge('指示中', 'amber')}`
        : sbtn('直す作業を指示', 'fix', { v: v.id });
      const re = fu.re
        ? `<span class="row">${UI.badge(`${fmtDate(fu.re.dueDate)} 予定`, 'blue')}${UI.avatar(fu.re.assigneeId)}</span>`
        : sbtn('再検査を指示', 're', { v: v.id });
      return `<tr data-go="#/vehicle/${esc(v.id)}" data-ikey="iw-${esc(v.id)}" class="${info.daysLeft < 0 ? 'danger' : info.daysLeft <= 7 ? 'warn' : ''}">
        <td>${vcell(v)}</td>
        <td class="num"><span class="days ${leftTone(info.daysLeft)}">${leftText(info.daysLeft)}</span></td>
        <td class="nowrap strong">${fmtDate(info.deadline)}<div class="small muted">${esc(info.type)}<br>${info.days}日以内</div></td>
        <td class="in-reason">${esc(info.reason || '')}</td>
        <td class="wk-loc">${YW.locCell(v)}</td>
        <td class="nowrap">${fmtDate(info.failDate)}${sinceText(info.failDate)}</td>
        <td>${fix}</td>
        <td>${re}</td>
        <td>${sbtn('結果を入れる', 'result', { v: v.id, w: fu.re ? fu.re.id : '' }, info.daysLeft <= 7 ? 'primary' : 'ghost')}</td>
      </tr>`;
    }).join('');
    return `<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>車体番号</th><th class="num">残り</th><th>期限</th><th>不合格の理由</th><th>置き場所</th><th>最初の検査日</th><th>直す作業</th><th>再検査</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  function todayTable(list) {
    if (!list.length) return UI.empty('今日の検査はありません');
    const rows = list.map((w) => {
      const v = YD.vehicle(w.vehicleId) || {};
      const info = YD.recheck(v.id);
      const late = w.dueDate < TODAY;
      return `<tr data-go="#/vehicle/${esc(v.id)}" data-ikey="it-${esc(w.id)}" class="${late ? 'warn' : ''}">
        <td>${vcell(v)}</td>
        <td class="wk-loc">${YW.locCell(v)}</td>
        <td>${typeBadge(typeOf(w.itemCode))}${w.note ? `<div class="small muted">${esc(w.note)}</div>` : ''}</td>
        <td class="nowrap ${late ? 'red strong' : ''}">${fmtDate(w.dueDate)}</td>
        <td>${UI.avatar(w.assigneeId, true)}</td>
        <td>${info ? `<span class="days ${leftTone(info.daysLeft)}">期限 ${fmtDate(info.deadline)}（${leftText(info.daysLeft)}）</span>` : '<span class="muted">—</span>'}</td>
        <td>${sbtn('結果を入れる', 'result', { v: v.id, w: w.id }, late ? 'primary' : 'ghost')}</td>
      </tr>`;
    }).join('');
    return `<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>車体番号</th><th>置き場所</th><th>検査</th><th>予定日</th><th>担当</th><th>再検査の期限</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  function logTable() {
    const all = YD.state.inspections.filter((i) => !S.only || i.result === S.only)
      .slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const shown = all.slice(0, S.limit);
    const filter = `<div class="row in-log-filter">${[['', 'すべて'], ['fail', '不合格だけ'], ['pass', '合格だけ']].map(([k, l]) => `<button type="button" class="chip ${S.only === k ? 'on' : ''}" data-act="only" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (!shown.length) return filter + UI.empty('検査の記録はありません');
    const rows = shown.map((i) => {
      const v = YD.vehicle(i.vehicleId) || {};
      return `<tr data-go="#/vehicle/${esc(v.id)}">
        <td class="nowrap">${fmtDate(i.date)}</td>
        <td>${vcell(v)}</td>
        <td>${typeBadge(i.type === '再検査' || i.recheck ? '再検査' : i.type || 'EA検査')}</td>
        <td>${i.result === 'pass' ? UI.badge('合格', 'green', 'check') : UI.badge('不合格', 'red', 'alert')}</td>
        <td>${esc(i.reason || '')}</td>
        <td class="nowrap">${i.deadline ? `再検査の期限 ${fmtDate(i.deadline)}` : ''}</td>
      </tr>`;
    }).join('');
    return `${filter}<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>検査日</th><th>車体番号</th><th>検査</th><th>結果</th><th>不合格の理由</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <div class="tbl-foot"><span>${all.length}件のうち ${shown.length}件を表示（新しい順）</span>${all.length > shown.length ? UI.btn('さらに表示', { act: 'more', kind: 'quiet' }) : ''}</div>`;
  }

  // ---- 結果を入れるダイアログ ----
  function resultDialog({ vehicleId = '', workId = '' } = {}) {
    let vid = vehicleId;
    const fixSel = YW.itemSelect('fixItem', 'BAN', { only: YW.FIX_ITEMS });
    const body = `
      <div data-err></div>
      ${vid ? '' : `<div class="in-find">${UI.field('車体番号（下5桁でよい）', UI.input({ name: 'find', placeholder: '例: 12345', attrs: { autocomplete: 'off' } }))}<div data-cands></div></div>`}
      <div data-veh></div>
      <div class="form-grid in-gap">
        ${UI.field('検査の種類', UI.select({ name: 'type', value: firstType(), options: [...YD.inspectionTypes().map((it) => [it.name, `${it.name}（初回）`]), ['再検査', '再検査']] }))}
        ${UI.field('検査日', UI.input({ name: 'date', type: 'date', value: TODAY, attrs: { max: TODAY } }))}
      </div>
      <div class="in-result" role="radiogroup" aria-label="結果">
        <label class="in-opt in-pass"><input type="radio" name="result" value="pass"><span>合格</span></label>
        <label class="in-opt in-fail"><input type="radio" name="result" value="fail"><span>不合格</span></label>
      </div>
      <div data-failbox hidden>
        <div class="form-grid">
          ${UI.field('不合格の理由', UI.select({ name: 'reason', options: [...YW.FAIL_REASONS.map(([r]) => [r, r]), ['その他', 'その他']], blank: '理由を選ぶ' }))}
          ${UI.field('詳しく（任意）', UI.input({ name: 'detail', placeholder: '例: 右前のバンパー' }))}
        </div>
        <div class="in-next">
          <label class="check"><input type="checkbox" name="doFix" checked><span class="strong">直す作業を指示する</span></label>
          <div class="form-grid">
            ${UI.field('作業', fixSel)}
            ${UI.field('担当', YW.staffSelect('fixWho', YW.defaultAssignee('BAN')))}
            ${UI.field('予定日', UI.input({ name: 'fixDue', type: 'date', value: addWorkdays(TODAY, 2) }))}
            ${UI.field('金額（円・決まっていれば）', UI.input({ name: 'fixPrice', type: 'number', attrs: { min: 0, inputmode: 'numeric' } }))}
          </div>
          <div data-fixwarn></div>
          <label class="check in-gap"><input type="checkbox" name="doRe" checked><span class="strong">再検査を指示する</span></label>
          <div class="form-grid">
            ${UI.field('担当', YW.staffSelect('reWho', YW.defaultAssignee('REI')))}
            ${UI.field('予定日', UI.input({ name: 'reDue', type: 'date', value: addWorkdays(TODAY, 4) }))}
          </div>
          <div data-deadline></div>
        </div>
      </div>
      <div data-work class="in-gap"></div>`;

    const workFor = (type) => {
      if (!vid) return null;
      const todo = YD.worksOf(vid).filter((w) => YW.isInspection(w.itemCode) && w.status === 'todo');
      return todo.find((w) => w.id === workId) || todo.find((w) => w.itemCode === codeOf(type)) || todo[0] || null;
    };

    function paintVehicle(el) {
      const v = YD.vehicle(vid);
      const box = el.querySelector('[data-veh]');
      if (!v) { box.innerHTML = ''; return; }
      const hist = YD.inspectionsOf(v.id);
      box.innerHTML = `<div class="in-veh">
        <div>${UI.chassis(v.chassis)} <span class="strong">${esc(YD.modelName(v))}</span></div>
        <div class="small muted">${esc(YW.customerName(v))}・${esc(YW.locText(v))}</div>
        ${hist.length ? `<ul class="list-plain in-hist">${hist.map((i) => `<li>${fmtDate(i.date)} ${esc(i.type || 'EA検査')} ${i.result === 'pass' ? UI.badge('合格', 'green', 'check') : UI.badge('不合格', 'red', 'alert')} ${esc(i.reason || '')}</li>`).join('')}</ul>` : '<div class="small muted">これまでの検査の記録はありません</div>'}
      </div>`;
      const last = hist[hist.length - 1];
      const w = workId ? YD.work(workId) : null;
      el.querySelector('[name="type"]').value = w ? typeOf(w.itemCode) : (last && last.result === 'fail' ? '再検査' : firstType());
    }

    function paint(el) {
      const f = UI.form(el);
      const fail = f.result === 'fail';
      const failBox = el.querySelector('[data-failbox]');
      const wasHidden = failBox.hidden;
      failBox.hidden = !fail;
      if (fail && wasHidden && window.TZ) TZ.enter(failBox, ':scope > *'); // 不合格を選んだときだけ、続きの入力欄が浮かび上がる
      const v = YD.vehicle(vid);
      const workBox = el.querySelector('[data-work]');
      if (!v) { workBox.innerHTML = ''; return; }
      const w = workFor(f.type);
      const code = codeOf(f.type);
      const price = YD.priceFor(code, YD.cls(v), f.date || TODAY) || 0;
      workBox.innerHTML = w
        ? `<p class="note">指示中の「${esc(w.name)}」（予定 ${fmtDate(w.dueDate)}・${esc((YD.staff(w.assigneeId) || {}).name || '担当未定')}）を完了にします。</p>`
        : `<label class="check"><input type="checkbox" name="charge" checked><span>「${esc(f.type)}」の料金（${yen(price)}）を作業に足して、請求に載せる</span></label>`;
      if (!fail) return;
      const dl = deadlineFor(v.id, f.date || TODAY, f.type);
      const over = f.doRe && f.reDue && f.reDue > dl.deadline;
      el.querySelector('[data-deadline]').innerHTML = `<p class="note ${over ? 'note-red' : 'note-warn'} in-gap">再検査の期限は <b>${fmtDate(dl.deadline)}</b> です（${dl.first ? 'この検査日' : `最初の不合格 ${fmtDate(dl.failDate)}`}から${dl.days}日）。${over ? '再検査の予定日が期限を過ぎています。' : ''}</p>`;
      const fp = Math.round(Number(f.fixPrice || 0));
      const warns = fp > 0 && f.fixItem ? YD.checkAmount(f.fixItem, YD.cls(v), fp, 1).warnings : [];
      el.querySelector('[data-fixwarn]').innerHTML = warns.length ? `<div class="note note-warn">${warns.map(esc).join('<br>')}</div>` : '';
    }

    function paintCands(el) {
      const box = el.querySelector('[data-cands]');
      if (!box) return;
      const q = UI.form(el).find || '';
      if (YS.norm(q).length < 3) { box.innerHTML = '<p class="small muted">3文字以上入れると候補が出ます</p>'; return; }
      const hits = YS.search(q).filter((v) => v.status === 'in' || v.status === 'onsite').slice(0, 8);
      box.innerHTML = hits.length
        ? `<ul class="list-plain in-cands">${hits.map((v) => `<li><label class="check"><input type="radio" name="vid" value="${esc(v.id)}" ${v.id === vid ? 'checked' : ''}>${YW.vline(v)}</label></li>`).join('')}</ul>`
        : '<p class="small red">置いている車に、合うものが見つかりません</p>';
    }

    function save(el, close) {
      const f = UI.form(el);
      const v = YD.vehicle(vid);
      const fail = f.result === 'fail';
      const errs = [];
      if (!v) errs.push('車を選んでください。');
      if (!f.result) errs.push('合格か不合格かを選んでください。');
      if (!f.date) errs.push('検査日を入れてください。');
      if (f.date > TODAY) errs.push('検査日に今日より後の日付は入れられません。');
      if (fail && !f.reason) errs.push('不合格の理由を選んでください。');
      if (fail && f.doFix && !f.fixDue) errs.push('直す作業の予定日を入れてください。');
      if (fail && f.doRe && !f.reDue) errs.push('再検査の予定日を入れてください。');
      if (fail && f.doFix && f.fixPrice !== '' && !(Number(f.fixPrice) >= 0)) errs.push('金額は0以上の数で入れてください。');
      YW.showErr(el, errs);
      if (errs.length) return;
      const reason = fail ? (f.reason === 'その他' ? (f.detail.trim() || 'その他') : `${f.reason}${f.detail.trim() ? `（${f.detail.trim()}）` : ''}`) : '';
      const dl = deadlineFor(v.id, f.date, f.type);
      const w = workFor(f.type);
      const code = codeOf(f.type);
      const added = [];
      // 検査の記録・検査の作業の完了・直す作業・再検査をまとめて1回で保存する
      YD.batch(() => {
        YD.addInspection(v.id, { date: f.date, result: f.result, reason, type: f.type });
        if (w) YD.completeWork(w.id, { date: f.date });
        else if (f.charge) {
          YD.addWork(v.id, {
            itemCode: code, unitPrice: YD.priceFor(code, YD.cls(v), f.date) || 0, status: 'done', doneDate: f.date, instructedDate: f.date, dueDate: f.date,
            assigneeId: YD.me().role === 'field' ? YD.me().id : YW.defaultAssignee(code),
          });
        }
        if (fail && f.doFix) {
          YD.addWork(v.id, { itemCode: f.fixItem, unitPrice: Math.round(Number(f.fixPrice || 0)), dueDate: f.fixDue, assigneeId: f.fixWho || null, note: reason });
          added.push(YD.item(f.fixItem).name);
        }
        if (fail && f.doRe) {
          YD.addWork(v.id, { itemCode: 'REI', unitPrice: YD.priceFor('REI', YD.cls(v), f.reDue) || 0, dueDate: f.reDue, assigneeId: f.reWho || null, note: `期限 ${fmtDate(dl.deadline)}・${reason}` });
          added.push('再検査');
        }
      });
      close();
      UI.toast(fail
        ? `不合格を記録しました。再検査の期限は ${fmtDate(dl.deadline)} です${added.length ? `（${added.join('・')}を指示しました）` : ''}`
        : `${v.chassis.slice(-5)} の${f.type}を合格で記録しました`);
    }

    UI.modal({
      title: '検査の結果を入れる',
      wide: true,
      body,
      actions: [{ label: 'やめる' }, { label: '記録する', kind: 'primary', onClick: (close, el) => { save(el, close); return false; } }],
      mount(el) {
        el.addEventListener('input', (ev) => { if (ev.target.name === 'find') paintCands(el); paint(el); });
        el.addEventListener('change', (ev) => {
          const t = ev.target;
          if (t.name === 'result' && window.TZ) TZ.pop(t.closest('.in-opt')); // 合格・不合格を選んだ札が弾む
          if (t.name === 'vid') { vid = t.value; paintVehicle(el); }
          if (t.name === 'reason') {
            const fix = (YW.FAIL_REASONS.find(([r]) => r === t.value) || [])[1];
            if (fix) { el.querySelector('[name="fixItem"]').value = fix; el.querySelector('[name="fixWho"]').value = YW.defaultAssignee(fix); }
          }
          if (t.name === 'fixItem') el.querySelector('[name="fixWho"]').value = YW.defaultAssignee(t.value);
          if (t.name === 'fixDue' && t.value) el.querySelector('[name="reDue"]').value = addWorkdays(t.value, 2);
          paint(el);
        });
        paintCands(el);
        paintVehicle(el);
        paint(el);
      },
    });
  }

  App.page('inspect', {
    title: '検査と再検査の期限',
    render(params) {
      const urlChanged = syncQuery(params);
      deferKeys = quiet || urlChanged;
      quiet = false;
      const wait = YD.recheckList();
      const late = wait.filter((x) => x.info.daysLeft < 0).length;
      const soon = wait.filter((x) => x.info.daysLeft >= 0 && x.info.daysLeft <= 7).length;
      const today = todayList();
      const doneToday = YD.state.inspections.filter((i) => i.date === TODAY);
      // 札の数字に名前（data-key）を付ける。検査の結果を入れて件数が変わると、前の値から回って弾む
      const keyed = (html, i) => html.replace('class="tile-value" data-tz-count', `class="tile-value" data-tz-count data-key="ins-tile-${i}" data-tz-pop`);
      const tiles = [
        UI.tile({ label: '再検査の期限を過ぎた車', value: late, unit: '台', tone: late ? 'red' : 'green', icon: late ? 'alert' : 'check', href: '#/inspect?tab=wait' }),
        UI.tile({ label: '期限まで7日以内の車', value: soon, unit: '台', tone: soon ? 'amber' : 'green', icon: soon ? 'clock' : 'check', href: '#/inspect?tab=wait' }),
        UI.tile({ label: '再検査を待っている車', value: wait.length, unit: '台', tone: 'blue', icon: 'clock', href: '#/inspect?tab=wait' }),
        UI.tile({ label: '今日の検査', value: today.length, unit: '件', tone: 'teal', icon: 'list', href: '#/inspect?tab=today', sub: `今日入れた結果 ${doneToday.length}件（不合格 ${doneToday.filter((i) => i.result === 'fail').length}件）` }),
      ].map(keyed).join('');
      let content = '';
      if (S.tab === 'wait') content = waitArea(wait);
      else if (S.tab === 'today') content = todayTable(today);
      else content = logTable();
      return `
        ${UI.head({
          title: '検査と再検査の期限',
          sub: '検査で不合格になった車は、検査の種類ごとに決めた期限までに再検査が必要です。期限まで7日以内の車は橙、期限を過ぎた車は赤で表示します。期限の日数は「料金表・マスタ」で決めます。',
          actions: `${UI.btn('申込書・検査票を出す', { act: 'forms', icon: 'doc' })}${UI.btn('検査を指示する', { act: 'instruct', icon: 'plus' })}${UI.btn('検査の結果を入れる', { act: 'result', kind: 'primary', icon: 'check' })}`,
        })}
        <div class="tiles">${tiles}</div>
        <section class="card in-list">
          <div class="wk-tabs">${UI.tabs([['wait', '再検査待ち', wait.length], ['today', '今日の検査', today.length], ['log', '検査の記録', YD.state.inspections.length]], S.tab, 'ins')}</div>
          ${content}
        </section>`;
    },
    mount(root) {
      const keyRows = () => root.querySelectorAll('tr[data-ikey]').forEach((tr) => tr.setAttribute('data-key', tr.dataset.ikey));
      if (deferKeys) setTimeout(keyRows, 0); else keyRows();
      root.querySelectorAll('[data-tab-ins]').forEach((b) => b.addEventListener('click', () => set({ tab: b.dataset.tabIns, limit: STEP })));
    },
    actions: {
      result(el) { resultDialog({ vehicleId: el.dataset.v || '', workId: el.dataset.w || '' }); },
      forms() { YIF.open(); },
      view(el) { set({ view: el.dataset.k }); },
      day(el) { set({ day: S.day === el.dataset.d ? '' : el.dataset.d }); },
      month(el) { set({ ym: (Number(el.dataset.n) > 0 ? YU.addDays(YU.monthEnd(`${S.ym}-01`), 1) : YU.addDays(`${S.ym}-01`, -1)).slice(0, 7), day: '' }); },
      instruct() { YW.instruct({ itemCode: 'EA' }); },
      fix(el) {
        const v = YD.vehicle(el.dataset.v);
        const info = YD.recheck(v.id) || {};
        const code = (YW.FAIL_REASONS.find(([r]) => String(info.reason || '').startsWith(r)) || [])[1] || 'RPR';
        YW.instruct({ chassis: v.chassis, itemCode: code, note: info.reason || '', dueDate: addWorkdays(TODAY, 2) });
      },
      re(el) {
        const v = YD.vehicle(el.dataset.v);
        const info = YD.recheck(v.id) || {};
        // 予定日は2営業日後。期限より後になるときは期限の日（期限を過ぎていれば今日）にする
        const due = addWorkdays(TODAY, 2);
        const capped = info.deadline && due > info.deadline ? (info.deadline < TODAY ? TODAY : info.deadline) : due;
        YW.instruct({ chassis: v.chassis, itemCode: 'REI', dueDate: capped, note: info.deadline ? `期限 ${fmtDate(info.deadline)}` : '' });
      },
      only(el) { set({ only: el.dataset.k, limit: STEP }); },
      more() { set({ limit: S.limit + STEP }); },
    },
  });
})();
