// 帳票の書き出し。本物の PDF ファイルと、Excel で文字化けしない CSV ファイルをダウンロードさせる。
//
//   YX.csv(ファイル名, 行の配列)       行は [[列, 列, ...], ...]。先頭に BOM を付ける
//   YX.pdf(ファイル名, 帳票)          Promise<{ name, size }> を返す。帳票の書き方は下
//   YX.buildPdf(帳票)                Promise<Uint8Array>（ダウンロードせずに中身だけ欲しいとき）
//   YX.download(Blob, ファイル名)      任意のファイルをダウンロードさせる
//
// 帳票 = {
//   title: '請求書',                 // 1ページ目の見出し
//   subtitle: '2026年11月分',         // 見出しの下の小さな行（省略可）
//   landscape: false,                 // true で横向き
//   footer: '発行日 2026年11月30日',   // 各ページの左下（省略可）
//   blocks: [
//     { type: 'parties', left: ['得意先A 御中'], right: ['自社名', '住所', 'TEL'] },  // 左に宛名（大きく）、右に発行元
//     { type: 'meta',   rows: [['請求先', '得意先A'], ['請求日', '2026年11月30日']] },
//     { type: 'table',  head: ['日付', 'コース', '金額'], rows: [[...]], align: ['left', 'left', 'right'], widths: [2, 3, 2] },
//     { type: 'totals', rows: [['小計', '100,000円'], ['合計', '110,000円']] },
//     { type: 'text',   text: '備考の文章', size: 22 },
//     { type: 'space',  h: 30 }
//   ]
// }
// 画面の絵（A4 を 150dpi で描いたもの）を JPEG にして、そのまま PDF に埋め込む。外部のライブラリは使わない。
window.YX = (() => {
  const FONT = "'Inter','Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic',sans-serif";
  const MARGIN = 90;
  const INK = '#1B2230';

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { name: filename, size: blob.size };
  }

  function csv(filename, rows) {
    const cell = (v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const text = rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
    const blob = new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
    return download(blob, /\.csv$/i.test(filename) ? filename : `${filename}.csv`);
  }

  // ---- 帳票を絵に描く ----
  const font = (size, bold) => `${bold ? '700 ' : ''}${size}px ${FONT}`;

  function wrap(ctx, text, maxWidth) {
    const lines = [];
    String(text ?? '').split('\n').forEach((para) => {
      let line = '';
      for (const ch of para) {
        if (line && ctx.measureText(line + ch).width > maxWidth) {
          lines.push(line);
          line = ch;
        } else {
          line += ch;
        }
      }
      lines.push(line);
    });
    return lines;
  }

  function newCanvas(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'top';
    return { canvas, ctx };
  }

  function layout(doc) {
    const landscape = !!doc.landscape;
    const W = landscape ? 1754 : 1240;
    const H = landscape ? 1240 : 1754;
    const inner = W - MARGIN * 2;
    const pages = [];
    let cur = null;
    let y = 0;

    const start = (first) => {
      cur = newCanvas(W, H);
      pages.push(cur.canvas);
      y = MARGIN;
      const { ctx } = cur;
      ctx.fillStyle = INK;
      if (first) {
        ctx.font = font(46, true);
        ctx.fillText(doc.title || '', MARGIN, y);
        y += 70;
        if (doc.subtitle) { ctx.font = font(24); ctx.fillText(doc.subtitle, MARGIN, y); y += 40; }
        ctx.fillRect(MARGIN, y, inner, 3);
        y += 24;
      } else {
        ctx.font = font(22); ctx.fillText(doc.title || '', MARGIN, y - 30);
      }
    };
    const room = (h) => { if (y + h > H - MARGIN - 40) start(false); };

    start(true);

    const meta = (b) => {
      cur.ctx.font = font(24);
      const keyW = Math.max(...b.rows.map(([k]) => cur.ctx.measureText(k).width)) + 30;
      b.rows.forEach(([k, v]) => {
        cur.ctx.font = font(24, true);
        const lines = wrap(cur.ctx, v, inner - keyW);
        room(lines.length * 36 + 6);
        cur.ctx.fillStyle = '#55615C'; cur.ctx.font = font(24); cur.ctx.fillText(k, MARGIN, y);
        cur.ctx.fillStyle = INK; cur.ctx.font = font(24, true);
        lines.forEach((l, i) => cur.ctx.fillText(l, MARGIN + keyW, y + i * 36));
        y += lines.length * 36 + 6;
      });
      y += 18;
    };

    const table = (b) => {
      const align = b.align || [];
      cur.ctx.font = font(22);
      const want = b.widths || b.head.map((h, i) => Math.min(8, Math.max(1.2, Math.max(cur.ctx.measureText(h).width, ...b.rows.map((r) => Math.min(cur.ctx.measureText(String(r[i] ?? '')).width, 420))) / 90)));
      const sum = want.reduce((a, c) => a + c, 0);
      const widths = want.map((w) => (w / sum) * inner);
      const rowH = (cells, bold) => {
        cur.ctx.font = font(22, bold);
        return Math.max(...cells.map((c, i) => wrap(cur.ctx, c, widths[i] - 20).length)) * 32 + 16;
      };
      const drawRow = (cells, head) => {
        const h = rowH(cells, head);
        if (y + h > H - MARGIN - 40) { start(false); drawRow(b.head, true); }
        const ctx = cur.ctx;
        let x = MARGIN;
        cells.forEach((c, i) => {
          if (head) { ctx.fillStyle = '#E3EBEA'; ctx.fillRect(x, y, widths[i], h); }
          ctx.strokeStyle = '#8A948F'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, widths[i], h);
          ctx.fillStyle = INK; ctx.font = font(22, head);
          wrap(ctx, c, widths[i] - 20).forEach((l, k) => {
            const tw = ctx.measureText(l).width;
            const a = head ? 'left' : (align[i] || 'left');
            const tx = a === 'right' ? x + widths[i] - 10 - tw : a === 'center' ? x + (widths[i] - tw) / 2 : x + 10;
            ctx.fillText(l, tx, y + 8 + k * 32);
          });
          x += widths[i];
        });
        y += h;
      };
      room(rowH(b.head, true) + rowH(b.rows[0] || [''], false));
      drawRow(b.head, true);
      b.rows.forEach((r) => drawRow(r.map((c) => String(c ?? '')), false));
      y += 24;
    };

    const parties = (b) => {
      const ctx = cur.ctx;
      const left = b.left || [];
      const right = b.right || [];
      room(Math.max(left.length * 52, right.length * 34) + 30);
      ctx.fillStyle = INK;
      left.forEach((l, i) => {
        ctx.font = font(i === 0 ? 34 : 22, i === 0);
        ctx.fillText(l, MARGIN, y + (i === 0 ? 0 : 14 + i * 34));
        if (i === 0) ctx.fillRect(MARGIN, y + 48, Math.min(ctx.measureText(l).width + 20, inner * 0.55), 2);
      });
      right.forEach((l, i) => {
        ctx.font = font(i === 0 ? 24 : 20, i === 0);
        const tw = ctx.measureText(l).width;
        ctx.fillText(l, W - MARGIN - tw, y + i * 32);
      });
      y += Math.max(left.length ? 70 + (left.length - 1) * 34 : 0, right.length * 32) + 26;
    };

    const totals = (b) => {
      const ctx = cur.ctx;
      const boxW = 520;
      b.rows.forEach(([k, v], i) => {
        room(56);
        const last = i === b.rows.length - 1;
        ctx.fillStyle = INK; ctx.font = font(24, last);
        ctx.fillText(k, W - MARGIN - boxW, y);
        const tw = ctx.measureText(v).width;
        ctx.fillText(v, W - MARGIN - tw, y);
        // 合計の線は、文字の下に引く
        if (last) { ctx.fillStyle = INK; ctx.fillRect(W - MARGIN - boxW, y + 38, boxW, 2); }
        y += 48;
      });
      y += 20;
    };

    const text = (b) => {
      const size = b.size || 22;
      cur.ctx.font = font(size);
      wrap(cur.ctx, b.text, inner).forEach((l) => {
        room(size * 1.6);
        cur.ctx.fillStyle = INK; cur.ctx.font = font(size);
        cur.ctx.fillText(l, MARGIN, y);
        y += size * 1.6;
      });
      y += 12;
    };

    const blocks = doc.blocks || [];
    blocks.forEach((b) => {
      if (b.type === 'parties') parties(b);
      else if (b.type === 'meta') meta(b);
      else if (b.type === 'table') table(b);
      else if (b.type === 'totals') totals(b);
      else if (b.type === 'text') text(b);
      else if (b.type === 'space') y += b.h || 20;
    });

    pages.forEach((canvas, i) => {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#55615C'; ctx.font = font(20); ctx.textBaseline = 'top';
      if (doc.footer) ctx.fillText(doc.footer, MARGIN, H - MARGIN + 10);
      const label = `${i + 1} / ${pages.length}`;
      ctx.fillText(label, W - MARGIN - ctx.measureText(label).width, H - MARGIN + 10);
    });
    return { pages, landscape };
  }

  // ---- PDF の組み立て ----
  const enc = new TextEncoder();
  const ascii = (s) => enc.encode(s);
  const utf16Hex = (s) => `FEFF${[...s].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('').toUpperCase()}`;

  function jpegBytes(canvas) {
    const b64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function buildPdf(docInput) {
    // 画面と同じ字体（Noto Sans JP）が読み込まれてから描く
    if (document.fonts) {
      try {
        await Promise.all(['400', '700'].map((w) => document.fonts.load(`${w} 22px "Noto Sans JP"`, '請求書あア漢字')));
        await document.fonts.ready;
      } catch (err) { /* 読み込めなくても続ける */ }
    }
    const docs = Array.isArray(docInput) ? docInput : [docInput];
    const pageList = docs.flatMap((d) => { const r = layout(d); return r.pages.map((c) => ({ c, landscape: r.landscape })); });
    const parts = [];
    const offsets = [];
    let size = 0;
    const put = (data) => { const bytes = typeof data === 'string' ? ascii(data) : data; parts.push(bytes); size += bytes.length; };
    const obj = (n, body) => { offsets[n] = size; put(`${n} 0 obj\n${body}\nendobj\n`); };

    put('%PDF-1.4\n');
    const kids = pageList.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pageList.length} >>`);
    obj(3, `<< /Title <${utf16Hex(docs[0].title || '帳票')}> /Producer (Yard System) >>`);
    pageList.forEach(({ c, landscape }, i) => {
      const pw = landscape ? 841.89 : 595.28;
      const ph = landscape ? 595.28 : 841.89;
      const n = 4 + i * 3;
      const jpg = jpegBytes(c);
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${n + 1} 0 R >>`);
      const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
      obj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      offsets[n + 2] = size;
      put(`${n + 2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      put(jpg);
      put('\nendstream\nendobj\n');
    });
    const count = 4 + pageList.length * 3;
    const xref = size;
    put(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1, count).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    const out = new Uint8Array(size);
    let at = 0;
    parts.forEach((p) => { out.set(p, at); at += p.length; });
    return out;
  }

  async function pdf(filename, doc) {
    const bytes = await buildPdf(doc);
    return download(new Blob([bytes], { type: 'application/pdf' }), /\.pdf$/i.test(filename) ? filename : `${filename}.pdf`);
  }

  return { csv, pdf, buildPdf, download };
})();
