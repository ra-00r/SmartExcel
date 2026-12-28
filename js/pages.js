// One function per page. app.html calls the one named in the URL hash (#dashboard, #inventory ...).
import { sb, boot, $, esc, tbl, toast, readFile, sheetRows, extract, detect, summary, saveHistory, exportXlsx, exportCsv, addNote, updNote, delNote, CATS, today, compressImage, calcConsumption } from './lib.js';
import { inventoryPdf, consumptionPdf } from './pdf.js';
export const pages = {};
const D = s => s ? new Date(s).toLocaleString('ar-EG') : '';
const thumb = p => p.image_data ? `<img class=th data-z src="${p.image_data}">` : '<span class=noimg>بدون صورة</span>';
const logo = () => sessionStorage.getItem('logo') || '';
const all = async t => (await sb.from(t).select('*')).data || [];
const fail = (e, m = 'حدث خطأ') => { toast(m + (e?.message ? ': ' + e.message : ''), false); };
const lowRows = (prods, qmap) => prods.filter(p => p.active && qmap[p.id] != null && qmap[p.id] <= p.min_stock);
async function pdfSave(doc, name) { doc.save(name); }
async function invPdf(date, products, qmap) {
  const rows = products.filter(p => p.active || qmap[p.id] != null).map(p => ({ code: p.code, name: p.name, image: p.image_data, qty: qmap[p.id] ?? null, min: p.min_stock }));
  await pdfSave(await inventoryPdf({ logo: logo(), date, rows }), `جرد-المخزون-${date}.pdf`);
}

pages.dashboard = async () => {
  const u = await boot('dashboard', 'الرئيسية', `<p id=w></p><div id=s class=cards></div><div class=grid><div class=card><h3>تنبيهات المخزون المنخفض</h3><div id=lw></div></div><div class=card><h3>اختصارات</h3><div class=row><a class=btn href=#excel-processing>معالجة Excel</a><a class=btn href=#inventory>جرد جديد</a><a class=btn href=#notes>الملاحظات</a><a class=btn href=#reports>التقارير</a></div></div></div>`);
  const [pr, hc, rem, cnt, prods] = await Promise.all([sb.from('se_profiles').select('full_name').maybeSingle(), sb.from('se_processing_history').select('id', { count: 'exact', head: true }).eq('processing_status', 'success'), sb.from('se_notes').select('reminder_date').not('reminder_date', 'is', null).eq('reminder_done', false), sb.from('se_counts').select('*').eq('status', 'approved').order('count_date', { ascending: false }).limit(1), sb.from('se_products').select('*').eq('active', true)]);
  $('#w').textContent = `مرحباً ${pr.data?.full_name || ''} 👋  ${new Date().toLocaleDateString('ar-EG', { dateStyle: 'full' })}`;
  const last = cnt.data?.[0], P = prods.data || [], late = (rem.data || []).filter(r => new Date(r.reminder_date) < new Date()).length; let q = {}, low = [];
  if (last) { const it = (await sb.from('se_count_items').select('*').eq('count_id', last.id)).data || []; it.forEach(i => q[i.product_id] = i.quantity); low = lowRows(P, q); }
  const cd = (a, b, c = '') => `<div class=card><small>${a}</small><b>${b}</b><small>${c}</small></div>`;
  $('#s').innerHTML = cd('ملفات Excel المعالجة', hc.count || 0) + cd('التذكيرات الحالية', (rem.data || []).length, late ? `<span class=err>منها ${late} متأخر</span>` : '') + cd('آخر جرد', last ? last.count_date : '—') + cd('حالة المخزون', last ? `${P.length - low.length} / ${P.length}` : '—', last ? 'منتج بمخزون كافٍ' : 'لا يوجد جرد معتمد');
  $('#lw').innerHTML = !last ? 'لا يوجد جرد معتمد بعد.' : low.length ? low.slice(0, 6).map(p => `<p class=low>${esc(p.name)} — ${q[p.id]} <small>Low stock</small></p>`).join('') + (low.length > 6 ? `<a href=#inventory>و ${low.length - 6} أخرى</a>` : '') : 'لا توجد منتجات منخفضة المخزون ✔';
};

