// 工賃の作業といっしょに、部品代も1回で入れる欄。車両の詳細の「作業を入れる」と「作業を指示する」の両方で使う。
// 工賃は料金表から、部品代は毎回変わるので手で入れる（例: タイヤ 10,000円×4本 ＋ 工賃 1,500円×4本）。
//
//   YWP.html()                       欄の HTML（作業を選ぶまで隠れている）
//   YWP.pick(el, it, qty)            作業を選んだとき。タイヤ・バッテリーの工賃なら、はじめから部品代の欄を開く
//   YWP.paint(el, it, { qty, labor, cars })  合計を出し直す。labor は工賃の合計、cars は台数
//   YWP.read(el)                     { code, name, price, qty, blank } か null（部品代を入れないとき）
//   YWP.errors(p, { needPrice })     入力の誤り / YWP.warnings(p, cls) 金額の注意
//   YWP.add(vehicleId, laborWork, p)  部品代の作業を、工賃の作業に結び付けて足す
window.YWP = (() => {
  const { esc, yen } = YU;
  const NO_PART = ['検査', '陸送', '撮影'];
  const toNum = (s) => Number(String(s ?? '').normalize('NFKC').replace(/[,円\s]/g, ''));
  const can = (it) => Boolean(it) && !it.isPart && !NO_PART.includes(it.cat);
  const q = (el, name) => el.querySelector(`[name="${name}"]`);

  function html() {
    return `<div class="wp" data-wp hidden>
      <label class="check"><input type="checkbox" name="partOn"><span class="strong">部品代もいっしょに入れる</span></label>
      <div class="form-grid wp-fields" data-wp-fields hidden>
        ${UI.field('部品の名前', UI.input({ name: 'partName', placeholder: '例: ブレーキパッド', attrs: { autocomplete: 'off' } }))}
        ${UI.field('部品の単価（税抜）', '<input class="inp num" name="partPrice" inputmode="numeric" autocomplete="off" placeholder="例: 10000">')}
        ${UI.field('部品の数量', '<div class="wp-unit"><input class="inp num" name="partQty" type="number" min="1" step="1" value="1"><span data-wp-unit></span></div>')}
      </div>
      <div class="wp-total" data-wp-total hidden></div>
    </div>`;
  }

  function pick(el, it, qty) {
    const box = el.querySelector('[data-wp]');
    box.hidden = !can(it);
    const part = can(it) ? YD.item(it.part || 'PTS') : null;
    box.dataset.code = part ? part.code : '';
    box.dataset.qtyTouched = '';
    q(el, 'partOn').checked = Boolean(part && it.part);
    q(el, 'partName').value = part && it.part ? part.name : '';
    q(el, 'partPrice').value = '';
    q(el, 'partQty').value = qty || 1;
    el.querySelector('[data-wp-unit]').textContent = part ? part.unit : '';
  }

  function read(el) {
    const box = el.querySelector('[data-wp]');
    if (!box || box.hidden || !q(el, 'partOn').checked || !box.dataset.code) return null;
    const raw = q(el, 'partPrice').value.trim();
    return {
      code: box.dataset.code, name: q(el, 'partName').value.trim() || (YD.item(box.dataset.code) || {}).name || '部品代',
      blank: raw === '', price: raw === '' ? 0 : toNum(raw), qty: toNum(q(el, 'partQty').value),
    };
  }

  function paint(el, it, { qty = 1, labor = 0, cars = 1 } = {}) {
    const box = el.querySelector('[data-wp]');
    if (document.activeElement === q(el, 'partQty')) box.dataset.qtyTouched = '1';
    const on = !box.hidden && q(el, 'partOn').checked;
    const fields = el.querySelector('[data-wp-fields]');
    const opened = on && fields.hidden;
    fields.hidden = !on;
    if (opened && window.TZ) TZ.enter(box, '[data-wp-fields]', { max: 1 });
    // 部品の数量は、直すまで工賃の数量に合わせる（タイヤ4本なら工賃も4本）
    if (on && !box.dataset.qtyTouched && it && it.part) q(el, 'partQty').value = qty || 1;
    const p = read(el);
    const total = el.querySelector('[data-wp-total]');
    total.hidden = !p;
    if (!p) return;
    const parts = (p.price * p.qty || 0) * cars;
    const sum = labor + parts;
    total.innerHTML = `<span>工賃 <b>${yen(labor)}</b></span><span aria-hidden="true">＋</span><span>部品代 <b>${yen(parts)}</b></span><span aria-hidden="true">＝</span>
      <span class="wp-sum">合計 <b>${yen(sum)}</b><small>税抜（税込 ${yen(sum + Math.floor(sum * 0.1))}）</small></span>`;
  }

  function errors(p, { needPrice = false } = {}) {
    if (!p) return [];
    const out = [];
    if ((needPrice && p.blank) || !Number.isInteger(p.price) || p.price < 0) out.push('部品の単価を数字で入れてください（例: 10000）。');
    if (!Number.isInteger(p.qty) || p.qty < 1) out.push('部品の数量は1以上の整数で入れてください。');
    return out;
  }
  // 部品代（PTS）は品物ごとに値段がまったく違うので、いつもの単価とは比べない
  function warnings(p, cls) {
    if (!p || p.blank) return [];
    if (p.code === 'PTS') return p.price === 0 ? [`${p.name}: 金額が 0 円です。`] : [];
    return YD.checkAmount(p.code, cls, p.price, p.qty).warnings.map((w) => `${p.name}: ${w}`);
  }
  function add(vehicleId, labor, p) {
    if (!p) return null;
    return YD.addWork(vehicleId, {
      itemCode: p.code, name: p.name, qty: p.qty, unitPrice: p.price, status: labor.status, instructedDate: labor.instructedDate,
      doneDate: labor.doneDate, dueDate: labor.dueDate, assigneeId: labor.assigneeId, partOf: labor.id,
    });
  }
  // 一覧で、工賃の行の下に出す部品の説明
  const lines = (w) => YD.attachedOf(w).map((p) => `<div class="small wp-line">＋ 部品代 ${esc(p.name)}${p.qty > 1 ? ` ×${p.qty}` : ''}${p.amount ? ` <span class="muted">${yen(p.amount)}</span>` : ''}</div>`).join('');

  return { html, pick, read, paint, errors, warnings, add, lines };
})();
