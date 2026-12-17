// Excel ファイル（.xlsx）の書き出し。外部のライブラリは使わない。YX に足す。
//
//   YX.xlsx(ファイル名, シートの配列)     ダウンロードさせる
//   YX.buildXlsx(シートの配列)            Uint8Array（中身だけ欲しいとき）
//   シート = { name, cols: [列の幅], merges: ['A1:F1'], landscape, rows: [{ h: 行の高さ, cells: [値 | { v, s }] }] }
//   s（見た目）: title 大きな見出し / head 灰色の見出し / cell 枠つき / center 枠つき中央 / num 枠つき数字 / bold 太字 / right 右寄せ / note 小さい字
// 決まったセルに値を入れる作り（行と列の位置がいつも同じ）なので、様式を変えるときは rows の並びだけを直す。
Object.assign(window.YX, (() => {
  const STYLES = ['plain', 'title', 'head', 'cell', 'center', 'num', 'bold', 'right', 'note'];
  const enc = new TextEncoder();
  // XML に入れられない制御文字は落とす
  const xml = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const col = (i) => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

  const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i += 1) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

  // 圧縮なしの zip。日付は 1980/1/1 に固定
  function zip(files) {
    const parts = [];
    const central = [];
    let at = 0;
    const le = (list) => { const out = []; list.forEach(([v, n]) => { for (let i = 0; i < n; i += 1) out.push((v >>> (8 * i)) & 255); }); return new Uint8Array(out); };
    const put = (b) => { parts.push(b); at += b.length; };
    files.forEach(([name, text]) => {
      const n = enc.encode(name);
      const d = enc.encode(text);
      const common = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [33, 2], [crc32(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      central.push([le([[0x02014B50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), n]);
      put(le([[0x04034B50, 4], ...common])); put(n); put(d);
    });
    const start = at;
    central.forEach(([h, n]) => { put(h); put(n); });
    put(le([[0x06054B50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [at - start, 4], [start, 4], [0, 2]]));
    const out = new Uint8Array(at);
    let p = 0;
    parts.forEach((b) => { out.set(b, p); p += b.length; });
    return out;
  }

  function sheetXml(s) {
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}"${r.h ? ` ht="${r.h}" customHeight="1"` : ''}>${(r.cells || []).map((c, ci) => {
      if (c === null || c === undefined) return '';
      const { v, s: st } = typeof c === 'object' ? c : { v: c, s: 'plain' };
      const ref = `r="${col(ci)}${ri + 1}" s="${Math.max(0, STYLES.indexOf(st))}"`;
      if (v === '' || v === null || v === undefined) return `<c ${ref}/>`;
      return typeof v === 'number' ? `<c ${ref}><v>${v}</v></c>` : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const merges = s.merges && s.merges.length ? `<mergeCells count="${s.merges.length}">${s.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    return `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><cols>${s.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${merges}<printOptions horizontalCentered="1"/><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${s.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }

  function stylesXml() {
    const f = (size, bold) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><name val="游ゴシック"/></font>`;
    const line = ['left', 'right', 'top', 'bottom'].map((k) => `<${k} style="thin"><color rgb="FF808080"/></${k}>`).join('');
    const xf = (font, fill, border, h, fmt = 0) => `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center" wrapText="1"/></xf>`;
    const xfs = [xf(0, 0, 0, 'left'), xf(1, 0, 0, 'center'), xf(2, 2, 1, 'center'), xf(0, 0, 1, 'left'), xf(0, 0, 1, 'center'), xf(0, 0, 1, 'right', 3), xf(2, 0, 0, 'left'), xf(0, 0, 0, 'right'), xf(3, 0, 0, 'left')];
    return `${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4">${f(11)}${f(18, true)}${f(11, true)}${f(9)}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8ECF1"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${line}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`;
  }

  // シート名: 31文字まで・使えない記号は外す・同じ名前には番号を付ける
  function sheetNames(list) {
    const used = new Set();
    return list.map((s) => {
      const base = String(s.name).replace(/[\\/?*[\]:']/g, ' ').trim() || 'シート';
      let name = base.slice(0, 31);
      for (let i = 2; used.has(name.toLowerCase()); i += 1) name = `${base.slice(0, 31 - String(i).length - 1)}_${i}`;
      used.add(name.toLowerCase());
      return name;
    });
  }

  function buildXlsx(sheets) {
    const names = sheetNames(sheets);
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    return zip([
      ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', stylesXml()],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
    ]);
  }
  function xlsx(filename, sheets) {
    const blob = new Blob([buildXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    return window.YX.download(blob, /\.xlsx$/i.test(filename) ? filename : `${filename}.xlsx`);
  }
  return { xlsx, buildXlsx };
})());
