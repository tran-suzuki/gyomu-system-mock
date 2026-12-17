// 料金表・マスタの後半のタブ: 置き場所の区画・担当者・自社情報。タブの登録のしかたは page-masters.js の先頭。

// ---- 置き場所の区画 ----
(() => {
  const { esc, num } = YU;
  // 保存する前の区画（何も直していなければ null）
  let D = null;
  const cur = () => D || { areas: YD.state.areas, spots: YD.state.spots };
  const edit = (patch) => { const c = cur(); D = { areas: c.areas, spots: c.spots, ...patch }; };
  function counts() {
    const m = new Map();
    YD.state.vehicles.forEach((v) => { if (v.status === 'in' && v.location) m.set(v.location, (m.get(v.location) || 0) + 1); });
    return m;
  }
  const inArea = (code, cnt) => [...cnt.entries()].filter(([loc]) => loc.startsWith(`${code}-`));
  const usedRows = (code, cnt) => Math.max(0, ...inArea(code, cnt).map(([loc]) => Number(loc.slice(code.length + 1)) || 0));
  // 行の data-key：保存前に足した行は足した順の番号（記号を打ち直しても同じ行）、前からある行は記号。保存すると記号になって光る
  let seq = 0;
  const nextK = () => { seq += 1; return seq; };
  const rowKey = (kind, x) => `ms-${kind}-${x.isNew ? `n${x.k}` : x.code}`;
  const inp = (id, data, value, { type = 'text', readonly = false, w = '' } = {}) => `<input id="${id}" class="inp ${w}" type="${type}" ${data} value="${esc(value)}" ${type === 'number' ? 'min="1" step="1" inputmode="numeric"' : ''} ${readonly ? 'readonly' : ''}>`;

  function areaRows(list, cnt) {
    return list.map((a, i) => {
      const here = inArea(a.code, cnt).reduce((s, [, n]) => s + n, 0);
      const full = inArea(a.code, cnt).filter(([, n]) => n > Number(a.capacity));
      const d = (k) => `data-a="${i}" data-k="${k}"`;
      return `<tr data-key="${esc(rowKey('a', a))}">
        <td>${inp(`ms-a-${i}-code`, d('code'), a.code, { readonly: !a.isNew, w: 'ms-w-code' })}</td>
        <td>${inp(`ms-a-${i}-name`, d('name'), a.name, { w: 'ms-w-name' })}</td>
        <td>${inp(`ms-a-${i}-rows`, d('rows'), a.rows, { type: 'number', w: 'ms-w-num' })}</td>
        <td>${inp(`ms-a-${i}-capacity`, d('capacity'), a.capacity, { type: 'number', w: 'ms-w-num' })}</td>
        <td>${inp(`ms-a-${i}-note`, d('note'), a.note || '', { w: 'ms-w-note' })}</td>
        <td class="num">${num((Number(a.rows) || 0) * (Number(a.capacity) || 0))}台</td>
        <td class="num">${here}台${full.length ? `<div class="small red">${full.map(([loc, n]) => `${esc(loc)}が${n}台`).join('、')}</div>` : ''}</td>
        <td>${here ? '<span class="small muted nowrap" title="車があるエリアは消せません">車あり</span>' : `<button type="button" class="btn btn-sm btn-quiet" data-act="areaDel" data-i="${i}">消す</button>`}</td>
      </tr>`;
    }).join('');
  }
  function spotRows(list, cnt) {
    return list.map((s, i) => {
      const here = cnt.get(s.code) || 0;
      const d = (k) => `data-s="${i}" data-k="${k}"`;
      return `<tr data-key="${esc(rowKey('s', s))}">
        <td>${inp(`ms-s-${i}-code`, d('code'), s.code, { readonly: !s.isNew, w: 'ms-w-name' })}</td>
        <td>${inp(`ms-s-${i}-capacity`, d('capacity'), s.capacity, { type: 'number', w: 'ms-w-num' })}</td>
        <td class="num ${here > Number(s.capacity) ? 'red' : ''}">${here}台</td>
        <td>${here ? '<span class="small muted nowrap" title="車がある場所は消せません">車あり</span>' : `<button type="button" class="btn btn-sm btn-quiet" data-act="spotDel" data-i="${i}">消す</button>`}</td>
      </tr>`;
    }).join('');
  }

  function validate(c, cnt) {
    const errs = [];
    const areas = c.areas.map((a) => ({ code: String(a.code).trim().toUpperCase(), name: String(a.name).trim(), rows: YMS.intOf(a.rows), capacity: YMS.intOf(a.capacity), note: String(a.note || '').trim() }));
    const spots = c.spots.map((s) => ({ code: String(s.code).trim(), capacity: YMS.intOf(s.capacity) }));
    areas.forEach((a, i) => {
      const label = a.code || `${i + 1}行目`;
      if (!/^[A-Z]{1,2}$/.test(a.code)) errs.push(`${label}: エリアの記号は英字1〜2文字で入れてください（例: G）。`);
      if (areas.findIndex((x) => x.code === a.code) !== i) errs.push(`エリア「${a.code}」が2つあります。`);
      if (!YMS.okInt(a.rows, 1) || a.rows > 99) errs.push(`${label}: 列の数は1〜99の整数で入れてください。`);
      if (!YMS.okInt(a.capacity, 1) || a.capacity > 99) errs.push(`${label}: 1列に置ける台数は1〜99の整数で入れてください。`);
      const used = usedRows(a.code, cnt);
      if (YMS.okInt(a.rows, 1) && a.rows < used) errs.push(`${a.code}-${used} に車があります。列を${used}より少なくするには、先に車を移してください。`);
    });
    spots.forEach((s, i) => {
      if (!s.code) errs.push(`特別な場所の${i + 1}行目: 場所の名前を入れてください。`);
      else if (/^[A-Z]{1,2}-\d+$/i.test(s.code)) errs.push(`「${s.code}」はエリアの列と同じ形なので、場所の名前に使えません。`);
      if (s.code && spots.findIndex((x) => x.code === s.code) !== i) errs.push(`場所「${s.code}」が2つあります。`);
      if (!YMS.okInt(s.capacity, 1)) errs.push(`${s.code || `${i + 1}行目`}: 置ける台数は1以上の整数で入れてください。`);
    });
    return { errs, areas: areas.map((a) => ({ ...a, name: a.name || `${a.code}エリア` })), spots };
  }

  YMS.tab({
    id: 'areas', label: '置き場所の区画', order: 4,
    sub: '敷地を A・B… のエリアと列に分けて、車の置き場所（例: A-3）として使います。整備棟などの特別な場所もここで決めます。',
    render() {
      const c = cur();
      const cnt = counts();
      const capa = c.areas.reduce((s, a) => s + (Number(a.rows) || 0) * (Number(a.capacity) || 0), 0) + c.spots.reduce((s, x) => s + (Number(x.capacity) || 0), 0);
      const inYard = YD.state.vehicles.filter((v) => v.status === 'in').length;
      return `
        <div data-err></div>
        ${D ? '<div class="note note-warn ms-gap">保存していない変更があります。「保存する」を押すと置き場所の一覧に反映されます。</div>' : ''}
        ${UI.card({
          title: 'エリアと列',
          sub: `置ける台数の合計 ${num(capa)}台（特別な場所を含む）・いま置いている車 ${num(inYard)}台。台数は目安で、超えても置き場所には入れられます。`,
          actions: UI.btn('エリアを足す', { act: 'areaAdd', icon: 'plus' }),
          cls: 'flush',
          body: `<div class="tbl-wrap"><table class="tbl ms-edit">
            <thead><tr><th>エリア</th><th>名前</th><th>列の数</th><th>1列に置ける台数</th><th>メモ</th><th class="num">置ける台数</th><th class="num">いまの台数</th><th></th></tr></thead>
            <tbody>${areaRows(c.areas, cnt)}</tbody></table></div>`,
        })}
        ${UI.card({
          title: '特別な場所（整備棟など）',
          sub: '名前を変えたいときは、新しい場所を足して車を移してから、古い場所を消してください。',
          actions: UI.btn('場所を足す', { act: 'spotAdd', icon: 'plus' }),
          cls: 'flush',
          body: `<div class="tbl-wrap"><table class="tbl ms-edit">
            <thead><tr><th>場所の名前</th><th>置ける台数</th><th class="num">いまの台数</th><th></th></tr></thead>
            <tbody>${spotRows(c.spots, cnt)}</tbody></table></div>`,
        })}
        <div class="row ms-save">${UI.btn('保存する', { act: 'areasSave', kind: 'primary', icon: 'check', attrs: { disabled: !D } })}${D ? UI.btn('直す前に戻す', { act: 'areasReset', kind: 'quiet' }) : ''}</div>`;
    },
    mount(page) {
      page.addEventListener('input', (ev) => {
        const t = ev.target;
        const c = cur();
        if (t.dataset.a !== undefined) edit({ areas: c.areas.map((a, i) => (i === Number(t.dataset.a) ? { ...a, [t.dataset.k]: t.value } : a)) });
        if (t.dataset.s !== undefined) edit({ spots: c.spots.map((s, i) => (i === Number(t.dataset.s) ? { ...s, [t.dataset.k]: t.value } : s)) });
      });
      // 入力欄から離れたら、合計の台数を描き直す
      page.addEventListener('change', (ev) => { if (ev.target.dataset.a !== undefined || ev.target.dataset.s !== undefined) App.render(); });
    },
    actions: {
      areaAdd() {
        const c = cur();
        const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((ch) => !c.areas.some((a) => a.code === ch)) || '';
        edit({ areas: [...c.areas, { code, name: `${code}エリア`, rows: 9, capacity: 10, note: '', isNew: true, k: nextK() }] });
        App.render();
      },
      spotAdd() {
        const c = cur();
        edit({ spots: [...c.spots, { code: '', capacity: 2, isNew: true, k: nextK() }] });
        App.render();
      },
      areaDel(el) { const c = cur(); edit({ areas: c.areas.filter((_, i) => i !== Number(el.dataset.i)) }); App.render(); },
      spotDel(el) { const c = cur(); edit({ spots: c.spots.filter((_, i) => i !== Number(el.dataset.i)) }); App.render(); },
      areasReset() { D = null; App.render(); },
      areasSave(el, ev, root) {
        const { errs, areas, spots } = validate(cur(), counts());
        const box = root.querySelector('[data-err]');
        if (errs.length) {
          box.innerHTML = `<div class="note note-red ms-gap">${errs.map(esc).join('<br>')}</div>`;
          box.scrollIntoView({ block: 'nearest' });
          if (window.TZ) TZ.shake(box.firstElementChild);
          return;
        }
        D = null;
        YD.saveAreas(areas, spots);
        UI.toast('置き場所の区画を保存しました');
      },
    },
  });
})();

