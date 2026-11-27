/* اختبارات المرحلة B: استخراج النصوص من ملفات PDF/DOCX/EPUB حقيقية */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import { createRequire } from 'module';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const mammoth = require('mammoth');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(__dirname, 'fixtures');
let passed = 0, failed = 0;
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.log('  ✖ ' + name + (extra ? ' — ' + extra : '')); }
};

/* تحميل extract.js في بيئة معزولة (بدون document — الدوال النقية فقط) */
const sb = { window: {}, console };
const ilsCore = fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8');
vm.createContext(sb);
vm.runInContext(ilsCore, sb);
const E = { exports: {} };
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'extract.js'), 'utf8'), sb);
const X = sb.window.ILSExtract;

console.log('== 1) الدوال النقية للاستخراج ==');
check('stripHtml يزيل الوسوم ويحفظ العربية', X.stripHtml('<p>قال <b>العلماء</b>: العلمُ نور</p>&amp;') === 'قال العلماء: العلمُ نور\n&');
check('stripHtml يقسم على العناوين', X.stripHtml('<h1>باب الأول</h1><p>النص</p>').includes('\n'));
check('splitIntoChunks يقسم النص الطويل', X.splitIntoChunks('سطر.\n'.repeat(2000), 1800).length > 5);
check('splitIntoChunks يحفظ الكلمات', (() => { const c = X.splitIntoChunks('الفقه أصول.\nالعلم نور.\n', 10); return c.join(' ').includes('العلم نور'); })());
check('parsePageRange 12-30', JSON.stringify(X.parsePageRange('12-30', 100)) === '[12,30]');
check('parsePageRange معكوس 30-12', JSON.stringify(X.parsePageRange('30-12', 100)) === '[12,30]');
check('parsePageRange صفحة واحدة', JSON.stringify(X.parsePageRange('7', 100)) === '[7,7]');
check('parsePageRange يمنع تجاوز النهاية', JSON.stringify(X.parsePageRange('95-120', 100)) === '[95,100]');
check('parsePageRange يرفض اللاغي', X.parsePageRange('abc', 100) === null && X.parsePageRange('', 100) === null);
check('mergePages يدمج دون تكرار ويحفظ الترتيب', (() => {
  const m = X.mergePages([{ num: 2, text: 'b' }, { num: 1, text: 'a' }], [{ num: 2, text: 'b2' }, { num: 3, text: 'c' }]);
  return JSON.stringify(m.map(p => p.num)) === '[1,2,3]' && m[1].text === 'b2';
})());
check('parseContainerPath', X.parseContainerPath('<rootfile full-path="OEBPS/content.opf"/>') === 'OEBPS/content.opf');
const opf = X.parseOpf('<manifest><item id="ch2" href="c2.xhtml" media-type="application/xhtml+xml"/><item id="ch1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="css" href="s.css" media-type="text/css"/></manifest><spine><itemref idref="ch1"/><itemref idref="ch2"/></spine>');
check('parseOpf يستخرج spine بالترتيب الصحيح', JSON.stringify(opf.spine) === '["c1.xhtml","c2.xhtml"]');
check('parseOpf يتجاهل غير xhtml', !Object.values(opf.manifest).some(h => h.includes('.css')));
check('resolveOpfPath نسبة عادية', X.resolveOpfPath('OEBPS/content.opf', 'ch1.xhtml') === 'OEBPS/ch1.xhtml');
check('resolveOpfPath مع ../', X.resolveOpfPath('OEBPS/text/content.opf', '../ch1.xhtml') === 'OEBPS/ch1.xhtml');

console.log('== 2) استخراج نص PDF حقيقي (PDF.js في Node — نفس محرك المتصفح) ==');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
{
  const data = new Uint8Array(fs.readFileSync(path.join(FIX, 'test-book.pdf')));
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  check('عدد صفحات PDF = 2', doc.numPages === 2, 'الفعلي: ' + doc.numPages);
  const p1 = await doc.getPage(1);
  const t1 = (await p1.getTextContent()).items.map(i => i.str).join(' ');
  check('نص الصفحة الأولى صحيح', t1.includes('Page one content'), t1);
  const p2 = await doc.getPage(2);
  const t2 = (await p2.getTextContent()).items.map(i => i.str).join(' ');
  check('نص الصفحة الثانية صحيح', t2.includes('Page two content'), t2);
  doc.destroy();
}

console.log('== 3) استخراج نص DOCX حقيقي (mammoth) ==');
{
  const buf = fs.readFileSync(path.join(FIX, 'test-book.docx'));
  const res = await mammoth.extractRawText({ buffer: buf });
  check('النص العربي مستخرج من DOCX', res.value.includes('طلب العلم فرض على كل مسلم'), res.value.slice(0, 80));
  const chunks = X.splitIntoChunks(res.value, 1800);
  check('تقسيم DOCX لمقاطع يحفظ النص', chunks.length >= 1 && chunks.join(' ').includes('خشية والوقار'));
}

