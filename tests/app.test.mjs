/* اختبار التوجيه الكامل: index.html الحقيقي + app.js + كل الوحدات — مسار القارئ #/read?book= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');

let passed = 0, failed = 0;
function check(name, ok, extra) {
  if (ok) { passed++; console.log('  \u2714 ' + name); }
  else { failed++; console.log('  \u2716 ' + name + (extra !== undefined ? ' \u2014 ' + (typeof extra === 'string' ? extra.slice(0, 300) : JSON.stringify(extra)) : '')); }
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.indexedDB = fakeIDB;

const srcs = [...html.matchAll(/<script src="(js\/[^"?]+)[^"]*"><\/script>/g)].map(m => m[1]);
check('فهرسة السكربتات: 16 سكربتاً محلياً من index.html', srcs.length === 16, srcs);
for (const s of srcs) w.eval(fs.readFileSync(path.join(ROOT, s), 'utf8'));

const ST = w.ILS.STORES;
const bytes = fs.readFileSync(path.join(FIX, 'test-book.pdf'));
await w.ILS.Store.put(ST.BOOKS, {
  id: 'rt1', name: 'كتاب القارئ التجريبي', author: 'مؤلف تجريبي', category: 'general',
  format: 'pdf', size: bytes.length, addedAt: Date.now(), blob: new Blob([bytes], { type: '' }),
  meta: { pages: 2, chapters: null, extractionStatus: 'done', textPages: 2 }
});
await w.ILS.Store.put(ST.TEXTS, {
  bookId: 'rt1', totalPages: 2, logicalPages: false, hasRealPages: true, status: 'full',
  pages: [{ num: 1, text: 'نص الصفحة الأولى للتجربة.' }, { num: 2, text: 'نص الصفحة الثانية للتجربة.' }],
  updatedAt: Date.now()
});

await new Promise(r => setTimeout(r, 600));

w.location.hash = '#/read?book=rt1&page=1';
w.dispatchEvent(new w.Event('hashchange'));
await new Promise(r => setTimeout(r, 300));

const readView = w.document.getElementById('view-read');
check('فتح #/read: view-read يظهر (hidden === false)', readView.hidden === false, { hidden: readView.hidden });
check('فتح #/read: readerTitle يحمل اسم الكتاب', w.document.getElementById('readerTitle').textContent.includes('كتاب القارئ التجريبي'), w.document.getElementById('readerTitle').textContent);
const others = [...w.document.querySelectorAll('.view')].filter(v => v.id !== 'view-read');
check('فتح #/read: كل الأقسام الأخرى مخفية', others.length > 0 && others.every(v => v.hidden === true), others.map(v => v.id + ':' + v.hidden).join(', '));
check('فتح #/read: لوحة التحكم مخفية تحديداً', w.document.getElementById('view-dashboard').hidden === true);

w.location.hash = '#/library';
w.dispatchEvent(new w.Event('hashchange'));
await new Promise(r => setTimeout(r, 300));

check('الرجوع إلى #/library: view-read يعود مخفياً', w.document.getElementById('view-read').hidden === true);
check('الرجوع إلى #/library: view-library يظهر', w.document.getElementById('view-library').hidden === false);

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
