// SmartExcel shared library: Supabase client, page shell, Excel processing, export, search, notes, history helpers.

// ===== supabase =====
// Creates the single Supabase client used by every page.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// ===== app =====
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function toast(m, ok = true) { const t = document.createElement('div'); t.className = 'toast ' + (ok ? 'ok' : 'err'); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 3500); }
export const store = { get: () => JSON.parse(sessionStorage.getItem('se') || 'null'), set: v => sessionStorage.setItem('se', JSON.stringify(v)), clear: () => sessionStorage.removeItem('se') };
export const tbl = (heads, rows) => `<div class=tw><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan=${heads.length}>لا توجد بيانات</td></tr>`}</tbody></table></div>`;
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10); // local date, not UTC
export const zoom = src => { const o = document.createElement('div'); o.className = 'zoom'; o.innerHTML = `<img src="${src}">`; o.onclick = () => o.remove(); document.body.append(o); };
// Resizes an image keeping its proportions (no crop). PNG stays PNG (keeps transparency).
export function compressImage(blob, max = 700) { return new Promise((res, rej) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(blob.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', .9)); }; i.onerror = () => rej(new Error('صورة غير صالحة')); i.src = u; }); }
const NAV = [['dashboard', 'الرئيسية', 'home'], ['excel-processing', 'معالجة Excel', 'file-spreadsheet'], ['invoices', 'معالجة الفواتير', 'file-check'], ['inventory', 'جرد المخزون', 'clipboard-list'], ['products', 'إدارة المنتجات', 'package'], ['notes', 'الملاحظات والتذكيرات', 'bell'], ['work', 'تقارير العمل', 'file-text'], ['attendance', 'الحضور والانصراف', 'users'], ['reports', 'التقارير', 'bar-chart-3'], ['settings', 'الإعدادات', 'settings']];
export async function boot(page, title, body) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.href = 'login.html'; throw new Error('no session'); }
  document.documentElement.dataset.theme = localStorage.getItem('theme') || 'light';
  let logo = sessionStorage.getItem('logo');
  if (logo === null) { logo = (await sb.from('se_user_preferences').select('logo_data').maybeSingle()).data?.logo_data || ''; sessionStorage.setItem('logo', logo); }
  document.body.innerHTML = `<aside class=side><div class=brand>${logo ? `<img src="${logo}">` : ''}<b>JANA BEAUTY</b></div>${NAV.map(([id, t, ic]) => `<a href="#${id}" class="${id === page ? 'on' : ''}"><i data-lucide="${ic}"></i>${t}</a>`).join('')}<button id=lo class=out><i data-lucide="log-out"></i>خروج</button></aside><main><header><h1>${title}</h1></header><section>${body}</section></main>`;
  $('#lo').onclick = async () => { await sb.auth.signOut(); store.clear(); sessionStorage.removeItem('logo'); location.href = 'login.html'; };
  if (!window._zl) { window._zl = 1; document.addEventListener('click', e => { const z = e.target.closest('[data-z]'); if (z) zoom(z.src); }); }
  window.lucide && lucide.createIcons();
  return session.user;
}

// ===== column-detector =====
export const REQUIRED = { name: 'اسم العميل', order: 'رقم الطلب' };
const ALIAS = { name: ['اسم العميل', 'اسم المستلم', 'العميل', 'الاسم', 'customer name', 'customer', 'name'], order: ['رقم الطلب', 'رقم الأوردر', 'رقم الاوردر', 'order number', 'order id', 'order no', 'order', '#'] };
export function detect(headers) {
  const h = headers.map(x => String(x).trim().toLowerCase()), out = {};
  for (const k in ALIAS) {
    let i = -1; for (const a of ALIAS[k]) { i = h.indexOf(a.toLowerCase()); if (i >= 0) break; }
    if (i < 0) for (const a of ALIAS[k]) { if (a.length < 3) continue; i = h.findIndex(x => x.includes(a.toLowerCase())); if (i >= 0) break; }
    out[k] = i;
  }
  return out;
}

// ===== duplicate-checker =====
// Marks each row: dup (repeated order number) and miss (any of the 3 fields empty). Nothing is dropped.
export function validate(rows) {
  const seen = {}; rows.forEach(r => { if (r.order) seen[r.order] = (seen[r.order] || 0) + 1; });
  rows.forEach(r => { r.dup = !!r.order && seen[r.order] > 1; r.miss = !r.name || !r.order; });
  return rows;
}
export const summary = rows => ({ total: rows.length, valid: rows.filter(r => !r.dup && !r.miss).length, dup: rows.filter(r => r.dup).length, miss: rows.filter(r => r.miss).length, companies: new Set(rows.map(r => r.company).filter(Boolean)).size });
export const groupBy = rows => rows.reduce((g, r) => { const k = r.company || '(بدون شركة)'; (g[k] = g[k] || []).push(r); return g; }, {});

// ===== excel-processor =====
// Reads xlsx/xls/csv locally with SheetJS and extracts the 3 columns as TEXT (keeps leading zeros).
export async function readFile(file) {
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('صيغة غير مدعومة. استخدم XLSX أو XLS أو CSV.');
  if (!file.size) throw new Error('الملف فارغ.');
  const isCsv = /\.csv$/i.test(file.name);
  // CSV is read as raw text so "00123" is not turned into a number.
  return isCsv ? XLSX.read(await file.text(), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer(), { type: 'array' });
}
export const sheetRows = (wb, name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' }); // raw:false = formatted text
const latin = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); // Arabic/Persian digits -> English
export function extract(aoa, map) {
  const rows = [];
  for (const r of aoa.slice(1)) {
    if (r.every(c => String(c).trim() === '')) continue; // ignore empty rows
    rows.push({ name: String(r[map.name] ?? '').trim(), order: latin(String(r[map.order] ?? '').trim()), company: '' });
  }
  return validate(rows);
}

// ===== export =====
// Output columns (required order): التسلسل | اسم العميل | رقم الطلب. Order numbers stay text (keeps leading zeros).
const H = (r, i) => ({ 'التسلسل': i + 1, 'اسم العميل': r.name, 'رقم الطلب': r.order });
const safe = n => (n || 'export').replace(/[\\/:*?"<>|]/g, '_');
// Sheet direction (right-to-left) is a per-sheet XML attribute that SheetJS cannot write, so we patch the .xlsx zip with JSZip.
export const rtlXml = x => /<sheetViews>/.test(x) ? x.replace(/<sheetView(\s|\/)/, '<sheetView rightToLeft="1"$1') : x.replace(/(<dimension[^>]*\/>)/, '$1<sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>');
const loadJSZip = () => new Promise((ok, no) => { if (window.JSZip) return ok(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
const save = (blob, fn) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fn; a.click(); };
const loadExcelJS = () => new Promise((ok, no) => { if (window.ExcelJS) return ok(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'; s.onload = ok; s.onerror = () => no(new Error('تعذر تحميل مكتبة Excel')); document.head.append(s); });
// ExcelJS gives a real RTL sheet, borders, header color and print centering (SheetJS free cannot style cells).
export async function exportXlsx(rows, name) {
  await loadExcelJS();
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('JANA BEAUTY', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }], pageSetup: { paperSize: 9, orientation: 'portrait', horizontalCentered: true, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1', margins: { left: .5, right: .5, top: .75, bottom: .75, header: .3, footer: .3 } } });
  const w = f => Math.min(60, Math.max(16, ...rows.map(r => String(f(r)).length + 6)));
  ws.columns = [{ header: 'التسلسل', key: 'a', width: 10 }, { header: 'اسم العميل', key: 'b', width: w(r => r.name) }, { header: 'رقم الطلب', key: 'c', width: w(r => r.order) }];
  rows.forEach((r, i) => ws.addRow({ a: i + 1, b: r.name, c: String(r.order) })); // order stays text (leading zeros kept)
  ws.getColumn('c').numFmt = '@'; const bd = { style: 'thin', color: { argb: 'FF3A1D28' } };
  ws.eachRow((row, n) => { row.height = n === 1 ? 26 : 22; row.eachCell(c => { c.border = { top: bd, left: bd, bottom: bd, right: bd }; c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' }; c.font = { name: 'Arial', size: 12, bold: n === 1, color: { argb: n === 1 ? 'FFFFFFFF' : 'FF3A1D28' } }; if (n === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B1A2A' } }; }); });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = safe(name) + '.xlsx'; a.click();
}
export function exportCsv(rows, name) {
  const csv = '\ufeff' + XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(rows.map(H)));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = safe(name) + '.csv'; a.click();
}

// ===== history =====
// Saves metadata only (no customer data) to Supabase.
export async function saveHistory(filename, s, status = 'success') {
  return sb.from('se_processing_history').insert({ filename, total_rows: s.total, valid_records: s.valid, duplicate_records: s.dup, missing_records: s.miss, shipping_companies_count: s.companies, processing_status: status });
}

// ===== search =====
// Filters the currently loaded rows (in memory) by text + filters.
export function filterRows(rows, { q = '', company = '', mode = 'all' }) {
  q = q.trim().toLowerCase();
  return rows.map((r, i) => ({ ...r, i })).filter(r => !r.x && (!q || [r.name, r.order, r.company].some(v => v.toLowerCase().includes(q))) && (!company || r.company === company) && (mode === 'all' || (mode === 'dup' && r.dup) || (mode === 'miss' && r.miss) || (mode === 'valid' && !r.dup && !r.miss)));
}

// ===== notes =====
// Notes data access (private per user via RLS).
export const CATS = ['العمل', 'الأفكار', 'التذكيرات', 'المشاكل', 'أخرى'];
export const listNotes = () => sb.from('se_notes').select('*').order('is_pinned', { ascending: false }).order('created_at', { ascending: false });
export const addNote = n => sb.from('se_notes').insert(n);
export const updNote = (id, n) => sb.from('se_notes').update({ ...n, updated_at: new Date().toISOString() }).eq('id', id);
export const delNote = id => sb.from('se_notes').delete().eq('id', id);

// ===== reports =====
// Groups history rows by day / month.
export const by = (h, len) => { const g = {}; h.forEach(r => { const k = r.created_at.slice(0, len); g[k] = (g[k] || 0) + 1; }); return g; };

// ===== consumption =====
// Daily consumption = previous approved count - current approved count. Stock movements are NOT used.
const dd = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
export function calcConsumption(products, counts, items, start, end) {
  const ap = counts.filter(c => c.status === 'approved').sort((a, b) => a.count_date.localeCompare(b.count_date));
  const idx = ap.map((c, i) => i).filter(i => i > 0 && ap[i].count_date >= start && ap[i].count_date <= end);
  const out = { from: null, to: null, days: 0, rows: [], ok: false }; if (!idx.length) return out;
  const Q = new Map(items.map(i => [i.count_id + '|' + i.product_id, i.quantity])), q = (c, p) => { const v = Q.get(c.id + '|' + p.id); return v == null ? null : Number(v); };
  const first = ap[idx[0] - 1], last = ap[idx[idx.length - 1]];
  out.ok = true; out.from = first.count_date; out.to = last.count_date; out.days = dd(out.from, out.to);
  out.rows = products.map(p => {
    const s = q(first, p), e = q(last, p); if (!p.active && s == null && e == null) return null;
    let cons = 0, days = 0, valid = 0, warn = false;
    for (const i of idx) { const a = q(ap[i - 1], p), b = q(ap[i], p); if (a == null || b == null) continue; if (b > a) { warn = true; continue; } cons += a - b; days += dd(ap[i - 1].count_date, ap[i].count_date); valid++; }
    return { p, s, e, cons: valid ? cons : null, avg: days ? cons / days : null, warn, status: valid ? (warn ? 'check' : 'ok') : (warn ? 'check' : 'incomplete') };
  }).filter(Boolean);
  return out;
}
