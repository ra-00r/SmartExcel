// One function per page. app.html calls the one named in the URL hash (#dashboard, #notes ...).
import { sb, boot, $, esc, store, tbl, toast, readFile, sheetRows, extract, detect, REQUIRED, summary, groupBy, saveHistory, filterRows, exportXlsx, exportCsv, by, addNote, CATS, listNotes, updNote, delNote } from './lib.js';
export const pages = {};

pages['dashboard'] = async () => {
await boot('dashboard', 'الرئيسية', `<p>مرحباً بك 👋 — ${new Date().toLocaleDateString('ar-EG', { dateStyle: 'full' })} <a class=btn href=#excel-processing>رفع ملف Excel</a></p><div id=s class=cards></div>
<div class=grid><div class=card><h3>النشاط اليومي</h3><canvas id=c1></canvas></div><div class=card><h3>توزيع شركات الشحن (الملف الحالي)</h3><canvas id=c2></canvas></div></div>
<div class=card><h3>آخر العمليات</h3><div id=r></div></div>
<div class=card><h3>ملاحظة سريعة</h3><form id=q><input id=t placeholder="العنوان" required> <button>حفظ</button></form></div>
<p><a class=btn href=#history>السجل</a> <a class=btn href=#notes>الملاحظات</a> <a class=btn href=#reports>التقارير</a></p>`);
const h = (await sb.from('se_processing_history').select('*').order('created_at', { ascending: false })).data || [];
const nc = (await sb.from('se_notes').select('id', { count: 'exact', head: true })).count || 0;
const ok = h.filter(x => x.processing_status === 'success').length;
$('#s').innerHTML = [['الملفات', h.length], ['السجلات', h.reduce((a, x) => a + x.total_rows, 0)], ['ناجحة', ok], ['فاشلة', h.length - ok], ['الملاحظات', nc]].map(([a, b]) => `<div class=card><small>${a}</small><b>${b}</b></div>`).join('');
$('#r').innerHTML = tbl(['الملف', 'التاريخ', 'السجلات', 'الحالة'], h.slice(0, 5).map(x => [esc(x.filename), new Date(x.created_at).toLocaleString('ar-EG'), x.total_rows, x.processing_status === 'success' ? 'ناجحة' : 'فاشلة']));
const d = by(h, 10); new Chart($('#c1'), { type: 'bar', data: { labels: Object.keys(d), datasets: [{ label: 'عمليات', data: Object.values(d), backgroundColor: '#C6A16B' }] } });
const cur = store.get(), g = {}; (cur?.rows || []).forEach(r => g[r.company || '-'] = (g[r.company || '-'] || 0) + 1);
new Chart($('#c2'), { type: 'doughnut', data: { labels: Object.keys(g), datasets: [{ data: Object.values(g), backgroundColor: ['#17243A', '#C6A16B', '#EAE1D8', '#26344A', '#8a6d3b'] }] } });
$('#q').onsubmit = async e => { e.preventDefault(); const r = await addNote({ title: $('#t').value.trim(), category: 'أخرى' }); r.error ? toast('تعذر الحفظ', false) : (toast('تم حفظ الملاحظة'), e.target.reset()); };

};

