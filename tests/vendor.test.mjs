/* اختباران: (1) لوادر extract.js تحاول المسار المحلي vendor/ أولاً ثم CDN؛ (2) رسالة فشل الاستخراج تبقى ظاهرة في القارئ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(name, ok, extra) {
  if (ok) { passed++; console.log('  \u2714 ' + name); }
  else { failed++; console.log('  \u2716 ' + name + (extra !== undefined ? ' \u2014 ' + (typeof extra === 'string' ? extra.slice(0, 300) : JSON.stringify(extra)) : '')); }
}

const extractSrc = fs.readFileSync(path.join(ROOT, 'js/extract.js'), 'utf8');
const appHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* ---------- 1) loadMammoth و loadJsZip: محلي أولاً ---------- */
{
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/', runScripts: 'outside-only' });
  const w = dom.window;
  w.indexedDB = fakeIDB;
  w.ILS = { Store: { get: async () => null }, STORES: {} };
  w.ILSExtract = undefined;
  w.eval(extractSrc);

  const attempts = [];
  const origCreate = w.document.createElement.bind(w.document);
  w.document.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === 'script') {
      let src = '';
      Object.defineProperty(el, 'src', {
        set(v) {
          src = String(v);
          attempts.push(src);
          queueMicrotask(() => el.dispatchEvent(new w.Event('error')));
        },
        get() { return src; }
      });
    }
    return el;
  };

  let mammothErr = null;
  await w.ILSExtract.loadMammoth().catch(e => { mammothErr = e; });
  check('loadMammoth: المسار المحلي vendor/ أولاً', attempts[0] === './vendor/mammoth.browser.min.js', attempts);
  check('loadMammoth: CDN احتياطاً بعد فشل المحلي', attempts[1] === 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js', attempts);
  check('loadMammoth: يفشل صراحة بعد فشل الاثنين', mammothErr !== null, mammothErr && mammothErr.message);

  const zipAttempts = attempts.slice();
  let zipErr = null;
  await w.ILSExtract.loadJsZip().catch(e => { zipErr = e; });
  check('loadJsZip: المسار المحلي vendor/ أولاً', attempts[2] === './vendor/jszip.min.js', attempts);
  check('loadJsZip: CDN احتياطاً بعد فشل المحلي', attempts[3] === 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', attempts);
  check('loadJsZip: يفشل صراحة بعد فشل الاثنين', zipErr !== null, zipErr && zipErr.message);

  check('vendor: ملفات المكتبات الثلاثة موجودة في المستودع',
    fs.existsSync(path.join(ROOT, 'vendor/mammoth.browser.min.js')) &&
    fs.existsSync(path.join(ROOT, 'vendor/jszip.min.js')) &&
    fs.existsSync(path.join(ROOT, 'vendor/pdfjs/pdf.min.mjs')) &&
    fs.existsSync(path.join(ROOT, 'vendor/pdfjs/pdf.worker.min.mjs')));
  check('extract.js: مسارات vendor في المصدر', extractSrc.includes("'./vendor/mammoth.browser.min.js'") && extractSrc.includes("'./vendor/jszip.min.js'") && extractSrc.includes("'./vendor/pdfjs/'"));
}

/* ---------- 2) رسالة الخطأ تبقى ظاهرة بعد فشل الاستخراج ---------- */
{
  const dom = new JSDOM(appHtml, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.indexedDB = fakeIDB;
  const srcs = [...appHtml.matchAll(/<script src="(js\/[^"?]+)[^"]*"><\/script>/g)].map(m => m[1]);
  for (const s of srcs) w.eval(fs.readFileSync(path.join(ROOT, s), 'utf8'));

  const ST = w.ILS.STORES;
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures/test-book.pdf'));
  await w.ILS.Store.put(ST.BOOKS, {
    id: 'rf1', name: 'كتاب فشل الاستخراج', author: 'مؤلف', category: 'general',
    format: 'pdf', size: bytes.length, addedAt: Date.now(), blob: new Blob([bytes], { type: '' }),
    meta: { pages: 2, chapters: null, extractionStatus: 'pending' }
  });
  await new Promise(r => setTimeout(r, 600));

  w.location.hash = '#/read?book=rf1&page=1';
  w.dispatchEvent(new w.Event('hashchange'));
  await new Promise(r => setTimeout(r, 300));

  w.ILSExtract.loadPdfJs = async () => { throw new Error('تعذّر تحميل مكتبة PDF'); };
  w.document.getElementById('readerExtractAll').click();
  await new Promise(r => setTimeout(r, 300));

  const status = w.document.getElementById('readerStatus');
  check('فشل الاستخراج: الرسالة ظاهرة (status غير مخفي)', status.hidden === false, { hidden: status.hidden, text: status.textContent });
  check('فشل الاستخراج: نص الرسالة يذكر الفشل وسببه', status.textContent.includes('فشل الاستخراج') && status.textContent.includes('تعذّر تحميل مكتبة PDF'), status.textContent);
  check('فشل الاستخراج: الرسالة بلون الخطأ (className=err)', status.className === 'err', status.className);
  check('فشل الاستخراج: شريط التقدم مخفي', w.document.getElementById('readerProgress').hidden === true);
  check('فشل الاستخراج: render لم يمسح الرسالة', w.document.getElementById('readerExtractInfo').innerHTML.length > 0 && status.textContent !== '');
}

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
