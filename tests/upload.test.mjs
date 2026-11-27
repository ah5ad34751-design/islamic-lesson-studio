/* إعادة إنتاج عملية رفع الكتب في بيئة DOM حقيقية (jsdom + fake-indexeddb)
   للتحقق من مسار الرفع والحفظ كاملاً كما يعمل في المتصفح */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let passed = 0, failed = 0;
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.log('  ✖ ' + name + (extra ? ' — ' + extra : '')); }
};

const dom = new JSDOM('<!DOCTYPE html><html dir="rtl"><body><div id="toast" hidden></div><div id="booksList"></div><p id="booksEmpty"></p><div id="uploadStatus" hidden></div></body></html>', {
  url: 'https://ah5ad34751-design.github.io/islamic-lesson-studio/',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const w = dom.window;
w.indexedDB = fakeIDB;

for (const f of ['js/db.js', 'js/extract.js', 'js/library.js']) {
  w.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
}

/* jsdom لا يحمّل سكربتات CDN الخارجية؛ نحقن JSZip الحقيقية لقيَس مسار البيانات الوصفية */
w.ILSExtract.loadJsZip = async () => JSZip;

console.log('== محاكاة رفع كتاب PDF من الهاتف ==');
const pdfBytes = fs.readFileSync(path.join(__dirname, 'fixtures', 'test-book.pdf'));
const pdfFile = new w.File([pdfBytes], 'كتاب التجربة.pdf', { type: 'application/pdf' });

try {
  await w.ILSLibrary.handleFiles([pdfFile]);
  const books = await w.ILS.Store.all(w.ILS.STORES.BOOKS);
  check('الكتاب محفوظ في IndexedDB', books.length === 1, 'count=' + books.length);
  check('الاسم منظفاً دون الامتداد', books[0] && books[0].name === 'كتاب التجربة', books[0] && books[0].name);
  check('الصيغة PDF', books[0] && books[0].format === 'pdf');
  check('الملف نفسه محفوظ (blob)', !!books[0] && !!books[0].blob && (!books[0].blob.size || books[0].blob.size === pdfBytes.length));
  const html = w.document.getElementById('booksList').innerHTML;
  check('البطاقة ظهرت في القائمة', html.includes('كتاب التجربة'));
  check('زر القارئ موجود في البطاقة', html.includes('#/read?book='));
  const statusHtml = w.document.getElementById('uploadStatus').innerHTML;
  check('لا خطأ حفظ أحمر في رسالة الرفع', !statusHtml.includes('تعذر الحفظ'), statusHtml.slice(0, 200));
  check('سطر الحفظ الأخضر ظهر', statusHtml.includes('تم الحفظ'));
} catch (e) {
  failed++;
  console.log('  ✖ انفجر مسار الرفع بكامله: ' + (e && e.stack || e));
}

console.log('== محاكاة رفع DOCX وEPUB معاً (رفع متعدد) ==');
const docxBytes = fs.readFileSync(path.join(__dirname, 'fixtures', 'test-book.docx'));
const epubBytes = fs.readFileSync(path.join(__dirname, 'fixtures', 'test-book.epub'));
const file2 = new w.File([docxBytes], 'متن.docx', { type: '' });
const file3 = new w.File([epubBytes], 'رسالة.epub', { type: 'application/epub+zip' });
try {
  await w.ILSLibrary.handleFiles([file2, file3]);
  const books = await w.ILS.Store.all(w.ILS.STORES.BOOKS);
  check('الكتب الثلاثة محفوظة', books.length === 3, 'count=' + books.length);
  check('DOCX صيغته docx', books.some(b => b.name === 'متن' && b.format === 'docx'));
  check('EPUB صيغته epub', books.some(b => b.name === 'رسالة' && b.format === 'epub'));
  const html = w.document.getElementById('booksList').innerHTML;
  check('البطاقات الثلاث ظهرت', html.includes('متن') && html.includes('رسالة'));
} catch (e) {
  failed++;
  console.log('  ✖ فشل الرفع المتعدد: ' + (e && e.stack || e));
}

console.log('== رفض صيغة غير مدعومة مع بقاء المكتبة سليمة ==');
try {
  await w.ILSLibrary.handleFiles([new w.File(['x'], 'ملاحظات.txt', { type: 'text/plain' })]);
  const books = await w.ILS.Store.all(w.ILS.STORES.BOOKS);
  check('لم يُحفظ الملف غير المدعوم', books.length === 3);
  check('رسالة الخطأ ظهرت بالأحمر', w.document.getElementById('uploadStatus').innerHTML.includes('صيغة غير مدعومة'));
} catch (e) {
  failed++;
  console.log('  ✖ فشل مسار الرفض: ' + (e && e.stack || e));
}

console.log('== استئناف العمل بعد "إغلاق الموقع" (فتح قاعدة جديدة بنفس البيانات) ==');
try {
  const books = await w.ILSLibrary.refresh();
  check('الكتب موجودة بعد إعادة الفتح دون رفع', books.length === 3);
} catch (e) {
  failed++;
  console.log('  ✖ فشل الاستئناف: ' + (e && e.stack || e));
}

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
