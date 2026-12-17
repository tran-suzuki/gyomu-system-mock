// 車両の詳細の「情報を直す」ダイアログ（page-vehicle.js から YVE.open(v) で開く）。
//   ・得意先を選ぶと、請求のしかたと管理番号の要否が札で出る
//   ・管理番号は、得意先の頭の文字（例: AO-）をボタンで入れられ、形が合うと「請求書に載せられます」と出る
//   ・搬出予定日は「今日・明日・1週間後・予定を消す」のボタンで入る
//   ・出張作業は入/切のつまみ。入れると出張先の欄が出て、置き場所と搬出予定日の欄は下がる
//   ・下に「保存すると変わる所」をその場で並べ、保存のボタンに数を出す。何も変えていなければ保存しない
// 動きは操作の結果だけ（選んだ・入れた・変わった）。動かすのは transform と opacity と色。動きを減らす設定では最後の状態をすぐ出す。
window.YVE = (() => {
  const { esc, fmtDate, addDays, TODAY } = YU;
  const isOnsite = (v) => v.kind === 'onsite' || v.status === 'onsite';
  const pop = (el) => { if (el && window.TZ) TZ.pop(el); };

  function custBadges(c) {
    if (!c) return '';
    const bill = c.billing === 'each' ? UI.badge('都度払い', 'orange') : UI.badge('月末締め', 'blue');
    const mg = c.mgmtNo ? UI.badge('管理番号が必要', 'red') : UI.badge('管理番号なしで請求できる', 'gray');
    return `${bill}${mg}`;
  }

  // 管理番号の形：得意先の頭の文字 + 数字3桁以上
  function mgmtState(c, value) {
    const val = String(value || '').trim();
    if (!c || !c.mgmtNo) return val ? { tone: 'ok', text: '請求書に載せられます' } : { tone: 'muted', text: 'この得意先は管理番号が無くても請求できます。' };
    const prefix = c.mgmtPrefix || '';
    if (!val) return { tone: 'warn', text: `請求書に必要です（例: ${prefix}0000）。` };
    const rest = prefix && val.startsWith(prefix) ? val.slice(prefix.length) : null;
    if (rest !== null && /^\d{3,}$/.test(rest)) return { tone: 'ok', text: '請求書に載せられます' };
    return { tone: 'muted', text: `「${prefix}」と数字で入れることが多い番号です（例: ${prefix}0000）。` };
  }

  function dateChips(value) {
    const days = [['今日', TODAY], ['明日', addDays(TODAY, 1)], ['1週間後', addDays(TODAY, 7)]];
    return `<div class="pd-chips ve-date-chips" data-ve-dates>
      ${days.map(([label, d]) => `<button type="button" class="pd-chip" data-ve-date="${d}" aria-pressed="${value === d}">${label} <small>${fmtDate(d)}</small></button>`).join('')}
      <button type="button" class="pd-chip" data-ve-date="" aria-pressed="false">予定を消す</button>
    </div>`;
  }

  function body(v) {
    const onsite = isOnsite(v);
    const cust = YD.customer(v.customerId);
    const custs = YD.state.customers.map((c) => [c.id, c.name]);
    const ms = mgmtState(cust, v.mgmtNo);
    const yard = v.status === 'in';
    return `<div class="form-grid ve-grid">
      <div class="ve-half">${UI.field('得意先', UI.select({ name: 'customerId', value: v.customerId, options: custs }))}
        <div class="ve-cust" data-ve-cust>${custBadges(cust)}</div></div>
      <div class="ve-half">${UI.field('管理番号', `<div class="ve-mgmt">${UI.input({ name: 'mgmtNo', value: v.mgmtNo })}<button type="button" class="pd-chip ve-prefix" data-ve-prefix hidden></button></div>`)}
        <p class="ve-mgmt-state is-${ms.tone}" data-ve-mgmt>${ms.tone === 'ok' ? UI.icon('check', 14) : ''}<span>${esc(ms.text)}</span></p></div>
      <div class="wide">${YV.modelField(v.modelId)}</div>
      ${yard ? `<div class="ve-yardonly" data-ve-yard>${UI.field('置き場所', `<select class="sel" name="location">${YV.locOptions(v.location, { cls: YD.cls(v), blank: '未定' })}</select>`)}</div>
        <div class="ve-yardonly ve-outdate" data-ve-yard>${UI.field('搬出予定日', `<div class="ve-daterow">${UI.input({ name: 'outPlannedDate', type: 'date', value: v.outPlannedDate || '' })}${dateChips(v.outPlannedDate || '')}</div>`)}</div>` : ''}
      ${v.status === 'out' ? `<div class="ve-half">${UI.field('船積日', UI.input({ name: 'shipDate', type: 'date', value: v.shipDate || '' }), '船積日で締める得意先は、この日付の月の請求書に載ります。')}</div>` : ''}
      ${v.status !== 'out' ? `<div class="wide">${YPD.switchbox('onsite', onsite, '出張作業（車は預からず、出張先で作業する）')}</div>
        <div class="wide ve-rise" data-onsite ${onsite ? '' : 'hidden'}>${UI.field('出張先', UI.input({ name: 'onsitePlace', value: v.onsitePlace, placeholder: '例: 得意先の敷地内' }))}</div>` : ''}
      <div class="wide">${UI.field('メモ', `<textarea class="inp" name="memo" rows="3">${esc(v.memo)}</textarea>`)}</div>
    </div>
    <div class="ve-changes" data-ve-changes></div>
    <div data-err></div>`;
  }

  // 今の入力から、保存すると変わる所を並べる（前 → 後）
  function changes(v, el) {
    const f = UI.form(el);
    const onsiteBefore = isOnsite(v);
    const onsiteAfter = v.status !== 'out' ? !!f.onsite : onsiteBefore;
    const custName = (id) => (YD.customer(id) || {}).name || '—';
    const sel = el.querySelector('select[name="modelId"]');
    const modelText = (s) => (s && s.selectedOptions[0] ? s.selectedOptions[0].textContent.trim() : '');
    const out = [];
    const add = (key, label, before, after) => { if (before !== after) out.push({ key, label, before, after }); };
    add('cust', '得意先', custName(v.customerId), custName(f.customerId));
    add('mgmt', '管理番号', v.mgmtNo || 'なし', String(f.mgmtNo || '').trim() || 'なし');
    if (sel) {
      const opt = [...sel.options].find((o) => o.value === v.modelId);
      const before = opt ? opt.textContent.trim() : '—';
      const now = sel.value === '__new' ? `追加する車種（${String(f.nmName || '').trim() || '名前はまだ'}）` : modelText(sel);
      add('model', '車種', before, now);
    }
    if (v.status === 'in' && !onsiteAfter) {
      add('loc', '置き場所', v.location || '未定', f.location || '未定');
      add('out', '搬出予定日', v.outPlannedDate ? fmtDate(v.outPlannedDate) : 'なし', f.outPlannedDate ? fmtDate(f.outPlannedDate) : 'なし');
    }
    if (v.status === 'out') add('ship', '船積日', v.shipDate ? fmtDate(v.shipDate) : 'なし', f.shipDate ? fmtDate(f.shipDate) : 'なし');
    const place = (on, p) => (on ? `出張（${String(p || '').trim() || '出張先はまだ'}）` : '預かる');
    add('onsite', '預かり方', place(onsiteBefore, v.onsitePlace), place(onsiteAfter, f.onsitePlace));
    if (onsiteAfter && !onsiteBefore && v.status === 'in') out.push({ key: 'yardoff', label: '置き場所・搬出予定日', before: v.location || '未定', after: '外れます（出張のため）' });
    const memoBefore = String(v.memo || '').trim();
    const memoAfter = String(f.memo || '').trim();
    if (memoBefore !== memoAfter) out.push({ key: 'memo', label: 'メモ', before: memoBefore ? '前のメモ' : 'なし', after: memoAfter ? '書き換えたメモ' : 'なし（消す）' });
    return out;
  }

  function wire(v, el) {
    const cs = el.querySelector('select[name="customerId"]');
    const mg = el.querySelector('input[name="mgmtNo"]');
    const prefixBtn = el.querySelector('[data-ve-prefix]');
    const mgBox = el.querySelector('[data-ve-mgmt]');
    const custBox = el.querySelector('[data-ve-cust]');
    const chgBox = el.querySelector('[data-ve-changes]');
    const saveBtn = el.querySelector('.modal-foot .btn-primary');
    const os = el.querySelector('input[name="onsite"]');
    const outDate = el.querySelector('input[name="outPlannedDate"]');
    let lastTone = mgmtState(YD.customer(v.customerId), v.mgmtNo).tone;
    let shown = new Set();

    const paintPrefix = () => {
      const c = YD.customer(cs.value);
      const prefix = c && c.mgmtNo ? c.mgmtPrefix || '' : '';
      const show = !!prefix && !String(mg.value).trim().startsWith(prefix);
      prefixBtn.hidden = !show;
      if (show) prefixBtn.textContent = `「${prefix}」を入れる`;
    };
    const paintMgmt = () => {
      const s = mgmtState(YD.customer(cs.value), mg.value);
      mgBox.classList.remove('is-ok', 'is-warn', 'is-muted');   // tz-pop の印は消さない
      mgBox.classList.add(`is-${s.tone}`);
      mgBox.innerHTML = `${s.tone === 'ok' ? UI.icon('check', 14) : ''}<span>${esc(s.text)}</span>`;
      if (s.tone !== lastTone && s.tone === 'ok') pop(mgBox);   // 形が合った瞬間だけ弾ませる
      lastTone = s.tone;
    };
    const paintDates = () => {
      if (!outDate) return;
      el.querySelectorAll('[data-ve-date]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.veDate !== '' && b.dataset.veDate === outDate.value)));
    };
    const paintChanges = () => {
      const list = changes(v, el);
      const keys = new Set(list.map((c) => c.key));
      chgBox.innerHTML = list.length
        ? `<div class="ve-chg-head">${UI.icon('check', 15)}<span>保存すると、次の <b>${list.length}</b> か所が変わります</span></div>
           ${list.map((c) => `<div class="ve-chg" data-chg="${c.key}"><span class="ve-chg-k">${esc(c.label)}</span><span class="ve-chg-before">${esc(c.before)}</span><span class="ve-chg-arrow" aria-hidden="true">→</span><b class="ve-chg-after">${esc(c.after)}</b></div>`).join('')}`
        : '';
      // 新しく並んだ行だけ弾ませる（打つたびに全部は動かさない）
      list.forEach((c) => { if (!shown.has(c.key)) pop(chgBox.querySelector(`[data-chg="${c.key}"]`)); });
      shown = keys;
      if (saveBtn) {
        const label = list.length ? `保存する（${list.length}か所）` : '保存する';
        if (saveBtn.textContent !== label) { saveBtn.textContent = label; if (list.length) pop(saveBtn); } // 変える所の数が変わったら、ボタンが小さく弾む
      }
    };
    const paintAll = () => { paintPrefix(); paintMgmt(); paintDates(); paintChanges(); };

    YV.bindModelField(el, paintChanges);
    cs.addEventListener('change', () => {
      custBox.innerHTML = custBadges(YD.customer(cs.value));
      pop(custBox);
      paintAll();
    });
    prefixBtn.addEventListener('click', () => {
      const c = YD.customer(cs.value);
      const prefix = (c && c.mgmtPrefix) || '';
      mg.value = prefix + String(mg.value).trim().replace(/^[A-Za-z]+-?/, '');
      mg.focus();
      mg.setSelectionRange(mg.value.length, mg.value.length);
      paintAll();
    });
    el.querySelectorAll('[data-ve-date]').forEach((b) => b.addEventListener('click', () => {
      outDate.value = b.dataset.veDate;
      pop(b);
      paintAll();
    }));
    if (os) {
      os.addEventListener('change', () => {
        const box = el.querySelector('[data-onsite]');
        box.hidden = !os.checked;
        el.querySelectorAll('[data-ve-yard]').forEach((y) => y.classList.toggle('is-off', os.checked));
        if (os.checked && window.TZ) TZ.enter(el, '[data-onsite]', { max: 1 });
        paintChanges();
      });
      el.querySelectorAll('[data-ve-yard]').forEach((y) => y.classList.toggle('is-off', os.checked));
    }
    // 入力を直し始めたら、前に出した誤りの文は消す
    const errBox = el.querySelector('[data-err]');
    const onEdit = () => { errBox.innerHTML = ''; paintAll(); };
    el.addEventListener('input', onEdit);
    el.addEventListener('change', onEdit);
    paintAll();
  }

  function open(v) {
    const onsite = isOnsite(v);
    UI.modal({
      title: `情報を直す（${v.chassis}）`,
      wide: true,
      body: body(v),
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
            if (v.status === 'out' && f.shipDate && v.outDate && f.shipDate < v.outDate) errs.push(`船積日は、搬出日（${fmtDate(v.outDate)}）かそれより後の日付を入れてください。`);
            if (errs.length) {
              el.querySelector('[data-err]').innerHTML = `<div class="note note-red vh-gap">${errs.map(esc).join('<br>')}</div>`;
              if (window.TZ) TZ.shake(el.querySelector('[data-err] .note'));
              return false;
            }
            if (!changes(v, el).length) { UI.toast('変えた所はありません'); return true; }
            const patch = { customerId: f.customerId, modelId: YV.commitModel(m), mgmtNo: String(f.mgmtNo).trim(), memo: String(f.memo || '').trim() };
            if (v.status === 'in') { patch.location = f.location || ''; patch.outPlannedDate = f.outPlannedDate || null; }
            if (v.status === 'out') patch.shipDate = f.shipDate || null;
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
      mount(el) { wire(v, el); },
    });
  }

  return { open, changes, mgmtState };
})();
