// 現場の画面: 作業者がタブレット・スマホで、今日やる作業を置き場所の順に見て「終わった」を押す。
// 押した結果はすぐ事務所の「作業の指示と完了」にも反映される。指で押しやすいよう、ボタンと文字を大きくしている。
(() => {
  const { esc, fmtDate, TODAY } = YU;
  // q: 車を探す欄の文字 / photos: 作業ごとに撮った写真（この画面を開いている間だけ持つ）
  // show: 出す作業。all = 全員分（はじめ） / team:検査 = その仕事だけ / me = 選んだ人の担当だけ
  let T = { q: '', photos: {}, show: 'all' };
  let timer = null;

  const fieldStaff = () => YD.state.staff.filter((s) => s.role === 'field');
  function worker() {
    const me = YD.me();
    return me && me.role === 'field' ? me : fieldStaff()[0];
  }
  const inShow = (w, show) => {
    if (show === 'all') return true;
    if (show === 'me') return w.assigneeId === worker().id;
    return YW.TEAM_OF_CAT[YW.catOf(w)] === show.slice(5);
  };
  // 出す作業を絞る札。押した分だけを、置き場所の順に並べる
  const shows = () => [['all', '全員の作業'], ...[...new Set(fieldStaff().map((s) => s.team))].map((t) => [`team:${t}`, t]), ['me', `${worker().name}さんの担当だけ`]];
  const todayOf = (show) => YD.state.works
    .filter((w) => inShow(w, show) && !YD.attached(w) && w.status === 'todo' && w.dueDate && w.dueDate <= TODAY)
    .map((w) => ({ w, v: YD.vehicle(w.vehicleId) || {} }))
    .sort((a, b) => YW.locKey(a.v).localeCompare(YW.locKey(b.v)) || a.v.chassis.localeCompare(b.v.chassis));
  const last5 = (ch) => String(ch || '').slice(-5);

  function locBlock(v) {
    const text = v.location || (v.kind === 'onsite' || v.status === 'onsite' ? '出張' : YW.locText(v));
    return `<div class="tb-loc ${text.length > 4 ? 'long' : ''}"><small>置き場所</small>${esc(text)}</div>`;
  }

  function photoArea(w) {
    const list = T.photos[w.id] || [];
    return `<label class="btn tb-btn tb-photo">${UI.icon('camera', 22)}<span>写真を撮る${list.length ? `（${list.length}枚）` : ''}</span>
        <input type="file" accept="image/*" capture="environment" multiple data-photo="${esc(w.id)}" class="sr-only">
      </label>
      ${list.length ? `<div class="tb-thumbs">${list.map((src, i) => `<span class="tb-thumb" data-key="th-${esc(w.id)}-${i}"><img src="${esc(src)}" alt="撮った写真 ${i + 1}"></span>`).join('')}</div>` : ''}`;
  }

  function card({ w, v }) {
    const late = w.dueDate < TODAY;
    const ins = YW.isInspection(w.itemCode);
    const buttons = ins
      ? `<button type="button" class="btn tb-btn tb-pass" data-act="pass" data-id="${esc(w.id)}">${UI.icon('check', 22)}<span>合格</span></button>
         <button type="button" class="btn tb-btn tb-fail" data-act="fail" data-id="${esc(w.id)}">${UI.icon('close', 22)}<span>不合格</span></button>`
      : `<button type="button" class="btn tb-btn tb-done" data-act="done" data-id="${esc(w.id)}">${UI.icon('check', 22)}<span>終わった</span></button>`;
    return `<article class="tb-card ${late ? 'late' : ''}" data-key="todo-${esc(w.id)}">
      ${locBlock(v)}
      <div class="tb-body">
        <div class="tb-ch5">${esc(last5(v.chassis))}</div>
        <div class="tb-ch">${esc(v.chassis)}</div>
        <div class="tb-sub">${esc(YD.modelName(v))}・${esc(YW.customerName(v))}</div>
        <div class="tb-work">${esc(w.name)}${w.qty > 1 ? ` <span>×${w.qty}${esc((YD.item(w.itemCode) || {}).unit || '')}</span>` : ''}</div>
        ${w.note ? `<div class="tb-memo">メモ: ${esc(w.note)}</div>` : ''}
        ${YD.attachedOf(w).map((p) => `<div class="tb-part">部品: ${esc(p.name)} ×${p.qty}</div>`).join('')}
        ${w.assigneeId ? `<div class="tb-assignee">担当 ${UI.avatar(w.assigneeId, true)}</div>` : ''}
        ${late ? `<div class="tb-late">予定日 ${fmtDate(w.dueDate)} を過ぎています</div>` : ''}
        <div class="tb-acts">${buttons}${photoArea(w)}</div>
      </div>
    </article>`;
  }

  function findArea() {
    const q = T.q.trim();
    let result = '';
    if (YS.norm(q).length >= 3) {
      const hits = YS.search(q).slice(0, 5);
      result = hits.length ? hits.map((v) => {
        const open = YD.worksOf(v.id).filter((w) => w.status === 'todo' && !YD.attached(w));
        return `<div class="tb-hit">
          <div class="tb-hit-loc"><small>置き場所</small>${esc(v.location || YW.locText(v))}</div>
          <div class="tb-hit-body">
            <div class="tb-hit-ch">${UI.chassis(v.chassis)} ${UI.vehicleStatus(v)}</div>
            <div class="tb-sub">${esc(YD.modelName(v))}・${esc(YW.customerName(v))}</div>
            ${open.length ? `<div class="small">指示中: ${open.map((w) => esc(w.name)).join('、')}</div>` : ''}
          </div>
        </div>`;
      }).join('') : '<p class="tb-none">合う車が見つかりません。数字を確かめてください。</p>';
    } else if (q) {
      result = '<p class="tb-none">3桁以上入れてください</p>';
    }
    return `<section class="tb-find">
      <label for="tb-q" class="tb-label">${UI.icon('search', 20)} 車体番号の下5桁で車を探す</label>
      <input id="tb-q" class="inp" type="search" inputmode="numeric" autocomplete="off" placeholder="例: 12345" value="${esc(T.q)}">
      ${result ? `<div class="tb-hits">${result}</div>` : ''}
    </section>`;
  }

  const doneOf = (show) => YD.state.works.filter((w) => w.status === 'done' && w.doneDate === TODAY && !YD.attached(w) && inShow(w, show));
  function doneList(show) {
    const list = doneOf(show)
      .map((w) => ({ w, v: YD.vehicle(w.vehicleId) || {} }));
    if (!list.length) return UI.empty('今日終わった作業はまだありません');
    return `<ul class="list-plain tb-donelist">${list.map(({ w, v }) => {
      let tail = '';
      if (YW.isInspection(w.itemCode)) {
        const ins = YD.inspectionsOf(v.id).filter((i) => i.date === TODAY).pop();
        tail = ins ? (ins.result === 'pass' ? UI.badge('合格', 'green') : UI.badge(`不合格・${ins.reason}`, 'red')) : '';
      } else if (!w.invoiceId) {
        tail = `<button type="button" class="btn tb-undo" data-act="undo" data-id="${esc(w.id)}">戻す</button>`;
      }
      const photos = (T.photos[w.id] || []).length;
      return `<li class="tb-done-row" data-key="done-${esc(w.id)}">
        <span class="tb-done-loc">${esc(v.location || YW.locText(v))}</span>
        <span class="tb-done-main"><b>${esc(last5(v.chassis))}</b> ${esc(w.name)}${photos ? ` <span class="muted small">写真 ${photos}枚</span>` : ''}<span class="small muted"> ${esc(YD.modelName(v))}</span></span>
        <span class="tb-done-who">${UI.avatar(w.assigneeId, true)}</span>
        ${tail}
      </li>`;
    }).join('')}</ul>`;
  }

  // 押した作業のカードに判子を押す。このあと描き直しでカードが消えると、写しが判子を見せてから滑って消える
  function stampCard(workId, text) {
    if (window.TZ) TZ.stamp(document.querySelector(`[data-key="todo-${CSS.escape(workId)}"]`), text);
  }
  // 今日の作業が全部終わったら、押した場所から紙吹雪を出す（節目にだけ出す）
  function celebrateIfDone(from) {
    if (window.TZ && from && !todayOf(T.show).length) TZ.confetti(from, { count: 40 });
  }
  const rectOf = (el) => (el ? el.getBoundingClientRect() : null);

  function progress(left) {
    const done = doneOf(T.show).length;
    const total = done + left;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return `<div class="tb-progress" role="progressbar" aria-label="今日の進み具合" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}">
      <div class="tb-progress-bar ${pct === 100 ? 'full' : ''}"><span data-key="tb-prog" data-tz-scale style="width:${pct}%"></span></div>
      <span class="tb-progress-text"><b data-key="tb-prog-n" data-tz-pop>${done}</b> / ${total}件 終わった</span>
    </div>`;
  }

  function record(w, result, reason, from) {
    const type = YW.inspectionName(w.itemCode);
    const who = worker();
    stampCard(w.id, result === 'pass' ? '合格' : '不合格');
    YD.batch(() => {
      YD.addInspection(w.vehicleId, { result, reason, type });
      YD.completeWork(w.id, { staffId: who.id });
    });
    const v = YD.vehicle(w.vehicleId) || {};
    UI.toast(result === 'pass'
      ? `${last5(v.chassis)} の${type}を合格で記録しました`
      : `${last5(v.chassis)} を不合格（${reason}）で記録しました。事務所の「再検査待ち」に出ます`, result === 'pass' ? 'ok' : 'warn');
    celebrateIfDone(from);
  }

  function failDialog(w) {
    const v = YD.vehicle(w.vehicleId) || {};
    const reasons = [...YW.FAIL_REASONS.map(([r]) => r)];
    UI.modal({
      title: `不合格の理由（${last5(v.chassis)}）`,
      body: `<p class="tb-dlg-lead">当てはまるものを押してください。押すと記録します。</p>
        <div class="tb-reasons">${reasons.map((r) => `<button type="button" class="btn tb-reason" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}
          <button type="button" class="btn tb-reason" data-other-open>その他（書いて入れる）</button></div>
        <div class="tb-other" data-other hidden>
          <p class="tb-err note note-red" data-other-err role="alert" hidden></p>
          <label class="field"><span class="field-label">不合格の理由</span><input class="inp" name="other" placeholder="例: マフラーの穴"></label>
          <button type="button" class="btn tb-btn tb-fail" data-reason-other>この理由で記録する</button>
        </div>`,
      mount(el, close) {
        // 開いたときに入力欄へカーソルを入れない（タブレットでキーボードが出ないように）。「その他」を押したときだけ出す
        el.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-reason]');
          if (b) { const from = rectOf(document.querySelector(`[data-key="todo-${CSS.escape(w.id)}"]`)); close(); record(w, 'fail', b.dataset.reason, from); return; }
          if (ev.target.closest('[data-other-open]')) {
            el.querySelector('[data-other]').hidden = false;
            el.querySelector('[name="other"]').focus();
            return;
          }
          if (ev.target.closest('[data-reason-other]')) {
            const text = el.querySelector('[name="other"]').value.trim();
            if (!text) {
              const err = el.querySelector('[data-other-err]');
              err.textContent = '理由が空です。下の欄に、不合格の理由を書いてください（例: マフラーの穴）。';
              err.hidden = false;
              if (window.TZ) TZ.shake(err);
              el.querySelector('[name="other"]').focus();
              return;
            }
            const from = rectOf(document.querySelector(`[data-key="todo-${CSS.escape(w.id)}"]`));
            close();
            record(w, 'fail', text, from);
          }
        });
      },
    });
  }

  App.page('tablet', {
    title: '現場の画面',
    render() {
      const who = worker();
      if (!who) return UI.empty('現場の担当者が登録されていません。「料金表・マスタ」の担当者で足してください。');
      const list = todayOf(T.show);
      const mine = (id) => YD.state.works.filter((w) => w.assigneeId === id && !YD.attached(w) && w.status === 'todo' && w.dueDate && w.dueDate <= TODAY).length;
      const people = fieldStaff().map((s) => {
        const n = mine(s.id);
        const on = s.id === who.id;
        return `
        <button type="button" class="tb-person ${on ? 'on' : ''}" data-act="who" data-id="${esc(s.id)}" aria-pressed="${on}">
          ${UI.avatar(s.id)}<span>${esc(s.name)}<small>${esc(s.team)}</small></span>
          <span class="tb-count ${n ? '' : 'zero'}" data-key="cnt-${esc(s.id)}" data-tz-pop>${n}</span>
          ${on ? '<span class="tb-ink" data-key="tb-who-ink" aria-hidden="true"></span>' : ''}
        </button>`;
      }).join('');
      return `
        <div class="tb">
          <section>
            <h2 class="tb-h">今、操作している人 <small>名前を押すと切り替わります。「終わった」を押すと、この人が作業した記録になります</small></h2>
            <div class="tb-who">${people}</div>
          </section>
          ${findArea()}
          <h2 class="tb-h">今日の作業 <small><span data-key="tb-left" data-tz-pop>${list.length}件</span>・置き場所の順（歩いて回る順）</small></h2>
          <div class="tb-shows" role="group" aria-label="出す作業">${shows().map(([k, l]) => `<button type="button" class="tb-show ${T.show === k ? 'on' : ''}" data-act="show" data-k="${esc(k)}" aria-pressed="${T.show === k}">${esc(l)} <b>${todayOf(k).length}</b></button>`).join('')}</div>
          ${progress(list.length)}
          ${list.length ? list.map(card).join('') : UI.empty(doneOf(T.show).length ? '今日の作業はすべて終わりました。おつかれさまでした。' : '今日の作業はありません。')}
          <h2 class="tb-h">今日終わった作業</h2>
          <div class="tb-donebox">${doneList(T.show)}</div>
        </div>`;
    },
    mount(root) {
      const page = root.querySelector('.page');
      page.addEventListener('input', (ev) => {
        if (ev.target.id !== 'tb-q') return;
        T = { ...T, q: ev.target.value };
        clearTimeout(timer);
        timer = setTimeout(() => App.render(), 200);
      });
      page.addEventListener('change', (ev) => {
        const input = ev.target.closest('[data-photo]');
        if (!input || !input.files || !input.files.length) return;
        const id = input.dataset.photo;
        const urls = [...input.files].map((file) => URL.createObjectURL(file));
        T = { ...T, photos: { ...T.photos, [id]: [...(T.photos[id] || []), ...urls] } };
        App.render();
        UI.toast(`写真を ${urls.length}枚 撮りました`);
      });
    },
    actions: {
      show(el) { T = { ...T, show: el.dataset.k }; App.render(); },
      who(el) {
        if (el.dataset.id !== YD.me().id) YD.setMe(el.dataset.id);
        else App.render();
      },
      done(el) {
        const w = YD.work(el.dataset.id);
        if (!w || w.status !== 'todo') return;
        const v = YD.vehicle(w.vehicleId) || {};
        const from = rectOf(el);
        stampCard(w.id, '済');
        YD.completeWork(w.id, { staffId: worker().id });
        UI.toast(`${last5(v.chassis)} の「${w.name}」を完了にしました`);
        celebrateIfDone(from);
      },
      pass(el) {
        const w = YD.work(el.dataset.id);
        if (w && w.status === 'todo') record(w, 'pass', '', rectOf(el));
      },
      fail(el) {
        const w = YD.work(el.dataset.id);
        if (w && w.status === 'todo') failDialog(w);
      },
      undo(el) {
        const w = YD.work(el.dataset.id);
        if (!w) return;
        YD.reopenWork(w.id);
        UI.toast(w.dueDate > TODAY ? `「${w.name}」を、${fmtDate(w.dueDate)} の予定に戻しました` : `「${w.name}」を今日の作業に戻しました`);
      },
    },
  });
})();
