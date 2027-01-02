// One function per page. app.html calls the one named in the URL hash (#dashboard, #inventory ...).
import { sb, boot, $, esc, tbl, toast, readFile, sheetRows, extract, detect, summary, saveHistory, exportXlsx, exportCsv, addNote, updNote, delNote, CATS, today, compressImage, calcConsumption } from './lib.js';
import { analyzeInvoices, readPages, buildPdf } from './invoices.js?v=3';
import { inventoryPdf, consumptionPdf, listPdf, workPdf } from './pdf.js?v=2';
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
  await boot('dashboard', 'الرئيسية', `<p id=w></p><div id=s class=cards></div><div class=card><h3>التذكيرات</h3><div id=rm></div></div><div class=grid><div class=card><h3>تنبيهات المخزون المنخفض</h3><div id=lw></div></div><div class=card><h3>الحضور اليوم</h3><div id=at></div></div></div><div class=card><h3>اختصارات</h3><div class=row><a class=btn href=#work>+ تقرير عمل</a><a class=btn href=#inventory>فتح الجرد</a><a class=btn href=#attendance>تسجيل الحضور</a><a class=btn href=#excel-processing>معالجة Excel</a></div></div>`);
  const [pr, hc, rem, cnt, prods, wr, emp, att] = await Promise.all([sb.from('se_profiles').select('full_name').maybeSingle(), sb.from('se_processing_history').select('id', { count: 'exact', head: true }).eq('processing_status', 'success'), sb.from('se_notes').select('*').not('reminder_date', 'is', null).order('reminder_date', { ascending: false }).limit(40), sb.from('se_counts').select('*').eq('status', 'approved').order('count_date', { ascending: false }).limit(1), sb.from('se_products').select('*').eq('active', true), sb.from('se_work_reports').select('*').order('report_date', { ascending: false }).order('created_at', { ascending: false }).limit(1), sb.from('se_employees').select('id').eq('active', true), sb.from('se_attendance').select('status').eq('att_date', today())]);
  $('#w').textContent = `مرحباً ${pr.data?.full_name || ''} 👋  ${new Date().toLocaleDateString('ar-EG', { dateStyle: 'full' })}`;
  const last = cnt.data?.[0], P = prods.data || [], w1 = wr.data?.[0]; let q = {}, low = [];
  if (last) { const it = (await sb.from('se_count_items').select('*').eq('count_id', last.id)).data || []; it.forEach(i => q[i.product_id] = i.quantity); low = lowRows(P, q); }
  const cd = (a, b, c = '') => `<div class=card><small>${a}</small><b>${b}</b><small>${c}</small></div>`;
  $('#s').innerHTML = cd('ملفات Excel المعالجة', hc.count || 0) + cd('آخر جرد', last ? last.count_date : '—', last ? (low.length ? `<span class=err>${low.length} منتج منخفض</span>` : 'المخزون كافٍ') : 'لا يوجد جرد معتمد') + cd('آخر تقرير عمل', w1 ? `<span style="font-size:.6em">${esc(w1.title)}</span>` : '—', w1 ? `${w1.report_date} — ${w1.status === 'approved' ? 'معتمد' : 'مسودة'}` : 'لا توجد تقارير');
  const now = new Date(), R = rem.data || [], act = R.filter(n => !n.reminder_done).sort((a, b) => new Date(a.reminder_date) - new Date(b.reminder_date)).slice(0, 6), dn = R.filter(n => n.reminder_done).slice(0, 2);
  $('#rm').innerHTML = [...act, ...dn].map(n => { const late = !n.reminder_done && new Date(n.reminder_date) < now, cls = n.reminder_done ? 'done' : late ? 'late' : 'soon';
    return `<div class="card rem ${cls}"><span class="pill ${cls}">${{ done: 'مكتمل', late: 'متأخر', soon: 'قادم' }[cls]}</span> <b>${esc(n.title)}</b> <small>⏰ ${D(n.reminder_date)}</small><div class=row><button class="sm sec" data-v=${n.id}>التفاصيل</button>${n.reminder_done ? '' : `<button class=sm data-k=${n.id}>✓ إكمال</button>`}</div><div data-d=${n.id} hidden><p>${esc(n.content) || '—'}</p><small>${esc(n.category)}</small></div></div>`; }).join('') || 'لا توجد تذكيرات حالية';
  document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { const e = $(`[data-d="${b.dataset.v}"]`); e.hidden = !e.hidden; });
  document.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => { const r = await updNote(b.dataset.k, { reminder_done: true }); r.error ? toast('تعذر الإكمال', false) : pages.dashboard(); });
  $('#lw').innerHTML = !last ? 'لا يوجد جرد معتمد بعد.' : low.length ? low.slice(0, 6).map(p => `<p class=low>${esc(p.name)} — ${q[p.id]} <small>Low stock</small></p>`).join('') + (low.length > 6 ? `<a href=#inventory>و ${low.length - 6} أخرى</a>` : '') : 'لا توجد منتجات منخفضة المخزون ✔';
  const A = att.data || [], c = k => A.filter(x => x.status === k).length, E = (emp.data || []).length;
  $('#at').innerHTML = !E ? 'لا يوجد موظفون. أضفهم من صفحة الحضور.' : `<div class=row><span class="tag att-present">حاضر ${c('present')}</span><span class="tag att-late">متأخر ${c('late')}</span><span class="tag att-absent">غائب ${c('absent')}</span><span class="tag att-leave">إجازة ${c('leave')}</span></div>` + (E > A.length ? `<p class=err>لم تُسجَّل حالة ${E - A.length} موظف</p>` : '<p>✔ تم تسجيل الجميع</p>');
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
    $('#ex').onclick = async () => { try { await exportXlsx(rows, $('#fn').value.trim() || 'JANA'); toast('تمت المعالجة والتصدير بنجاح ✔'); await done(); } catch (e) { fail(e, 'فشل التصدير'); } };
    $('#cv').onclick = async () => { try { exportCsv(rows, $('#fn').value.trim() || 'JANA'); toast('تم التصدير ✔'); await done(); } catch (e) { fail(e, 'فشل التصدير'); } };
  }
  $('#fi').onchange = e => e.target.files[0] && load(e.target.files[0]); $('#dz').ondragover = e => e.preventDefault(); $('#dz').ondrop = e => { e.preventDefault(); load(e.dataTransfer.files[0]); };
  $('#qb').onclick = async () => { const t = $('#qn').value.trim(); if (!t) return; const r = await addNote({ title: t, category: 'العمل' }); r.error ? toast('تعذر الحفظ', false) : (toast('تم حفظ الملاحظة'), $('#qn').value = ''); };
};

