// 車両まわりの画面で使うダイアログ（置き場所・搬入・搬出予定日・車種の欄・作業を入れる）と、
// 車両の詳細の「作業」タブ。どれも YV に足す。
//
//   YV.locOptions(value, { cls, blank })     置き場所の <select> の中身。空きのある区画を先に（トラックは奥の E・F を先に）
//   YV.suggestLocation(cls)                  空きのある最初の区画
//   YV.pickLocation({ title, vehicles, current, blank, okLabel, intro }) → Promise<null | { same } | { plan: Map }>
//   YV.moveVehicles(list) / arriveVehicles(list) / setOutPlanned(list)  → Promise<boolean>（変えたら true）
//   YV.nextWorkday(ymd)                      次の営業日
//   YV.modelField(modelId, opts) / bindModelField(root, onChange) / readModel(form) / commitModel(r)
//                                            車種の欄。一覧にない車種は、その場で追加できる
//   YV.workTab(v)                            「作業」タブの HTML
//   YV.workDo(kind, workId)                  行ごとの操作。kind: 'done' | 'reopen' | 'remove'
//   YV.addWorkDialog(v)                      作業を入れるダイアログ
window.YV = Object.assign(window.YV || {}, (() => {
  const { esc, yen, fmtDate, TODAY } = YU;
  // 手ざわり（tezawari）：結果を見せる小さな動き。動きを減らす設定のときは TZ 側で何もしない
  const pop = (el) => { if (el && window.TZ) TZ.pop(el); };
  const shake = (el) => { if (el && window.TZ) TZ.shake(el); };

  // ---- 置き場所 ----
  const rowNo = (code) => Number(String(code).split('-')[1] || 0);
  function slotsFor(cls) {
    const order = cls === 'truck' ? ['E', 'F', 'A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E', 'F'];
    const rank = (a) => { const i = order.indexOf(a); return i < 0 ? 99 : i; };
    const all = YD.locationsAll();
    return {
      slots: all.filter((l) => l.area).sort((a, b) => rank(a.area) - rank(b.area) || a.area.localeCompare(b.area) || rowNo(a.code) - rowNo(b.code)),
      spots: all.filter((l) => !l.area),
    };
  }
  function locLabel(l) {
    const left = l.capacity - l.count;
    const tail = left > 0 ? `空き${left}台` : left === 0 ? '満車' : `${-left}台多い`;
    return `${l.code}（${l.count}/${l.capacity}台・${tail}）`;
  }
  function locOptions(value, { cls = 'car', blank = '' } = {}) {
    const { slots, spots } = slotsFor(cls);
    const opt = (l) => `<option value="${esc(l.code)}" ${l.code === value ? 'selected' : ''}>${esc(locLabel(l))}</option>`;
    const free = slots.filter((l) => l.count < l.capacity);
    const full = slots.filter((l) => l.count >= l.capacity);
    const known = !value || [...slots, ...spots].some((l) => l.code === value);
    return `${blank ? `<option value="" ${!value ? 'selected' : ''}>${esc(blank)}</option>` : ''}
      ${known ? '' : `<option value="${esc(value)}" selected>${esc(value)}</option>`}
      ${free.length ? `<optgroup label="空きのある区画">${free.map(opt).join('')}</optgroup>` : ''}
      <optgroup label="作業する場所">${spots.map(opt).join('')}</optgroup>
      ${full.length ? `<optgroup label="空きのない区画">${full.map(opt).join('')}</optgroup>` : ''}`;
  }
  function suggestLocation(cls) {
    const f = slotsFor(cls).slots.find((l) => l.count < l.capacity);
    return f ? f.code : '';
  }
  function autoPlan(list) {
    const left = new Map(YD.locationsAll().map((l) => [l.code, l.capacity - l.count]));
    const plan = new Map();
    list.forEach((v) => {
      const slot = slotsFor(YD.cls(v)).slots.find((l) => left.get(l.code) > 0);
      plan.set(v.id, slot ? slot.code : '');
      if (slot) left.set(slot.code, left.get(slot.code) - 1);
    });
    return plan;
  }
  const chipsOf = (list, max = 8) => `<div class="vh-chiprow">${list.slice(0, max).map((v) => `<span class="chip">${UI.chassis(v.chassis)}</span>`).join('')}${list.length > max ? `<span class="small muted">ほか ${list.length - max}台</span>` : ''}</div>`;

  // 置ける台数を超えても入れられる（区画の空きは現場が見て決める）。超えるときは知らせるだけ。
  function pickLocation({ title, vehicles, current = '', blank = '', okLabel = '決める', intro = '' }) {
    return new Promise((resolve) => {
      let result = null;
      const n = vehicles.length;
      const cls = n && vehicles.every((v) => YD.cls(v) === 'truck') ? 'truck' : 'car';
      const plan = n > 1 ? autoPlan(vehicles) : null;
      const planRows = plan ? vehicles.map((v) => `<li class="row-between"><span>${UI.chassis(v.chassis)} <span class="small muted">${esc(YD.modelName(v))}</span></span><span class="strong">${esc(plan.get(v.id) || '空きなし（未定）')}</span></li>`).join('') : '';
      UI.modal({
        title,
        body: `${intro}${chipsOf(vehicles)}
          ${n > 1 ? `<div class="vh-radio" role="radiogroup" aria-label="入れ方">
            <label class="check"><input type="radio" name="mode" value="same" checked> すべて同じ区画に入れる</label>
            <label class="check"><input type="radio" name="mode" value="auto"> 空いている区画に順に入れる</label></div>` : ''}
          <div data-same>
            ${UI.field('置き場所（ロケーション番号）', `<select class="sel" name="loc">${locOptions(current || suggestLocation(cls), { cls, blank })}</select>`, cls === 'truck' ? 'トラックは奥（E・F エリア）の空きを先に出しています。' : '空きのある区画を先に出しています。')}
            <p class="small vh-capmsg" data-cap></p>
          </div>
          ${plan ? `<div data-auto hidden><p class="small muted">空きのある区画に、上から順に入れます。</p><ul class="list-plain vh-plan">${planRows}</ul></div>` : ''}`,
        actions: [
          { label: 'やめる' },
          { label: okLabel, kind: 'primary', onClick: (close, el) => { const f = UI.form(el); result = f.mode === 'auto' ? { plan } : { same: f.loc || '' }; } },
        ],
        mount(el) {
          const sel = el.querySelector('select[name="loc"]');
          const cap = el.querySelector('[data-cap]');
          let wasOver = false;
          const showCap = () => {
            const l = YD.locationsAll().find((x) => x.code === sel.value);
            if (!l) { cap.className = 'small vh-capmsg muted'; cap.textContent = sel.value ? '' : '置き場所は「未定」になります。決まったら入れてください。'; return; }
            const coming = vehicles.filter((v) => v.location !== l.code).length;
            const over = l.count + coming - l.capacity;
            cap.className = `small vh-capmsg ${over > 0 ? 'red' : 'muted'}`;
            if (over > 0 && !wasOver) shake(cap); // 置ける台数を超えると分かった瞬間だけ（選び直すたびには揺らさない）
            wasOver = over > 0;
            cap.textContent = over > 0
              ? `${l.code} は空きが ${Math.max(0, l.capacity - l.count)}台です。${coming}台入れると置ける台数を ${over}台超えます（このまま入れることもできます）。`
              : `${l.code} に入れると ${l.count + coming}/${l.capacity}台になります。`;
          };
          sel.addEventListener('change', showCap);
          showCap();
          el.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener('change', () => {
            const auto = el.querySelector('input[name="mode"]:checked').value === 'auto';
            el.querySelector('[data-same]').hidden = auto;
            el.querySelector('[data-auto]').hidden = !auto;
            if (window.TZ) TZ.enter(el, auto ? '[data-auto]' : '[data-same]', { max: 1 });
          }));
        },
        onClose: () => resolve(result),
      });
    });
  }

  async function moveVehicles(list) {
    const yard = list.filter((v) => v.status === 'in');
    if (!yard.length) { UI.toast('置き場所を変えられるのは、置いている車だけです', 'warn'); return false; }
    const skipped = list.length - yard.length;
    const r = await pickLocation({
      title: `置き場所を変える（${yard.length}台）`, vehicles: yard, current: yard.length === 1 ? yard[0].location : '',
      blank: '未定にする', okLabel: '置き場所を変える',
      intro: skipped ? `<p class="note small vh-gap">入荷予定・出張・搬出済の ${skipped}台は、置き場所が無いので外しました。</p>` : '',
    });
    if (!r) return false;
    const moving = yard.filter((v) => locOf(r, v) !== v.location);
    applyByLocation(moving, r, (loc) => ({ location: loc }), (list, loc) => (list.length === 1
      ? `${list[0].chassis} の置き場所を ${loc || '未定'} に変えました`
      : `${list.length}台の置き場所を ${loc || '未定'} に変えました`));
    UI.toast(moving.length ? `${moving.length}台の置き場所を変えました` : '置き場所は変わっていません');
    return moving.length > 0;
  }

  // 選んだ置き場所ごとにまとめて変える（保存と描き直しは1回、記録は置き場所ごとに1行）
  const locOf = (r, v) => (r.plan ? (r.plan.get(v.id) || '') : r.same);
  function applyByLocation(list, r, patchOf, logOf) {
    const groups = new Map();
    list.forEach((v) => {
      const loc = locOf(r, v);
      if (!groups.has(loc)) groups.set(loc, []);
      groups.get(loc).push(v);
    });
    YD.batch(() => groups.forEach((vs, loc) => YD.updateVehicles(vs.map((v) => v.id), patchOf(loc), logOf(vs, loc))));
  }

  async function arriveVehicles(list) {
    const planned = list.filter((v) => v.status === 'planned');
    if (!planned.length) { UI.toast('搬入できるのは入荷予定の車だけです', 'warn'); return false; }
    const r = await pickLocation({
      title: planned.length === 1 ? `搬入する（${planned[0].chassis}）` : `${planned.length}台を搬入する`,
      vehicles: planned, blank: 'あとで決める', okLabel: '搬入する',
      intro: `<p class="small muted vh-gap">搬入日は今日（${fmtDate(TODAY)}）になります。置き場所を選んでください。</p>`,
    });
    if (!r) return false;
    applyByLocation(planned, r, (loc) => ({ status: 'in', inDate: TODAY, location: loc }), (list, loc) => (list.length === 1
      ? `${list[0].chassis} が搬入されました（${loc || '置き場所未定'}）`
      : `${list.length}台が搬入されました（${loc || '置き場所未定'}）`));
    UI.toast(planned.length === 1 ? `${planned[0].chassis} を搬入しました` : `${planned.length}台を搬入しました`);
    return true;
  }

  function nextWorkday(d) {
    let x = YU.addDays(d, 1);
    while (!YU.isWorkday(x)) x = YU.addDays(x, 1);
    return x;
  }

  function setOutPlanned(list) {
    const yard = list.filter((v) => v.status === 'in');
    if (!yard.length) { UI.toast('搬出予定日を入れられるのは、置いている車だけです', 'warn'); return Promise.resolve(false); }
    const skipped = list.length - yard.length;
    const d1 = nextWorkday(TODAY);
    const d2 = nextWorkday(d1);
    const hasPlan = yard.some((v) => v.outPlannedDate);
    return new Promise((resolve) => {
      let done = false;
      const apply = (date) => {
        const ids = yard.filter((v) => (v.outPlannedDate || null) !== date).map((v) => v.id);
        if (ids.length) {
          const who = ids.length === 1 ? `${YD.vehicle(ids[0]).chassis} ` : `${ids.length}台`;
          YD.updateVehicles(ids, { outPlannedDate: date }, date ? `${who}の搬出予定日を ${fmtDate(date)} にしました` : `${who}の搬出予定日を消しました`);
        }
        done = true;
      };
      UI.modal({
        title: `搬出予定日を入れる（${yard.length}台）`,
        body: `${chipsOf(yard)}
          ${skipped ? `<p class="note small vh-gap">入荷予定・出張・搬出済の ${skipped}台は外しました。</p>` : ''}
          ${UI.field('搬出予定日', UI.input({ name: 'date', type: 'date', value: d1, attrs: { min: TODAY } }), `次の営業日（${fmtDate(d1)}）を入れています。`)}
          <div class="row vh-quick">
            <button type="button" class="btn btn-sm" data-d="${TODAY}">今日 ${fmtDate(TODAY)}</button>
            <button type="button" class="btn btn-sm" data-d="${d1}">${fmtDate(d1)}</button>
            <button type="button" class="btn btn-sm" data-d="${d2}">${fmtDate(d2)}</button>
          </div>
          <div data-err></div>`,
        actions: [
          ...(hasPlan ? [{ label: '予定を消す', kind: 'quiet', onClick: () => { apply(null); UI.toast('搬出予定日を消しました'); } }] : []),
          { label: 'やめる' },
          {
            label: '入れる', kind: 'primary', onClick: (close, el) => {
              const d = el.querySelector('input[name="date"]').value;
              const err = el.querySelector('[data-err]');
              if (!d) { err.innerHTML = '<p class="note note-red">日付を入れてください。</p>'; shake(err.firstElementChild); return false; }
              if (d < TODAY) { err.innerHTML = '<p class="note note-red">今日より前の日付は入れられません。もう出した車は「搬出」の画面で搬出にしてください。</p>'; shake(err.firstElementChild); return false; }
              apply(d);
              UI.toast(`${yard.length}台の搬出予定日を ${fmtDate(d)} にしました`);
              return true;
            },
          },
        ],
        mount(el) {
          el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { el.querySelector('input[name="date"]').value = b.dataset.d; pop(b); }));
        },
        onClose: () => resolve(done),
      });
    });
  }

  // ---- 車種の欄 ----
  function modelOptions(value) {
    const groups = new Map();
    YD.state.models.forEach((m) => {
      const k = m.maker || 'メーカーの入っていない車種';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    });
    return [...groups.entries()].map(([maker, list]) => `<optgroup label="${esc(maker)}">${list.map((m) => `<option value="${esc(m.id)}" ${m.id === value ? 'selected' : ''}>${esc(m.name)}（${esc(m.prefix || '型式なし')}・${YD.clsLabel(m.cls)}）</option>`).join('')}</optgroup>`).join('');
  }
  function modelField(value, { hint = '', nm = {} } = {}) {
    const isNew = value === '__new';
    return `<div class="vh-model-field">
      ${UI.field('車種', `<select class="sel" name="modelId" id="vh-model">${value ? '' : '<option value="">選んでください</option>'}${modelOptions(value)}<option value="__new" ${isNew ? 'selected' : ''}>＋ 一覧にない車種を追加する</option></select>`, hint || 'メーカーは車種から決まります。')}
      <div class="vh-newmodel" data-newmodel ${isNew ? '' : 'hidden'}>
        <div class="form-grid">
          ${UI.field('車種の名前', UI.input({ name: 'nmName', value: nm.name || '', placeholder: '例: ハスラー', attrs: { id: 'vh-nm-name' } }))}
          ${UI.field('メーカー', UI.input({ name: 'nmMaker', value: nm.maker || '', placeholder: '例: スズキ', attrs: { id: 'vh-nm-maker' } }))}
          ${UI.field('区分（料金表）', UI.select({ name: 'nmCls', value: nm.cls || 'car', options: [['car', '乗用車'], ['truck', 'トラック']], attrs: { id: 'vh-nm-cls' } }))}
          ${UI.field('型式（車体番号の頭）', UI.input({ name: 'nmPrefix', value: nm.prefix || '', placeholder: '例: MR52S', attrs: { id: 'vh-nm-prefix' } }))}
        </div>
        <p class="small muted">追加した車種は、次から一覧に出ます。車体番号の頭が型式と同じなら、車種が自動で選ばれます。</p>
      </div>
    </div>`;
  }
  function bindModelField(root, onChange) {
    const sel = root.querySelector('select[name="modelId"]');
    const box = root.querySelector('[data-newmodel]');
    if (!sel || !box) return;
    sel.addEventListener('change', () => { box.hidden = sel.value !== '__new'; if (onChange) onChange(sel.value); });
  }
  function readModel(f) {
    if (f.modelId === '__new') {
      const name = String(f.nmName || '').trim();
      const prefix = YV.cleanChassis(f.nmPrefix || '').replace(/-.*$/, '');
      if (!name) return { error: '追加する車種の名前を入れてください。' };
      const dup = prefix && YD.state.models.find((m) => m.prefix && YS.norm(m.prefix) === YS.norm(prefix));
      if (dup) return { error: `型式「${prefix}」は「${dup.name}」として登録済みです。一覧から選んでください。` };
      return { newModel: { name, maker: String(f.nmMaker || '').trim(), cls: f.nmCls === 'truck' ? 'truck' : 'car', prefix } };
    }
    if (!f.modelId) return { error: '車種を選んでください。' };
    return { modelId: f.modelId };
  }
  function commitModel(r) {
    if (!r.newModel) return r.modelId;
    const m = YD.saveModel(r.newModel);
    return m.id;
  }

  // ---- 作業タブ ----
  const unitOf = (w) => (YD.item(w.itemCode) || {}).unit || '';
  function workTab(v) {
    const sorted = YD.worksOf(v.id).sort((a, b) => String(a.instructedDate || '').localeCompare(String(b.instructedDate || '')) || a.id.localeCompare(b.id));
    // 部品代は、いっしょに入れた工賃のすぐ下に並べる
    const list = sorted.filter((w) => !YD.attached(w)).flatMap((w) => [w, ...sorted.filter((p) => p.partOf === w.id && YD.attached(p))]);
    const lead = (arr) => arr.filter((w) => !YD.attached(w)).length;
    const sum = (arr) => arr.reduce((t, w) => t + w.amount, 0);
    const todo = list.filter((w) => w.status === 'todo');
    const open = list.filter((w) => w.status === 'done' && !w.invoiceId);
    const billed = list.filter((w) => w.invoiceId);
    const rows = list.map((w) => {
      const inv = w.invoiceId ? YD.invoice(w.invoiceId) : null;
      let ops = '<span class="small muted">請求済みのため変えられません</span>';
      const part = YD.attached(w);
      if (!w.invoiceId && part) {
        ops = `${w.amount ? '' : '<span class="small red">金額がまだです</span> '}${UI.btn('取り消し', { act: 'w-remove', kind: 'quiet', attrs: { 'data-id': w.id } })}`;
      } else if (!w.invoiceId && w.status === 'todo') {
        ops = `${UI.btn('完了', { act: 'w-done', kind: 'primary', attrs: { 'data-id': w.id } })} ${UI.btn('取り消し', { act: 'w-remove', kind: 'quiet', attrs: { 'data-id': w.id } })}`;
      } else if (!w.invoiceId) {
        ops = `${UI.btn('未完了に戻す', { act: 'w-reopen', attrs: { 'data-id': w.id } })} ${UI.btn('取り消し', { act: 'w-remove', kind: 'quiet', attrs: { 'data-id': w.id } })}`;
      }
      return `<tr data-key="work-${esc(w.id)}" class="${part ? 'vh-part' : ''}">
        <td class="vh-wname"><div class="strong">${part ? '<span class="small muted">＋ 部品代</span> ' : ''}${esc(w.name)}</div>${w.note ? `<div class="small muted">${esc(w.note)}</div>` : ''}</td>
        <td class="num">${YU.num(w.qty)}${esc(unitOf(w))}</td>
        <td class="num">${yen(w.unitPrice)}</td>
        <td class="num strong">${yen(w.amount)}</td>
        <td><span data-key="wstat-${esc(w.id)}" data-tz-pop>${UI.workStatus(w)}</span></td>
        <td>${UI.avatar(w.assigneeId, true)}</td>
        <td class="nowrap">${w.status === 'done' ? `完了 ${fmtDate(w.doneDate)}` : `予定 ${fmtDate(w.dueDate)}`}</td>
        <td class="nowrap">${inv ? `No.${esc(inv.no)}` : '<span class="muted">—</span>'}</td>
        <td class="nowrap vh-ops">${ops}</td>
      </tr>`;
    }).join('');
    return `
      <div class="row-between vh-tabhead">
        <p class="small muted">金額はすべて税抜です。料金表の作業は、この車の区分（${YD.clsLabel(YD.cls(v))}）の金額が自動で入ります。</p>
        ${UI.btn('作業を入れる', { act: 'w-add', kind: 'primary', icon: 'plus' })}
      </div>
      ${list.length ? `<div class="card flush"><div class="card-body"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>作業</th><th class="num">数量</th><th class="num">単価</th><th class="num">金額</th><th>状態</th><th>担当</th><th>予定日／完了日</th><th>請求</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div></div></div>` : `<div class="card">${UI.empty('まだ作業は入っていません。「作業を入れる」から入れてください。')}</div>`}
      <div class="vh-sums">
        <div class="${sum(todo) ? '' : 'is-zero'}"><span>指示中</span><b data-key="vh-sum-todo" data-tz-pop>${yen(sum(todo))}</b><small>${lead(todo)}件</small></div>
        <div class="${sum(open) ? '' : 'is-zero'}"><span>完了で未請求</span><b data-key="vh-sum-open" data-tz-pop>${yen(sum(open))}</b><small>${lead(open)}件</small></div>
        <div class="${sum(billed) ? '' : 'is-zero'}"><span>請求済</span><b data-key="vh-sum-billed" data-tz-pop>${yen(sum(billed))}</b><small>${lead(billed)}件</small></div>
      </div>`;
  }

  async function workDo(kind, id) {
    const w = YD.work(id);
    if (!w) return;
    if (w.invoiceId) { UI.toast('請求書に載っている作業は変えられません。先に請求書を取り消してください。', 'warn'); return; }
    if (kind === 'done') {
      YD.completeWork(id, { date: TODAY });
      UI.toast(`「${w.name}」を完了にしました`);
      if (window.TZ) TZ.flash(document.querySelector(`[data-key="work-${id}"]`)); // 描き直しのあとの行を、薄い緑に光らせる
    }
    if (kind === 'reopen') { YD.reopenWork(id); UI.toast(`「${w.name}」を未完了に戻しました`); }
    if (kind === 'remove') {
      const ok = await UI.confirm({ title: '作業を取り消す', message: `「${esc(w.name)}」（${yen(w.amount)}）を取り消します。${YD.attachedOf(w).length ? 'いっしょに入れた部品代も取り消します。' : ''}取り消すと一覧から消えます。`, ok: '取り消す', danger: true });
      if (ok) { YD.removeWork(id); UI.toast(`「${w.name}」を取り消しました`); }
    }
  }

  // ---- 作業を入れるダイアログ ----
  const TEAM_OF = { 検査: '検査', 陸送: '陸送', 整備: '整備', 板金: '板金', 撮影: '撮影', その他: '整備' };
  const toNum = (s) => Number(String(s ?? '').normalize('NFKC').replace(/[,円\s]/g, ''));

  function addWorkDialog(v) {
    const cls = YD.cls(v);
    const items = YD.state.items.filter((it) => it.active !== false);
    const cats = [...new Set(items.map((it) => it.cat))];
    const s = { cat: cats[0], code: '', warned: false };
    const staffOpts = YD.state.staff.map((x) => [x.id, x.role === 'field' ? `${x.name}（${x.team}）` : `${x.name}（事務所）`]);
    const body = `
      <div class="vh-wk-car">${UI.chassis(v.chassis)} <span class="muted">${esc(YD.maker(v))} ${esc(YD.modelName(v))}</span> ${UI.badge(`区分: ${YD.clsLabel(cls)}`, cls === 'truck' ? 'orange' : 'blue')}</div>
      <div class="field-label">作業を選ぶ</div>
      <div class="vh-seg" data-cats>${cats.map((c) => `<button type="button" class="vh-seg-btn" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="vh-items" data-items></div>
      <div data-form hidden>
        <div class="form-grid vh-gap">
          ${UI.field('単価（税抜）', '<input class="inp num" name="price" id="vh-wk-price" inputmode="numeric" autocomplete="off">', '<span data-price-hint></span>')}
          ${UI.field('数量', '<div class="vh-unit"><input class="inp num" name="qty" id="vh-wk-qty" type="number" min="1" step="1" value="1"><span data-unit></span></div>')}
          <div class="field"><span class="field-label">金額</span><div class="vh-amount" data-amount>0円</div></div>
          ${UI.field('担当', UI.select({ name: 'assignee', options: staffOpts, blank: '決めない' }))}
        </div>
        ${YWP.html()}
        <div class="vh-radio" role="radiogroup" aria-label="入れ方">
          <label class="check"><input type="radio" name="mode" value="todo" checked> 指示する（これからやる）</label>
          <label class="check"><input type="radio" name="mode" value="done"> 完了として入れる（もう終わった）</label>
        </div>
        <div class="form-grid">
          <div data-due>${UI.field('予定日', UI.input({ name: 'due', type: 'date', value: TODAY }))}</div>
          <div data-donedate hidden>${UI.field('完了日', UI.input({ name: 'doneDate', type: 'date', value: TODAY, attrs: { max: TODAY } }))}</div>
          <div class="wide">${UI.field('メモ', UI.input({ name: 'note', placeholder: '例: 右前のバンパー' }))}</div>
        </div>
      </div>
      <div data-warn></div>`;

    let modalEl = null;
    let closeFn = null;
    const q = (sel) => modalEl.querySelector(sel);
    const mode = () => q('input[name="mode"]:checked').value;
    const dateOf = () => (mode() === 'done' ? q('input[name="doneDate"]').value : q('input[name="due"]').value) || TODAY;
    const priceText = (it) => {
      if (it.mode !== 'table') return '金額を入れる';
      const p = YD.priceFor(it.code, cls, TODAY);
      return `${yen(p || 0)}／${it.unit}`;
    };
    const renderItems = () => {
      q('[data-cats]').querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === s.cat));
      q('[data-items]').innerHTML = items.filter((it) => it.cat === s.cat).map((it) => `
        <button type="button" class="vh-item ${it.code === s.code ? 'on' : ''}" data-code="${esc(it.code)}" aria-pressed="${it.code === s.code}">
          <span>${esc(it.name)}</span><small>${esc(priceText(it))}</small></button>`).join('');
    };
    const clearWarn = () => { s.warned = false; q('[data-warn]').innerHTML = ''; };
    const refresh = () => {
      const it = YD.item(s.code);
      if (!it) return;
      const price = q('input[name="price"]');
      const hint = q('[data-price-hint]');
      if (it.mode === 'table') {
        const p = YD.priceFor(it.code, cls, dateOf()) || 0;
        price.value = YU.num(p);
        price.readOnly = true;
        let h = `料金表（${YD.clsLabel(cls)}）の金額です。ここでは変えられません。`;
        if (it.next && it.next.prices) {
          h += dateOf() >= it.next.from
            ? ` ${fmtDate(it.next.from)} からの新しい料金で入ります。`
            : ` ${fmtDate(it.next.from)} から ${yen(it.next.prices[cls])} に変わります（日付で自動で切り替わります）。`;
        }
        hint.textContent = h;
      } else {
        price.readOnly = false;
        const chk = YD.checkAmount(it.code, cls, 0, 1);
        hint.textContent = chk.median ? `いつもの単価: ${yen(chk.median)}前後（これまで ${chk.count}件）` : '単価を入れてください。';
      }
      const qty = toNum(q('input[name="qty"]').value) || 0;
      const labor = qty * (toNum(price.value) || 0);
      q('[data-amount]').textContent = yen(labor);
      YWP.paint(modalEl, it, { qty, labor });
    };
    const pick = (code) => {
      s.code = code;
      const it = YD.item(code);
      renderItems();
      pop(q('.vh-item.on'));
      const firstPick = q('[data-form]').hidden;
      q('[data-form]').hidden = false;
      if (firstPick && window.TZ) TZ.enter(q('[data-form]'), '.form-grid, .vh-radio', { max: 2 }); // 初めて選んだとき、入力欄が上から浮かぶ
      q('[data-unit]').textContent = it.unit || '';
      const team = YD.state.staff.find((x) => x.team === TEAM_OF[it.cat]);
      q('select[name="assignee"]').value = team ? team.id : '';
      q('input[name="price"]').value = '';
      clearWarn();
      YWP.pick(modalEl, it, toNum(q('input[name="qty"]').value) || 1);
      refresh();
      if (it.mode !== 'table') q('input[name="price"]').focus();
      else if (it.part) q('input[name="partPrice"]').focus(); // 工賃は料金表から入るので、次に入れるのは部品の単価
    };

    const save = () => {
      const it = YD.item(s.code);
      const f = UI.form(modalEl);
      const date = dateOf();
      const qty = toNum(f.qty);
      const unitPrice = it.mode === 'table' ? (YD.priceFor(it.code, cls, date) || 0) : toNum(f.price);
      const part = YWP.read(modalEl);
      YD.batch(() => {
        const w = YD.addWork(v.id, {
          itemCode: it.code, qty, unitPrice, status: f.mode, instructedDate: TODAY,
          doneDate: f.mode === 'done' ? date : null, dueDate: date, assigneeId: f.assignee || null, note: String(f.note || '').trim(),
        });
        YWP.add(v.id, w, part);
      });
      UI.toast(`「${it.name}」${part ? `と部品代（${part.name}）` : ''}を${f.mode === 'done' ? '完了として' : ''}入れました（${yen(qty * unitPrice + (part ? part.qty * part.price : 0))}）`);
    };
    const tryAdd = () => {
      const box = q('[data-warn]');
      const it = YD.item(s.code);
      if (!it) { box.innerHTML = '<p class="note note-red">作業を選んでください。</p>'; shake(box.firstElementChild); return false; }
      const f = UI.form(modalEl);
      const qty = toNum(f.qty);
      const price = it.mode === 'table' ? (YD.priceFor(it.code, cls, dateOf()) || 0) : toNum(f.price);
      const errs = [];
      if (!Number.isInteger(qty) || qty < 1) errs.push('数量は1以上の整数で入れてください。');
      if (it.mode !== 'table' && (String(f.price).trim() === '' || Number.isNaN(price) || price < 0)) errs.push('単価を数字で入れてください（例: 20000）。');
      const part = YWP.read(modalEl);
      errs.push(...YWP.errors(part, { needPrice: true }));
      if (f.mode === 'done' && (!f.doneDate || f.doneDate > TODAY)) errs.push('完了日は今日までの日付を入れてください。');
      if (errs.length) { box.innerHTML = `<div class="note note-red">${errs.map(esc).join('<br>')}</div>`; shake(box.firstElementChild); return false; }
      // 警告を出している間は「このまま入れる」か「直す」を選んでもらう
      if (s.warned) { const w = box.querySelector('.vh-warn'); if (w) { w.scrollIntoView({ block: 'nearest' }); w.querySelector('[data-force]').focus(); } return false; }
      {
        const chk = YD.checkAmount(it.code, cls, price, qty);
        const pw = YWP.warnings(part, cls);
        if (!chk.ok || pw.length) {
          s.warned = true;
          box.innerHTML = `<div class="note note-warn vh-warn" role="alert">
            <div class="row strong">${UI.icon('alert', 16)}<span>金額を確かめてください</span></div>
            <ul>${[...chk.warnings, ...pw].map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
            <div class="small">入れようとしている内容: ${esc(it.name)} ${YU.num(qty)}${esc(it.unit || '')} × ${yen(price)} ＝ <b>${yen(qty * price)}</b>${part ? `／部品代 ${esc(part.name)} ${YU.num(part.qty)} × ${yen(part.price)} ＝ <b>${yen(part.qty * part.price)}</b>` : ''}</div>
            <div class="row vh-gap"><button type="button" class="btn btn-sm" data-fix>直す</button><button type="button" class="btn btn-sm btn-primary" data-force>このまま入れる</button></div>
          </div>`;
          box.querySelector('[data-fix]').addEventListener('click', () => {
            clearWarn();
            const target = chk.ok ? q('input[name="partPrice"]') : it.mode === 'table' ? q('input[name="qty"]') : q('input[name="price"]');
            target.focus();
            target.select();
          });
          box.querySelector('[data-force]').addEventListener('click', () => { save(); closeFn(); });
          box.scrollIntoView({ block: 'nearest' });
          shake(box.firstElementChild);
          return false;
        }
      }
      save();
      return true;
    };

    UI.modal({
      title: '作業を入れる',
      wide: true,
      body,
      actions: [{ label: 'やめる' }, { label: '入れる', kind: 'primary', onClick: () => tryAdd() }],
      mount(el, close) {
        modalEl = el;
        closeFn = close;
        renderItems();
        q('[data-cats]').addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-cat]');
          if (b) { s.cat = b.dataset.cat; renderItems(); }
        });
        q('[data-items]').addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-code]');
          if (b) pick(b.dataset.code);
        });
        q('[data-form]').addEventListener('input', () => { clearWarn(); refresh(); });
        q('[data-form]').addEventListener('change', (ev) => {
          if (ev.target.name === 'mode') {
            const done = mode() === 'done';
            q('[data-due]').hidden = done;
            q('[data-donedate]').hidden = !done;
          }
          clearWarn();
          refresh();
        });
        const first = q('[data-cat]');
        if (first) first.focus();
      },
    });
  }

  return {
    locOptions, suggestLocation, pickLocation, moveVehicles, arriveVehicles, setOutPlanned, nextWorkday,
    modelField, bindModelField, readModel, commitModel, workTab, workDo, addWorkDialog,
  };
})());
