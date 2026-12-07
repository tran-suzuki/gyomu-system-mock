// 車両の詳細（#/vehicle/<id>）。上に車の基本情報、下のタブで作業・検査・書類と写真・履歴を見る。
// 「作業」タブとダイアログは page-vehicle-work.js（YV.workTab / YV.addWorkDialog）にある。
(() => {
  const { esc, fmtDate, yen, TODAY } = YU;
  const TABS = ['work', 'inspect', 'docs', 'history'];
  const REASONS = ['バンパーへこみ', 'ドアのへこみ・キズ', '下回りのサビ', 'ヘッドライト不点灯', 'オイル漏れ', 'フロントガラスのヒビ'];
  // photos: 車ごとに選んだ写真（この画面を開いている間だけ並べる）
  const st = { id: '', tab: 'work', read: null, photos: new Map() };
  let seen = null;

  function fromRoute(p) {
    if (p === seen) return;
    seen = p;
    if (st.id !== p.id) { st.id = p.id; st.read = null; }
    st.tab = TABS.includes(p.query.tab) ? p.query.tab : 'work';
  }
  function syncUrl() {
    const hash = `#/vehicle/${encodeURIComponent(st.id)}${st.tab !== 'work' ? `?tab=${st.tab}` : ''}`;
    try { window.history.replaceState(null, '', hash); } catch (err) { /* URL を書けなくても表示は続ける */ }
  }
  const cur = () => YD.vehicle(st.id);
  const isOnsite = (v) => v.kind === 'onsite' || v.status === 'onsite';

  // 同じ車を開いている事務所の人（自分以外から、車ごとに決まった1人）
  function viewer(v) {
    const me = YD.me();
    const others = YD.state.staff.filter((s) => s.role === 'office' && s.id !== me.id);
    if (!others.length) return null;
    const n = [...v.id].reduce((t, ch) => t + ch.charCodeAt(0), 0);
    return others[n % others.length];
  }

  function docBadge(v) {
    const ds = YV.docState(v);
    if (ds === 'ok') return UI.badge('一致', 'green');
    if (ds === 'ng') return UI.badge('違う', 'red');
    return UI.badge('まだ届いていない', 'gray');
  }

  function hero(v) {
    const c = YD.customer(v.customerId) || {};
    const onsite = isOnsite(v);
    let place = '<span class="muted">—</span>';
    if (onsite) place = `出張先: ${esc(v.onsitePlace || '入っていません')}`;
    else if (v.status === 'in') place = v.location ? `<a href="#/yard?loc=${encodeURIComponent(v.location)}">${esc(v.location)}</a>` : '<span class="red">未定</span>';
    let inDay = v.inDate ? fmtDate(v.inDate) : v.plannedDate ? `予定 ${fmtDate(v.plannedDate)}` : '—';
    let outDay = v.outDate ? fmtDate(v.outDate) : v.outPlannedDate ? `予定 ${fmtDate(v.outPlannedDate)}` : '—';
    if (onsite) {
      inDay = `<b>出張</b> <span class="small muted">${fmtDate(v.inDate)} 受付</span>`;
      outDay = '<b>出張</b>';
    }
    const mgmt = v.mgmtNo ? esc(v.mgmtNo) : c.mgmtNo ? '<span class="red">入っていません（請求書に必要です）</span>' : '<span class="muted">なし</span>';
    const facts = [
      ['得意先', `${esc(c.name || '')} ${c.billing === 'each' ? UI.badge('都度払い', 'orange') : ''}`],
      ['管理番号', mgmt],
      ['状態', UI.vehicleStatus(v)],
      ['置き場所', place],
      ['搬入日', inDay],
      ['搬出日', outDay],
      ['書類の車体番号', docBadge(v)],
    ];
    const acts = [UI.btn('情報を直す', { act: 'edit', icon: 'gear' })];
    if (v.status === 'planned') acts.push(UI.btn('搬入する', { act: 'arrive', kind: 'primary', icon: 'truckIn' }));
    if (v.status === 'in') {
      acts.push(UI.btn('置き場所を変える', { act: 'move', icon: 'map' }));
      acts.push(UI.btn('搬出予定日を入れる', { act: 'outplan', icon: 'shipOut' }));
    }
    const who = viewer(v);
    return `<section class="card vh-hero">
      <div class="vh-hero-top">
        <div class="vh-hero-id">
          <div class="vh-big">${UI.chassis(v.chassis)}</div>
          <div class="vh-hero-model">${esc(YD.maker(v))} ${esc(YD.modelName(v))} ${UI.badge(YD.clsLabel(YD.cls(v)), YD.cls(v) === 'truck' ? 'orange' : 'blue')}</div>
        </div>
        <div class="vh-hero-acts">${acts.join('')}</div>
      </div>
      <dl class="vh-facts">${facts.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${val}</dd></div>`).join('')}</dl>
      ${who ? `<div class="vh-viewer">${UI.avatar(who.id)}<span>${esc(who.name)}さんもこの車を開いています</span></div>` : ''}
    </section>`;
  }

  function alerts(v) {
    const out = [];
    const overdue = YD.overdueOf(v.customerId);
    if (overdue.length) {
      const sum = overdue.reduce((t, inv) => t + YD.invoiceStatus(inv).balance, 0);
      out.push(`<div class="note note-red row">${UI.icon('alert', 16)}<span>この得意先には支払期限を過ぎた請求書が ${overdue.length}件（未入金 ${yen(sum)}）あります。<b>入金を確かめてから書類を渡してください。</b></span></div>`);
    }
    if (YV.docState(v) === 'ng') out.push(`<div class="note note-warn row">${UI.icon('doc', 16)}<span>書類（輸出抹消）の車体番号が、得意先から届いた番号と違います。「書類と写真」タブで比べてください。</span></div>`);
    if (v.memo) out.push(`<div class="note row">${UI.icon('list', 16)}<span>メモ: ${esc(v.memo)}</span></div>`);
    return out.length ? `<div class="stack vh-alerts">${out.join('')}</div>` : '';
  }

  // ---- 情報を直す ----
  function editDialog(v) {
    const onsite = isOnsite(v);
    const custs = YD.state.customers.map((c) => [c.id, c.name]);
    const body = `<div class="form-grid">
      ${UI.field('得意先', UI.select({ name: 'customerId', value: v.customerId, options: custs }))}
      ${UI.field('管理番号', UI.input({ name: 'mgmtNo', value: v.mgmtNo }), '<span data-mgmt-hint></span>')}
      <div class="wide">${YV.modelField(v.modelId)}</div>
      ${v.status === 'in' ? UI.field('置き場所', `<select class="sel" name="location">${YV.locOptions(v.location, { cls: YD.cls(v), blank: '未定' })}</select>`) : ''}
      ${v.status === 'in' ? UI.field('搬出予定日', UI.input({ name: 'outPlannedDate', type: 'date', value: v.outPlannedDate || '' }), '空にすると予定を消します。') : ''}
      ${v.status !== 'out' ? `<div class="wide"><label class="check"><input type="checkbox" name="onsite" ${onsite ? 'checked' : ''}> 出張作業（車は預からず、出張先で作業する）</label></div>
        <div class="wide" data-onsite ${onsite ? '' : 'hidden'}>${UI.field('出張先', UI.input({ name: 'onsitePlace', value: v.onsitePlace, placeholder: '例: 得意先の敷地内' }))}</div>` : ''}
      <div class="wide">${UI.field('メモ', `<textarea class="inp" name="memo" rows="3">${esc(v.memo)}</textarea>`)}</div>
    </div><div data-err></div>`;
    UI.modal({
      title: `情報を直す（${v.chassis}）`,
      wide: true,
      body,
      actions: [
        { label: 'やめる' },
        {
          label: '保存する', kind: 'primary', onClick: (close, el) => {
            const f = UI.form(el);
            const errs = [];
            const cust = YD.customer(f.customerId);
            const m = YV.readModel(f);
            if (m.error) errs.push(m.error);
            if (cust && cust.mgmtNo && !String(f.mgmtNo).trim()) errs.push(`${cust.name} は請求書に管理番号が必要です。管理番号を入れてください。`);
            if (f.onsite && !String(f.onsitePlace || '').trim()) errs.push('出張先を入れてください。');
            if (errs.length) { el.querySelector('[data-err]').innerHTML = `<div class="note note-red vh-gap">${errs.map(esc).join('<br>')}</div>`; return false; }
            const patch = { customerId: f.customerId, modelId: YV.commitModel(m), mgmtNo: String(f.mgmtNo).trim(), memo: String(f.memo || '').trim() };
            if (v.status === 'in') { patch.location = f.location || ''; patch.outPlannedDate = f.outPlannedDate || null; }
            if (v.status !== 'out') {
              if (f.onsite) {
                Object.assign(patch, { kind: 'onsite', status: 'onsite', onsitePlace: String(f.onsitePlace).trim(), location: '', outPlannedDate: null });
                if (!v.inDate) patch.inDate = TODAY;
              } else if (onsite) {
                Object.assign(patch, { kind: 'yard', status: 'in', onsitePlace: '', inDate: v.inDate || TODAY });
              }
            }
            YD.updateVehicle(v.id, patch, `${v.chassis} の情報を直しました`);
            UI.toast('車両の情報を保存しました');
            return true;
          },
        },
      ],
      mount(el) {
        YV.bindModelField(el);
        const cs = el.querySelector('select[name="customerId"]');
        const hint = el.querySelector('[data-mgmt-hint]');
        const showHint = () => {
          const c = YD.customer(cs.value);
          hint.textContent = c && c.mgmtNo ? `この得意先は請求書に管理番号が必要です（例: ${c.mgmtPrefix || ''}0000）。` : 'この得意先は管理番号が無くても請求できます。';
        };
        cs.addEventListener('change', showHint);
        showHint();
        const os = el.querySelector('input[name="onsite"]');
        if (os) os.addEventListener('change', () => { el.querySelector('[data-onsite]').hidden = !os.checked; });
      },
    });
  }

  // ---- 検査タブ ----
  function feeInfo(v) {
    const list = YD.inspectionsOf(v.id);
    const last = list[list.length - 1];
    const prevFail = !!(last && last.result === 'fail');
    const code = prevFail ? 'REI' : 'EA';
    const it = YD.item(code) || { name: code };
    const works = YD.worksOf(v.id);
    const todoW = works.find((w) => w.itemCode === code && w.status === 'todo');
    const chargedNoRecord = works.some((w) => w.itemCode === code && w.status === 'done' && !list.some((i) => i.date === w.doneDate));
    const label = todoW ? `指示中の「${todoW.name}」を完了にする` : `「${it.name}」（${yen(YD.priceFor(code, YD.cls(v)) || 0)}）を完了として作業に入れる`;
    return { list, prevFail, code, todoW, label, checked: todoW ? true : !chargedNoRecord };
  }

  function inspectTab(v) {
    const fi = feeInfo(v);
    const { list } = fi;
    const last = list[list.length - 1];
    const rc = YD.recheck(v.id);
    let top = '';
    if (rc) {
      const tone = rc.daysLeft < 0 ? 'late' : rc.daysLeft <= 7 ? 'soon' : '';
      const left = rc.daysLeft < 0 ? `${-rc.daysLeft}<small>日過ぎています</small>` : rc.daysLeft === 0 ? '<small>今日まで</small>' : `<small>あと</small>${rc.daysLeft}<small>日</small>`;
      top = `<div class="vh-recheck ${tone}">
        <div><div class="vh-recheck-label">再検査の期限</div><div class="vh-recheck-date">${YU.fmtDateLong(rc.deadline)}（${YU.weekday(rc.deadline)}）</div>
        <p class="small">最初の不合格（${fmtDate(rc.failDate)}・${esc(rc.reason)}）から30日以内に再検査が必要です。</p></div>
        <div class="vh-recheck-left">${left}</div>
      </div>`;
    } else if (last && last.result === 'pass') {
      top = `<div class="note note-green">${fmtDate(last.date)} の${esc(last.type)}${last.recheck ? '（再検査）' : ''}に合格しています。</div>`;
    } else if (!list.length) {
      top = '<div class="note">検査の記録はまだありません。</div>';
    }
    const rows = list.slice().reverse().map((i) => `<tr class="${i.result === 'fail' ? 'danger' : ''}">
      <td class="nowrap">${fmtDate(i.date)}</td>
      <td>${esc(i.type)} ${i.recheck ? UI.badge('再検査', 'purple') : ''}</td>
      <td>${i.result === 'pass' ? UI.badge('合格', 'green') : UI.badge('不合格', 'red')}</td>
      <td>${esc(i.reason || '')}</td>
      <td class="nowrap">${i.deadline ? `再検査の期限 ${fmtDate(i.deadline)}` : ''}</td></tr>`).join('');
    const canRecord = v.status === 'in' || isOnsite(v);
    const form = canRecord ? `<div data-ins>
        <div class="form-grid">
          ${UI.field('検査日', UI.input({ name: 'date', type: 'date', value: TODAY, attrs: { max: TODAY, id: 'vh-ins-date' } }))}
          <div class="field"><span class="field-label">結果</span><div class="vh-res">
            <label class="vh-res-ok"><input type="radio" name="result" value="pass" checked><span>合格</span></label>
            <label class="vh-res-ng"><input type="radio" name="result" value="fail"><span>不合格</span></label></div></div>
          <div class="wide" data-reason hidden>${UI.field('不合格の理由', `<input class="inp" name="reason" id="vh-ins-reason" list="vh-reasons" placeholder="例: バンパーへこみ" autocomplete="off">`, '不合格の日から30日以内に再検査が必要になります。')}
            <datalist id="vh-reasons">${REASONS.map((r) => `<option value="${esc(r)}">`).join('')}</datalist></div>
          <div class="wide"><label class="check"><input type="checkbox" name="fee" ${fi.checked ? 'checked' : ''}> ${esc(fi.label)}</label></div>
        </div>
        <div data-ins-err></div>
        <div class="row vh-gap">${UI.btn(fi.prevFail ? '再検査の結果を記録する' : '検査の結果を記録する', { act: 'ins-save', kind: 'primary', icon: 'check' })}</div>
      </div>` : `<p class="note">検査の結果を入れられるのは、置いている車と出張作業の車です（この車は「${esc(YV.statusText(v))}」です）。</p>`;
    return `${top}
      <div class="grid g-side vh-gap">
        ${UI.card({ title: '検査の記録', cls: 'flush', body: list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>日付</th><th>検査</th><th>結果</th><th>理由</th><th>期限</th></tr></thead><tbody>${rows}</tbody></table></div>` : UI.empty('まだ記録はありません') })}
        ${UI.card({ title: fi.prevFail ? '再検査の結果を入れる' : '検査の結果を入れる', body: form })}
      </div>`;
  }

  // ---- 書類と写真タブ ----
  function diffHtml(a, b) {
    if (!b) return esc(a);
    const A = [...a];
    const B = [...b];
    return A.map((ch, i) => (B[i] !== undefined && YS.norm(ch) === YS.norm(B[i]) ? esc(ch) : `<mark class="vh-diff">${esc(ch)}</mark>`)).join('');
  }
  const readHtml = (r) => `<div class="note note-blue vh-readres">
    <div class="strong">読み取った車体番号: ${UI.chassis(r.chassis)}</div>
    <div class="small">ファイル: ${esc(r.file)}</div>
    <div class="small">読み取ったままの文字: <code>${esc(r.raw)}</code></div>
    ${r.fixes.length ? `<ul class="small">${r.fixes.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<div class="small">直したところはありません。</div>'}
  </div>`;

  function docsTab(v) {
    const ds = YV.docState(v);
    const read = st.read && st.read.id === v.id ? st.read : null;
    const photos = st.photos.get(v.id) || [];
    const compare = `
      <div class="vh-compare">
        <div class="vh-cmp"><div class="vh-cmp-label">得意先から届いた番号</div><div class="vh-cmp-num">${diffHtml(v.chassis, v.docChassis)}</div></div>
        <div class="vh-cmp-mid">${docBadge(v)}</div>
        <div class="vh-cmp"><div class="vh-cmp-label">書類（輸出抹消）の番号</div><div class="vh-cmp-num">${v.docChassis ? diffHtml(v.docChassis, v.chassis) : '<span class="muted">まだ届いていません</span>'}</div></div>
      </div>
      ${ds === 'ng' ? `<div class="note note-red vh-gap">番号が違います（違う文字を赤で示しています）。書類の原本を見て、得意先から届いた番号が間違っていたら直してください。
        <div class="row vh-gap">${UI.btn('得意先の番号を書類に合わせる', { act: 'doc-adopt', kind: 'danger' })}</div></div>` : ''}
      <div class="vh-docform">
        ${UI.field('書類の車体番号', `<input class="inp vh-docinp" id="vh-doc" name="docChassis" value="${esc(v.docChassis)}" placeholder="書類に書かれた車体番号" autocomplete="off">`, '保存するとき、0とO・1とIを車体番号の決まりで直します。空にして保存すると「まだ届いていない」に戻ります。')}
        <div class="row">
          ${UI.btn('書類の番号を保存', { act: 'doc-save', kind: 'primary' })}
          <label class="btn btn-ghost vh-filebtn" tabindex="0">${UI.icon('doc', 16)}<span>書類を読み取る</span><input type="file" id="vh-doc-file" accept="image/*,application/pdf" hidden></label>
        </div>
        <div data-read>${read ? readHtml(read) : ''}</div>
      </div>`;
    const grid = photos.map((p, i) => `<figure class="vh-photo"><img src="${esc(p.url)}" alt="${esc(p.name)}"><figcaption>${esc(p.name)}</figcaption>
      <button type="button" class="icon-btn vh-photo-x" data-act="photo-remove" data-i="${i}" aria-label="${esc(p.name)} を外す">${UI.icon('close', 16)}</button></figure>`).join('');
    return `<div class="grid g-side">
      ${UI.card({ title: '車体番号を比べる', sub: '得意先から届いた番号と、書類（輸出抹消）の番号が同じか確かめます。0とO、1とIは同じ文字として比べます。', body: compare })}
      ${UI.card({
        title: '写真',
        sub: '板金の前後や傷の写真を並べて見られます。並べた写真は、画面を開き直すと消えます。',
        actions: `<label class="btn btn-ghost vh-filebtn" tabindex="0">${UI.icon('camera', 16)}<span>写真を選ぶ</span><input type="file" id="vh-photo" accept="image/*" multiple hidden></label>`,
        body: photos.length ? `<div class="vh-photos">${grid}</div>` : UI.empty('写真はまだありません。「写真を選ぶ」から選んでください。'),
      })}
    </div>`;
  }

  // ---- 履歴タブ ----
  function historyTab(v) {
    const ev = [];
    const add = (date, time, icon, text, staffId, future) => { if (date) ev.push({ date, time, icon, text, staffId, future }); };
    if (v.plannedDate) add(v.plannedDate, '', 'truckIn', `入荷予定（${v.source === 'file' ? 'ファイルから取り込み' : '手で登録'}）`);
    if (isOnsite(v)) add(v.inDate, '', 'car', `出張作業の受付（${v.onsitePlace || '出張先なし'}）`);
    else add(v.inDate, '', 'truckIn', '搬入');
    YD.worksOf(v.id).forEach((w) => {
      if (w.status === 'done') add(w.doneDate, '', 'check', `「${w.name}」完了（${yen(w.amount)}）`, w.assigneeId);
      else add(w.instructedDate || w.dueDate, '', 'wrench', `「${w.name}」を指示（予定 ${fmtDate(w.dueDate)}）`, w.assigneeId);
    });
    YD.inspectionsOf(v.id).forEach((i) => add(i.date, '', 'clock', `${i.type}${i.recheck ? '（再検査）' : ''} ${i.result === 'pass' ? '合格' : `不合格（${i.reason}）`}`));
    if (v.status === 'in' && v.outPlannedDate) add(v.outPlannedDate, '', 'shipOut', '搬出予定', null, true);
    add(v.outDate, '', 'shipOut', '搬出');
    YD.state.log.filter((l) => v.chassis && l.text.includes(v.chassis)).forEach((l) => {
      const [d, t] = l.at.split(' ');
      add(d, t, 'list', l.text, l.staffId);
    });
    ev.sort((a, b) => b.date.localeCompare(a.date) || String(b.time || '').localeCompare(String(a.time || '')));
    if (!ev.length) return UI.card({ body: UI.empty('まだ履歴はありません') });
    return UI.card({
      title: 'この車の動き',
      sub: '新しい順。搬入・作業・検査・搬出と、この画面で変えた記録を並べています。',
      body: `<ol class="vh-timeline">${ev.map((e) => `<li class="${e.future ? 'future' : ''}">
        <div class="vh-tl-date">${fmtDate(e.date)}${e.time ? `<small>${esc(e.time)}</small>` : ''}</div>
        <div class="vh-tl-ic">${UI.icon(e.icon, 16)}</div>
        <div class="vh-tl-text">${esc(e.text)}${e.future ? ` ${UI.badge('予定', 'teal')}` : ''}</div>
        <div class="vh-tl-who">${e.staffId ? UI.avatar(e.staffId) : ''}</div></li>`).join('')}</ol>`,
    });
  }

  // 目立たない位置に置く操作（搬出の取り消し・登録を消す）
  function moreOps(v) {
    const ops = [];
    if (v.status === 'out') ops.push(UI.btn('搬出を取り消す', { act: 'undo-out', kind: 'quiet', icon: 'reset' }));
    const billed = YD.worksOf(v.id).some((w) => w.invoiceId);
    if (!billed) ops.push(UI.btn('この車の登録を消す', { act: 'remove', kind: 'quiet', icon: 'close' }));
    if (!ops.length) return '';
    return `<div class="vh-more"><span class="small muted">その他の操作</span>${ops.join('')}${billed ? '<span class="small muted">請求書に載った作業があるため、登録は消せません。</span>' : ''}</div>`;
  }

  App.page('vehicle', {
    title: '車両の詳細',
    render(p) {
      fromRoute(p);
      const v = cur();
      const back = `<a class="btn btn-quiet vh-back" href="${esc(YV.lastListHash || '#/vehicles')}">← 車両をさがす</a>`;
      if (!v) return `${back}${UI.card({ body: UI.empty('この車は見つかりませんでした。「車両をさがす」から探し直してください。') })}`;
      const todo = YD.worksOf(v.id).filter((w) => w.status === 'todo').length;
      const photos = (st.photos.get(v.id) || []).length;
      const tabs = [['work', '作業', todo || null], ['inspect', '検査', YD.inspectionsOf(v.id).length || null], ['docs', '書類と写真', photos || null], ['history', '履歴']];
      let body = '';
      if (st.tab === 'work') body = YV.workTab(v);
      if (st.tab === 'inspect') body = inspectTab(v);
      if (st.tab === 'docs') body = docsTab(v);
      if (st.tab === 'history') body = historyTab(v);
      return `${back}${hero(v)}${alerts(v)}<div class="vh-tabs">${UI.tabs(tabs, st.tab, 'vd')}</div>${body}${moreOps(v)}`;
    },
    mount(root) {
      if (!cur()) return;
      syncUrl();
      root.querySelectorAll('[data-tab-vd]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tabVd; App.render(); }));
      root.querySelectorAll('.vh-filebtn').forEach((l) => l.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); l.querySelector('input').click(); }
      }));
      const res = root.querySelectorAll('[data-ins] input[name="result"]');
      res.forEach((r) => r.addEventListener('change', () => {
        const fail = root.querySelector('[data-ins] input[name="result"]:checked').value === 'fail';
        root.querySelector('[data-reason]').hidden = !fail;
        if (fail) root.querySelector('#vh-ins-reason').focus();
      }));
      const docFile = root.querySelector('#vh-doc-file');
      if (docFile) docFile.addEventListener('change', async () => {
        const file = docFile.files[0];
        if (!file) return;
        const v = cur();
        await YV.progress(root.querySelector('[data-read]'), ['書類の画像を読み込んでいます', '文字を読み取っています', '車体番号の決まりで確かめています'], 1600);
        const r = YV.readDocument(file, v.docChassis || v.chassis);
        st.read = { id: v.id, file: file.name, ...r };
        YD.updateVehicle(v.id, { docChassis: r.chassis }, `${v.chassis} の書類（輸出抹消）を読み取りました`);
        UI.toast(r.fixes.length ? `書類の番号を読み取りました（${r.fixes.length}か所を直しました）` : '書類の番号を読み取りました');
      });
      const photo = root.querySelector('#vh-photo');
      if (photo) photo.addEventListener('change', () => {
        const v = cur();
        const add = [...photo.files].filter((f) => f.type.startsWith('image/')).map((f) => ({ url: URL.createObjectURL(f), name: f.name }));
        if (!add.length) { UI.toast('画像のファイルを選んでください', 'warn'); return; }
        st.photos.set(v.id, [...(st.photos.get(v.id) || []), ...add]);
        UI.toast(`写真を ${add.length}枚 並べました`);
        App.render();
      });
    },
    actions: {
      edit() { editDialog(cur()); },
      arrive() { YV.arriveVehicles([cur()]); },
      move() { YV.moveVehicles([cur()]); },
      outplan() { YV.setOutPlanned([cur()]); },
      async 'undo-out'() {
        const v = cur();
        if (!v || v.status !== 'out') return;
        const trp = YD.worksOf(v.id).find((w) => w.itemCode === 'TRP' && w.doneDate === v.outDate && !w.invoiceId && !w.assigneeId);
        const r = await YV.pickLocation({
          title: `搬出を取り消す（${v.chassis}）`, vehicles: [v], blank: 'あとで決める', okLabel: '搬出を取り消す',
          intro: `<p class="small vh-gap">${fmtDate(v.outDate)} の搬出を取り消して、置いている車に戻します。戻す置き場所を選んでください。${trp ? `搬出のときに入れた「${esc(trp.name)}」（${yen(trp.amount)}）も取り消します。` : ''}</p>`,
        });
        if (!r) return;
        if (YD.undoShipOut(v.id, { location: r.same })) UI.toast(`${v.chassis} の搬出を取り消しました（${r.same || '置き場所は未定'}）`);
        else UI.toast('搬出を取り消せませんでした。画面を開き直してください', 'warn');
      },
      async remove() {
        const v = cur();
        if (!v) return;
        const nw = YD.worksOf(v.id).length;
        const ni = YD.inspectionsOf(v.id).length;
        const ok = await UI.confirm({
          title: 'この車の登録を消す',
          message: `<b>${esc(v.chassis)}</b> の登録を消します。${nw || ni ? `入っている作業 ${nw}件と検査の記録 ${ni}件も一緒に消えます。` : ''}消した登録は元に戻せません。`,
          ok: '登録を消す',
          danger: true,
        });
        if (!ok) return;
        if (YD.removeVehicle(v.id)) {
          UI.toast(`${v.chassis} の登録を消しました`);
          App.go(YV.lastListHash || '#/vehicles');
        } else UI.toast('請求書に載った作業があるため、この車の登録は消せません', 'warn');
      },
      'w-add'() { YV.addWorkDialog(cur()); },
      'w-done'(el) { YV.workDo('done', el.dataset.id); },
      'w-reopen'(el) { YV.workDo('reopen', el.dataset.id); },
      'w-remove'(el) { YV.workDo('remove', el.dataset.id); },
      'ins-save'(el, ev, root) {
        const v = cur();
        const box = root.querySelector('[data-ins]');
        const f = UI.form(box);
        const err = box.querySelector('[data-ins-err]');
        const errs = [];
        if (!f.date || f.date > TODAY) errs.push('検査日は今日までの日付を入れてください。');
        if (f.result === 'fail' && !String(f.reason || '').trim()) errs.push('不合格の理由を入れてください。');
        if (errs.length) { err.innerHTML = `<div class="note note-red vh-gap">${errs.map(esc).join('<br>')}</div>`; return; }
        const fi = feeInfo(v);
        YD.batch(() => {
          YD.addInspection(v.id, { date: f.date, result: f.result, reason: f.result === 'fail' ? String(f.reason).trim() : '' });
          if (f.fee) {
            if (fi.todoW) YD.completeWork(fi.todoW.id, { date: f.date });
            else {
              const inspector = YD.state.staff.find((s) => s.team === '検査');
              YD.addWork(v.id, {
                itemCode: fi.code, qty: 1, unitPrice: YD.priceFor(fi.code, YD.cls(v), f.date) || 0, status: 'done',
                instructedDate: f.date, doneDate: f.date, dueDate: f.date, assigneeId: inspector ? inspector.id : null,
              });
            }
          }
        });
        const rc = YD.recheck(v.id);
        UI.toast(f.result === 'pass' ? '合格を記録しました' : `不合格を記録しました。再検査の期限は ${fmtDate(rc ? rc.deadline : YU.addDays(f.date, 30))} です`);
      },
      'doc-save'(el, ev, root) {
        const v = cur();
        const raw = root.querySelector('#vh-doc').value;
        if (!raw.trim()) {
          YD.updateVehicle(v.id, { docChassis: '' }, `${v.chassis} の書類の車体番号を消しました`);
          UI.toast('書類の番号を消しました（まだ届いていない、になります）');
          return;
        }
        const r = YV.fixChassis(raw);
        st.read = r.fixes.length ? { id: v.id, file: '手で入れた番号', raw: YV.cleanChassis(raw), ...r } : null;
        YD.updateVehicle(v.id, { docChassis: r.chassis }, `${v.chassis} の書類の車体番号を ${r.chassis} にしました`);
        UI.toast(r.fixes.length ? `保存しました（${r.fixes.length}か所を番号の決まりで直しました）` : '書類の番号を保存しました');
      },
      async 'doc-adopt'() {
        const v = cur();
        const ok = await UI.confirm({
          title: '得意先の番号を書類に合わせる',
          message: `車体番号を <b>${esc(v.chassis)}</b> から <b>${esc(v.docChassis)}</b> に直します。得意先にも番号が違っていたことを伝えてください。`,
          ok: '書類の番号に直す',
          danger: true,
        });
        if (!ok) return;
        YD.updateVehicle(v.id, { chassis: v.docChassis }, `${v.chassis} の車体番号を書類に合わせて ${v.docChassis} に直しました`);
        UI.toast('車体番号を書類の番号に直しました');
      },
      'photo-remove'(el) {
        const v = cur();
        const list = (st.photos.get(v.id) || []).slice();
        const [gone] = list.splice(Number(el.dataset.i), 1);
        if (gone) URL.revokeObjectURL(gone.url);
        st.photos.set(v.id, list);
        App.render();
      },
    },
  });
})();
