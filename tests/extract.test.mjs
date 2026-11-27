/* اختبارات المرحلة B: استخراج النصوص من ملفات PDF/DOCX/EPUB حقيقية */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import { createRequire } from 'module';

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

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
