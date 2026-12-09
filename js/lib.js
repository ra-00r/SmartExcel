// SmartExcel shared library: Supabase client, page shell, Excel processing, export, search, notes, history helpers.

// ===== supabase =====
// Creates the single Supabase client used by every page.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
export const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// ===== app =====
// Shared helpers: page shell (sidebar/topbar/theme), auth guard, toast, session data store, table builder.
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function toast(m, ok = true) { const t = document.createElement('div'); t.className = 'toast ' + (ok ? 'ok' : 'err'); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 3500); }
// Customer rows live only in sessionStorage (this browser tab). Never sent to Supabase.
export const store = { get: () => JSON.parse(sessionStorage.getItem('se') || 'null'), set: v => sessionStorage.setItem('se', JSON.stringify(v)), clear: () => sessionStorage.removeItem('se') };
export const tbl = (heads, rows) => `<div class=tw><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan=${heads.length}>لا توجد بيانات</td></tr>`}</tbody></table></div>`;
const NAV = [['dashboard', 'الرئيسية'], ['excel-processing', 'معالجة Excel'], ['data-management', 'إدارة البيانات'], ['shipping-companies', 'شركات الشحن'], ['export-center', 'مركز التصدير'], ['history', 'سجل العمليات'], ['reports', 'التقارير'], ['notes', 'الملاحظات والتذكيرات'], ['tools', 'الأدوات الإضافية'], ['settings', 'الإعدادات']];
export async function boot(page, title, body) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.href = 'login.html'; throw new Error('no session'); }
  document.documentElement.dataset.theme = localStorage.getItem('theme') || 'light';
  document.body.innerHTML = `<aside class=side><h2>SmartExcel</h2>${NAV.map(([id, t]) => `<a href="#${id}" class="${id === page ? 'on' : ''}">${t}</a>`).join('')}</aside>
  <main><header><b>${title}</b><span><button id=th>◐ الوضع</button> <button id=lo>خروج</button></span></header><section>${body}</section>
  <p class=priv>🔒 خصوصيتك: تتم معالجة ملفات Excel داخل المتصفح فقط. لا يتم رفع أسماء العملاء أو أرقام الطلبات أو الملفات. يُحفظ فقط سجل المعالجة والملاحظات والتفضيلات.</p></main>`;
  $('#th').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); };
  $('#lo').onclick = async () => { await sb.auth.signOut(); store.clear(); location.href = 'login.html'; };
  return session.user;
}

// ===== column-detector =====
// Finds the 3 required columns in the header row (exact Arabic name first, then partial match).
export const REQUIRED = { name: 'اسم العميل', order: 'رقم الطلب', company: 'شركة الشحن' };
export function detect(headers) {
  const h = headers.map(x => String(x).trim()), out = {};
  for (const [k, n] of Object.entries(REQUIRED)) { let i = h.indexOf(n); if (i < 0) i = h.findIndex(x => x.includes(n)); out[k] = i; }
  return out;
}

// ===== duplicate-checker =====
// Marks each row: dup (repeated order number) and miss (any of the 3 fields empty). Nothing is dropped.
export function validate(rows) {
  const seen = {}; rows.forEach(r => { if (r.order) seen[r.order] = (seen[r.order] || 0) + 1; });
  rows.forEach(r => { r.dup = !!r.order && seen[r.order] > 1; r.miss = !r.name || !r.order || !r.company; });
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
export function extract(aoa, map) {
  const rows = [];
  for (const r of aoa.slice(1)) {
    if (r.every(c => String(c).trim() === '')) continue; // ignore empty rows
    rows.push({ name: String(r[map.name] ?? '').trim(), order: String(r[map.order] ?? '').trim(), company: String(r[map.company] ?? '').trim() });
  }
  return validate(rows);
}

// ===== export =====
// Builds new files with exactly 3 columns and downloads them straight to the device.
const H = r => ({ 'اسم العميل': r.name, 'رقم الطلب': r.order, 'شركة الشحن': r.company });
const safe = n => (n || 'export').replace(/[\\/:*?"<>|]/g, '_');
export function exportXlsx(rows, name) {
  const ws = XLSX.utils.json_to_sheet(rows.map(H)); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'SmartExcel'); XLSX.writeFile(wb, safe(name) + '.xlsx');
}
export function exportCsv(rows, name, extra) {
  const csv = '\ufeff' + XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(extra ? rows : rows.map(H)));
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
