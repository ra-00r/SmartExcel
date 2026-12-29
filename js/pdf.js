// Real A4 PDFs (jsPDF): Arabic font embedded, JANA BEAUTY pink/burgundy design drawn as vectors, product images embedded.
const JS = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', FONTS = 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/amiri/';
const load = src => new Promise((ok, no) => { if (window.jspdf) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('تعذر تحميل مكتبة PDF')); document.head.append(s); });
const fontCache = {};
async function b64(f) { if (fontCache[f]) return fontCache[f]; const r = await fetch(FONTS + f); if (!r.ok) throw new Error('تعذر تحميل الخط العربي'); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return fontCache[f] = btoa(s); }
export const dims = u => new Promise(r => { if (!u) return r(null); const i = new Image(); i.onload = () => r({ w: i.width, h: i.height }); i.onerror = () => r(null); i.src = u; });
async function newDoc() { await load(JS); const d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }); for (const [f, st] of [['Amiri-Regular.ttf', 'normal'], ['Amiri-Bold.ttf', 'bold']]) { d.addFileToVFS(f, await b64(f)); d.addFont(f, 'Amiri', st); } d.setFont('Amiri', 'normal'); bg(d); return d; }
const AR = /[\u0600-\u06FF]/;
const T = (d, t, x, y, o = {}) => d.text(String(t), x, y, AR.test(t) ? { lang: 'ar', ...o } : o);
function star(d, cx, cy, r) { const p = []; for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + k * Math.PI / 4, rr = k % 2 ? r * .2 : r; p.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); } d.lines(p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]), p[0][0], p[0][1], [1, 1], 'F', true); }
function bg(d) {
  d.setFillColor(236, 203, 210); d.rect(0, 0, 210, 297, 'F'); d.setFillColor(91, 26, 42);
  d.lines([[210, 0], [0, 38], [-75, 22, -135, -18, -210, 12]], 0, 0, [1, 1], 'F', true);
  d.lines([[0, -35], [-75, -22, -135, 18, -210, -12]], 210, 297, [1, 1], 'F', true); d.rect(0, 297, 210, 0);
  d.setDrawColor(199, 146, 164); d.setLineWidth(1.3); d.lines([[-75, 22, -135, -18, -210, 12]], 210, 45, [1, 1], 'S'); d.lines([[-75, -22, -135, 18, -210, -12]], 210, 252, [1, 1], 'S');
  d.setFillColor(91, 26, 42); star(d, 188, 24, 11); star(d, 175, 36, 4); d.setFillColor(236, 203, 210); star(d, 30, 272, 7);
}
const cols = defs => { let x = 190; return defs.map(c => { const o = { ...c, x1: x, x0: x - c.w }; x -= c.w; return o; }); };
function drawHead(d, C, y) { d.setFillColor(190, 142, 158); d.setDrawColor(40, 20, 30); d.setLineWidth(.3); d.rect(20, y, 170, 10, 'FD'); d.setFont('Amiri', 'bold'); d.setFontSize(9.5); d.setTextColor(50, 15, 30); C.forEach(c => { d.line(c.x0, y, c.x0, y + 10); T(d, c.label, (c.x0 + c.x1) / 2, y + 6.5, { align: 'center' }); }); d.setFont('Amiri', 'normal'); }
function drawRow(d, C, cells, y, rh) {
  d.setDrawColor(40, 20, 30); d.setLineWidth(.25); d.rect(20, y, 170, rh); C.forEach(c => d.line(c.x0, y, c.x0, y + rh));
  cells.forEach((v, i) => {
    const c = C[i], cx = (c.x0 + c.x1) / 2, o = v && typeof v === 'object' ? v : { t: v ?? '' };
    if (o.img) { const k = Math.min((c.w - 4) / o.w, (rh - 4) / o.h), w = o.w * k, h = o.h * k; d.addImage(o.img, o.img.startsWith('data:image/png') ? 'PNG' : 'JPEG', cx - w / 2, y + (rh - h) / 2, w, h); return; }
    d.setFontSize(o.size || 10); d.setFont('Amiri', o.bold ? 'bold' : 'normal'); d.setTextColor(...(o.color || [30, 15, 20]));
    const ls = d.splitTextToSize(String(o.t), c.w - 3).slice(0, 3), n = ls.length + (o.sub ? 1 : 0); let ty = y + rh / 2 - (n - 1) * 2.4 + 1.2;
    ls.forEach(l => { T(d, l, cx, ty, { align: 'center' }); ty += 4.8; });
    if (o.sub) { d.setTextColor(198, 40, 40); d.setFont('Amiri', 'bold'); T(d, o.sub, cx, ty, { align: 'center' }); }
    d.setFont('Amiri', 'normal'); d.setTextColor(30, 15, 20);
  });
}
function table(d, C, rows, y, rh, yNext) {
  drawHead(d, C, y); y += 10;
  for (const r of rows) { if (y + rh > 262) { d.addPage(); bg(d); y = yNext; drawHead(d, C, y); y += 10; } drawRow(d, C, r, y, rh); y += rh; }
  return y;
}
async function head(d, logo, title) {
  const dm = await dims(logo);
  if (dm) { const k = Math.min(60 / dm.w, 16 / dm.h); d.addImage(logo, logo.startsWith('data:image/png') ? 'PNG' : 'JPEG', 105 - dm.w * k / 2, 52, dm.w * k, dm.h * k); }
  else { d.setFont('Amiri', 'bold'); d.setFontSize(20); d.setTextColor(91, 26, 42); d.text('JANA BEAUTY', 105, 62, { align: 'center' }); }
  d.setFont('Amiri', 'bold'); d.setFontSize(18); d.setTextColor(60, 20, 35); T(d, title, 105, 80, { align: 'center' }); d.setFont('Amiri', 'normal');
}
function pageNumbers(d) { const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); d.setFontSize(9); d.setTextColor(250, 225, 230); d.text(`${i} of ${n}`, 105, 291, { align: 'center' }); } }
const cellImg = async p => { const m = await dims(p.image); return m ? { img: p.image, ...m } : { t: 'بدون صورة', size: 8, color: [120, 90, 100] }; };