console.log('== 4) استخراج نص EPUB حقيقي (JSZip + محللات extract.js نفسها) ==');
{
  const buf = fs.readFileSync(path.join(FIX, 'test-book.epub'));
  const zip = await JSZip.loadAsync(buf);
  const opfPath = X.parseContainerPath(await zip.file('META-INF/container.xml').async('string'));
  check('إيجاد OPF داخل EPUB', opfPath === 'OEBPS/content.opf', opfPath);
  const { spine } = X.parseOpf(await zip.file(opfPath).async('string'));
  check('spine فيه فصلان بالترتيب', spine.length === 2 && spine[0] === 'ch1.xhtml');
  let allText = '', chapters = 0;
  for (const href of spine) {
    const f = zip.file(X.resolveOpfPath(opfPath, href));
    const text = X.stripHtml(await f.async('string'));
    if (text) chapters++;
    allText += '\n' + text;
  }
  check('فصلان مستخرجان بنص عربي', chapters === 2 && allText.includes('في فضل العلم') && allText.includes('في خشية الله'));
  check('النص خالٍ من وسوم HTML', !/<[a-z]/i.test(allText));
  const chunks = X.splitIntoChunks(allText, 2200);
  check('الفصول الطويلة تقسم لمقاطع متعددة', chunks.length >= 2, 'count=' + chunks.length);
}


console.log('== 5) تصنيف حالة النص بعد الاستخراج (no_text / partialText / كامل) ==');
{
  const cls = X.classifyTextPages;
  const allEmpty = cls({ pages: 2 }, [{ num: 1, text: '   ' }, { num: 2, text: '' }]);
  check('كل الصفحات فارغة → no_text و textPages = 0', allEmpty.extractionStatus === 'no_text' && allEmpty.textPages === 0, JSON.stringify(allEmpty));
  const noPages = cls({}, []);
  check('لا صفحات إطلاقاً → no_text', noPages.extractionStatus === 'no_text' && noPages.textPages === 0, JSON.stringify(noPages));
  const partial = cls({}, [{ num: 1, text: 'نص' }, { num: 2, text: '   ' }, { num: 3, text: '' }]);
  check('أقل من نصف الصفحات فيها نص → done + partialText و textPages = 1 فقط', partial.extractionStatus === 'done' && partial.partialText === true && partial.textPages === 1, JSON.stringify(partial));
  const boundary = cls({}, [{ num: 1, text: 'a' }, { num: 2, text: '' }, { num: 3, text: 'c' }, { num: 4, text: '' }]);
  check('حدّ النصف تماماً (2 من 4) ليس جزئياً', boundary.extractionStatus === 'done' && !boundary.partialText && boundary.textPages === 2, JSON.stringify(boundary));
  const full = cls({}, [{ num: 1, text: 'a' }, { num: 2, text: 'b' }]);
  check('كل الصفحات نصية → done بلا partialText', full.extractionStatus === 'done' && !full.partialText && full.textPages === 2);
  const ocrExtra = cls({}, [{ num: 1, text: 'نص' }], { ocrUsed: true });
  check('بيانات OCR الإضافية تُحفظ في meta (مسار ocrBook)', ocrExtra.ocrUsed === true && ocrExtra.extractionStatus === 'done');
  const upgraded = cls({ partialText: true }, [{ num: 1, text: 'نص كامل هنا' }]);
  check('إعادة الاستخراج تُزيل partialText القديم', upgraded.partialText === undefined, JSON.stringify(upgraded));
}

