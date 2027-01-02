// Invoice PDF processing, all local in the browser: pdf.js reads text + positions, pdf-lib builds the new files from the ORIGINAL pages.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js', PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
const load = (src, g) => new Promise((ok, no) => { if (window[g]) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('تعذر تحميل مكتبة PDF')); document.head.append(s); });
// Normalizes Arabic (presentation forms, diacritics, letter variants, digits) so text matches however the PDF stores it.
export const norm = s => String(s || '').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).toLowerCase().replace(/\s+/g, ' ').trim();
const rev = s => [...s].reverse().join(''), has = (t, k) => t.includes(k) || t.includes(rev(k)); // Salla PDFs store Arabic visually reversed
const UNITS = new Set(['ml', 'مل', 'g', 'gm', 'جم', 'غم', 'kg', 'كجم', 'l', 'لتر', 'جرام']);
// Keeps numbers too, so variants like "روج 01" / "روج 02" stay distinct.
const words = name => (norm(name).match(/\p{L}+|\p{N}+/gu) || []).filter(t => /\p{N}/u.test(t) || (t.length >= 2 && !UNITS.has(t)));
const inText = (text, t) => /^\d+$/.test(t) ? new RegExp(`(?<!\\d)${t}(?!\\d)`).test(text) : has(text, t) || text.includes(rev(t).replace(/ال/g, 'لا')); // reversed text keeps the لا ligature unreversed
// A sold-out product is found by its code (SKU) OR, if the code is not on the invoice, by ALL words of its name.
export function found(p, text) {
  const code = norm(p.code).match(/[a-z0-9]+/g) || [];
  if (code.join('').length >= 4 && new RegExp(`(?<![a-z0-9])${code.join('[\\s\\-_./]*')}(?![a-z0-9])`).test(text)) return true;
  const w = words(p.name), letters = w.filter(t => /\p{L}/u.test(t));
  return (letters.length >= 2 || (letters.length === 1 && letters[0].length >= 4)) && together(text, w, norm(p.name).length + 30);
}
// All words must sit close together (one product line), not scattered across different products.
function together(text, w, span) {
  for (let i = 0; i < text.length; i += 10) { const part = ' ' + text.slice(i, i + span + 10) + ' '; if (w.every(t => inText(part, t))) return true; }
  return false;
}
export const orderNo = text => { const m = norm(text).match(/#\s*(\d{4,})|(\d{4,})\s*#/); return m ? m[1] || m[2] : null; };
// items: [{str, y, h}] from pdf.js (y = baseline from page bottom). Returns what the analysis needs per page.
export function pageInfo(items, pageH) {
  const text = norm(items.map(i => i.str).join(' ')), foot = items.find(i => has(norm(i.str), 'التواصل')), ys = items.filter(i => i.str.trim()).map(i => i.y);
  return { text, height: pageH, bottom: ys.length ? Math.max(0, Math.min(...ys) - 8) : pageH, footer: foot ? foot.y + (foot.h || 10) + 4 : null, content: has(text, 'sku') || has(text, 'مجموع') || has(text, 'اجمالي') || has(text, 'ر.س') };
}
// pages: pageInfo[]; sold: [{name, code}]. Every invoice becomes: its original first page, or ONE merged page when a later page holds products/totals.
export function analyzeInvoices(pages, sold, opts = {}) {
  const anyOrder = pages.some(p => orderNo(p.text)), inv = []; let cur = null;
  pages.forEach((p, i) => { const o = orderNo(p.text); if (cur && anyOrder && (!o || o === cur.order)) cur.pages.push(i); else { cur = { order: o, pages: [i] }; inv.push(cur); } });
  inv.forEach(v => { // (pages repeating the same order number were grouped above)
    const text = v.pages.map(i => pages[i].text).join(' '); v.hits = sold.filter(p => found(p, text)).map(p => p.name); v.status = v.hits.length ? 'soldout' : 'available';
    const later = v.pages.slice(1), useful = later.filter(i => pages[i].content); v.dropped = later.filter(i => !pages[i].content); v.merge = useful.length > 0 && opts.merge !== false;
    v.keep = opts.merge === false ? [v.pages[0], ...useful] : [v.pages[0]];
    if (v.merge) { // segments: each page from its top down to just above the contact block (or its last text)
      v.segs = [];
      for (const i of [v.pages[0], ...useful]) { const p = pages[i], bottom = p.footer != null ? p.footer : p.bottom; // every page is included, without its contact block
        if (p.height - bottom > 30) v.segs.push({ page: i, bottom, h: p.height - bottom }); }
      const total = v.segs.reduce((a, s) => a + s.h, 0); v.scale = Math.min(1, pages[v.pages[0]].height / total);
    }
  });
  return { invoices: inv };
}
export async function readPages(buf) {
  await load(PDFJS, 'pdfjsLib'); pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise, out = [];
  for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i), c = await pg.getTextContent(); out.push(pageInfo(c.items.map(x => ({ str: x.str, y: x.transform[5], h: x.height })), pg.getViewport({ scale: 1 }).height)); }
  return out;
}
// plans: [{keep:[pageIdx]} | {merge:true, segs, scale}]. Original pages are copied; merged ones are cropped and stacked on one page.
export async function buildPdf(buf, plans, filename) {
  await load(PDFLIB, 'PDFLib'); const { PDFDocument } = PDFLib, src = await PDFDocument.load(buf, { ignoreEncryption: true }), out = await PDFDocument.create();
  for (const v of plans) {
    if (!v.merge) { (await out.copyPages(src, v.keep)).forEach(p => out.addPage(p)); continue; }
    const first = src.getPage(v.segs[0].page).getSize(), page = out.addPage([first.width, first.height]); let top = first.height;
    for (const s of v.segs) { const sp = src.getPage(s.page), { width, height } = sp.getSize(), emb = await out.embedPage(sp, { left: 0, right: width, bottom: s.bottom, top: height }), sh = s.h * v.scale;
      page.drawPage(emb, { x: (first.width - width * v.scale) / 2, y: top - sh, xScale: v.scale, yScale: v.scale }); top -= sh; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await out.save()], { type: 'application/pdf' })); a.download = filename; a.click();
}