// rows: [{code,name,image,qty,min}]
export async function inventoryPdf({ logo, date, rows }) {
  const d = await newDoc(); await head(d, logo, 'جرد المخزون');
  const day = new Date(date + 'T00:00:00').toLocaleDateString('ar-EG', { weekday: 'long' });
  d.setFontSize(11); d.setTextColor(40, 20, 30); T(d, 'اليوم: ' + day, 190, 91, { align: 'right' }); T(d, 'التاريخ: ' + date, 120, 91, { align: 'right' });
  const C = cols([{ w: 32, label: '.No' }, { w: 30, label: 'صورة المنتج' }, { w: 78, label: 'اسم المنتج' }, { w: 30, label: 'الكمية المتوفرة' }]);
  const R = []; for (const p of rows) { const low = p.qty != null && p.qty <= p.min; R.push([p.code, await cellImg(p), p.name, p.qty == null ? { t: 'لم تُدخل', color: [120, 90, 100] } : { t: p.qty, bold: true, color: low ? [198, 40, 40] : [30, 15, 20], sub: low ? 'Low stock' : '' }]); }
  table(d, C, R, 98, 24, 62); pageNumbers(d); return d;
}
// rows: [{code,name,image,s,e,cons,avg,warn}]  (consumption = previous count - current count)
export async function consumptionPdf({ logo, kind, from, to, issued, rows, lowCount }) {
  const d = await newDoc(); await head(d, logo, 'تقرير استهلاك المنتجات');
  d.setFontSize(10.5); d.setTextColor(40, 20, 30);
  T(d, `نوع التقرير: ${kind}`, 190, 88, { align: 'right' }); T(d, `الفترة: من ${from} إلى ${to}`, 190, 94, { align: 'right' }); T(d, `تاريخ إصدار التقرير: ${issued}`, 190, 100, { align: 'right' });
  const ok = rows.filter(r => r.cons != null), sorted = [...ok].sort((a, b) => b.cons - a.cons), nm = a => a.map(r => `${r.name} (${r.cons})`).join('، ') || '—';
  const L = [`إجمالي عدد المنتجات: ${rows.length}`, `المنتجات منخفضة المخزون: ${lowCount}`, `إجمالي الاستهلاك خلال الفترة: ${ok.reduce((a, r) => a + r.cons, 0)}`, `الأعلى استهلاكاً: ${nm(sorted.slice(0, 3))}`, `الأقل استهلاكاً: ${nm(sorted.slice(-3).reverse())}`];
  let y = 108; L.forEach(t => { d.splitTextToSize(t, 168).slice(0, 2).forEach(l => { T(d, l, 190, y, { align: 'right' }); y += 5.5; }); });
  d.setFontSize(9); d.setTextColor(120, 40, 50);
  if (rows.some(r => r.cons == null)) { T(d, 'علامة (—): بيانات المنتج غير كافية لحساب الاستهلاك.', 190, y, { align: 'right' }); y += 5; }
  if (rows.some(r => r.warn)) { T(d, '* توجد زيادة في كمية الجرد تحتاج مراجعة، ولم تُحتسب ضمن الاستهلاك.', 190, y, { align: 'right' }); y += 5; }
  const C = cols([{ w: 18, label: '.No' }, { w: 20, label: 'الصورة' }, { w: 50, label: 'اسم المنتج' }, { w: 18, label: 'بداية الفترة' }, { w: 18, label: 'نهاية الفترة' }, { w: 22, label: 'الاستهلاك' }, { w: 24, label: 'المتوسط اليومي' }]);
  const f = v => v == null ? '—' : String(v), R = []; for (const r of rows) R.push([r.code, await cellImg(r), r.name, f(r.s), f(r.e), { t: r.cons == null ? (r.warn ? 'مراجعة *' : '—') : r.cons + (r.warn ? ' *' : ''), bold: true, color: r.warn ? [180, 90, 10] : [30, 15, 20] }, f(r.avg == null ? null : r.avg.toFixed(1))]);
  table(d, C, R, y + 3, 20, 62); pageNumbers(d); return d;
}
// Generic list report (attendance). defs: column defs [{w,label}] summing to 170; rows: arrays of cells (string or {t,bold,color}).
export async function listPdf({ logo, title, sub, lines, defs, rows, rh = 12 }) {
  const d = await newDoc(); await head(d, logo, title); d.setFontSize(11); d.setTextColor(40, 20, 30);
  let y = 90; for (const t of [sub, ...lines]) { d.splitTextToSize(t, 168).slice(0, 2).forEach(l => { T(d, l, 190, y, { align: 'right' }); y += 6; }); }
  table(d, cols(defs), rows, y + 2, rh, 62); pageNumbers(d); return d;
}