// ---- 担当者 ----
(() => {
  const { esc, TODAY } = YU;
  const COLORS = ['#1F5FAD', '#7A4CC2', '#C2410C', '#0F766E', '#B45309', '#4D7C0F', '#BE185D', '#0369A1', '#475569', '#B42318'];

  function staffDialog(id) {
    const s = id ? YD.staff(id) : null;
    const color = s ? s.color : COLORS.find((c) => !YD.state.staff.some((x) => x.color === c)) || COLORS[0];
    YMS.dialog({
      title: s ? `担当者を直す（${s.name}）` : '担当者を足す',
      body: `
        <div class="form-grid">
          ${UI.field('名前', UI.input({ name: 'name', value: s ? s.name : '', placeholder: '例: 山本 太郎' }))}
          ${UI.field('チーム', UI.input({ name: 'team', value: s ? s.team : '', attrs: { list: 'ms-teams' } }), '検査・板金・整備・撮影・陸送・事務など。作業の分類と同じ名前のチームに、作業の担当が自動で入ります')}
        </div>
        ${YMS.datalist('ms-teams', ['事務', ...YD.state.staff.map((x) => x.team)])}
        <div class="ms-block"><div class="field-label">働く場所</div>${YMS.radios('role', s ? s.role : 'field', [['office', '事務所'], ['field', '現場（現場の画面に出ます）']])}</div>
        <div class="ms-block"><div class="field-label">丸の色</div>
          <div class="ms-swatches">${COLORS.map((c) => `<label class="ms-swatch"><input type="radio" name="color" value="${c}" ${c === color ? 'checked' : ''}><span style="background:${c}" aria-label="色 ${c}"></span></label>`).join('')}</div></div>`,
      save(f) {
        const name = f.name.trim();
        const errs = [];
        if (!name) errs.push('名前を入れてください。');
        if (!f.team.trim()) errs.push('チームを入れてください。');
        if (name && YD.state.staff.some((x) => x.name === name && x.id !== id)) errs.push(`「${name}」はもう登録されています。`);
        if (errs.length) return errs;
        if (id) YMS.mark(`staff:${id}`);
        YD.saveStaff({ ...(s || {}), name, team: f.team.trim(), role: f.role, color: f.color || color });
        UI.toast(`担当者「${name}」を保存しました`);
        return [];
      },
    });
  }

  YMS.tab({
    id: 'staff', label: '担当者', order: 5,
    sub: '作業の担当や、画面右上の「操作する人」に出る人です。現場の人は現場の画面で自分を選んで使います。',
    render() {
      const works = YD.state.works;
      const rows = YD.state.staff.map((s) => `<tr data-key="ms-staff-${esc(s.id)}" data-mark="staff:${esc(s.id)}">
        <td>${UI.avatar(s.id, true)}</td>
        <td>${s.role === 'field' ? UI.badge('現場', 'teal') : UI.badge('事務所', 'blue')}</td>
        <td>${esc(s.team)}</td>
        <td class="num">${works.filter((w) => w.status === 'todo' && w.assigneeId === s.id && !YD.attached(w)).length}件</td>
        <td class="num">${works.filter((w) => w.status === 'done' && w.doneDate === TODAY && w.assigneeId === s.id).length}件</td>
        <td>${YMS.editBtn('staffEdit', s.id)}</td>
      </tr>`).join('');
      return UI.card({
        title: `担当者（${YD.state.staff.length}名）`,
        actions: UI.btn('担当者を足す', { act: 'staffAdd', kind: 'primary', icon: 'plus' }),
        cls: 'flush',
        body: `<div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>名前</th><th>事務所・現場</th><th>チーム</th><th class="num">指示中の作業</th><th class="num">今日終わった作業</th><th></th></tr></thead>
          <tbody>${rows}</tbody></table></div>`,
      });
    },
    actions: {
      staffEdit(el) { staffDialog(el.dataset.id); },
      staffAdd() { staffDialog(''); },
    },
  });
})();