console.log('== 6) extractBook حقيقي في jsdom: كتاب مصوَّر بلا نص → no_text + كتاب جزئي → partialText ==');
{
  const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>
    <div id="toast" hidden></div>
    <div id="booksList"></div><p id="booksEmpty"></p><div id="uploadStatus" hidden></div>
    <h2 id="readerTitle"></h2><div id="readerSub"></div>
    <div id="readerExtractPanel" hidden><div id="readerExtractInfo"></div><div id="readerRangeRow"><input id="readerRangeInput"></div><div id="readerOcrRow"></div></div>
    <div id="readerPageNav" hidden><span id="readerPageLabel"></span><input id="readerPageInput"><span id="readerPageTotal"></span><button id="readerPrev"></button><button id="readerNext"></button><button id="readerGo"></button></div>
    <div id="readerPageBadge"></div><div id="readerText"></div>
    <div id="readerProgress" hidden><div></div></div><div id="readerStatus" hidden></div>
    <button id="readerBack"></button><button id="readerExtractAll"></button><button id="readerExtractRange"></button><button id="readerOcrBtn"></button>
    <form id="collectForm"><input id="collectQuery"><select id="collectMode"><option value="word"></option></select>
      <div id="collectWindowRow"><input id="collectWindow" value="12"></div>
      <div id="collectStrictRow"><input id="collectStrict" type="checkbox"></div>
      <input id="collectFrom"><input id="collectTo"><div id="collectBooks"></div><button id="collectSearchBtn"></form>
    <div id="collectStatus"></div><div id="collectResults"></div>
  </body></html>`, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.indexedDB = fakeIDB;
  for (const f of ['js/db.js', 'js/extract.js', 'js/library.js', 'js/reader.js', 'js/search.js', 'js/collect.js']) {
    w.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  w.ILSExtract.loadPdfJs = async () => pdfjs;
  w.ILSExtract.loadMammoth = async () => ({
    extractRawText: async ({ arrayBuffer }) => mammoth.extractRawText({ buffer: Buffer.from(arrayBuffer) })
  });
  const ST = w.ILS.STORES;
  const mkBook = (id, name, fixture, format) => {
    const bytes = fs.readFileSync(path.join(FIX, fixture));
    return { id, name, author: 'مؤلف', category: 'general', format, size: bytes.length, addedAt: Date.now(), blob: new Blob([bytes], { type: '' }), meta: { pages: 3, chapters: null, extractionStatus: 'pending' } };
  };
  const bookNT = mkBook('nt1', 'كتاب مصوَّر', 'scanned-book.pdf', 'pdf');
  const bookPT = mkBook('pt1', 'كتاب جزئي', 'partial-book.pdf', 'pdf');
  const bookED = mkBook('ed1', 'ملف فارغ', 'empty-book.docx', 'docx');
  for (const b of [bookNT, bookPT, bookED]) await w.ILS.Store.put(ST.BOOKS, b);

  const docNT = await w.ILSExtract.extractBook(bookNT);
  let rec = await w.ILS.Store.get(ST.BOOKS, 'nt1');
  check('extractBook (PDF مصوَّر): 3 صفحات كلها بلا نص', docNT.pages.length === 3 && docNT.pages.every(p => !p.text.trim()));
  check('extractBook (PDF مصوَّر): extractionStatus = no_text', rec.meta.extractionStatus === 'no_text', JSON.stringify(rec.meta));
  check('extractBook (PDF مصوَّر): textPages = 0', rec.meta.textPages === 0, JSON.stringify(rec.meta));

  const docPT = await w.ILSExtract.extractBook(bookPT);
  rec = await w.ILS.Store.get(ST.BOOKS, 'pt1');
  check('extractBook (PDF جزئي): نص الصفحة 1 محفوظ حرفياً', docPT.pages[0].text.includes('Page one content'));
  check('extractBook (PDF جزئي): extractionStatus = done', rec.meta.extractionStatus === 'done');
  check('extractBook (PDF جزئي): textPages = 1 (الصفحات غير الفارغة فقط)', rec.meta.textPages === 1, JSON.stringify(rec.meta));
  check('extractBook (PDF جزئي): partialText = true', rec.meta.partialText === true, JSON.stringify(rec.meta));

  const docED = await w.ILSExtract.extractBook(bookED);
  rec = await w.ILS.Store.get(ST.BOOKS, 'ed1');
  check('extractBook (DOCX بلا نص): لا صفحات نصية', docED.pages.length === 0);
  check('extractBook (DOCX بلا نص): extractionStatus = no_text و textPages = 0', rec.meta.extractionStatus === 'no_text' && rec.meta.textPages === 0, JSON.stringify(rec.meta));

  console.log('== 7) تنبيه no_text في المكتبة والقارئ وجمع المادة + استبعاده من البحث ==');
  await w.ILSLibrary.refresh();
  const libHtml = w.document.getElementById('booksList').innerHTML;
  check('المكتبة تعرض تنبيه الكتاب المصوَّر بلا نص', libHtml.includes('مصوَّر بلا نص — لن يظهر في البحث. استخدم نسخة نصية أو OCR'), libHtml.slice(0, 300));

  w.location.hash = '#/read?book=nt1';
  await w.ILSReader.openFromHash();
  check('القارئ يعرض تنبيه الكتاب المصوَّر بلا نص', w.document.getElementById('readerExtractInfo').innerHTML.includes('مصوَّر بلا نص — لن يظهر في البحث. استخدم نسخة نصية أو OCR'), w.document.getElementById('readerExtractInfo').innerHTML.slice(0, 300));

  await w.ILSCollect.init();
  const cbHtml = w.document.getElementById('collectBooks').innerHTML;
  check('جمع المادة: كتابا no_text بلا خانة بحث', !cbHtml.includes('value="nt1"') && !cbHtml.includes('value="ed1"'), cbHtml.slice(0, 300));
  check('جمع المادة: الكتاب الجزئي وحده في قائمة البحث', cbHtml.includes('value="pt1"'));
  check('جمع المادة: تنبيه واضح باسم الكتب بلا نص', cbHtml.includes('مصوَّر بلا نص — لن يظهر في البحث. استخدم نسخة نصية أو OCR') && cbHtml.includes('كتاب مصوَّر') && cbHtml.includes('ملف فارغ'));

  w.document.getElementById('collectQuery').value = 'كلمة_غائبة_تماما';
  w.document.getElementById('collectForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 200));
  const resHtml = w.document.getElementById('collectResults').innerHTML;
  check('بحث بلا نتائج: رسالة لا نتائج ظهرت', resHtml.includes('لا نتائج'));
  check('بحث بلا نتائج: تنبيه النص الجزئي ظهر باسم الكتاب الجزئي', resHtml.includes('أقل من نصف صفحاتها') && resHtml.includes('كتاب جزئي'), resHtml.slice(0, 300));
}

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