// tasks: [{title, desc, images:[dataUrl]}]
export async function workPdf({ logo, title, date, tasks, notes }) {
  const d = await newDoc(); await head(d, logo, 'تقرير العمل');
  d.setFontSize(12); d.setTextColor(40, 20, 30); T(d, `العنوان: ${title}`, 190, 90, { align: 'right' }); T(d, `التاريخ: ${date}`, 190, 97, { align: 'right' });
  let y = 108; const room = h => { if (y + h > 262) { d.addPage(); bg(d); y = 62; } };
  const para = (t, size, bold, color) => { d.setFontSize(size); d.setFont('Amiri', bold ? 'bold' : 'normal'); d.setTextColor(...color); d.splitTextToSize(String(t), 168).forEach(l => { room(size * .5); T(d, l, 190, y, { align: 'right' }); y += size * .5; }); d.setFont('Amiri', 'normal'); };
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i]; y += 3; room(20); para(`${i + 1}. ${t.title}`, 13, true, [91, 26, 42]); if (t.desc) para(t.desc, 11, false, [40, 20, 30]); y += 2;
    const ims = []; for (const u of t.images) { const m = await dims(u); if (m) ims.push({ u, ...m }); }
    for (let k = 0; k < ims.length; k += 2) {
      const pair = ims.slice(k, k + 2).map(im => { const s = Math.min(82 / im.w, 62 / im.h); return { ...im, w: im.w * s, h: im.h * s }; }), rh = Math.max(...pair.map(p => p.h)); room(rh + 4);
      pair.forEach((p, j) => { const x = j === 0 ? 190 - 82 + (82 - p.w) / 2 : 20 + (82 - p.w) / 2; d.addImage(p.u, p.u.startsWith('data:image/png') ? 'PNG' : 'JPEG', x, y + (rh - p.h) / 2, p.w, p.h); }); y += rh + 4;
    }
  }
  if (notes) { y += 4; room(20); para('ملاحظات إضافية', 13, true, [91, 26, 42]); para(notes, 11, false, [40, 20, 30]); }
  pageNumbers(d); return d;
}
