// ホーム: 今日やること・期限が近いもの・お金の状況を1画面で見る
App.page('home', {
  title: 'ホーム',
  render() {
    const { TODAY, esc, yen, fmtDate } = YU;
    const s = YD.state;
    const stock = s.vehicles.filter((v) => v.status === 'in');
    const arrivedToday = s.vehicles.filter((v) => v.status === 'in' && v.inDate === TODAY).length;
    const plannedToday = s.vehicles.filter((v) => v.status === 'planned' && v.plannedDate <= TODAY).length;
    const outToday = s.vehicles.filter((v) => v.status === 'out' && v.outDate === TODAY).length;
    const outPlanned = stock.filter((v) => v.outPlannedDate && v.outPlannedDate <= TODAY).length;
    const rechecks = YD.recheckList();
    const soon = rechecks.filter((x) => x.info.daysLeft <= 7);
    const todo = s.works.filter((w) => w.status === 'todo' && !YD.attached(w));
    const late = todo.filter((w) => w.dueDate && w.dueDate < TODAY);
    const todayTodo = todo.filter((w) => w.dueDate === TODAY);
    const unbilled = YD.unbilled();
    const unbilledSum = unbilled.reduce((t, w) => t + w.amount, 0);
    const openInv = s.invoices.map((inv) => ({ inv, st: YD.invoiceStatus(inv) })).filter((x) => x.st.status !== 'paid');
    const overdue = openInv.filter((x) => x.st.overdue);
    const receivable = openInv.reduce((t, x) => t + x.st.balance, 0);
    const docMismatch = stock.filter((v) => v.docChassis && v.docChassis !== v.chassis);

    // 札の数字に名前（data-key）を付ける。「最初の状態に戻す」などで数字が変わると、前の値から回って弾む
    const keyed = (html, i) => html.replace('class="tile-value" data-tz-count', `class="tile-value" data-tz-count data-key="home-tile-${i}" data-tz-pop`);
    const tiles = [
      UI.tile({ label: '置いている車', value: YU.num(stock.length), unit: '台', tone: 'blue', href: '#/vehicles?status=in', sub: `置ける台数 ${YU.num(s.areas.reduce((t, a) => t + a.rows * a.capacity, 0))}台` }),
      UI.tile({ label: '今日の搬入', value: `${arrivedToday}<small>/${arrivedToday + plannedToday}</small>`, unit: '台', tone: 'teal', href: '#/intake', sub: `あと ${plannedToday}台 入ってくる予定` }),
      UI.tile({ label: '今日の搬出', value: `${outToday}<small>/${outToday + outPlanned}</small>`, unit: '台', tone: 'teal', href: '#/shipout', sub: `あと ${outPlanned}台 出す予定` }),
      UI.tile({ label: '再検査の期限が7日以内', value: soon.length, unit: '台', tone: soon.length ? 'red' : 'green', href: '#/inspect', sub: soon.some((x) => x.info.daysLeft < 0) ? '期限を過ぎた車があります' : '期限の近い順に表示' }),
      UI.tile({ label: '終わっていない作業', value: todo.length, unit: '件', tone: late.length ? 'amber' : 'green', href: '#/works', sub: late.length ? `予定日を過ぎたもの ${late.length}件` : `今日の予定 ${todayTodo.length}件` }),
      UI.tile({ label: 'まだ請求していない金額', value: YU.num(unbilledSum), unit: '円', tone: 'purple', href: '#/billing', sub: `作業 ${unbilled.length}件（税抜）` }),
      UI.tile({ label: '入金待ち', value: YU.num(receivable), unit: '円', tone: overdue.length ? 'red' : 'blue', href: '#/payments', sub: overdue.length ? `支払期限を過ぎたもの ${overdue.length}件` : `請求書 ${openInv.length}件` }),
    ].map(keyed).join('');

    const recheckRows = rechecks.slice(0, 6).map(({ vehicle: v, info }) => {
      const tone = info.daysLeft < 0 ? 'late' : info.daysLeft <= 7 ? 'soon' : '';
      const left = info.daysLeft < 0 ? `${-info.daysLeft}日過ぎています` : info.daysLeft === 0 ? '今日まで' : `あと${info.daysLeft}日`;
      return `<tr data-go="#/vehicle/${v.id}" class="${info.daysLeft < 0 ? 'danger' : info.daysLeft <= 7 ? 'warn' : ''}">
        <td>${UI.chassis(v.chassis)}<div class="small muted">${esc(YD.modelName(v))}・${esc((YD.customer(v.customerId) || {}).name)}</div></td>
        <td>${esc(info.reason)}<div class="small muted">不合格 ${fmtDate(info.failDate)}</div></td>
        <td class="nowrap">${fmtDate(info.deadline)}</td>
        <td class="num"><span class="days ${tone}">${left}</span></td>
      </tr>`;
    }).join('');

    const byTeam = {};
    todayTodo.concat(late).forEach((w) => {
      const st = YD.staff(w.assigneeId);
      const team = st ? st.team : '担当未定';
      byTeam[team] = (byTeam[team] || 0) + 1;
    });
    const teamRows = Object.entries(byTeam).sort((a, b) => b[1] - a[1]).map(([team, n]) => `
      <li class="row-between"><span>${esc(team)}</span><span class="strong">${n}件</span></li>`).join('');

    const custUnbilled = new Map();
    unbilled.forEach((w) => {
      const v = YD.vehicle(w.vehicleId);
      if (!v) return;
      custUnbilled.set(v.customerId, (custUnbilled.get(v.customerId) || 0) + w.amount);
    });
    const unbilledRows = [...custUnbilled.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([cid, amt]) => {
      const c = YD.customer(cid);
      return `<tr data-go="#/billing?c=${cid}"><td>${esc(c.name)}</td><td>${c.billing === 'monthly' ? UI.badge('月末締め', 'blue') : UI.badge('都度', 'orange')}</td><td class="num">${yen(amt)}</td></tr>`;
    }).join('');

    const logRows = s.log.slice(0, 7).map((l) => `
      <li><div class="row">${UI.avatar(l.staffId)}<span>${esc(l.text)}</span></div><div class="small muted" style="margin-left:30px">${esc(l.at.slice(5).replace('-', '/'))}</div></li>`).join('');

    const alerts = [];
    if (overdue.length) {
      const names = [...new Set(overdue.map((x) => (YD.customer(x.inv.customerId) || {}).name))];
      alerts.push(`<a class="note note-red row" href="#/payments">${UI.icon('alert', 16)}<span>支払期限を過ぎた請求書が ${overdue.length}件あります（${esc(names.join('、'))}）。入金を確かめてから書類を渡してください。</span></a>`);
    }
    if (docMismatch.length) {
      alerts.push(`<a class="note note-warn row" href="#/vehicles?doc=ng">${UI.icon('doc', 16)}<span>書類（輸出抹消）の車体番号と、得意先から届いた車体番号が違う車が ${docMismatch.length}台あります。</span></a>`);
    }

    return `
      <section class="home-hero">
        <div class="home-hero-text">
          <h1>今日の状況</h1>
          <p class="home-hero-office">${esc(YD.state.company.office)}</p>
          <p>${YU.fmtDateLong(TODAY)}（${YU.weekday(TODAY)}）現在。数字の札を押すと、一覧が開きます。</p>
        </div>
      </section>
      ${alerts.length ? `<div class="stack" style="margin-bottom:16px">${alerts.join('')}</div>` : ''}
      <div class="tiles">${tiles}</div>
      <div class="grid g-side">
        <div class="stack">
          ${UI.card({
            title: '再検査の期限が近い車',
            sub: '検査で不合格になった車は、検査の種類ごとに決めた期限までに再検査が必要です',
            actions: `<a class="btn btn-sm btn-quiet" href="#/inspect">すべて見る</a>`,
            cls: 'flush',
            body: rechecks.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>車体番号</th><th>不合格の理由</th><th>期限</th><th class="num">残り</th></tr></thead><tbody>${recheckRows}</tbody></table></div>` : UI.empty('期限の来ている車はありません'),
          })}
          ${UI.card({
            title: 'まだ請求していない得意先',
            sub: '作業が完了していて、請求書に載っていないもの（税抜）',
            actions: `<a class="btn btn-sm btn-quiet" href="#/billing">請求書をつくる</a>`,
            cls: 'flush',
            body: unbilledRows ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>得意先</th><th>請求のしかた</th><th class="num">金額</th></tr></thead><tbody>${unbilledRows}</tbody></table></div>` : UI.empty('請求していない作業はありません'),
          })}
        </div>
        <div class="stack">
          ${UI.card({
            title: '今日の作業（担当ごと）',
            sub: '予定日を過ぎたものを含みます',
            actions: `<a class="btn btn-sm btn-quiet" href="#/works">作業の一覧</a>`,
            body: teamRows ? `<ul class="list-plain">${teamRows}</ul>` : UI.empty('今日の作業はありません'),
          })}
          ${UI.card({ title: '最近の動き', body: `<ul class="list-plain">${logRows}</ul>` })}
        </div>
      </div>`;
  },
});