// ---- 自社情報 ----
(() => {
  const { esc } = YU;
  const FIELDS = [
    ['name', '会社名', '例: 株式会社〇〇'],
    ['office', '事業所名', '例: 整備事業所'],
    ['zip', '郵便番号', '例: 123-4567'],
    ['address', '住所', ''],
    ['tel', '電話番号', '例: 03-1234-5678'],
    ['regNo', '登録番号（インボイス）', '例: T1234567890123'],
    ['bank', '振込先', '例: 〇〇銀行 本店営業部 普通 1234567'],
  ];
  const half = (s) => String(s || '').replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).trim();

  const preview = (c) => `
    <div class="ms-inv">
      <div class="ms-inv-title">請求書</div>
      <div class="ms-inv-from">
        <div class="strong">${esc(c.name)}</div>
        <div>${esc(c.office)}</div>
        <div>${c.zip ? `〒${esc(c.zip)} ` : ''}${esc(c.address)}</div>
        <div>${c.tel ? `TEL ${esc(c.tel)}` : ''}</div>
        <div>${c.regNo ? `登録番号 ${esc(c.regNo)}` : ''}</div>
      </div>
      <div class="ms-inv-bank">お振込先: ${esc(c.bank)}</div>
    </div>`;

  YMS.tab({
    id: 'company', label: '自社情報', order: 6,
    sub: 'ここに入れた内容は、請求書の右上（発行元）と振込先の欄に載ります。',
    render() {
      const c = YD.state.company;
      return `<div class="grid g2">
        ${UI.card({
          title: '自社の情報',
          body: `<div data-err></div><div class="form-grid ms-company">
            ${FIELDS.map(([k, label, ph]) => `<div class="${['address', 'bank'].includes(k) ? 'wide' : ''}">${UI.field(label, UI.input({ name: `co-${k}`, value: c[k] || '', placeholder: ph, attrs: { id: `ms-co-${k}` } }), k === 'regNo' ? '適格請求書発行事業者の登録番号。T のあとに数字13桁' : '')}</div>`).join('')}
          </div>
          <div class="row ms-save">${UI.btn('保存する', { act: 'companySave', kind: 'primary', icon: 'check' })}</div>`,
        })}
        ${UI.card({ title: '請求書での見え方', sub: '入力すると、すぐここに反映されます', body: `<div data-preview>${preview(c)}</div>` })}
      </div>`;
    },
    mount(page) {
      page.addEventListener('input', (ev) => {
        if (!ev.target.name || !ev.target.name.startsWith('co-')) return;
        const f = UI.form(page);
        const c = Object.fromEntries(FIELDS.map(([k]) => [k, f[`co-${k}`] || '']));
        page.querySelector('[data-preview]').innerHTML = preview(c);
      });
    },
    actions: {
      companySave(el, ev, root) {
        const f = UI.form(root.querySelector('.ms-company'));
        const c = Object.fromEntries(FIELDS.map(([k]) => [k, (f[`co-${k}`] || '').trim()]));
        c.regNo = half(c.regNo).toUpperCase();
        c.zip = half(c.zip);
        const errs = [];
        if (!c.name) errs.push('会社名を入れてください。');
        if (c.regNo && !/^T\d{13}$/.test(c.regNo)) errs.push('登録番号は T のあとに数字13桁で入れてください（例: T1234567890123）。');
        if (c.zip && !/^\d{3}-?\d{4}$/.test(c.zip)) errs.push('郵便番号は数字7桁で入れてください（例: 123-4567）。');
        const box = root.querySelector('[data-err]');
        box.innerHTML = errs.length ? `<div class="note note-red ms-gap">${errs.map(esc).join('<br>')}</div>` : '';
        if (errs.length) { if (window.TZ) TZ.shake(box.firstElementChild); return; }
        YD.saveCompany(c);
        UI.toast('自社の情報を保存しました。次に作る請求書から反映されます');
        // 描き直しのあとで、請求書での見え方を一度だけ光らせる
        const shown = document.querySelector('#main [data-preview] .ms-inv');
        if (shown && window.TZ) TZ.flash(shown);
      },
    },
  });
})();
