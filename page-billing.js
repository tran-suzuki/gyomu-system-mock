// 請求書をつくる: 完了していて請求書に載っていない作業を得意先ごとに集め、請求書を発行する。
// 月末締めの得意先は月ごとに区切って発行する。月末には、月末締めの得意先をまとめて発行できる。
//   #/billing?c=得意先ID&p=YYYY-MM（p は月末締めの得意先の対象月）
(() => {
  const { esc, yen, num, fmtDate } = YU;
  // 外したチェックと請求日。得意先か対象月が変わったら最初に戻す（初期はすべてチェック）。
  const ui = { key: '', off: new Set(), issueDate: '' };

  const customerIdOf = (w) => (YD.vehicle(w.vehicleId) || {}).customerId || '';
  // 請求する月は、作業の完了日か船積日で決める（得意先ごとの決まり。画面で切り替えもできる）。船積日がまだの作業は '' になる
  const basisOf = (c, params) => (c.billing !== 'monthly' ? 'done' : ['done', 'ship'].includes(((params || {}).query || {}).b) ? params.query.b : c.billBasis || 'done');
  const inMonth = (w, ym, basis) => YD.billDate(w, basis).startsWith(ym);
  const monthsOf = (works, basis) => [...new Set(works.map((w) => YD.billDate(w, basis).slice(0, 7)).filter(Boolean))].sort();
  const hrefOf = (c, basis, ym) => `#/billing?c=${c.id}${basis !== (c.billBasis || 'done') ? `&b=${basis}` : ''}${ym ? `&p=${ym}` : ''}`;
  const sum = (works) => works.reduce((s, w) => s + w.amount, 0);
  const monthName = (ym) => `${Number(ym.slice(5, 7))}月`;

  // 得意先ごとの請求していない作業
  function unbilledByCustomer() {
    const map = new Map();
    YD.unbilled().forEach((w) => {
      const cid = customerIdOf(w);
      const c = YD.customer(cid);
      if (!c) return;
      if (!map.has(cid)) map.set(cid, { c, works: [] });
      map.get(cid).works.push(w);
    });
    return [...map.values()].map((x) => ({ ...x, amount: sum(x.works), first: x.works.reduce((m, w) => (w.doneDate < m ? w.doneDate : m), '9999') }));
  }

  // 月末のまとめ発行の対象月: 15日以降は今月、それより前は先月
  function batchMonth() {
    const cur = YU.TODAY.slice(0, 7);
    return Number(YU.TODAY.slice(8, 10)) >= 15 ? cur : YU.addDays(`${cur}-01`, -1).slice(0, 7);
  }
  // 月末締めの請求日: 締め日（月末）。締め日がもう過ぎているときは今日
  function defaultIssueDate(type, ym) {
    if (type !== 'monthly' || !ym) return YU.TODAY;
    const end = YU.monthEnd(`${ym}-01`);
    return end >= YU.TODAY ? end : YU.TODAY;
  }
  const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

  function monthlyTargets(ym) {
    return unbilledByCustomer()
      .filter((x) => x.c.billing === 'monthly')
      .map((x) => ({ c: x.c, works: x.works.filter((w) => inMonth(w, ym)) }))
      .filter((x) => x.works.length);
  }
  const missingMgmt = (c, works) => {
    if (!c.mgmtNo) return [];
    const ids = new Set(works.map((w) => w.vehicleId));
    return [...ids].map((id) => YD.vehicle(id)).filter((v) => v && !String(v.mgmtNo || '').trim());
  };

  // ---- 発行したあとのダイアログ（1件でも複数でも） ----
  function issuedDialog(invs) {
    const many = invs.length > 1;
    const total = invs.reduce((s, i) => s + i.total, 0);
    const rows = invs.map((inv) => {
      const c = YD.customer(inv.customerId) || { name: '' };
      return `<tr><td><a href="#/invoice/${inv.id}" data-close-link>No.${esc(inv.no)}</a></td><td>${esc(c.name)}</td><td class="num">${yen(inv.total)}</td><td class="nowrap">${fmtDate(inv.dueDate)}</td></tr>`;
    }).join('');
    UI.modal({
      title: many ? `${invs.length}件の請求書を発行しました` : '請求書を発行しました',
      wide: many,
      body: `
        <p class="note note-green">${many ? `合計 ${yen(total)}（税込）の請求書を${invs.length}件発行しました。` : `No.${esc(invs[0].no)}（${yen(invs[0].total)}・税込）を発行しました。`}PDF で保存して得意先へ送るか、請求書を開いて印刷してください。</p>
        <div class="tbl-wrap mn-gap"><table class="tbl"><thead><tr><th>請求番号</th><th>得意先</th><th class="num">合計（税込）</th><th>支払期限</th></tr></thead><tbody>${rows}</tbody></table></div>`,
      actions: many
        ? [
          { label: '閉じる' },
          { label: '請求書の一覧を見る', onClick: () => App.go('#/invoices') },
          { label: 'PDF をまとめて保存（1つのファイル）', kind: 'primary', onClick: () => { YMoney.savePdf(invs, `請求書_${invs.length}件_${invs[0].issueDate}.pdf`); return false; } },
        ]
        : [
          { label: '閉じる' },
          { label: '請求書を見る', onClick: () => App.go(`#/invoice/${invs[0].id}`) },
          { label: 'PDF で保存', kind: 'primary', onClick: () => { YMoney.savePdf(invs[0]); return false; } },
        ],
      mount: (el, close) => {
        el.querySelectorAll('[data-close-link]').forEach((a) => a.addEventListener('click', () => close()));
      },
    });
  }

  // ---- 月末締めの得意先をまとめて発行 ----
  function batchDialog() {
    const all = unbilledByCustomer().filter((x) => x.c.billing === 'monthly');
    const months = monthsOf(all.flatMap((x) => x.works));
    if (!months.length) { UI.toast('月末締めの得意先に、請求していない作業はありません'); return; }
    let ym = months.includes(batchMonth()) ? batchMonth() : months[months.length - 1];
    let issueDate = defaultIssueDate('monthly', ym);
    const off = new Set();
    let targets = [];

    const draw = (el) => {
      targets = monthlyTargets(ym);
      const picked = targets.filter((t) => !off.has(t.c.id));
      const rows = targets.map((t) => {
        const sub = sum(t.works);
        const miss = missingMgmt(t.c, t.works);
        return `<tr class="${off.has(t.c.id) ? '' : 'sel'}">
          <td><label class="check"><input type="checkbox" data-batch-c="${t.c.id}" ${off.has(t.c.id) ? '' : 'checked'}><span class="sr-only">${esc(t.c.name)}を発行する</span></label></td>
          <td class="mn-name">${esc(t.c.name)}${t.c.billBasis === 'ship' ? '<div class="small muted">船積日の月で請求</div>' : ''}${t.c.mgmtNo ? `<div class="small muted">管理番号を載せる${miss.length ? `・<span class="red">管理番号なし ${miss.length}台</span>` : ''}</div>` : ''}</td>
          <td class="num">${t.works.length}件</td>
          <td class="num">${yen(sub)}</td>
          <td class="num">${yen(YMoney.taxOf(sub))}</td>
          <td class="num strong">${yen(sub + YMoney.taxOf(sub))}</td>
        </tr>`;
      }).join('');
      const totalAll = picked.reduce((s, t) => s + sum(t.works) + YMoney.taxOf(sum(t.works)), 0);
      const older = months.filter((m) => m < ym);
      el.querySelector('[data-batch-due]').textContent = validDate(issueDate) ? YU.fmtDateLong(YMoney.dueDateOf('monthly', issueDate)) : '—';
      const body = el.querySelector('[data-batch-body]');
      const paint = () => { body.innerHTML = `
        ${YU.monthEnd(`${ym}-01`) > YU.TODAY ? `<p class="note note-blue mn-gap">${monthName(ym)}はまだ終わっていません。${fmtDate(YU.addDays(YU.TODAY, 1))}以降に完了する作業はこの請求書に載りません。あとで同じ${monthName(ym)}分として追加の請求書を出せます。</p>` : ''}
        ${older.length ? `<p class="note note-warn mn-gap">${older.map((m) => `${monthName(m)}`).join('・')}に完了して請求していない作業もあります。この発行には含まれません。「請求書をつくる」で得意先ごとに対象月を選んで発行してください。</p>` : ''}
        <div class="tbl-wrap mn-gap"><table class="tbl">
          <thead><tr><th></th><th>得意先</th><th class="num">作業</th><th class="num">小計</th><th class="num">消費税</th><th class="num">合計（税込）</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr><td></td><td><span data-key="bb-co" data-tz-pop>${picked.length}社</span></td><td class="num"><span data-key="bb-n" data-tz-pop>${picked.reduce((s, t) => s + t.works.length, 0)}件</span></td><td></td><td></td><td class="num"><span data-key="bb-total" data-tz-pop>${yen(totalAll)}</span></td></tr></tfoot>
        </table></div>`; };
      if (window.TZ) TZ.morph(body, paint); else paint();
      const go = el.querySelector('[data-mact="1"]');
      go.textContent = picked.length ? `${picked.length}社の請求書を発行する` : '発行する得意先を選んでください';
      go.disabled = !picked.length || !validDate(issueDate);
    };

    UI.modal({
      title: '月末締めの請求書をまとめて発行',
      wide: true,
      body: `
        <p class="muted">月末締めの得意先ごとに、対象月の作業（船積日で請求する得意先は、その月に船に積んだ車の作業）を1枚の請求書にまとめます。外したい得意先はチェックを外してください。</p>
        <div class="form-grid mn-gap">
          ${UI.field('対象月', UI.select({ name: 'batchMonth', value: ym, options: months.map((m) => [m, YMoney.monthLabel(m)]) }))}
          ${UI.field('請求日', UI.input({ name: 'batchIssue', type: 'date', value: issueDate }), '締め日（月末）にしています')}
          <div class="field"><span class="field-label">支払期限</span><span class="mn-due" data-batch-due></span></div>
        </div>
        <div data-batch-body></div>`,
      actions: [
        { label: 'やめる' },
        {
          label: '発行する',
          kind: 'primary',
          onClick: () => {
            const picked = targets.filter((t) => !off.has(t.c.id));
            if (!picked.length || !validDate(issueDate)) return false;
            const invs = picked.map((t) => YD.issueInvoice({
              customerId: t.c.id, workIds: t.works.map((w) => w.id), type: 'monthly',
              periodFrom: `${ym}-01`, periodTo: YU.monthEnd(`${ym}-01`), issueDate, basis: t.c.billBasis || 'done',
            }));
            window.setTimeout(() => issuedDialog(invs), 0);
            return undefined;
          },
        },
      ],
      mount: (el) => {
        el.addEventListener('change', (ev) => {
          const t = ev.target;
          if (t.name === 'batchMonth') {
            ym = t.value;
            issueDate = defaultIssueDate('monthly', ym);
            el.querySelector('[name="batchIssue"]').value = issueDate;
            off.clear();
          } else if (t.name === 'batchIssue') {
            issueDate = t.value;
          } else if (t.dataset.batchC) {
            if (t.checked) off.delete(t.dataset.batchC); else off.add(t.dataset.batchC);
          }
          draw(el);
        });
        draw(el);
      },
    });
  }

  // ---- 管理番号を入れる ----
  function mgmtDialog(vehicles) {
    UI.modal({
      title: '管理番号を入れる',
      body: `
        <p class="muted">得意先から届いた管理番号を入れてください。車両の情報に保存され、請求書に載ります。</p>
        <div class="stack mn-gap">${vehicles.map((v) => UI.field(`${v.chassis}（${YD.modelName(v)}）`, UI.input({ name: `mg_${v.id}`, value: v.mgmtNo || '', placeholder: '管理番号' }))).join('')}</div>`,
      actions: [
        { label: 'やめる' },
        {
          label: '保存する',
          kind: 'primary',
          onClick: (close, el) => {
            const f = UI.form(el);
            const changed = vehicles.filter((v) => (f[`mg_${v.id}`] || '').trim());
            changed.forEach((v) => YD.updateVehicle(v.id, { mgmtNo: f[`mg_${v.id}`].trim() }, `${v.chassis} の管理番号を入れました`));
            if (changed.length) UI.toast(`${changed.length}台の管理番号を保存しました`);
          },
        },
      ],
    });
  }

  // ---- 船積日をまとめて入れる（同じ船に積んだ車は、日付1つでまとめて入る） ----
  function shipDialog(c) {
    const ids = new Set(YD.unbilled(c.id).map((w) => w.vehicleId));
    const cars = [...ids].map((id) => YD.vehicle(id)).filter((v) => v && v.status === 'out' && !v.shipDate).sort((a, b) => a.outDate.localeCompare(b.outDate));
    if (!cars.length) return;
    UI.modal({
      title: `船積日を入れる（${c.name}）`,
      body: `<div data-err></div>${UI.field('船積日', UI.input({ name: 'ship', type: 'date', value: YU.TODAY }), '同じ船に積んだ車を選んで、まとめて入れられます。')}
        <ul class="list-plain mn-gap">${cars.map((v) => `<li><label class="check"><input type="checkbox" name="sv_${esc(v.id)}" checked><span>${UI.chassis(v.chassis)} <span class="small muted">${esc(YD.modelName(v))}・搬出 ${fmtDate(v.outDate)}</span></span></label></li>`).join('')}</ul>`,
      actions: [{ label: 'やめる' }, {
        label: '船積日を入れる', kind: 'primary', onClick: (close, el) => {
          const f = UI.form(el);
          const list = cars.filter((v) => f[`sv_${v.id}`]);
          const errs = [];
          if (!validDate(f.ship)) errs.push('船積日を入れてください。');
          if (!list.length) errs.push('車を選んでください。');
          if (validDate(f.ship) && list.some((v) => v.outDate > f.ship)) errs.push('搬出日より前の船積日になる車があります。日付か、選んだ車を直してください。');
          YW.showErr(el, errs);
          if (errs.length) return false;
          YD.updateVehicles(list.map((v) => v.id), { shipDate: f.ship }, `${c.name} の${list.length}台の船積日を ${fmtDate(f.ship)} にしました`);
          UI.toast(`${list.length}台の船積日を ${fmtDate(f.ship)} にしました`);
          return true;
        },
      }],
    });
  }

  // ---- 画面 ----
  function customerList(list, selId) {
    const item = (x) => {
      const months = x.c.billing === 'monthly' ? monthsOf(x.works) : [];
      const wait = x.c.billing === 'monthly' && !months.length;
      const older = months.filter((m) => m < YU.TODAY.slice(0, 7));
      const sub = x.c.billing === 'monthly'
        ? (wait ? '船積日がまだの作業だけ' : older.length ? `<span class="red">${older.map(monthName).join('・')}分の残りあり</span>` : `${monthName(months.includes(YU.TODAY.slice(0, 7)) ? YU.TODAY.slice(0, 7) : months[0])}分${x.c.billBasis === 'ship' ? '（船積日）' : ''}`)
        : `いちばん古い完了 ${fmtDate(x.first)}`;
      // 選んだ札の印（棒）は、押した札へ滑って移る（data-key は印だけに付ける。札にも付けると二重に動く）
      return `<a class="mn-citem ${x.c.id === selId ? 'on' : ''}" href="#/billing?c=${x.c.id}" ${x.c.id === selId ? 'aria-current="true"' : ''}>
        ${x.c.id === selId ? '<span class="mn-cink" data-key="bc-ink" aria-hidden="true"></span>' : ''}
        <span class="mn-cname">${esc(x.c.name)}</span>
        <span class="mn-cmeta">${YMoney.typeMark(x.c.billing)}<span>${x.works.length}件</span><span class="strong">${yen(x.amount)}</span></span>
        <span class="small muted">${sub}</span>
      </a>`;
    };
    const each = list.filter((x) => x.c.billing !== 'monthly').sort((a, b) => a.first.localeCompare(b.first));
    const monthly = list.filter((x) => x.c.billing === 'monthly').sort((a, b) => b.amount - a.amount);
    return `
      ${each.length ? `<div class="mn-cgroup">都度払い（作業が終わったら請求）</div>${each.map(item).join('')}` : ''}
      ${monthly.length ? `<div class="mn-cgroup">月末締め（翌月末払い）</div>${monthly.map(item).join('')}` : ''}
      ${list.length ? '' : UI.empty('請求していない作業はありません')}`;
  }

  function guide(list) {
    const ym = batchMonth();
    const n = monthlyTargets(ym).length;
    const each = list.filter((x) => x.c.billing !== 'monthly');
    return UI.card({
      title: '得意先を選んでください',
      body: `
        <p>左の一覧から得意先を選ぶと、請求していない作業が車ごとに出ます。請求する作業にチェックを付けて「請求書を発行する」を押してください。</p>
        <ul class="list-plain mn-gap">
          <li class="row-between"><span>都度払いの得意先で、請求していない作業がある</span><span class="strong">${each.length}社・${each.reduce((s, x) => s + x.works.length, 0)}件</span></li>
          <li class="row-between"><span>月末締めの得意先で、${monthName(ym)}分を請求していない</span><span class="strong">${n}社</span></li>
        </ul>
        ${n ? `<div class="mn-gap mn-wrap-btn">${UI.btn(`${monthName(ym)}分をまとめて発行（月末締めの得意先 ${n}社）`, { act: 'batch', kind: 'primary', icon: 'bill' })}</div>` : ''}`,
    });
  }

  function detail(c, params) {
    const all = YD.unbilled(c.id);
    if (!all.length) {
      const recent = YD.invoicesOf(c.id).slice().sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.no.localeCompare(a.no)).slice(0, 5);
      return UI.card({
        title: c.name,
        body: `<p class="note note-green">この得意先に、請求していない作業はありません。</p>
          ${recent.length ? `<h3 class="mn-h3">最近の請求書</h3><ul class="list-plain">${recent.map((i) => `<li class="row-between"><a href="#/invoice/${i.id}">No.${esc(i.no)}（${fmtDate(i.issueDate)}）</a><span>${yen(i.total)} ${UI.invoiceBadge(i)}</span></li>`).join('')}</ul>` : ''}`,
      });
    }
    const monthly = c.billing === 'monthly';
    const basis = basisOf(c, params);
    const months = monthly ? monthsOf(all, basis) : [];
    const ym = monthly ? (months.includes(params.query.p) ? params.query.p : (months.includes(YU.TODAY.slice(0, 7)) ? YU.TODAY.slice(0, 7) : months[months.length - 1] || YU.TODAY.slice(0, 7))) : '';
    const key = `${c.id}|${ym}|${basis}`;
    if (ui.key !== key) { ui.key = key; ui.off = new Set(); ui.issueDate = defaultIssueDate(c.billing, ym); }
    const works = monthly ? all.filter((w) => inMonth(w, ym, basis)) : all;
    const noShip = basis === 'ship' ? all.filter((w) => !YD.billDate(w, 'ship')) : [];
    const picked = works.filter((w) => !ui.off.has(w.id));
    const gs = YMoney.groups(works);
    const showMgmt = !!c.mgmtNo;
    const subtotal = sum(picked);
    const tax = YMoney.taxOf(subtotal);
    const miss = missingMgmt(c, picked);
    const cars = new Set(picked.map((w) => w.vehicleId)).size;
    const older = months.filter((m) => m < ym);

    const rows = gs.map((g) => {
      const ids = g.rows.map((r) => r.work.id);
      const on = ids.filter((id) => !ui.off.has(id)).length;
      return g.rows.map((r, i) => `
        <tr class="${ui.off.has(r.work.id) ? 'mn-off' : ''}">
          ${i === 0 ? `<td rowspan="${g.rows.length}" class="mn-car">
            <label class="check"><input type="checkbox" id="bc-${g.vehicle.id}" data-pick-car="${g.vehicle.id}" ${on === ids.length ? 'checked' : ''} ${on && on < ids.length ? 'data-partial="1"' : ''}>
            <span><a href="#/vehicle/${g.vehicle.id}">${UI.chassis(g.chassis)}</a><span class="small muted mn-block">${esc(g.model)}</span>${basis === 'ship' ? `<span class="small mn-block">船積 ${fmtDate(g.vehicle.shipDate)}</span>` : ''}</span></label></td>
            ${showMgmt ? `<td rowspan="${g.rows.length}" class="nowrap">${g.mgmtNo ? esc(g.mgmtNo) : '<span class="badge b-red">なし</span>'}</td>` : ''}` : ''}
          <td class="mn-work"><label class="check"><input type="checkbox" id="bw-${r.work.id}" data-pick-work="${r.work.id}" ${ui.off.has(r.work.id) ? '' : 'checked'}><span>${esc(r.name)}</span></label></td>
          <td class="nowrap">${fmtDate(r.doneDate)}</td>
          <td class="num">${num(r.qty)}${esc(r.unit)}</td>
          <td class="num">${num(r.unitPrice)}</td>
          <td class="num">${num(r.amount)}</td>
        </tr>`).join('');
    }).join('');

    const notes = [];
    if (c.note) notes.push(`<p class="note note-warn">${esc(c.note)}</p>`);
    if (older.length) notes.push(`<p class="note note-warn">${older.map((m) => `<a href="${hrefOf(c, basis, m)}">${monthName(m)}分 ${all.filter((w) => inMonth(w, m, basis)).length}件</a>`).join('・')} にも請求していない作業があります。対象月を切り替えて発行してください。</p>`);
    if (noShip.length) {
      const cars2 = new Set(noShip.map((w) => w.vehicleId));
      const out = [...cars2].filter((id) => YD.vehicle(id).status === 'out').length;
      notes.push(`<div class="note note-warn row-between"><span>船積日がまだの作業が ${noShip.length}件（${cars2.size}台、うち搬出済み ${out}台）あります。船積日を入れると、その月の請求書に載ります。</span>${out ? UI.btn('船積日を入れる', { act: 'ship', kind: 'ghost' }) : ''}</div>`);
    }
    if (monthly && YU.monthEnd(`${ym}-01`) > YU.TODAY) notes.push(`<p class="note note-blue">${monthName(ym)}はまだ終わっていません。${basis === 'ship' ? 'これから船積日を入れる車の作業' : `${fmtDate(YU.addDays(YU.TODAY, 1))}以降に完了する作業`}はこの請求書に載りません。あとで同じ${monthName(ym)}分として追加の請求書を出せます。</p>`);
    if (miss.length) notes.push(`<div class="note note-red row-between"><span>この得意先は請求書に管理番号を載せます。管理番号が入っていない車が ${miss.length}台あります（${miss.map((v) => esc(v.chassis.slice(-5))).join('、')}）。</span>${UI.btn('管理番号を入れる', { act: 'mgmt', kind: 'ghost' })}</div>`);

    const due = validDate(ui.issueDate) ? YMoney.dueDateOf(c.billing, ui.issueDate) : '';
    return `
      ${UI.card({
        title: c.name,
        sub: monthly ? `月末締め・翌月末払い。${basis === 'ship' ? '対象月に船に積んだ車の作業' : '対象月に完了した作業'}をまとめて1枚にします。` : '作業が終わるたびに請求します（都度払い）。支払期限は請求日の7日後です。',
        actions: `${YMoney.typeBadge(c.billing)}${showMgmt ? UI.badge('管理番号を載せる', 'purple') : ''}`,
        body: `
          <div class="form-grid">
            ${monthly ? UI.field('どの日付で選ぶか', UI.select({ name: 'billBasis', value: basis, options: [['done', '作業の完了日'], ['ship', '船積日']] }), basis === (c.billBasis || 'done') ? 'この得意先のいつもの決め方です' : '今回だけの選び方です') : ''}
            ${monthly ? UI.field('対象月', UI.select({ name: 'billMonth', value: ym, options: (months.length ? months : [ym]).map((m) => [m, `${YMoney.monthLabel(m)}　${all.filter((w) => inMonth(w, m, basis)).length}件`]) })) : ''}
            ${UI.field('請求日', UI.input({ name: 'billIssue', type: 'date', value: ui.issueDate }), monthly ? '締め日（月末）にしています' : '')}
            <div class="field"><span class="field-label">支払期限</span><span class="mn-due"><span data-key="bl-due" data-tz-pop>${due ? YU.fmtDateLong(due) : '請求日を入れてください'}</span></span></div>
          </div>
          ${notes.length ? `<div class="stack mn-gap">${notes.join('')}</div>` : ''}`,
      })}
      ${UI.card({
        title: '請求する作業',
        sub: 'チェックを外した作業は今回の請求書に載りません（あとで請求できます）。車体番号のチェックで、その車の作業をまとめて切り替えます。',
        actions: `<label class="check small"><input type="checkbox" id="b-all" data-pick-all ${works.length && picked.length === works.length ? 'checked' : ''}><span>すべて選ぶ</span></label>`,
        cls: 'flush',
        body: `<div class="tbl-wrap"><table class="tbl mn-bill-tbl">
          <thead><tr><th>車体番号</th>${showMgmt ? '<th>管理番号</th>' : ''}<th>作業</th><th>完了日</th><th class="num">数量</th><th class="num">単価</th><th class="num">金額</th></tr></thead>
          <tbody>${rows}</tbody></table></div>${works.length ? '' : UI.empty('この月に請求する作業はありません')}
          <div class="mn-total">
            <div class="mn-total-count">選んだ作業 <b data-key="bl-n" data-tz-pop>${picked.length}</b>件（${cars}台）<span class="muted">／ 全 ${works.length}件</span></div>
            <dl class="mn-total-sum">
              <dt>小計</dt><dd data-key="bl-sub" data-tz-pop>${yen(subtotal)}</dd>
              <dt>消費税（10%）</dt><dd data-key="bl-tax" data-tz-pop>${yen(tax)}</dd>
              <dt class="strong">合計</dt><dd class="mn-total-big" data-key="bl-total" data-tz-pop>${yen(subtotal + tax)}</dd>
            </dl>
            ${UI.btn('請求書を発行する', { act: 'issue', kind: 'primary', icon: 'bill', attrs: { disabled: !picked.length || !validDate(ui.issueDate) } })}
          </div>`,
      })}`;
  }

  App.page('billing', {
    title: '請求書をつくる',
    render(params) {
      const list = unbilledByCustomer();
      const sel = list.find((x) => x.c.id === params.query.c);
      const c = sel ? sel.c : YD.customer(params.query.c);
      const ym = batchMonth();
      const n = monthlyTargets(ym).length;
      const total = list.reduce((s, x) => s + x.amount, 0);
      return `
        ${UI.head({
          title: '請求書をつくる',
          sub: `完了していて、まだ請求書に載っていない作業です（${list.length}社・${YU.yen(total)}・税抜）。`,
          actions: UI.btn(n ? `${monthName(ym)}分をまとめて発行（月末締めの得意先 ${n}社）` : `${monthName(ym)}分の月末締めは発行済みです`, { act: 'batch', kind: n ? 'primary' : 'ghost', icon: 'bill', attrs: { disabled: !n } }),
        })}
        <div class="mn-split ${c ? 'has-sel' : ''}">
          <aside class="card flush mn-clist" aria-label="請求していない作業がある得意先">
            <div class="card-head"><div><h2>請求していない得意先</h2></div></div>
            <div class="card-body">${customerList(list, c ? c.id : '')}</div>
          </aside>
          <div class="mn-main">
            ${c ? `<div class="mn-csel">${UI.field('得意先', UI.select({ name: 'billCustomer', value: c.id, options: [...list.map((x) => [x.c.id, `${x.c.name}（${x.works.length}件）`]), ...(sel ? [] : [[c.id, c.name]])] }))}</div>` : ''}
            ${c ? detail(c, params) : guide(list)}
          </div>
        </div>`;
    },
    mount(root, params) {
      const page = root.querySelector('.page');
      page.querySelectorAll('[data-partial]').forEach((el) => { el.indeterminate = true; });
      page.addEventListener('change', (ev) => {
        const t = ev.target;
        const c = YD.customer(params.query.c);
        if (t.name === 'billCustomer') { App.go(`#/billing?c=${t.value}`); return; }
        if (t.name === 'billMonth') { App.go(hrefOf(c, basisOf(c, params), t.value)); return; }
        if (t.name === 'billBasis') { App.go(hrefOf(c, t.value)); return; }
        if (t.name === 'billIssue') { ui.issueDate = t.value; App.render(); return; }
        if (!c) return;
        const works = currentWorks(c, params);
        if (t.dataset.pickWork) {
          if (t.checked) ui.off.delete(t.dataset.pickWork); else ui.off.add(t.dataset.pickWork);
        } else if (t.dataset.pickCar) {
          works.filter((w) => w.vehicleId === t.dataset.pickCar).forEach((w) => (t.checked ? ui.off.delete(w.id) : ui.off.add(w.id)));
        } else if (t.dataset.pickAll !== undefined) {
          ui.off = t.checked ? new Set() : new Set(works.map((w) => w.id));
        } else {
          return;
        }
        App.render();
      });
    },
    actions: {
      batch: () => batchDialog(),
      ship: () => {
        const c = YD.customer(App.params().query.c);
        if (c) shipDialog(c);
      },
      mgmt: () => {
        const c = YD.customer(App.params().query.c);
        if (!c) return;
        const picked = currentWorks(c, App.params()).filter((w) => !ui.off.has(w.id));
        const miss = missingMgmt(c, picked);
        if (miss.length) mgmtDialog(miss);
      },
      issue: async () => {
        const params = App.params();
        const c = YD.customer(params.query.c);
        if (!c) return;
        const works = currentWorks(c, params).filter((w) => !ui.off.has(w.id));
        if (!works.length) { UI.toast('請求する作業にチェックを付けてください', 'warn'); return; }
        if (!validDate(ui.issueDate)) { UI.toast('請求日を入れてください', 'warn'); return; }
        const miss = missingMgmt(c, works);
        if (miss.length) {
          const yes = await UI.confirm({
            title: '管理番号が入っていない車があります',
            message: `${esc(c.name)} は請求書に管理番号を載せる得意先です。管理番号が入っていない車が ${miss.length}台あります。このまま発行すると、その車の管理番号の欄は空になります。`,
            ok: 'このまま発行する',
          });
          if (!yes) return;
        }
        const ym = c.billing === 'monthly' ? ui.key.split('|')[1] : '';
        const basis = basisOf(c, params);
        const inv = YD.issueInvoice({
          customerId: c.id, workIds: works.map((w) => w.id), type: c.billing,
          periodFrom: ym ? `${ym}-01` : null, periodTo: ym ? YU.monthEnd(`${ym}-01`) : null, issueDate: ui.issueDate, basis,
        });
        issuedDialog([inv]);
      },
    },
  });

  function currentWorks(c, params) {
    const all = YD.unbilled(c.id);
    if (c.billing !== 'monthly') return all;
    const ym = ui.key.startsWith(`${c.id}|`) ? ui.key.split('|')[1] : (params.query.p || YU.TODAY.slice(0, 7));
    return all.filter((w) => inMonth(w, ym, basisOf(c, params)));
  }
})();