pages['excel-processing'] = async () => {
  await boot('excel-processing', 'معالجة Excel', `<div id=dz class=drop>اسحب الملف هنا (XLSX / XLS / CSV) أو <input type=file id=fi accept=".xlsx,.xls,.csv"></div><div id=o></div><div class=card><div class=row><b>ملاحظة سريعة</b><input id=qn> <button id=qb>حفظ</button></div></div>`);
  let wb, file, aoa, map, rows = [], saved = false;
  const load = async f => { try { $('#o').textContent = 'جارٍ المعالجة...'; file = f; saved = false; wb = await readFile(f); sheet(wb.SheetNames[0]); } catch (e) { $('#o').innerHTML = `<p class=err>${esc(e.message)}</p>`; toast(e.message, false); saveHistory(f.name, { total: 0, valid: 0, dup: 0, miss: 0, companies: 0 }, 'failed'); } };
  function sheet(n) {
    aoa = sheetRows(wb, n); if (aoa.length < 2) throw new Error('الملف فارغ أو لا يحتوي بيانات.'); map = detect(aoa[0]);
    const opt = k => `<select data-k=${k}><option value=-1>— اختر —</option>${aoa[0].map((h, i) => `<option value=${i} ${map[k] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select>`;
    $('#o').innerHTML = `<div class=card><div class=row>${wb.SheetNames.length > 1 ? `الورقة: <select id=sh>${wb.SheetNames.map(s => `<option ${s === n ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>` : ''} اسم العميل: ${opt('name')} رقم الطلب: ${opt('order')} <button id=go class=sec>تحديث</button></div></div><div id=p></div>`;
    if ($('#sh')) $('#sh').onchange = e => { try { sheet(e.target.value); } catch (x) { toast(x.message, false); } };
    document.querySelectorAll('[data-k]').forEach(s => s.onchange = () => { map[s.dataset.k] = +s.value; build(); }); $('#go').onclick = build; build();
  }
  function build() {
    if (map.name < 0 || map.order < 0 || map.name === map.order) { $('#p').innerHTML = '<p class=err>لم يتم التعرف على عمودَي اسم العميل ورقم الطلب. اخترهما من القوائم أعلاه.</p>'; return; }
    rows = extract(aoa, map); const s = summary(rows);
    $('#p').innerHTML = `<div class=cards><div class=card><small>عدد الصفوف</small><b>${s.total}</b></div><div class=card><small>بيانات ناقصة</small><b>${s.miss}</b></div><div class=card><small>أرقام طلبات مكررة</small><b>${s.dup}</b></div></div>
    <div class=card><div class=row><input id=q placeholder="بحث باسم العميل أو رقم الطلب"> <span id=n></span></div><div id=t></div>
    <div class=row><input id=fn value="${esc(file.name.replace(/\.[^.]+$/, ''))}_معالج"><button id=ex>تصدير Excel</button><button id=cv class=sec>تصدير CSV</button></div></div>`;
    const draw = () => { const q = $('#q').value.trim().toLowerCase(), L = rows.map((r, i) => ({ ...r, i })).filter(r => !q || r.name.toLowerCase().includes(q) || r.order.toLowerCase().includes(q)); $('#n').textContent = `النتائج: ${L.length}`;
      $('#t').innerHTML = tbl(['التسلسل', 'اسم العميل', 'رقم الطلب'], L.slice(0, 100).map(r => [r.i + 1, esc(r.name) || '<i class=err>ناقص</i>', (r.dup ? '⚠ ' : '') + (esc(r.order) || '<i class=err>ناقص</i>')])) + (L.length > 100 ? '<small>معاينة أول 100 نتيجة (التصدير يشمل كل الصفوف).</small>' : ''); };
    $('#q').oninput = draw; draw();
    const done = async () => { if (!saved) { saved = true; const r = await saveHistory(file.name, s); if (r.error) toast('تم التصدير، لكن تعذر حفظ السجل', false); } };
    $('#ex').onclick = async () => { try { exportXlsx(rows, $('#fn').value.trim() || 'JANA'); toast('تمت المعالجة والتصدير بنجاح ✔'); await done(); } catch (e) { fail(e, 'فشل التصدير'); } };
    $('#cv').onclick = async () => { try { exportCsv(rows, $('#fn').value.trim() || 'JANA'); toast('تم التصدير ✔'); await done(); } catch (e) { fail(e, 'فشل التصدير'); } };
  }
  $('#fi').onchange = e => e.target.files[0] && load(e.target.files[0]); $('#dz').ondragover = e => e.preventDefault(); $('#dz').ondrop = e => { e.preventDefault(); load(e.dataTransfer.files[0]); };
  $('#qb').onclick = async () => { const t = $('#qn').value.trim(); if (!t) return; const r = await addNote({ title: t, category: 'العمل' }); r.error ? toast('تعذر الحفظ', false) : (toast('تم حفظ الملاحظة'), $('#qn').value = ''); };
};

pages.products = async () => {
  await boot('products', 'إدارة المنتجات', `<form id=f class=card><input type=hidden id=id><div class=row><input id=cd placeholder="رقم / كود المنتج" required><input id=nm placeholder="اسم المنتج" required style="min-width:240px"><label>الحد الأدنى <input id=mn type=number min=0 value=0 class=qty></label></div>
  <div class=row><label>الصورة <input type=file id=im accept="image/*"></label><input id=iu placeholder="أو رابط صورة من المتجر" style="min-width:240px"><span id=pv></span></div><div class=row><button>حفظ المنتج</button><button type=button id=cx class=sec hidden>إلغاء</button></div></form><div class=card><input id=q placeholder="بحث بالاسم أو الرقم"><div id=l></div></div>`);
  let P = [], img = null; const reset = () => { $('#f').reset(); $('#id').value = ''; img = null; $('#pv').innerHTML = ''; $('#cx').hidden = true; };
  const draw = () => { const q = $('#q').value.trim().toLowerCase();
    $('#l').innerHTML = tbl(['الرقم', 'الصورة', 'الاسم', 'الحد الأدنى', 'الحالة', ''], P.filter(p => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)).map(p => [esc(p.code), thumb(p), esc(p.name), p.min_stock, p.active ? 'نشط' : '<span class=tag>مؤرشف</span>', `<button class="sm sec" data-e=${p.id}>تعديل</button> <button class="sm sec" data-a=${p.id}>${p.active ? 'أرشفة' : 'تنشيط'}</button>`]));
    document.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { const p = P.find(x => x.id === b.dataset.e); $('#id').value = p.id; $('#cd').value = p.code; $('#nm').value = p.name; $('#mn').value = p.min_stock; img = p.image_data; $('#pv').innerHTML = img ? `<img class=th src="${img}">` : ''; $('#cx').hidden = false; scrollTo(0, 0); });
    document.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { const p = P.find(x => x.id === b.dataset.a); const r = await sb.from('se_products').update({ active: !p.active }).eq('id', p.id); r.error ? fail(r.error) : load(); }); };
  const load = async () => { P = (await sb.from('se_products').select('*').order('created_at')).data || []; draw(); };
  $('#im').onchange = async e => { try { img = await compressImage(e.target.files[0]); $('#pv').innerHTML = `<img class=th src="${img}">`; } catch (x) { fail(x); } };
  $('#iu').onchange = async e => { try { const r = await fetch(e.target.value.trim()); if (!r.ok) throw 0; img = await compressImage(await r.blob()); $('#pv').innerHTML = `<img class=th src="${img}">`; } catch { toast('تعذر جلب الصورة من الرابط (قيود المتصفح). ارفعها يدوياً.', false); } };
  $('#f').onsubmit = async e => { e.preventDefault(); const row = { code: $('#cd').value.trim(), name: $('#nm').value.trim(), min_stock: +$('#mn').value || 0, image_data: img }; if (!row.code || !row.name) return;
    const r = $('#id').value ? await sb.from('se_products').update(row).eq('id', $('#id').value) : await sb.from('se_products').insert(row);
    if (r.error) return toast(r.error.code === '23505' ? 'رقم المنتج مستخدم مسبقاً' : 'تعذر الحفظ: ' + r.error.message, false); toast('تم الحفظ ✔'); reset(); load(); };
  $('#cx').onclick = reset; $('#q').oninput = draw; load();
};