pages['data-management'] = async () => {
await boot('data-management', 'إدارة البيانات', `<p class=note>🔎 البحث هنا في الملف الحالي فقط (وليس الملاحظات أو السجل).</p><div id=v></div>`);
const d = store.get(); const PS = 20; let st = { q: '', company: '', mode: 'all' }, sk = 'name', asc = 1, pg = 0; const sel = new Set();
if (!d) $('#v').innerHTML = '<p>لا توجد بيانات. ارفع ملفاً أولاً.</p>'; else {
  const cos = [...new Set(d.rows.map(r => r.company).filter(Boolean))];
  $('#v').innerHTML = `<p><input id=q placeholder="بحث بالاسم / رقم الطلب / الشركة"> <select id=co><option value="">كل الشركات</option>${cos.map(c => `<option>${esc(c)}</option>`).join('')}</select>
  <select id=m><option value=all>الكل</option><option value=dup>المكررة</option><option value=miss>الناقصة</option><option value=valid>الصحيحة فقط</option></select>
  <button id=rm>إزالة المحدد من التصدير</button> <button id=cl>مسح البيانات</button> <span id=n></span></p><div id=t></div><p id=pgs></p>`;
  const draw = () => {
    const L = filterRows(d.rows, st).sort((a, b) => a[sk].localeCompare(b[sk], 'ar') * asc), pages = Math.max(1, Math.ceil(L.length / PS)); pg = Math.min(pg, pages - 1);
    $('#n').textContent = `النتائج: ${L.length}`;
    $('#t').innerHTML = tbl([`<input type=checkbox id=all>`, '<a data-s=name>اسم العميل</a>', '<a data-s=order>رقم الطلب</a>', '<a data-s=company>شركة الشحن</a>'], L.slice(pg * PS, pg * PS + PS).map(r => [`<input type=checkbox data-i=${r.i} ${sel.has(r.i) ? 'checked' : ''}>`, esc(r.name), (r.dup ? '⚠ ' : '') + esc(r.order), esc(r.company)]));
    $('#pgs').innerHTML = `<button id=pv>السابق</button> ${pg + 1} / ${pages} <button id=nx>التالي</button>`;
    $('#pv').onclick = () => { pg = Math.max(0, pg - 1); draw(); }; $('#nx').onclick = () => { pg = Math.min(pages - 1, pg + 1); draw(); };
    document.querySelectorAll('[data-s]').forEach(a => a.onclick = () => { asc = sk === a.dataset.s ? -asc : 1; sk = a.dataset.s; draw(); });
    document.querySelectorAll('[data-i]').forEach(c => c.onchange = () => c.checked ? sel.add(+c.dataset.i) : sel.delete(+c.dataset.i));
    $('#all').onchange = e => { L.forEach(r => e.target.checked ? sel.add(r.i) : sel.delete(r.i)); draw(); };
  };
  $('#q').oninput = e => { st.q = e.target.value; pg = 0; draw(); }; $('#co').onchange = e => { st.company = e.target.value; pg = 0; draw(); }; $('#m').onchange = e => { st.mode = e.target.value; pg = 0; draw(); };
  $('#rm').onclick = () => { sel.forEach(i => d.rows[i].x = true); sel.clear(); store.set(d); toast('تمت الإزالة من التصدير'); draw(); };
  $('#cl').onclick = () => { if (confirm('مسح بيانات المعالجة الحالية؟')) { store.clear(); location.reload(); } };
  draw();
}

};

