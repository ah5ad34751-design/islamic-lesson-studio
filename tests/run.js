/* اختبارات محلية للمرحلة A — تعمل بـ Node 22 بدون أي إطار خارجي
   غير fake-indexeddb لمحاكاة IndexedDB. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.log('  ✖ ' + name + (extra ? ' — ' + extra : '')); }
}

console.log('== 1) فحص صياغة ملفات JS ==');
for (const f of ['js/db.js', 'js/library.js', 'js/lessons.js', 'js/app.js']) {
  try { new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }); check(f + ' صياغة سليمة', true); }
  catch (e) { check(f + ' صياغة سليمة', false, e.message); }
}

console.log('== 2) وجود الأصول المشار إليها ==');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const ref of ['css/style.css', 'js/db.js', 'js/library.js', 'js/lessons.js', 'js/app.js', 'manifest.json']) {
  check('مرجع ' + ref, html.includes(ref) && fs.existsSync(path.join(ROOT, ref)));
}
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
check('اكتمال أقواس CSS', (css.match(/{/g) || []).length === (css.match(/}/g) || []).length);
for (const route of ['dashboard', 'library', 'new-lesson', 'archive', 'settings']) {
  check('قسم ' + route + ' موجود في HTML', html.includes(`id="view-${route}"`));
}

console.log('== 3) اختبار دوال db.js المنطقية (بيئة معزولة) ==');
const sandbox = { window: {}, console, Date };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/db.js'), 'utf8'), sandbox);
const ILS = sandbox.window.ILS;
check('ILS مُعرَّف', !!ILS);
check('uuid فريد', ILS.uuid() !== ILS.uuid());
check('formatBytes', ILS.formatBytes(1536) === '1.5 ك.ب' && ILS.formatBytes(0) === '0');
check('detectFormat pdf', ILS.detectFormat({ name: 'كتاب.pdf', type: 'application/pdf' }) === 'pdf');
check('detectFormat docx', ILS.detectFormat({ name: 'متن.docx', type: '' }) === 'docx');
check('detectFormat epub', ILS.detectFormat({ name: 'x.epub', type: '' }) === 'epub');
check('رفض صيغة غير مدعومة', ILS.detectFormat({ name: 'a.txt', type: 'text/plain' }) === null);

const rec1 = ILS.makeBookRecord({ name: 'صحيح البخاري.pdf', size: 1048576, type: 'application/pdf' });
check('إنشاء سجل كتاب مع الاسم المنظف', !rec1.error && rec1.record.name === 'صحيح البخاري' && rec1.record.format === 'pdf' && rec1.record.meta.extractionStatus === 'pending');
const rec2 = ILS.makeBookRecord({ name: 'متن.docx', size: 5 });
check('سجلان مختلفا المعرفات', rec2.record && rec1.record.id !== rec2.record.id);
check('التصنيفات متوافقة مع التسميات', ILS.CATEGORIES.every(c => ILS.CATEGORY_LABELS[c]));

console.log('== 4) اختبار طبقة التخزين IndexedDB (fake-indexeddb) ==');
(async () => {
  try {
    require('fake-indexeddb/auto');
    const sb2 = { window: {}, indexedDB, console };
    vm.createContext(sb2);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/db.js'), 'utf8'), sb2);
    const ILS2 = sb2.window.ILS;
    const S = ILS2.Store;
    const ST = ILS2.STORES;
    check('تصدير STORES', !!ST && !!ST.BOOKS);
    const book = { id: 'b1', name: 'كتاب الاختبار', format: 'pdf', size: 10, meta: {}, blob: Buffer.from('x') };
    await S.put(ST.BOOKS, book);
    const got = await S.get(ST.BOOKS, 'b1');
    check('حفظ ثم قراءة كتاب', got && got.name === 'كتاب الاختبار');
    book.name = 'اسم معدل';
    await S.put(ST.BOOKS, book);
    check('تحديث كتاب (وضع upsert)', (await S.get(ST.BOOKS, 'b1')).name === 'اسم معدل');
    await S.putSetting('selectedBookIds', ['b1']);
    check('حفظ وقراءة الإعدادات', JSON.stringify(await S.getSetting('selectedBookIds')) === '["b1"]');
    const lesson = { id: 'l1', title: 'درس تجريبي', sourceBookIds: ['b1'], createdAt: Date.now() };
    await S.put(ST.LESSONS, lesson);
    const all = await S.all(ST.LESSONS);
    check('قراءة جميع الدروس', all.length === 1 && all[0].title === 'درس تجريبي');
    await S.delete(ST.BOOKS, 'b1');
    check('حذف كتاب', (await S.all(ST.BOOKS)).length === 0);
    await S.put(ST.LESSONS, { id: 'l2', title: 'ثانٍ', createdAt: 1 });
    await S.clear(ST.LESSONS);
    check('مسح المخزن', (await S.all(ST.LESSONS)).length === 0);
  } catch (e) {
    failed++;
    console.log('  ✖ فشل اختبار التخزين: ' + e.message);
  }

  console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
  process.exit(failed ? 1 : 0);
})();