pages.inventory = async () => {
  await boot('inventory', 'جرد المخزون', `<div class=card><div class=row><label>تاريخ الجرد <input type=date id=d></label><input id=q placeholder="بحث بالاسم أو الرقم"><select id=so><option value=ord>الترتيب الافتراضي</option><option value=name>الاسم</option><option value=code>الرقم</option><option value=miss>غير المدخلة أولاً</option></select><span id=st></span></div><div class=row><button id=sv>حفظ مسودة</button><button id=ap>حفظ واعتماد الجرد</button><button id=pd class=sec>تصدير PDF</button></div></div><div class=card><div id=t></div></div>
  <div class=card><h3>تسجيل حركة مخزون</h3><form id=mf class=row><select id=mp required></select><select id=mk><option value=in>وارد</option><option value=return>مرتجع</option><option value=adjust>تسوية (+/−)</option></select><input id=mq type=number step=any placeholder="الكمية" required class=qty><input id=md type=date><input id=mt placeholder="ملاحظة"><button>تسجيل</button></form><div id=ml></div></div><div class=card><h3>سجلات الجرد السابقة</h3><div id=pv></div></div>`);
  let P = [], cnt = null, Q = {}, locked = false; $('#d').value = today(); $('#md').value = today();
  const miss = () => P.filter(p => p.active && (Q[p.id] == null)).length;
  const status = () => $('#st').innerHTML = (locked ? '<span class=tag>معتمد</span> ' : cnt ? '<span class=tag>مسودة</span> ' : '') + (miss() ? `<span class=err>بدون كمية: ${miss()}</span>` : '✔ كل الكميات مدخلة');
  async function loadCount() { cnt = (await sb.from('se_counts').select('*').eq('count_date', $('#d').value).maybeSingle()).data; Q = {}; if (cnt) (await sb.from('se_count_items').select('*').eq('count_id', cnt.id)).data.forEach(i => Q[i.product_id] = i.quantity); locked = cnt?.status === 'approved'; $('#sv').hidden = $('#ap').hidden = locked; draw(); }
  function draw() {
    const q = $('#q').value.trim().toLowerCase(), so = $('#so').value; let L = P.filter(p => p.active && (!q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)));
    if (so === 'name') L = [...L].sort((a, b) => a.name.localeCompare(b.name, 'ar')); if (so === 'code') L = [...L].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })); if (so === 'miss') L = [...L].sort((a, b) => (Q[a.id] == null ? 0 : 1) - (Q[b.id] == null ? 0 : 1));
    $('#t').innerHTML = `<div class=tw><table><thead><tr><th>رقم المنتج</th><th>صورة المنتج</th><th>اسم المنتج</th><th>الكمية المتوفرة</th></tr></thead><tbody>${L.map(p => `<tr data-r=${p.id} class="${Q[p.id] == null ? 'miss' : ''}"><td>${esc(p.code)}</td><td>${thumb(p)}</td><td>${esc(p.name)}</td><td><input type=number min=0 class=qty data-p=${p.id} value="${Q[p.id] ?? ''}" ${locked ? 'disabled' : ''}><div class=low data-f=${p.id}>${Q[p.id] != null && Q[p.id] <= p.min_stock ? '<small>Low stock</small>' : ''}</div></td></tr>`).join('') || '<tr><td colspan=4>لا توجد منتجات. أضفها من إدارة المنتجات.</td></tr>'}</tbody></table></div>`;
    const ins = [...document.querySelectorAll('[data-p]')];
    ins.forEach((el, i) => { el.oninput = () => { const p = P.find(x => x.id === el.dataset.p); Q[p.id] = el.value === '' ? null : Math.max(0, parseInt(el.value)); const tr = el.closest('tr'); tr.classList.toggle('miss', Q[p.id] == null); el.style.color = Q[p.id] != null && Q[p.id] <= p.min_stock ? '#c62828' : ''; $(`[data-f="${p.id}"]`).innerHTML = Q[p.id] != null && Q[p.id] <= p.min_stock ? '<small>Low stock</small>' : ''; status(); };
      el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ins[i + 1]?.focus(); } }; }); status();
  }
  async function save(statusVal) {
    let c = cnt; if (!c) { const r = await sb.from('se_counts').insert({ count_date: $('#d').value }).select().single(); if (r.error) return fail(r.error, 'تعذر الحفظ'); c = cnt = r.data; }
    const items = P.filter(p => p.active).map(p => ({ count_id: c.id, product_id: p.id, quantity: Q[p.id] ?? null })); const r = await sb.from('se_count_items').upsert(items, { onConflict: 'count_id,product_id' }); if (r.error) return fail(r.error, 'تعذر حفظ الكميات');
    if (statusVal) { const u = await sb.from('se_counts').update({ status: statusVal }).eq('id', c.id); if (u.error) return fail(u.error); } return true;
  }
  $('#sv').onclick = async () => { if (await save()) { toast('تم حفظ المسودة ✔'); loadCount(); loadPrev(); } };
  $('#ap').onclick = async () => { if (miss() && !confirm(`هناك ${miss()} منتج بدون كمية. اعتماد الجرد؟`)) return; if (await save('approved')) { toast('تم اعتماد الجرد ✔'); loadCount(); loadPrev(); } };
  $('#pd').onclick = async () => { try { toast('جارٍ إنشاء PDF...'); await invPdf($('#d').value, P, Q); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  async function loadPrev() { const C = (await sb.from('se_counts').select('*').order('count_date', { ascending: false })).data || [];
    $('#pv').innerHTML = tbl(['التاريخ', 'الحالة', ''], C.map(c => [c.count_date, c.status === 'approved' ? 'معتمد' : 'مسودة', `<button class="sm sec" data-o=${c.count_date}>فتح</button>`]));
    document.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { $('#d').value = b.dataset.o; loadCount(); scrollTo(0, 0); }); }
  async function loadMoves() { const M = (await sb.from('se_stock_movements').select('*').order('movement_date', { ascending: false }).order('created_at', { ascending: false }).limit(10)).data || []; const K = { in: 'وارد', return: 'مرتجع', adjust: 'تسوية' };
    $('#ml').innerHTML = tbl(['التاريخ', 'المنتج', 'النوع', 'الكمية', 'ملاحظة', ''], M.map(m => [m.movement_date, esc(P.find(p => p.id === m.product_id)?.name), K[m.kind], m.quantity, esc(m.note), `<button class="sm sec" data-x=${m.id}>حذف</button>`]));
    document.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { if (confirm('حذف الحركة؟')) { await sb.from('se_stock_movements').delete().eq('id', b.dataset.x); loadMoves(); } }); }
  $('#mf').onsubmit = async e => { e.preventDefault(); let qn = +$('#mq').value; if (!qn || (qn < 0 && $('#mk').value !== 'adjust')) return toast('كمية غير صحيحة', false);
    const r = await sb.from('se_stock_movements').insert({ product_id: $('#mp').value, kind: $('#mk').value, quantity: qn, movement_date: $('#md').value || today(), note: $('#mt').value.trim() || null }); r.error ? fail(r.error) : (toast('تم التسجيل ✔'), $('#mq').value = '', $('#mt').value = '', loadMoves()); };
  P = (await sb.from('se_products').select('*').order('created_at')).data || []; $('#mp').innerHTML = P.filter(p => p.active).map(p => `<option value=${p.id}>${esc(p.name)} (${esc(p.code)})</option>`).join('');
  ['#q', '#so'].forEach(s => $(s).oninput = draw); $('#d').onchange = loadCount; await loadCount(); loadPrev(); loadMoves();
};

