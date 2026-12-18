// 搬出（#/shipout）。搬出予定の車や、番号を貼り付けて見つけた車を選び、搬出日と陸送（港まで）を付けて搬出にする。
// 「車両をさがす」で選んだ車は #/shipout?add=V0001,V0002 で受け取る。
(() => {
  const { esc, fmtDate, yen, TODAY } = YU;
  const st = { picks: new Set(), paste: '', date: TODAY, transport: true };
  let seen = null;

  function fromRoute(p) {
    if (p === seen) return;
    seen = p;
    if (p.query.add) {
      p.query.add.split(',').forEach((id) => { const v = YD.vehicle(id); if (v && v.status === 'in') st.picks.add(id); });
      try { window.history.replaceState(null, '', '#/shipout'); } catch (err) { /* そのままでも動く */ }
    }
  }
  const custName = (id) => (YD.customer(id) || {}).name || '';
  const planLeft = () => YD.state.vehicles.filter((v) => v.status === 'in' && v.outPlannedDate && v.outPlannedDate <= TODAY).length;
  const pickedList = () => [...st.picks].map(YD.vehicle).filter((v) => v && v.status === 'in');

  // 搬出する前に気を付けること（止めはしない）
  function cautions(v, todo) {
    const out = [];
    const n = todo.get(v.id) || 0;
    if (n) out.push(UI.badge(`残りの作業 ${n}件`, 'amber'));
    const rc = YD.recheck(v.id);
    if (rc) out.push(UI.badge(YV.recheckText(v, rc), 'red'));
    const ds = YV.docState(v);
    if (ds === 'ng') out.push(UI.badge('書類の番号違い', 'red'));
    if (ds === 'none') out.push(UI.badge('書類 未着', 'gray'));
    if (YD.overdueOf(v.customerId).length) out.push(UI.badge('入金を確かめる', 'red'));
    return out.join(' ');
  }

  function trpInfo() {
    const it = YD.item('TRP');
    if (!it) return { text: '料金表に「陸送（港まで）」がありません。', next: '' };
    const p = (c) => YD.priceFor('TRP', c, st.date) || 0;
    const text = `乗用車 ${yen(p('car'))}・トラック ${yen(p('truck'))}（${fmtDate(st.date)} の料金表）`;
    let next = '';
    if (it.next && it.next.prices) {
      next = st.date >= it.next.from
        ? `${fmtDate(it.next.from)} からの新しい料金で入ります。`
        : `${fmtDate(it.next.from)} から 乗用車 ${yen(it.next.prices.car)}・トラック ${yen(it.next.prices.truck)} に変わります。搬出日で自動で切り替わります。`;
    }
    return { text, next };
  }

  function renderPaste() {
    if (!st.paste.trim()) return '';
    const res = YS.multi(st.paste);
    const rows = res.map((r) => {
      const yard = r.hits.filter((v) => v.status === 'in');
      const input = `<span class="strong nowrap">${esc(r.input)}</span>`;
      if (!yard.length) {
        const out = r.hits.find((v) => v.status === 'out');
        const why = YS.norm(r.input).length < 3 ? '3文字以上入れてください' : out ? `${out.chassis} はもう搬出済みです` : r.hits.length ? '置いていない車です（入荷予定・出張）' : '見つかりません';
        return `<li class="vh-paste-row">${input}${UI.badge('見つかりません', 'red')}<span class="small muted">${esc(why)}</span></li>`;
      }
      return `<li class="vh-paste-row">${input}${yard.length > 1 ? UI.badge(`候補が${yard.length}台`, 'amber') : UI.badge('見つかった', 'green')}
        <span class="vh-paste-hits">${yard.slice(0, 8).map((v) => (st.picks.has(v.id)
          ? `<span class="chip">${UI.chassis(v.chassis)} ${UI.badge('選んだ', 'blue')}</span>`
          : `<button type="button" class="chip vh-chipbtn" data-add="${esc(v.id)}">${UI.icon('plus', 14)}${UI.chassis(v.chassis)}<span class="small muted">${esc(YD.modelName(v))}・${esc(v.location || '未定')}</span></button>`)).join('')}</span></li>`;
    }).join('');
    const single = res.map((r) => r.hits.filter((v) => v.status === 'in')).filter((h) => h.length === 1 && !st.picks.has(h[0].id));
    return `<ul class="list-plain vh-paste">${rows}</ul>
      ${single.length ? `<div class="row vh-gap">${UI.btn(`見つかった ${single.length}台をまとめて足す`, { act: 'add-found', kind: 'primary', icon: 'plus' })}</div>` : ''}`;
  }

  App.page('shipout', {
    title: '搬出',
    render(p) {
      fromRoute(p);
      const s = YD.state;
      const todo = YV.todoCounts();
      const d1 = YV.nextWorkday(TODAY);
      const planned = s.vehicles.filter((v) => v.status === 'in' && v.outPlannedDate && v.outPlannedDate <= d1)
        .sort((a, b) => a.outPlannedDate.localeCompare(b.outPlannedDate) || custName(a.customerId).localeCompare(custName(b.customerId)));
      const planToday = planned.filter((v) => v.outPlannedDate <= TODAY);
      const planNext = planned.filter((v) => v.outPlannedDate > TODAY);
      const shipped = s.vehicles.filter((v) => v.status === 'out' && v.outDate === TODAY);
      const picks = pickedList();
      const trp = trpInfo();
      const hasTrp = (v) => s.works.some((w) => w.vehicleId === v.id && w.itemCode === 'TRP');
      const trpCount = picks.filter((v) => !hasTrp(v)).length;
      const trpSum = picks.filter((v) => !hasTrp(v)).reduce((t, v) => t + (YD.priceFor('TRP', YD.cls(v), st.date) || 0), 0);
      const warnN = picks.filter((v) => cautions(v, todo)).length;

      const cautionBox = (v) => { const html = cautions(v, todo); return html ? `<div class="vh-notes vh-notes-under">${html}</div>` : ''; };
      const planRow = (v) => `<tr class="${st.picks.has(v.id) ? 'sel' : ''}">
        <td class="c"><input type="checkbox" data-so-pick="${esc(v.id)}" ${st.picks.has(v.id) ? 'checked' : ''} aria-label="${esc(v.chassis)} を選ぶ"></td>
        <td><a href="#/vehicle/${esc(v.id)}">${UI.chassis(v.chassis)}</a><div class="small muted nowrap">${esc(YD.modelName(v))}・${esc(YD.clsLabel(YD.cls(v)))}</div>${cautionBox(v)}</td>
        <td class="vh-cust">${esc(custName(v.customerId))}</td>
        <td class="nowrap">${esc(v.location || '未定')}</td>
        <td class="nowrap">${fmtDate(v.outPlannedDate)}${v.outPlannedDate < TODAY ? ` ${UI.badge('予定日を過ぎています', 'red')}` : ''}</td></tr>`;
      const planTable = (list) => `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c">選ぶ</th><th>車体番号・車種</th><th>得意先</th><th>置き場所</th><th>搬出予定日</th></tr></thead><tbody>${list.map(planRow).join('')}</tbody></table></div>`;

      const left = `
        ${UI.card({
          title: `今日の搬出予定（${planToday.length}台）`,
          actions: planToday.length ? UI.btn('今日の予定をすべて選ぶ', { act: 'pick-today', kind: 'quiet' }) : '',
          cls: 'flush',
          body: planToday.length ? planTable(planToday) : UI.empty('今日の搬出予定はありません'),
        })}
        ${UI.card({
          title: `${fmtDate(d1)} の搬出予定（${planNext.length}台）`,
          cls: 'flush',
          body: planNext.length ? planTable(planNext) : UI.empty('搬出予定はありません'),
        })}
        ${UI.card({
          title: '番号を貼り付けて足す',
          sub: '本社や得意先から届いた車体番号（下5桁など）を、改行やカンマで区切って貼り付けます。置いている車の中から探します。',
          body: `<textarea id="so-paste" class="inp" rows="4" placeholder="例:&#10;28768&#10;01420" aria-label="搬出する車体番号">${esc(st.paste)}</textarea>${renderPaste()}`,
        })}
        ${UI.card({
          title: `今日搬出した車（${shipped.length}台）`,
          cls: 'flush',
          body: shipped.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>車体番号</th><th>車種</th><th>得意先</th><th class="num">陸送（港まで）</th></tr></thead><tbody>
            ${shipped.map((v) => { const w = s.works.find((x) => x.vehicleId === v.id && x.itemCode === 'TRP'); return `<tr data-go="#/vehicle/${esc(v.id)}" data-key="shipped-${esc(v.id)}"><td>${UI.chassis(v.chassis)}</td><td class="vh-model">${esc(YD.modelName(v))}</td><td class="vh-cust">${esc(custName(v.customerId))}</td><td class="num">${w ? yen(w.amount) : '<span class="muted">入れていない</span>'}</td></tr>`; }).join('')}
            </tbody></table></div>` : UI.empty('今日はまだ搬出していません'),
        })}`;

      const right = UI.card({
        title: `搬出する車（${picks.length}台）`,
        cls: 'vh-shipbox',
        body: `
          ${picks.length ? `<ul class="list-plain vh-picklist">${picks.map((v) => `<li data-key="pick-${esc(v.id)}">
              <div class="row-between"><a href="#/vehicle/${esc(v.id)}">${UI.chassis(v.chassis)}</a>
              <button type="button" class="icon-btn" data-act="unpick" data-id="${esc(v.id)}" aria-label="${esc(v.chassis)} を外す">${UI.icon('close', 16)}</button></div>
              <div class="small muted">${esc(YD.modelName(v))}・${esc(custName(v.customerId))}・${esc(v.location || '未定')}</div>
              <div class="vh-notes">${cautions(v, todo)}</div></li>`).join('')}</ul>`
            : UI.empty('左の一覧で選ぶか、番号を貼り付けて足してください。')}
          ${warnN ? `<p class="note note-warn small vh-gap">気を付けることがある車が ${warnN}台あります。搬出はできます。「入金を確かめる」の車は、支払期限を過ぎた請求書がある得意先です。入金を確かめてから書類を渡してください。</p>` : ''}
          <div class="vh-shipform">
            ${UI.field('搬出日', UI.input({ name: 'date', type: 'date', value: st.date, attrs: { id: 'so-date', max: TODAY } }), '今日までの日付。明日以降に出す車は「搬出予定日を入れる」を使います。')}
            <div class="vh-gap">${UI.field('船積日（決まっていれば）', UI.input({ name: 'shipDate', type: 'date', value: st.shipDate || '', attrs: { id: 'so-ship', min: st.date } }), '船積日で締める得意先の請求に使います。あとからでも入れられます。')}</div>
            <label class="check vh-gap"><input type="checkbox" id="so-trp" ${st.transport ? 'checked' : ''}> 陸送（港まで）を作業に入れる</label>
            <div class="small muted vh-trp">${esc(trp.text)}${trp.next ? `<div class="vh-trp-next">${esc(trp.next)}</div>` : ''}</div>
            ${st.transport && picks.length ? `<div class="vh-trp-sum">陸送 ${trpCount}台 合計 <b data-key="so-trp-sum" data-tz-pop>${yen(trpSum)}</b>（税抜）${picks.length - trpCount ? `<div class="small muted">すでに陸送が入っている ${picks.length - trpCount}台には足しません</div>` : ''}</div>` : ''}
          </div>
          <div class="vh-shipacts">
            ${UI.btn(`${picks.length}台を搬出する`, { act: 'ship', kind: 'primary', icon: 'shipOut', attrs: { disabled: !picks.length } })}
            ${UI.btn('搬出予定日を入れる', { act: 'outplan', icon: 'clock', attrs: { disabled: !picks.length } })}
            ${picks.length ? UI.btn('選んだ車をすべて外す', { act: 'unpick-all', kind: 'quiet' }) : ''}
          </div>`,
      });

      return `
        ${UI.head({ title: '搬出', sub: '港へ出す車を選んで、搬出日を入れます。陸送（港まで）の料金は料金表から自動で入ります。' })}
        <div class="tiles vh-tiles">
          ${YV.tile({ label: '今日の搬出予定（まだ出していない）', value: planToday.length, unit: '台', tone: 'blue', icon: 'shipOut' }, 'so-tile-today')}
          ${YV.tile({ label: `${fmtDate(d1)} の搬出予定`, value: planNext.length, unit: '台', tone: 'purple', icon: 'clock' }, 'so-tile-next')}
          ${YV.tile({ label: '今日搬出した車', value: shipped.length, unit: '台', tone: 'teal', icon: 'check' }, 'so-tile-done')}
        </div>
        <div class="vh-ship">
          <div class="stack">${left}</div>
          <div class="vh-ship-side">${right}</div>
        </div>`;
    },
    mount(root) {
      root.querySelectorAll('[data-so-pick]').forEach((c) => c.addEventListener('change', () => {
        if (c.checked) st.picks.add(c.dataset.soPick); else st.picks.delete(c.dataset.soPick);
        App.render();
      }));
      const ta = root.querySelector('#so-paste');
      if (ta) YV.live(ta, (val) => { if (val === st.paste) return; st.paste = val; App.render(); });
      root.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => { st.picks.add(b.dataset.add); App.render(); }));
      const date = root.querySelector('#so-date');
      if (date) date.addEventListener('change', () => { st.date = date.value || TODAY; App.render(); });
      const ship = root.querySelector('#so-ship');
      if (ship) ship.addEventListener('change', () => { st.shipDate = ship.value; });
      const trp = root.querySelector('#so-trp');
      if (trp) trp.addEventListener('change', () => { st.transport = trp.checked; App.render(); });
    },
    actions: {
      'pick-today'() {
        YD.state.vehicles.filter((v) => v.status === 'in' && v.outPlannedDate && v.outPlannedDate <= TODAY).forEach((v) => st.picks.add(v.id));
        App.render();
      },
      'add-found'() {
        YS.multi(st.paste).forEach((r) => { const yard = r.hits.filter((v) => v.status === 'in'); if (yard.length === 1) st.picks.add(yard[0].id); });
        App.render();
      },
      unpick(el) { st.picks.delete(el.dataset.id); App.render(); },
      'unpick-all'() { st.picks.clear(); App.render(); },
      outplan() { YV.setOutPlanned(pickedList()); },
      async ship() {
        const picks = pickedList();
        if (!picks.length) return;
        if (!st.date || st.date > TODAY) { UI.toast('搬出日は今日までの日付にしてください。明日以降は「搬出予定日を入れる」を使います', 'warn'); return; }
        if (st.shipDate && st.shipDate < st.date) { UI.toast('船積日は、搬出日かそれより後の日付にしてください', 'warn'); return; }
        const todo = YV.todoCounts();
        const warn = picks.filter((v) => cautions(v, todo)).length;
        const ok = await UI.confirm({
          title: `${picks.length}台を搬出する`,
          message: `${fmtDate(st.date)} に ${picks.length}台を搬出にします。${st.transport ? '陸送（港まで）を作業に入れます。' : '陸送は入れません。'}${warn ? `<br><b>気を付けることがある車が ${warn}台あります。</b>` : ''}`,
          ok: '搬出する',
        });
        if (!ok) return;
        const before = planLeft();
        const ids = picks.map((v) => v.id);
        st.picks.clear();
        st.paste = '';
        YD.shipOut(ids, { date: st.date, addTransport: st.transport, shipDate: st.shipDate || null });
        st.shipDate = '';
        YV.stampAfter('.vh-tiles .tile:nth-child(3)', '搬出'); // 「今日搬出した車」の札に判子（数字は前の値から回る）
        if (before > 0 && planLeft() === 0) YV.celebrate(document.querySelector('.vh-tiles .tile')); // 今日の搬出予定が全部終わった節目だけ
        UI.toast(`${picks.length}台を搬出しました`);
      },
    },
  });
})();