pages.invoices = async () => {
  await boot('invoices', 'معالجة الفواتير', `<div class=card><h3>1) المنتجات المخلصة</h3><input id=sq placeholder="بحث في المنتجات"><div id=sl class=chk></div><textarea id=sx placeholder="أسماء أخرى مخلصة بدون رقم (اسم في كل سطر)"></textarea></div>
  <div class=card><h3>2) ملف الفواتير (PDF)</h3><div class=row><input type=file id=pf accept=".pdf,application/pdf"><button id=go>معالجة</button></div><div class=row><label><input type=checkbox id=mg checked> دمج الفاتورة التي منتجاتها أو إجماليها في صفحتين داخل صفحة واحدة (تصغير تلقائي)</label></div></div><div id=rs></div>`);
  const prods = (await sb.from('se_products').select('id,name,code,active').eq('active', true).order('created_at')).data || []; let sel = new Set(JSON.parse(localStorage.getItem('soldout') || '[]')), R = null, buf = null;
  const drawL = () => { const q = $('#sq').value.trim().toLowerCase(); $('#sl').innerHTML = prods.filter(p => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)).map(p => `<label class=ck><input type=checkbox data-i=${p.id} ${sel.has(p.id) ? 'checked' : ''}> ${esc(p.name)} <small>${esc(p.code)}</small></label>`).join('') || 'لا توجد منتجات.';
    document.querySelectorAll('[data-i]').forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.i) : sel.delete(c.dataset.i); localStorage.setItem('soldout', JSON.stringify([...sel])); }); };
  $('#sq').oninput = drawL; drawL();
  $('#go').onclick = async () => {
    const f = $('#pf').files[0]; if (!f) return toast('اختر ملف الفواتير', false);
    try { $('#rs').innerHTML = '<p>جارٍ قراءة الفواتير...</p>'; buf = await f.arrayBuffer(); const pgs = await readPages(buf);
      if (pgs.every(p => p.text.length < 5)) { $('#rs').innerHTML = '<p class=err>الملف لا يحتوي نصاً قابلاً للقراءة (ربما صورة).</p>'; return; }
      const sold = [...prods.filter(p => sel.has(p.id)).map(p => ({ name: p.name, code: p.code })), ...$('#sx').value.split('\n').map(s => s.trim()).filter(Boolean).map(n => ({ name: n, code: '' }))];
      R = analyzeInvoices(pgs, sold, { merge: $('#mg').checked }); R.total = pgs.length; show(); } catch (e) { $('#rs').innerHTML = `<p class=err>${esc(e.message)}</p>`; fail(e, 'فشلت المعالجة'); } };
  function show() { const I = R.invoices, sd = I.filter(i => i.status === 'soldout').length, mg = I.filter(i => i.merge), drop = I.reduce((a, i) => a + i.dropped.length, 0), c = (a, b) => `<div class=card><small>${a}</small><b>${b}</b></div>`, small = mg.filter(i => i.scale < .7);
    $('#rs').innerHTML = `<div class=cards>${c('عدد الفواتير', I.length)}${c('فيها مخلص', sd)}${c('متوفرة', I.length - sd)}${c('صفحات زائدة محذوفة', drop)}${c('فواتير دُمجت في صفحة', mg.length)}</div>
    <div class=card><div class=row><button id=e1 ${sd ? '' : 'disabled'}>تصدير PDF المخلص (${sd})</button><button id=e2 class=sec ${I.length - sd ? '' : 'disabled'}>تصدير PDF المتوفر (${I.length - sd})</button></div>
    ${small.length ? `<div class=warnb>فواتير طويلة صُغّرت كثيراً (أقل من 70%)، راجعها قبل الطباعة: ${small.map(i => '#' + (i.order || '—')).join('، ')}</div>` : ''}
    ${tbl(['رقم الفاتورة', 'الحالة', 'المنتجات المخلصة', 'ملاحظة'], I.map(i => ['#' + esc(i.order || '—'), i.status === 'soldout' ? '<span class=bad>فيه مخلص</span>' : '<span class="pill done">متوفر</span>', esc(i.hits.join('، ')) || '—', i.merge ? `دُمجت في صفحة (${Math.round(i.scale * 100)}%)` : i.dropped.length ? 'حُذفت صفحة زائدة' : '']))}</div>`;
    const dl = (st, n) => async () => { try { await buildPdf(buf, I.filter(i => i.status === st), `${n}-${today()}.pdf`); toast('تم التصدير ✔'); } catch (e) { fail(e, 'فشل التصدير'); } }; $('#e1').onclick = dl('soldout', 'فواتير-المخلص'); $('#e2').onclick = dl('available', 'فواتير-المتوفر'); }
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
  await boot('inventory', 'جرد المخزون', `<div class=card><div class=row><label>تاريخ الجرد <input type=date id=d></label><input id=q placeholder="بحث بالاسم أو الرقم"><select id=so><option value=ord>الترتيب الافتراضي</option><option value=name>الاسم</option><option value=code>الرقم</option><option value=miss>غير المدخلة أولاً</option></select><span id=st></span></div><div class=row><button id=sv>حفظ مسودة</button><button id=ap>حفظ واعتماد الجرد</button><button id=ed hidden>تعديل الجرد</button><button id=se hidden>حفظ التعديل</button><button id=ce class=sec hidden>إلغاء</button><button id=pd class=sec>تصدير PDF</button></div></div><div class=card><div id=t></div></div><div class=card id=ehc hidden><h3>سجل تعديلات هذا الجرد</h3><div id=eh></div></div><div class=card><h3>سجلات الجرد السابقة</h3><div id=pv></div></div>`);
  let P = [], cnt = null, Q = {}, Q0 = {}, locked = false, editing = false; $('#d').value = today();
  const miss = () => P.filter(p => p.active && Q[p.id] == null).length, ro = () => locked && !editing;
  const status = () => $('#st').innerHTML = (locked ? `<span class=tag>${editing ? 'قيد التعديل' : 'معتمد'}</span> ` : cnt ? '<span class=tag>مسودة</span> ' : '') + (miss() ? `<span class=err>بدون كمية: ${miss()}</span>` : '✔ كل الكميات مدخلة');
  const ui = () => { $('#sv').hidden = $('#ap').hidden = locked; $('#ed').hidden = !locked || editing; $('#se').hidden = $('#ce').hidden = !editing; };
  async function loadCount() { cnt = (await sb.from('se_counts').select('*').eq('count_date', $('#d').value).maybeSingle()).data; Q = {}; if (cnt) (await sb.from('se_count_items').select('*').eq('count_id', cnt.id)).data.forEach(i => Q[i.product_id] = i.quantity); Q0 = { ...Q }; locked = cnt?.status === 'approved'; editing = false; ui(); draw(); loadEdits(); }
  function draw() {
    const q = $('#q').value.trim().toLowerCase(), so = $('#so').value; let L = P.filter(p => p.active && (!q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)));
    if (so === 'name') L = [...L].sort((a, b) => a.name.localeCompare(b.name, 'ar')); if (so === 'code') L = [...L].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })); if (so === 'miss') L = [...L].sort((a, b) => (Q[a.id] == null ? 0 : 1) - (Q[b.id] == null ? 0 : 1));
    $('#t').innerHTML = `<div class=tw><table><thead><tr><th>رقم المنتج</th><th>صورة المنتج</th><th>اسم المنتج</th><th>الكمية المتوفرة</th></tr></thead><tbody>${L.map(p => `<tr class="${Q[p.id] == null ? 'miss' : ''}"><td>${esc(p.code)}</td><td>${thumb(p)}</td><td>${esc(p.name)}</td><td><input type=number min=0 class=qty data-p=${p.id} value="${Q[p.id] ?? ''}" ${ro() ? 'disabled' : ''}><div class=low data-f=${p.id}>${Q[p.id] != null && Q[p.id] <= p.min_stock ? '<small>Low stock</small>' : ''}</div></td></tr>`).join('') || '<tr><td colspan=4>لا توجد منتجات. أضفها من إدارة المنتجات.</td></tr>'}</tbody></table></div>`;
    const ins = [...document.querySelectorAll('[data-p]')];
    ins.forEach((el, i) => { el.oninput = () => { const p = P.find(x => x.id === el.dataset.p); Q[p.id] = el.value === '' ? null : Math.max(0, parseInt(el.value)); el.closest('tr').classList.toggle('miss', Q[p.id] == null); el.style.color = Q[p.id] != null && Q[p.id] <= p.min_stock ? '#c62828' : ''; $(`[data-f="${p.id}"]`).innerHTML = Q[p.id] != null && Q[p.id] <= p.min_stock ? '<small>Low stock</small>' : ''; status(); };
      el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ins[i + 1]?.focus(); } }; }); status();
  }
  async function save(statusVal) {
    let c = cnt; if (!c) { const r = await sb.from('se_counts').insert({ count_date: $('#d').value }).select().single(); if (r.error) return fail(r.error, 'تعذر الحفظ'); c = cnt = r.data; }
    const r = await sb.from('se_count_items').upsert(P.filter(p => p.active).map(p => ({ count_id: c.id, product_id: p.id, quantity: Q[p.id] ?? null })), { onConflict: 'count_id,product_id' }); if (r.error) return fail(r.error, 'تعذر حفظ الكميات');
    if (statusVal) { const u = await sb.from('se_counts').update({ status: statusVal }).eq('id', c.id); if (u.error) return fail(u.error); } return true;
  }
  $('#sv').onclick = async () => { if (await save()) { toast('تم حفظ المسودة ✔'); loadCount(); loadPrev(); } };
  $('#ap').onclick = async () => { if (miss() && !confirm(`هناك ${miss()} منتج بدون كمية. اعتماد الجرد؟`)) return; if (await save('approved')) { toast('تم اعتماد الجرد ✔'); loadCount(); loadPrev(); } };
  $('#ed').onclick = () => { editing = true; ui(); draw(); };
  $('#ce').onclick = () => { Q = { ...Q0 }; editing = false; ui(); draw(); };
  $('#se').onclick = async () => {
    const ch = P.filter(p => p.active && (Q0[p.id] ?? null) !== (Q[p.id] ?? null)); if (!ch.length) return toast('لا توجد تعديلات للحفظ', false);
    if (!confirm('الكمية القديمة ← الجديدة:\n\n' + ch.map(p => `${p.name}: ${Q0[p.id] ?? '—'} ← ${Q[p.id] ?? '—'}`).join('\n') + '\n\nحفظ التعديل؟')) return;
    const r = await sb.from('se_count_items').upsert(ch.map(p => ({ count_id: cnt.id, product_id: p.id, quantity: Q[p.id] ?? null })), { onConflict: 'count_id,product_id' }); if (r.error) return fail(r.error, 'تعذر حفظ التعديل');
    const l = await sb.from('se_count_edits').insert(ch.map(p => ({ count_id: cnt.id, product_id: p.id, old_qty: Q0[p.id] ?? null, new_qty: Q[p.id] ?? null })));
    l.error ? toast('حُفظ التعديل لكن تعذر تسجيله في السجل', false) : toast('تم حفظ التعديل ✔ وسيُعاد حساب الاستهلاك تلقائياً'); loadCount();
  };
  async function loadEdits() { if (!cnt) { $('#ehc').hidden = true; return; } const E = (await sb.from('se_count_edits').select('*').eq('count_id', cnt.id).order('edited_at', { ascending: false })).data || []; $('#ehc').hidden = !E.length;
    $('#eh').innerHTML = tbl(['تاريخ التعديل', 'المنتج', 'الكمية السابقة', 'الكمية الجديدة'], E.map(e => [D(e.edited_at), esc(P.find(p => p.id === e.product_id)?.name), e.old_qty ?? '—', e.new_qty ?? '—'])); }
  $('#pd').onclick = async () => { try { toast('جارٍ إنشاء PDF...'); await invPdf($('#d').value, P, Q); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  async function loadPrev() { const C = (await sb.from('se_counts').select('*').order('count_date', { ascending: false })).data || [];
    $('#pv').innerHTML = tbl(['التاريخ', 'الحالة', ''], C.map(c => [c.count_date, c.status === 'approved' ? 'معتمد' : 'مسودة', `<button class="sm sec" data-o=${c.count_date}>فتح</button>`]));
    document.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { $('#d').value = b.dataset.o; loadCount(); scrollTo(0, 0); }); }
  P = (await sb.from('se_products').select('*').order('created_at')).data || [];
  ['#q', '#so'].forEach(s => $(s).oninput = draw); $('#d').onchange = loadCount; await loadCount(); loadPrev();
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
  <div class=card><h3>تقارير استهلاك المنتجات</h3><p><small>الاستهلاك = كمية الجرد السابق − كمية الجرد الحالي، من الجرود المعتمدة فقط.</small></p><div class=row><select id=ty><option value=w>أسبوعي</option><option value=m>شهري</option><option value=c>تاريخ مخصص</option></select><span id=in></span><button id=go class=sec>عرض</button><button id=ep>تصدير تقرير الاستهلاك PDF</button></div><div id=pr></div></div>
  <div class=card><h3>سجل عمليات Excel</h3><div id=hs></div></div>`);
  const [P, C, I] = await Promise.all([all('se_products'), all('se_counts'), all('se_count_items')]); P.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const ap = C.filter(c => c.status === 'approved').sort((a, b) => b.count_date.localeCompare(a.count_date)); $('#cd').innerHTML = ap.map(c => `<option>${c.count_date}</option>`).join('') || '<option value="">لا توجد جرود معتمدة</option>';
  $('#ip').onclick = async () => { const c = ap.find(x => x.count_date === $('#cd').value); if (!c) return toast('لا يوجد جرد معتمد', false); try { const q = {}; I.filter(i => i.count_id === c.id).forEach(i => q[i.product_id] = i.quantity); toast('جارٍ إنشاء PDF...'); await invPdf(c.count_date, P, q); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  const addD = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const inputs = () => { const t = $('#ty').value; $('#in').innerHTML = t === 'w' ? `بداية الأسبوع <input type=date id=a value="${addD(today(), -6)}">` : t === 'm' ? `<input type=month id=a value="${today().slice(0, 7)}">` : `من <input type=date id=a value="${addD(today(), -29)}"> إلى <input type=date id=b value="${today()}">`; }; inputs(); $('#ty').onchange = inputs;
  const period = () => { const t = $('#ty').value, a = $('#a').value; if (!a) return null; if (t === 'w') return [a, addD(a, 6)]; if (t === 'm') { const e = new Date(Date.UTC(+a.slice(0, 4), +a.slice(5), 0)).toISOString().slice(0, 10); return [a + '-01', e]; } return $('#b').value && $('#b').value >= a ? [a, $('#b').value] : null; };
  let cur = null;
  const show = () => { const pe = period(); if (!pe) { cur = null; return toast('اختر فترة صحيحة', false); } const R = calcConsumption(P, C, I, pe[0], pe[1]); cur = { pe, R };
    if (!R.ok) { $('#pr').innerHTML = '<p class=err>بيانات غير كافية: يلزم جردان معتمدان متتاليان على الأقل لحساب الاستهلاك.</p>'; return; }
    const len = Math.round((new Date(pe[1]) - new Date(pe[0])) / 864e5) + 1, pp = calcConsumption(P, C, I, addD(pe[0], -len), addD(pe[0], -1)), pm = new Map(pp.rows.map(r => [r.p.id, r.cons])), f = v => v == null ? '—' : v;
    $('#pr').innerHTML = `<p>الفترة المحسوبة فعلياً: من <b>${R.from}</b> إلى <b>${R.to}</b> (${R.days} يوم)</p>` + tbl(['الرقم', 'الصورة', 'المنتج', 'بداية الفترة', 'نهاية الفترة', 'الاستهلاك', 'المتوسط اليومي', 'الفترة السابقة'], R.rows.map(r => [esc(r.p.code), thumb(r.p), esc(r.p.name), f(r.s), f(r.e), r.cons == null ? (r.warn ? '<span class=err>زيادة في الكمية — راجع الجرد</span>' : '—') : `<b>${r.cons}</b>${r.warn ? ' <span class=err>⚠ راجع الجرد</span>' : ''}`, r.avg == null ? '—' : r.avg.toFixed(1), pp.ok ? f(pm.get(r.p.id)) : '—'])); };
  $('#go').onclick = show;
  $('#ep').onclick = async () => { show(); if (!cur?.R.ok) return; try { toast('جارٍ إنشاء PDF...'); const { R } = cur, q = {}; I.filter(i => i.count_id === ap[0].id).forEach(i => q[i.product_id] = i.quantity);
    const rows = R.rows.map(r => ({ code: r.p.code, name: r.p.name, image: r.p.image_data, s: r.s, e: r.e, cons: r.cons, avg: r.avg, warn: r.warn })); const doc = await consumptionPdf({ logo: logo(), kind: { w: 'أسبوعي', m: 'شهري', c: 'مخصص' }[$('#ty').value], from: R.from, to: R.to, issued: today(), rows, lowCount: lowRows(P, q).length }); doc.save(`تقرير-الاستهلاك-${R.from}_${R.to}.pdf`); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  const H = (await sb.from('se_processing_history').select('*').order('created_at', { ascending: false }).limit(50)).data || [];
  const hd = () => { $('#hs').innerHTML = tbl(['الملف', 'التاريخ', 'الصفوف', 'ناقصة', 'مكررة', 'الحالة', ''], H.map(r => [esc(r.filename), D(r.created_at), r.total_rows, r.missing_records, r.duplicate_records, r.processing_status === 'success' ? 'ناجحة' : 'فاشلة', `<button class="sm sec" data-h=${r.id}>حذف</button>`]));
    document.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => { if (!confirm('حذف السجل؟')) return; const e = (await sb.from('se_processing_history').delete().eq('id', b.dataset.h)).error; if (e) return toast('تعذر الحذف', false); H.splice(H.findIndex(x => x.id === b.dataset.h), 1); hd(); }); }; hd();
};

pages.work = async () => {
  await boot('work', 'تقارير العمل', `<div id=lv></div><div id=ed hidden></div>`);
  let L = [], R = null;
  const blank = () => ({ id: null, date: today(), title: '', notes: '', status: 'draft', tasks: [{ title: '', desc: '', images: [] }] });
  const toPdf = r => ({ logo: logo(), title: r.title || '—', date: r.date, notes: r.notes, tasks: r.tasks.filter(t => t.title.trim() || t.desc.trim() || t.images.length).map((t, i) => ({ title: t.title.trim() || `مهمة ${i + 1}`, desc: t.desc.trim(), images: t.images })) });
  async function fetchFull(rep) { const T = (await sb.from('se_work_tasks').select('*').eq('report_id', rep.id).order('position')).data || []; const im = T.length ? (await sb.from('se_work_images').select('*').in('task_id', T.map(t => t.id)).order('position')).data || [] : [];
    return { id: rep.id, date: rep.report_date, title: rep.title, notes: rep.notes || '', status: rep.status, tasks: T.map(t => ({ title: t.title, desc: t.description || '', images: im.filter(i => i.task_id === t.id).map(i => i.image_data) })) }; }
  async function list() { L = (await sb.from('se_work_reports').select('*').order('report_date', { ascending: false }).order('created_at', { ascending: false })).data || []; $('#ed').hidden = true; $('#lv').hidden = false;
    $('#lv').innerHTML = `<div class=card><div class=row><button id=nw>+ تقرير جديد</button><input id=q placeholder="بحث بالتاريخ أو العنوان"></div><div id=lt></div></div>`; $('#nw').onclick = () => { R = blank(); edit(); }; $('#q').oninput = draw; draw(); }
  function draw() { const q = $('#q').value.trim().toLowerCase();
    $('#lt').innerHTML = tbl(['التاريخ', 'العنوان', 'الحالة', ''], L.filter(r => !q || r.title.toLowerCase().includes(q) || r.report_date.includes(q)).map(r => [r.report_date, esc(r.title), r.status === 'approved' ? '<span class="pill done">معتمد</span>' : '<span class=tag>مسودة</span>', `<button class="sm sec" data-o=${r.id}>فتح / تعديل</button> <button class="sm sec" data-p=${r.id}>PDF</button> <button class="sm sec" data-x=${r.id}>حذف</button>`]));
    document.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => { R = await fetchFull(L.find(r => r.id === b.dataset.o)); edit(); });
    document.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => { try { toast('جارٍ إنشاء PDF...'); const r = await fetchFull(L.find(x => x.id === b.dataset.p)); (await workPdf(toPdf(r))).save(`تقرير-عمل-${r.date}.pdf`); } catch (e) { fail(e, 'فشل إنشاء PDF'); } });
    document.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { if (!confirm('حذف التقرير مع مهامه وصوره؟')) return; const e = (await sb.from('se_work_reports').delete().eq('id', b.dataset.x)).error; e ? fail(e, 'تعذر الحذف') : (toast('تم الحذف'), list()); }); }
  function edit() { $('#lv').hidden = true; $('#ed').hidden = false; const ap = R.status === 'approved';
    $('#ed').innerHTML = `<div class=card><div class=row><label>التاريخ <input type=date id=rd value="${R.date}"></label><input id=rt placeholder="عنوان التقرير" value="${esc(R.title)}" style="min-width:260px;flex:1">${ap ? '<span class="pill done">معتمد</span>' : '<span class=tag>مسودة</span>'}</div>
    ${R.tasks.map((t, i) => `<div class=task data-i=${i}><div class=row><b>مهمة ${i + 1}</b>${R.tasks.length > 1 ? `<button class="sm sec" data-dt=${i}>حذف المهمة</button>` : ''}</div><input class=w data-tt placeholder="عنوان المهمة" value="${esc(t.title)}"><textarea data-td placeholder="وصف العمل المنجز">${esc(t.desc)}</textarea><div class=gal>${t.images.map((u, j) => `<div><img data-z src="${u}"><button data-ri="${i},${j}">×</button></div>`).join('')}</div><label>إضافة صور <input type=file accept="image/*" multiple data-fi=${i}></label></div>`).join('')}
    <button id=at class=sec>+ إضافة مهمة</button><textarea id=rn placeholder="ملاحظات إضافية">${esc(R.notes)}</textarea>
    <div class=row>${ap ? '<button id=sa>حفظ التعديلات</button>' : '<button id=sd>حفظ كمسودة</button><button id=sa>اعتماد التقرير</button>'}<button id=pp class=sec>تصدير PDF</button><button id=cn class=sec>رجوع</button></div></div>`;
    $('#rd').onchange = e => R.date = e.target.value; $('#rt').oninput = e => R.title = e.target.value; $('#rn').oninput = e => R.notes = e.target.value;
    document.querySelectorAll('.task').forEach(el => { const i = +el.dataset.i; el.querySelector('[data-tt]').oninput = e => R.tasks[i].title = e.target.value; el.querySelector('[data-td]').oninput = e => R.tasks[i].desc = e.target.value; });
    document.querySelectorAll('[data-dt]').forEach(b => b.onclick = () => { if (confirm('حذف هذه المهمة؟')) { R.tasks.splice(+b.dataset.dt, 1); edit(); } });
    document.querySelectorAll('[data-ri]').forEach(b => b.onclick = () => { const [i, j] = b.dataset.ri.split(',').map(Number); R.tasks[i].images.splice(j, 1); edit(); });
    document.querySelectorAll('[data-fi]').forEach(f => f.onchange = async e => { try { for (const file of e.target.files) R.tasks[+f.dataset.fi].images.push(await compressImage(file, 1000)); edit(); } catch (x) { fail(x); } });
    $('#at').onclick = () => { R.tasks.push({ title: '', desc: '', images: [] }); edit(); }; $('#cn').onclick = list;
    $('#pp').onclick = async () => { try { toast('جارٍ إنشاء PDF...'); (await workPdf(toPdf(R))).save(`تقرير-عمل-${R.date}.pdf`); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
    if ($('#sd')) $('#sd').onclick = () => save('draft'); $('#sa').onclick = () => save('approved'); }
  async function save(status) {
    if (!R.title.trim() || !R.date) return toast('أدخل التاريخ وعنوان التقرير', false);
    const rep = { report_date: R.date, title: R.title.trim(), notes: R.notes.trim() || null, status, updated_at: new Date().toISOString() }; let id = R.id;
    if (id) { const r = await sb.from('se_work_reports').update(rep).eq('id', id); if (r.error) return fail(r.error, 'تعذر الحفظ'); } else { const r = await sb.from('se_work_reports').insert(rep).select().single(); if (r.error) return fail(r.error, 'تعذر الحفظ'); id = r.data.id; }
    const old = (await sb.from('se_work_tasks').select('id').eq('report_id', id)).data?.map(t => t.id) || [], kept = R.tasks.filter(t => t.title.trim() || t.desc.trim() || t.images.length);
    let nid = [];
    try {
      if (kept.length) { const ins = await sb.from('se_work_tasks').insert(kept.map((t, i) => ({ report_id: id, position: i, title: t.title.trim() || `مهمة ${i + 1}`, description: t.desc.trim() || null }))).select(); if (ins.error) throw ins.error; nid = ins.data.map(t => t.id);
        const imgs = ins.data.flatMap(t => kept[t.position].images.map((u, j) => ({ task_id: t.id, position: j, image_data: u })));
        for (let k = 0; k < imgs.length; k += 4) { const r = await sb.from('se_work_images').insert(imgs.slice(k, k + 4)); if (r.error) throw r.error; } }
    } catch (e) { if (nid.length) await sb.from('se_work_tasks').delete().in('id', nid); return fail(e, 'تعذر حفظ المهام أو الصور (لم يتغير التقرير السابق)'); }
    if (old.length) await sb.from('se_work_tasks').delete().in('id', old);
    toast(status === 'approved' ? 'تم اعتماد التقرير ✔' : 'تم حفظ المسودة ✔'); list();
  }
  list();
};

const ST = { present: ['حاضر', 'att-present', [46, 125, 82]], late: ['متأخر', 'att-late', [214, 110, 20]], absent: ['غائب', 'att-absent', [198, 40, 40]], leave: ['إجازة', 'att-leave', [40, 90, 160]] };
pages.attendance = async () => {
  await boot('attendance', 'الحضور والانصراف', `<div class=card><div class=row><label>التاريخ <input type=date id=d></label><button id=sv>حفظ السجل اليومي</button><button id=pd class=sec>تصدير تقرير PDF</button></div><div id=al></div><div id=t></div></div>
  <div class=card><h3>التقرير الشهري</h3><div class=row><input type=month id=m><button id=mp class=sec>عرض</button><button id=mx>تصدير تقرير PDF</button></div><div id=mr></div></div>
  <div class=card><h3>الموظفون</h3><form id=ef class=row><input type=hidden id=eid><input id=en placeholder="اسم الموظف" required><input id=ec placeholder="رقم / معرّف (اختياري)"><button>حفظ</button><button type=button id=xc class=sec hidden>إلغاء</button></form><div id=el></div></div>`);
  let E = [], V = {}; $('#d').value = today(); $('#m').value = today().slice(0, 7);
  const act = () => E.filter(e => e.active);
  const warn = () => { const m = act().filter(e => !V[e.id]?.status); $('#al').innerHTML = m.length ? `<div class=warnb>لم تُسجَّل حالة: ${m.map(e => esc(e.name)).join('، ')}</div>` : ''; };
  async function loadDay() { V = {}; const A = (await sb.from('se_attendance').select('*').eq('att_date', $('#d').value)).data || []; A.forEach(a => V[a.employee_id] = { status: a.status, time: (a.check_in || '').slice(0, 5), note: a.note || '' }); drawDay(); }
  function drawDay() {
    $('#t').innerHTML = `<div class=tw><table><thead><tr><th>اسم الموظف</th><th>الحالة</th><th>وقت الحضور</th><th>ملاحظات</th></tr></thead><tbody>${act().map(e => { const v = V[e.id] || {}, off = v.status === 'absent' || v.status === 'leave'; return `<tr data-e=${e.id} class="${ST[v.status]?.[1] || ''}"><td>${esc(e.name)}</td><td><select data-s><option value="">— اختر —</option>${Object.entries(ST).map(([k, s]) => `<option value=${k} ${v.status === k ? 'selected' : ''}>${s[0]}</option>`).join('')}</select></td><td><input type=time data-t value="${off ? '' : v.time || ''}" ${off ? 'disabled' : ''}></td><td><input data-n value="${esc(v.note || '')}"></td></tr>`; }).join('') || '<tr><td colspan=4>أضف الموظفين أولاً.</td></tr>'}</tbody></table></div>`;
    document.querySelectorAll('tr[data-e]').forEach(tr => { const id = tr.dataset.e, g = () => V[id] = V[id] || {}; 
      tr.querySelector('[data-s]').onchange = e => { g().status = e.target.value; const off = ['absent', 'leave'].includes(e.target.value); if (off) V[id].time = ''; tr.className = ST[e.target.value]?.[1] || ''; const t = tr.querySelector('[data-t]'); t.disabled = off; if (off) t.value = ''; warn(); };
      tr.querySelector('[data-t]').onchange = e => g().time = e.target.value; tr.querySelector('[data-n]').oninput = e => g().note = e.target.value; }); warn();
  }
  $('#sv').onclick = async () => { const rows = act().filter(e => V[e.id]?.status).map(e => ({ employee_id: e.id, att_date: $('#d').value, status: V[e.id].status, check_in: V[e.id].time || null, note: V[e.id].note?.trim() || null }));
    if (!rows.length) return toast('لم تُسجَّل أي حالة', false); const miss = act().length - rows.length; if (miss && !confirm(`هناك ${miss} موظف بدون حالة. حفظ ما تم تسجيله؟`)) return;
    const r = await sb.from('se_attendance').upsert(rows, { onConflict: 'employee_id,att_date' }); r.error ? fail(r.error, 'تعذر الحفظ') : toast('تم حفظ السجل اليومي ✔'); };
  $('#d').onchange = loadDay;
  $('#pd').onclick = async () => { try { const d = $('#d').value, day = new Date(d + 'T00:00:00').toLocaleDateString('ar-EG', { weekday: 'long' }), n = k => act().filter(e => V[e.id]?.status === k).length;
    const rows = act().map((e, i) => { const v = V[e.id] || {}, s = ST[v.status]; return [i + 1, e.name, s ? { t: s[0], bold: true, color: s[2] } : { t: 'لم تُسجَّل', color: [120, 90, 100] }, v.time || '—', v.note || '—']; });
    toast('جارٍ إنشاء PDF...'); (await listPdf({ logo: logo(), title: 'تقرير الحضور والانصراف', sub: `التاريخ: ${d}   اليوم: ${day}`, lines: [`حاضر: ${n('present')} — متأخر: ${n('late')} — غائب: ${n('absent')} — إجازة: ${n('leave')} — بدون تسجيل: ${act().length - ['present', 'late', 'absent', 'leave'].reduce((a, k) => a + n(k), 0)}`], defs: [{ w: 16, label: 'م' }, { w: 56, label: 'اسم الموظف' }, { w: 30, label: 'الحالة' }, { w: 30, label: 'وقت الحضور' }, { w: 38, label: 'ملاحظات' }], rows })).save(`الحضور-${d}.pdf`); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  async function monthData() { const m = $('#m').value, a = m + '-01', b = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10); const A = (await sb.from('se_attendance').select('*').gte('att_date', a).lte('att_date', b)).data || [];
    return E.map(e => { const r = A.filter(x => x.employee_id === e.id), c = k => r.filter(x => x.status === k).length; return { e, att: c('present') + c('late'), late: c('late'), absent: c('absent'), leave: c('leave'), n: r.length }; }).filter(x => x.e.active || x.n); }
  $('#mp').onclick = async () => { const D2 = await monthData(); $('#mr').innerHTML = tbl(['الموظف', 'أيام الحضور', 'مرات التأخير', 'أيام الغياب', 'أيام الإجازة'], D2.map(x => [esc(x.e.name), x.att, x.late, x.absent, x.leave])) + '<small>أيام الحضور تشمل أيام التأخير.</small>'; };
  $('#mx').onclick = async () => { try { const D2 = await monthData(), t = k => D2.reduce((a, x) => a + x[k], 0);
    toast('جارٍ إنشاء PDF...'); (await listPdf({ logo: logo(), title: 'تقرير الحضور والانصراف الشهري', sub: `الشهر: ${$('#m').value}`, lines: [`إجمالي أيام الحضور: ${t('att')} — مرات التأخير: ${t('late')} — أيام الغياب: ${t('absent')} — أيام الإجازة: ${t('leave')}`], defs: [{ w: 54, label: 'اسم الموظف' }, { w: 29, label: 'أيام الحضور' }, { w: 29, label: 'مرات التأخير' }, { w: 29, label: 'أيام الغياب' }, { w: 29, label: 'أيام الإجازة' }], rows: D2.map(x => [x.e.name, { t: x.att, bold: true, color: [46, 125, 82] }, { t: x.late, color: [214, 110, 20] }, { t: x.absent, color: [198, 40, 40] }, { t: x.leave, color: [40, 90, 160] }]) })).save(`الحضور-شهري-${$('#m').value}.pdf`); } catch (e) { fail(e, 'فشل إنشاء PDF'); } };
  const drawEmp = () => { $('#el').innerHTML = tbl(['الاسم', 'المعرّف', 'الحالة', ''], E.map(e => [esc(e.name), esc(e.code) || '—', e.active ? 'نشط' : '<span class=tag>مؤرشف</span>', `<button class="sm sec" data-ee=${e.id}>تعديل</button> <button class="sm sec" data-ea=${e.id}>${e.active ? 'أرشفة' : 'تنشيط'}</button>`]));
    document.querySelectorAll('[data-ee]').forEach(b => b.onclick = () => { const e = E.find(x => x.id === b.dataset.ee); $('#eid').value = e.id; $('#en').value = e.name; $('#ec').value = e.code || ''; $('#xc').hidden = false; });
    document.querySelectorAll('[data-ea]').forEach(b => b.onclick = async () => { const e = E.find(x => x.id === b.dataset.ea), r = await sb.from('se_employees').update({ active: !e.active }).eq('id', e.id); r.error ? fail(r.error) : loadEmp(); }); };
  const loadEmp = async () => { E = (await sb.from('se_employees').select('*').order('created_at')).data || []; drawEmp(); await loadDay(); };
  $('#ef').onsubmit = async e => { e.preventDefault(); const row = { name: $('#en').value.trim(), code: $('#ec').value.trim() || null }; if (!row.name) return; const r = $('#eid').value ? await sb.from('se_employees').update(row).eq('id', $('#eid').value) : await sb.from('se_employees').insert(row);
    if (r.error) return fail(r.error, 'تعذر الحفظ'); toast('تم الحفظ ✔'); e.target.reset(); $('#eid').value = ''; $('#xc').hidden = true; loadEmp(); };
  $('#xc').onclick = () => { $('#ef').reset(); $('#eid').value = ''; $('#xc').hidden = true; }; await loadEmp();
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