pages.notes = async () => {
  await boot('notes', 'الملاحظات والتذكيرات', `<form id=f class=card><input type=hidden id=id><div class=row><input id=t placeholder="العنوان" required maxlength=120 style="min-width:220px"><select id=c>${CATS.map(c => `<option>${c}</option>`).join('')}</select><label>تذكير (اختياري) <input type=datetime-local id=r></label></div><textarea id=b placeholder="المحتوى"></textarea><div class=row><button>حفظ</button><button type=button id=cx class=sec hidden>إلغاء</button></div></form><input id=q placeholder="بحث"><h3>التذكيرات</h3><div id=rm class=grid></div><h3>الملاحظات</h3><div id=nt class=grid></div>`);
  let N = []; const load = async () => { const r = await sb.from('se_notes').select('*').order('created_at', { ascending: false }); if (r.error) return toast('تعذر تحميل الملاحظات', false); N = r.data; draw(); };
  const btn = n => `<div class=row><button class="sm" data-k=${n.id}>${n.reminder_date ? (n.reminder_done ? 'إلغاء الإكمال' : '✓ إكمال') : (n.is_pinned ? 'إلغاء التثبيت' : 'تثبيت')}</button><button class="sm sec" data-e=${n.id}>تعديل</button><button class="sm sec" data-d=${n.id}>حذف</button></div>`;
  function draw() { const q = $('#q').value.toLowerCase(), F = N.filter(n => (n.title + (n.content || '')).toLowerCase().includes(q)), now = new Date();
    const R = F.filter(n => n.reminder_date).sort((a, b) => (a.reminder_done - b.reminder_done) || (new Date(a.reminder_date) - new Date(b.reminder_date))), M = F.filter(n => !n.reminder_date).sort((a, b) => b.is_pinned - a.is_pinned);
    $('#rm').innerHTML = R.map(n => { const late = !n.reminder_done && new Date(n.reminder_date) < now; return `<div class="card rem ${late ? 'late' : ''} ${n.reminder_done ? 'done' : ''}"><span class="${late ? 'bad' : 'tag'}">${n.reminder_done ? 'مكتمل' : late ? 'متأخر' : 'قادم'}</span> <span class=tag>${esc(n.category)}</span><h4>${esc(n.title)}</h4><p>${esc(n.content)}</p><small>⏰ ${D(n.reminder_date)}</small>${btn(n)}</div>`; }).join('') || 'لا توجد تذكيرات';
    $('#nt').innerHTML = M.map(n => `<div class="card nt"><span class=tag>${esc(n.category)}</span> ${n.is_pinned ? '📌' : ''}<h4>${esc(n.title)}</h4><p>${esc(n.content)}</p><small>${new Date(n.created_at).toLocaleDateString('ar-EG')}</small>${btn(n)}</div>`).join('') || 'لا توجد ملاحظات';
    const f = (a, fn) => document.querySelectorAll(`[data-${a}]`).forEach(b => b.onclick = () => fn(N.find(n => n.id === b.dataset[a])));
    f('k', async n => { await updNote(n.id, n.reminder_date ? { reminder_done: !n.reminder_done } : { is_pinned: !n.is_pinned }); load(); });
    f('e', n => { $('#id').value = n.id; $('#t').value = n.title; $('#b').value = n.content || ''; $('#c').value = n.category; $('#r').value = n.reminder_date ? new Date(new Date(n.reminder_date) - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : ''; $('#cx').hidden = false; scrollTo(0, 0); });
    f('d', async n => { if (confirm('حذف؟')) { await delNote(n.id); toast('تم الحذف'); load(); } }); }
  $('#f').onsubmit = async e => { e.preventDefault(); const old = N.find(n => n.id === $('#id').value), rd = $('#r').value ? new Date($('#r').value).toISOString() : null;
    const n = { title: $('#t').value.trim(), content: $('#b').value, category: $('#c').value, reminder_date: rd }; if (!old || (old.reminder_date || null) !== rd) n.reminder_done = false; if (!n.title) return;
    const r = old ? await updNote(old.id, n) : await addNote(n); r.error ? toast('فشل الحفظ', false) : (toast('تم الحفظ ✔'), e.target.reset(), $('#id').value = '', $('#cx').hidden = true, load()); };
  $('#cx').onclick = () => { $('#f').reset(); $('#id').value = ''; $('#cx').hidden = true; }; $('#q').oninput = draw; load();
};

pages.reports = async () => {
  await boot('reports', 'التقارير', `<div class=card><h3>تقرير الجرد اليومي (PDF)</h3><div class=row><select id=cd></select><button id=ip>تصدير جرد PDF</button></div></div>
  <div class=card><h3>تقارير استهلاك المنتجات</h3><div class=row><select id=ty><option value=w>أسبوعي</option><option value=m>شهري</option><option value=c>تاريخ مخصص</option></select><span id=in></span><button id=go class=sec>عرض</button><button id=ep>تصدير تقرير الاستهلاك PDF</button></div><div id=pr></div></div>
  <div class=card><h3>سجل عمليات Excel</h3><div id=hs></div></div>`);
  const [P, C, I, M] = await Promise.all([all('se_products'), all('se_counts'), all('se_count_items'), all('se_stock_movements')]); P.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const ap = C.filter(c => c.status === 'approved').sort((a, b) => b.count_date.localeCompare(a.count_date)); $('#cd').innerHTML = ap.map(c => `<option>${c.count_date}</option>`).join('') || '<option value="">لا توجد جرود معتمدة</option>';
  $('#ip').onclick = async () => { const c = ap.find(x => x.count_date === $('#cd').value); if (!c) return toast('لا يوجد جرد معتمد', false); try { const q = {}; I.filter(i => i.count_id === c.id).forEach(i => q[i.product_id] = i.quantity); toast('جارٍ إنشاء PDF...'); await invPdf(c.count_date, P, q); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  const addD = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const inputs = () => { const t = $('#ty').value; $('#in').innerHTML = t === 'w' ? `بداية الأسبوع <input type=date id=a value="${addD(today(), -6)}">` : t === 'm' ? `<input type=month id=a value="${today().slice(0, 7)}">` : `من <input type=date id=a value="${addD(today(), -29)}"> إلى <input type=date id=b value="${today()}">`; }; inputs(); $('#ty').onchange = inputs;
  const period = () => { const t = $('#ty').value, a = $('#a').value; if (!a) return null; if (t === 'w') return [a, addD(a, 6)]; if (t === 'm') { const e = new Date(Date.UTC(+a.slice(0, 4), +a.slice(5), 0)).toISOString().slice(0, 10); return [a + '-01', e]; } return $('#b').value && $('#b').value >= a ? [a, $('#b').value] : null; };
  let cur = null;
  const show = () => { const pe = period(); if (!pe) { cur = null; return toast('اختر فترة صحيحة', false); } const R = calcConsumption(P, C, I, M, pe[0], pe[1]); cur = { pe, R };
    if (!R.ok) { $('#pr').innerHTML = '<p class=err>بيانات غير كافية: يلزم جردان معتمدان على الأقل ضمن الفترة المختارة لحساب الاستهلاك.</p>'; return; }
    const len = Math.round((new Date(pe[1]) - new Date(pe[0])) / 864e5) + 1, pp = calcConsumption(P, C, I, M, addD(pe[0], -len), addD(pe[0], -1)), pm = new Map(pp.rows.map(r => [r.p.id, r.cons])), f = v => v == null ? '—' : v;
    $('#pr').innerHTML = `<p>الفترة المحسوبة فعلياً: من <b>${R.from}</b> إلى <b>${R.to}</b> (${R.days} يوم) — المطلوبة: ${pe[0]} إلى ${pe[1]}</p>` + tbl(['الرقم', 'الصورة', 'المنتج', 'البداية', 'الوارد', 'النهاية', 'الاستهلاك', 'المتوسط اليومي', 'الفترة السابقة'], R.rows.map(r => [esc(r.p.code), thumb(r.p), esc(r.p.name), f(r.s), r.inc, f(r.e), r.status === 'check' ? '<span class=err>تحقق من البيانات</span>' : `<b>${f(r.cons)}</b>`, r.avg == null ? '—' : r.avg.toFixed(1), pp.ok ? f(pm.get(r.p.id)) : '—'])); };
  $('#go').onclick = show;
  $('#ep').onclick = async () => { show(); if (!cur?.R.ok) return; try { toast('جارٍ إنشاء PDF...'); const { pe, R } = cur, lastC = ap[0], q = {}; I.filter(i => i.count_id === lastC.id).forEach(i => q[i.product_id] = i.quantity);
    const rows = R.rows.map(r => ({ code: r.p.code, name: r.p.name, image: r.p.image_data, s: r.s, inc: r.inc, e: r.e, cons: r.cons, avg: r.avg })); const doc = await consumptionPdf({ logo: logo(), kind: { w: 'أسبوعي', m: 'شهري', c: 'مخصص' }[$('#ty').value], from: R.from, to: R.to, issued: today(), rows, lowCount: lowRows(P, q).length }); doc.save(`تقرير-الاستهلاك-${R.from}_${R.to}.pdf`); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  const H = (await sb.from('se_processing_history').select('*').order('created_at', { ascending: false }).limit(50)).data || [];
  const hd = () => { $('#hs').innerHTML = tbl(['الملف', 'التاريخ', 'الصفوف', 'ناقصة', 'مكررة', 'الحالة', ''], H.map(r => [esc(r.filename), D(r.created_at), r.total_rows, r.missing_records, r.duplicate_records, r.processing_status === 'success' ? 'ناجحة' : 'فاشلة', `<button class="sm sec" data-h=${r.id}>حذف</button>`]));
    document.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => { if (!confirm('حذف السجل؟')) return; const e = (await sb.from('se_processing_history').delete().eq('id', b.dataset.h)).error; if (e) return toast('تعذر الحذف', false); H.splice(H.findIndex(x => x.id === b.dataset.h), 1); hd(); }); }; hd();
};

pages.settings = async () => {
  const u = await boot('settings', 'الإعدادات', `<div class=card><h3>الملف الشخصي</h3><div class=row><input id=fn placeholder="الاسم"><span id=em></span></div></div><div class=card><h3>الشعار</h3><div class=row><input type=file id=lg accept="image/*"><span id=lp></span><button id=lr class=sec>إزالة الشعار</button></div></div><div class=card><h3>المظهر</h3><select id=th><option value=light>فاتح</option><option value=dark>داكن</option></select></div><div class=row><button id=sv>حفظ</button><button id=lo2 class=sec>تسجيل الخروج</button></div>`);
  $('#em').textContent = u.email; $('#th').value = localStorage.getItem('theme') || 'light'; let lg = logo(); const pv = () => $('#lp').innerHTML = lg ? `<img class=th src="${lg}">` : ''; pv();
  $('#fn').value = (await sb.from('se_profiles').select('full_name').maybeSingle()).data?.full_name || '';
  $('#lg').onchange = async e => { try { lg = await compressImage(e.target.files[0], 500); pv(); } catch (x) { fail(x); } }; $('#lr').onclick = () => { lg = ''; pv(); };
  $('#sv').onclick = async () => { localStorage.setItem('theme', $('#th').value); document.documentElement.dataset.theme = $('#th').value;
    const a = await sb.from('se_user_preferences').upsert({ user_id: u.id, theme: $('#th').value, logo_data: lg || null, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }), b = await sb.from('se_profiles').upsert({ id: u.id, full_name: $('#fn').value.trim() });
    if (a.error || b.error) return toast('تعذر الحفظ', false); sessionStorage.setItem('logo', lg || ''); toast('تم الحفظ ✔'); };
  $('#lo2').onclick = () => $('#lo').click();
};