pages['excel-processing'] = async () => {
await boot('excel-processing', 'معالجة Excel', `<div id=dz class=drop>اسحب ملف XLSX / XLS / CSV هنا أو <input type=file id=fi accept=".xlsx,.xls,.csv"></div><div id=o></div><p class=card>ملاحظة سريعة: <input id=qn> <button id=qb>حفظ</button></p>`);
let wb, file, aoa, map;
async function load(f) {
  try { $('#o').textContent = 'جارٍ المعالجة...'; file = f; wb = await readFile(f); sheet(wb.SheetNames[0]); }
  catch (e) { $('#o').innerHTML = `<p class=err>${esc(e.message)}</p>`; toast(e.message, false); await saveHistory(f.name, { total: 0, valid: 0, dup: 0, miss: 0, companies: 0 }, 'failed'); }
}
function sheet(n) {
  aoa = sheetRows(wb, n); if (aoa.length < 2) throw new Error('الورقة فارغة أو لا تحتوي بيانات.');
  map = detect(aoa[0]); const bad = Object.values(map).some(i => i < 0);
  const opt = k => `<select data-k=${k}>${aoa[0].map((h, i) => `<option value=${i} ${map[k] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select>`;
  $('#o').innerHTML = `<p>الورقة: <select id=sh>${wb.SheetNames.map(s => `<option ${s === n ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></p>
  ${bad ? '<p class=err>لم يتم العثور على بعض الأعمدة تلقائياً — اختر الأعمدة يدوياً:</p>' : ''}
  <p>${Object.entries(REQUIRED).map(([k, t]) => `${t}: ${opt(k)}`).join(' ')} <button id=go>عرض المعاينة</button></p><div id=p></div>`;
  $('#sh').onchange = e => sheet(e.target.value);
  document.querySelectorAll('[data-k]').forEach(s => s.onchange = () => map[s.dataset.k] = +s.value);
  $('#go').onclick = preview; if (!bad) preview();
}
function preview() {
  if (new Set(Object.values(map)).size < 3) return toast('اختر ثلاثة أعمدة مختلفة', false);
  const rows = extract(aoa, map), s = summary(rows);
  $('#p').innerHTML = `<div class=cards>${[['إجمالي الصفوف', s.total], ['السجلات الصحيحة', s.valid], ['الطلبات المكررة', s.dup], ['البيانات الناقصة', s.miss], ['شركات الشحن', s.companies]].map(([a, b]) => `<div class=card><small>${a}</small><b>${b}</b></div>`).join('')}</div>
  ${tbl(['اسم العميل', 'رقم الطلب', 'شركة الشحن'], rows.slice(0, 50).map(r => [esc(r.name) || '<i class=err>ناقص</i>', (r.dup ? '⚠ ' : '') + (esc(r.order) || '<i class=err>ناقص</i>'), esc(r.company) || '<i class=err>ناقص</i>']))}<small>معاينة أول 50 صفاً. كل الصفوف محفوظة للمراجعة.</small><p><button id=ok>اعتماد المعالجة</button></p>`;
  $('#ok').onclick = async () => { store.set({ file: file.name, rows }); const r = await saveHistory(file.name, s); r.error ? toast('تم الاعتماد محلياً لكن تعذر حفظ السجل', false) : toast('تمت المعالجة بنجاح ✔'); };
}
$('#fi').onchange = e => e.target.files[0] && load(e.target.files[0]);
$('#dz').ondragover = e => e.preventDefault(); $('#dz').ondrop = e => { e.preventDefault(); load(e.dataTransfer.files[0]); };

$('#qb').onclick=async()=>{const t=$('#qn').value.trim();if(!t)return;const r=await addNote({title:t,category:'العمل'});r.error?toast('تعذر الحفظ',false):(toast('تم حفظ الملاحظة'),$('#qn').value='');};

};

pages['export-center'] = async () => {
await boot('export-center', 'مركز التصدير', '<div id=v></div>');
const d = store.get(); if (!d) $('#v').textContent = 'لا توجد بيانات. ارفع ملفاً أولاً.'; else {
  const sel = () => d.rows.filter(r => !r.x), nm = () => $('#fn').value.trim() || 'smartexcel';
  $('#v').innerHTML = `<p>اسم الملف: <input id=fn value="${esc(d.file.replace(/\.[^.]+$/, ''))}_extracted"></p>
  <p><button id=a>Excel: كل السجلات (${d.rows.length})</button> <button id=s>Excel: المحدد فقط (${sel().length})</button> <button id=c>CSV</button> <button id=p>ملف لكل شركة شحن</button></p><h3>معاينة</h3>${tbl(['اسم العميل', 'رقم الطلب', 'شركة الشحن'], d.rows.slice(0, 10).map(r => [esc(r.name), esc(r.order), esc(r.company)]))}`;
  $('#a').onclick = () => { exportXlsx(d.rows, nm()); toast('تم التنزيل ✔'); }; $('#s').onclick = () => { exportXlsx(sel(), nm()); toast('تم التنزيل ✔'); };
  $('#c').onclick = () => { exportCsv(sel(), nm()); toast('تم التنزيل ✔'); };
  $('#p').onclick = () => { const g = groupBy(sel()); Object.keys(g).forEach((k, i) => setTimeout(() => exportXlsx(g[k], nm() + '_' + k), i * 400)); toast('جارٍ تنزيل الملفات (قد يطلب المتصفح السماح بتنزيلات متعددة)'); };
}

};

pages['history'] = async () => {
await boot('history', 'سجل العمليات', `<p><input id=q placeholder="بحث باسم الملف"> <input type=date id=dt> <select id=st><option value="">كل الحالات</option><option value=success>ناجحة</option><option value=failed>فاشلة</option></select></p><div id=t></div>`);
let h = []; const draw = () => {
  const q = $('#q').value.toLowerCase(), dt = $('#dt').value, st = $('#st').value;
  $('#t').innerHTML = tbl(['الملف', 'التاريخ', 'الصفوف', 'صحيحة', 'مكررة', 'ناقصة', 'الشركات', 'الحالة', ''], h.filter(r => r.filename.toLowerCase().includes(q) && (!dt || r.created_at.startsWith(dt)) && (!st || r.processing_status === st)).map(r => [esc(r.filename), new Date(r.created_at).toLocaleString('ar-EG'), r.total_rows, r.valid_records, r.duplicate_records, r.missing_records, r.shipping_companies_count, r.processing_status === 'success' ? 'ناجحة' : 'فاشلة', `<button data-d=${r.id}>حذف</button>`]));
  document.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { if (!confirm('حذف هذا السجل؟')) return; const e = (await sb.from('se_processing_history').delete().eq('id', b.dataset.d)).error; if (e) return toast('تعذر الحذف', false); h = h.filter(x => x.id !== b.dataset.d); toast('تم الحذف'); draw(); });
};
h = (await sb.from('se_processing_history').select('*').order('created_at', { ascending: false })).data || []; draw();
['#q', '#dt', '#st'].forEach(s => $(s).oninput = draw);

};

pages['notes'] = async () => {
await boot('notes', 'الملاحظات والتذكيرات', `<form id=f class=card><input type=hidden id=id><input id=t placeholder="العنوان" required maxlength=120> <select id=c>${CATS.map(c => `<option>${c}</option>`).join('')}</select> <input type=datetime-local id=r title="تذكير"><br><textarea id=b placeholder="المحتوى"></textarea><button>حفظ</button></form>
<p><input id=q placeholder="بحث"> <select id=fc><option value="">كل التصنيفات</option>${CATS.map(c => `<option>${c}</option>`).join('')}</select> <button id=so>الأحدث/الأقدم</button></p><div id=l class=grid></div>`);
let N = [], rev = false; const load = async () => { const r = await listNotes(); if (r.error) return toast('تعذر تحميل الملاحظات', false); N = r.data; draw(); };
function draw() {
  const q = $('#q').value.toLowerCase(), c = $('#fc').value; let L = N.filter(n => (!c || n.category === c) && (n.title + (n.content || '')).toLowerCase().includes(q)); if (rev) L = [...L].reverse();
  $('#l').innerHTML = L.map(n => `<div class="card ${n.is_pinned ? 'pin' : ''}"><span class=tag>${esc(n.category)}</span> ${n.is_pinned ? '📌' : ''}<h4>${esc(n.title)}</h4><p>${esc(n.content)}</p><small>${new Date(n.created_at).toLocaleDateString('ar-EG')}${n.reminder_date ? ' ⏰ ' + new Date(n.reminder_date).toLocaleString('ar-EG') : ''}</small><br><button data-p=${n.id}>تثبيت</button> <button data-e=${n.id}>تعديل</button> <button data-d=${n.id}>حذف</button></div>`).join('') || 'لا توجد ملاحظات';
  const f = (a, fn) => document.querySelectorAll(`[data-${a}]`).forEach(b => b.onclick = () => fn(N.find(n => n.id === b.dataset[a])));
  f('p', async n => { await updNote(n.id, { is_pinned: !n.is_pinned }); load(); });
  f('e', n => { $('#id').value = n.id; $('#t').value = n.title; $('#b').value = n.content || ''; $('#c').value = n.category; $('#r').value = n.reminder_date ? n.reminder_date.slice(0, 16) : ''; scrollTo(0, 0); });
  f('d', async n => { if (confirm('حذف الملاحظة؟')) { await delNote(n.id); toast('تم الحذف'); load(); } });
}
$('#f').onsubmit = async e => { e.preventDefault(); const n = { title: $('#t').value.trim(), content: $('#b').value, category: $('#c').value, reminder_date: $('#r').value ? new Date($('#r').value).toISOString() : null }; if (!n.title) return;
  const r = $('#id').value ? await updNote($('#id').value, n) : await addNote(n); r.error ? toast('فشل الحفظ', false) : (toast('تم الحفظ ✔'), e.target.reset(), $('#id').value = '', load()); };
['#q', '#fc'].forEach(s => $(s).oninput = draw); $('#so').onclick = () => { rev = !rev; draw(); }; load();

};

pages['reports'] = async () => {
await boot('reports', 'التقارير', `<p>من <input type=date id=f> إلى <input type=date id=t> <button id=pr>طباعة</button> <button id=cv>تصدير CSV</button></p><div id=s class=cards></div><div class=card><canvas id=c></canvas></div><h3>شهرياً</h3><div id=m></div><h3>شركات الشحن (الملف الحالي)</h3><div id=g></div>`);
const all = (await sb.from('se_processing_history').select('*').order('created_at')).data || []; let ch;
const draw = () => {
  const f = $('#f').value, t = $('#t').value, h = all.filter(r => (!f || r.created_at.slice(0, 10) >= f) && (!t || r.created_at.slice(0, 10) <= t)), ok = h.filter(r => r.processing_status === 'success').length;
  $('#s').innerHTML = [['الملفات', h.length], ['السجلات', h.reduce((a, r) => a + r.total_rows, 0)], ['ناجحة', ok], ['فاشلة', h.length - ok]].map(([a, b]) => `<div class=card><small>${a}</small><b>${b}</b></div>`).join('');
  const d = by(h, 10); ch?.destroy(); ch = new Chart($('#c'), { type: 'line', data: { labels: Object.keys(d), datasets: [{ label: 'نشاط يومي', data: Object.values(d), borderColor: '#C6A16B' }] } });
  $('#m').innerHTML = tbl(['الشهر', 'العمليات'], Object.entries(by(h, 7)));
  $('#cv').onclick = () => exportCsv(h.map(r => ({ الملف: r.filename, التاريخ: r.created_at, الصفوف: r.total_rows, صحيحة: r.valid_records, مكررة: r.duplicate_records, ناقصة: r.missing_records, الحالة: r.processing_status })), 'smartexcel-report', true);
};
const d = store.get(), g = {}; (d?.rows || []).forEach(r => g[r.company || '-'] = (g[r.company || '-'] || 0) + 1); $('#g').innerHTML = tbl(['الشركة', 'الطلبات'], Object.entries(g).map(([a, b]) => [esc(a), b]));
$('#pr').onclick = () => print(); ['#f', '#t'].forEach(s => $(s).onchange = draw); draw();

};

pages['settings'] = async () => {
const u = await boot('settings', 'الإعدادات', `<div class=card><p>البريد: <span id=em></span></p><p>الاسم: <input id=fn></p><p>الثيم: <select id=th><option value=light>فاتح</option><option value=dark>داكن</option></select></p><p>صيغة التصدير الافتراضية: <select id=ef><option>xlsx</option><option>csv</option></select></p><p>صيغة التاريخ: <select id=df><option value=ar-EG>ar-EG</option><option value=en-GB>en-GB</option></select></p><p><small>الأعمدة الافتراضية ثابتة: اسم العميل، رقم الطلب، شركة الشحن.</small></p><button id=sv>حفظ</button> <button id=lo2>تسجيل الخروج</button></div>`);
$('#em').textContent = u.email; $('#th').value = localStorage.getItem('theme') || 'light';
const p = (await sb.from('se_user_preferences').select('*').maybeSingle()).data, pr = (await sb.from('se_profiles').select('*').maybeSingle()).data;
if (p) { $('#th').value = p.theme; $('#ef').value = p.default_export_format; $('#df').value = p.preferred_date_format; } $('#fn').value = pr?.full_name || '';
$('#sv').onclick = async () => { localStorage.setItem('theme', $('#th').value); document.documentElement.dataset.theme = $('#th').value;
  const a = await sb.from('se_user_preferences').upsert({ user_id: u.id, theme: $('#th').value, default_export_format: $('#ef').value, preferred_date_format: $('#df').value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  const b = await sb.from('se_profiles').upsert({ id: u.id, full_name: $('#fn').value.trim() }); (a.error || b.error) ? toast('تعذر الحفظ', false) : toast('تم الحفظ ✔'); };
$('#lo2').onclick = () => $('#lo').click();

};

pages['shipping-companies'] = async () => {
await boot('shipping-companies', 'شركات الشحن', '<div id=v></div><div id=d></div>');
const d = store.get(); if (!d) $('#v').textContent = 'لا توجد بيانات. ارفع ملفاً أولاً.'; else {
  const g = groupBy(d.rows), names = Object.keys(g).sort((a, b) => g[b].length - g[a].length);
  $('#v').innerHTML = tbl(['الشركة', 'الطلبات', 'النسبة', ''], names.map((n, i) => [esc(n), g[n].length, (g[n].length / d.rows.length * 100).toFixed(1) + '%', `<button data-v=${i}>عرض</button> <button data-e=${i}>تصدير</button>`]));
  document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { const n = names[b.dataset.v]; $('#d').innerHTML = `<h3>${esc(n)}</h3>` + tbl(['اسم العميل', 'رقم الطلب'], g[n].map(r => [esc(r.name), esc(r.order)])); });
  document.querySelectorAll('[data-e]').forEach(b => b.onclick = () => exportXlsx(g[names[b.dataset.e]], names[b.dataset.e]));
}

};

pages['tools'] = async () => {
await boot('tools', 'الأدوات الإضافية', `<p>ارفع ملفاً لفحصه (محلياً): <input type=file id=fi accept=".xlsx,.xls,.csv"></p><div id=o></div>`);
$('#fi').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; const o = $('#o');
  try {
    const wb = await readFile(f); let h = `<div class=card><h3>فاحص الأعمدة والمدقق</h3><p>الصيغة سليمة ✔ — الأوراق: ${wb.SheetNames.map(esc).join('، ')}</p>`;
    const aoa = sheetRows(wb, wb.SheetNames[0]); if (aoa.length < 2) throw new Error('الملف لا يحتوي بيانات.');
    const map = detect(aoa[0]); h += `<p>الأعمدة: ${aoa[0].map(esc).join(' | ')}</p><p>${Object.entries(REQUIRED).map(([k, t]) => `${t}: ${map[k] >= 0 ? '✔' : '<b class=err>غير موجود</b>'}`).join(' — ')}</p></div>`;
    if (Object.values(map).some(i => i < 0)) { o.innerHTML = h; return; }
    const rows = extract(aoa, map), s = summary(rows), g = groupBy(rows), cnt = {}; rows.filter(r => r.dup).forEach(r => cnt[r.order] = (cnt[r.order] || 0) + 1);
    h += `<div class=card><h3>المكررات (${s.dup})</h3>${tbl(['رقم الطلب', 'التكرار'], Object.entries(cnt).map(([a, b]) => [esc(a), b]))}</div>`;
    h += `<div class=card><h3>البيانات الناقصة</h3><p>اسم ناقص: ${rows.filter(r => !r.name).length} — رقم ناقص: ${rows.filter(r => !r.order).length} — شركة ناقصة: ${rows.filter(r => !r.company).length}</p></div>`;
    h += `<div class=card><h3>التجميع حسب الشركة</h3>${tbl(['الشركة', 'الطلبات'], Object.entries(g).map(([a, b]) => [esc(a), b.length]))}</div>`; o.innerHTML = h;
  } catch (err) { o.innerHTML = `<p class=err>${esc(err.message)}</p>`; }
};

};
