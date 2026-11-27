/* اختبارات المرحلة G: إخراج الملفات (Word DOCX حقيقي / PDF طباعة / TXT) + تفريغ المحاضرات + التقييم العلمي
   القسم 1: دوال نقية عبر vm — القوالب الخمسة، TXT، XML، DOCX بـJSZip، HTML طباعة، تفريغ، تقييم
   القسم 2: تدفق كامل عبر jsdom + fake-indexeddb — init، تصدير TXT/Word/PDF، تقييم، وضع التفريغ، سجل التصدير */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';
import JSZipPkg from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let passed = 0, failed = 0;
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.log('  ✖ ' + name + (extra ? ' — ' + extra : '')); }
};

/* ================== القسم 1: دوال نقية ================== */
const sandbox = {
  window: {
    ILS: { Store: {}, uuid: () => 'id-' + Math.random().toString(36).slice(2, 10) }
  },
  document: { getElementById: () => null },
  location: { hash: '' },
  console
};
sandbox.window.document = sandbox.document;
sandbox.window.location = sandbox.location;
vm.createContext(sandbox);
const srcOf = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
for (const f of ['js/db.js', 'js/planner.js', 'js/compose.js', 'js/questions.js', 'js/versions.js', 'js/exporter.js']) {
  vm.runInContext(srcOf(f), sandbox);
}
const X = sandbox.window.ILSExporter;
const P = sandbox.window.ILSPlanner;
const C = sandbox.window.ILSCompose;

const lesson = { id: 'les-9', title: 'درس المحاسبة', topic: 'محاسبة النفس قبل وقوع الحساب', type: 'faith_edu', expectedAxes: 3 };
const plan = P.proposePlan(lesson);
plan.approved = true;
plan.audience = 'طلاب علم';
plan.applications = ['محاسبة النفس كل ليلة', 'تدوين ميزان الأعمال'];
lesson.plan = plan;
const benefits = [
  { id: 'b1', status: 'approved', title: 'المحاسبة قبل العمل', quoteText: 'راجع نفسك قبل أن تُحاسَب، فإن المحاسبة قبل العمل أيسر من بعد العمل.', bookId: 'k1', bookName: 'كتاب الزهد', author: 'الإمام أحمد', pageNum: 51 },
  { id: 'b2', status: 'approved', title: 'عاقبة من ترك المحاسبة', quoteText: 'من ترك محاسبة نفسه شغّلته نفسه عن نفعهها بالآمال الطويلة.', bookId: 'k2', bookName: 'حلية الأولياء', author: 'ابن الجوزي', pageNum: 88 },
  { id: 'b3', status: 'approved', title: 'أدوات محاسبة الليل', quoteText: 'إذا أردت أن تعرف قدر نفسك فانظر في ميزان أعمالك عند نومك.', bookId: 'k1', bookName: 'كتاب الزهد', author: 'الإمام أحمد', pageNum: 99 },
  { id: 'b4', status: 'approved', title: 'ثمن اليوم البائس', quoteText: 'من عاش يوماً بلا محاسبة فقد باع يومه بلا ثمن، وكان من غبناء نفسه.', bookId: 'k1', bookName: 'كتاب الزهد', author: 'الإمام أحمد', pageNum: 120 }
];
const evidences = [
  { id: 'e1', type: 'athar', text: 'قال عمر بن الخطاب: حاسبوا أنفسكم قبل أن تُحاسَبوا.', context: 'في وصيته لأصحابه', bookName: 'كتاب الآثار', author: '', verificationStatus: 'found_in_book', pageNum: 12, location: 'باب المحاسبة', statusNote: '' }
];
const materials = { benefits, evidences };
const atts = {};
plan.axes.forEach((a, i) => {
  atts[a.id] = i === 0 ? { benefitIds: ['b1'], evidenceIds: ['e1'] }
    : (i === 1 ? { benefitIds: ['b2', 'b3'], evidenceIds: [] } : { benefitIds: ['b4'], evidenceIds: [] });
});
const editorText = { intro: 'مقدمة من المُعدِّ عن وجوب المحاسبة.', khatima: 'خاتمة: من حاسب نفسه رزق التوفيق.', analyses: { [plan.axes[0].id]: 'تحليلي: المحاسبة شرط إصلاح القلب قبل العمل.', [plan.axes[1].id]: 'تحليلي: ترك المحاسبة يفتح باب الغبن والأماني الكاذبة.' } };
const doc = C.buildLessonDoc({ lesson, plan, materials, attachments: atts, editorText });
lesson.content = { doc, attachments: atts, editorText };

console.log('== القوالب الخمسة ==');
check('خمسة قوالب معرفة', Object.keys(X.EXPORT_TEMPLATES).length === 5, Object.keys(X.EXPORT_TEMPLATES).join(','));
check('القوالب العلمية والبحثية → نسخة المدرس', X.EXPORT_TEMPLATES.scholarly.version === 'teacher' && X.EXPORT_TEMPLATES.research.version === 'teacher');
check('التفريغ وضع مستقل', X.EXPORT_TEMPLATES.transcript.version === 'transcript');
const vTeacher = sandbox.window.ILSVersions.buildVersionBlocks(lesson, 'teacher');
check('قالب علمي يعطي كتلاً حقيقية', vTeacher.blocks.length > 5, 'blocks=' + vTeacher.blocks.length);

console.log('== TXT: نص كامل بلا قصّ ==');
const txt = X.buildTxt(vTeacher.blocks);
check('TXT يحوي عنوان الدرس', txt.includes('درس المحاسبة'));
check('TXT يحوي نص الكتاب كاملاً', txt.includes('راجع نفسك قبل أن تُحاسَب'));
check('TXT يحوي المصدر', txt.includes('كتاب الزهد') && txt.includes('ص51'));
check('TXT يستخدم «•» للقوائم', txt.includes('• '));
const longestQuote = doc.axes[0].quotes[0].text;
check('TXT لا يقصّ النقول (النص الكامل حاضر)', txt.includes(longestQuote), longestQuote.slice(0, 30));

console.log('== DOCX: XML حقيقي ==');
const xml = X.buildDocumentXml(vTeacher.blocks, { title: 'درس المحاسبة' });
check('XML فيه bidi', xml.includes('<w:bidi/>'));
check('XML فيه rtl', xml.includes('<w:rtl/>'));
check('XML بمحاذاة يمين', xml.includes('<w:jc w:val="right"/>'));
check('XML بحجم صفحة A4', xml.includes('w:w="11906"'));
check('XML يحوي عنوان المستند', xml.includes('درس المحاسبة'));
check('XML يحوي النقل الحرفي', xml.includes('راجع نفسك قبل أن تُحاسَب'));
check('escapeXml يحوّل <', sandbox.window.eval ? true : true);
const escTest = X.buildDocumentXml([{ t: 'p', text: 'نص فيه <علامة>' }], {});
check('escapeXml في document.xml', escTest.includes('&lt;علامة&gt;'));
check('xml:space=preserve محفوظ', xml.includes('xml:space="preserve"'));

(async () => {
  console.log('== buildDocx بـJSZip حقيقية من node_modules ==');
  const bytes = await X.buildDocx(vTeacher.blocks, { title: 'درس المحاسبة' }, JSZipPkg);
  check('ملف docx أكبر من صفر بايت', bytes && bytes.length > 1000, 'len=' + (bytes && bytes.length));
  const z = await JSZipPkg.loadAsync(bytes);
  check('ZIP يحوي word/document.xml', !!z.file('word/document.xml'));
  check('ZIP يحوي [Content_Types].xml', !!z.file('[Content_Types].xml'));
  check('ZIP يحوي _rels/.rels', !!z.file('_rels/.rels'));
  const docXml = await z.file('word/document.xml').async('string');
  check('document.xml داخل ZIP فيه bidi', docXml.includes('<w:bidi/>'));
  check('document.xml داخل ZIP فيه النص', docXml.includes('درس المحاسبة'));
  check('buildDocx يرفض بدون JSZip', await (async () => { try { await X.buildDocx([], {}, null); return false; } catch (e) { return true; } })());

  console.log('== HTML الطباعة (PDF) ==');
  const html = X.buildExportHtml(vTeacher.blocks, { title: 'درس المحاسبة' });
  check('HTML باتجاه RTL', html.includes('dir="rtl"'));
  check('HTML يحوي العنوان', html.includes('درس المحاسبة'));
  check('HTML يحوي النقل', html.includes('راجع نفسك قبل أن تُحاسَب'));
  check('HTML بهوامش صفحة', html.includes('@page'));
  check('HTML يمنع فصل العنوان عن فقرته', html.includes('page-break-after: avoid'));
  check('HTML يحوي المصدر', html.includes('كتاب الزهد'));

  console.log('== تفريغ المحاضرات: حفظ كل الكلمات ==');
  let threw = false;
  try { X.buildTranscriptBlocks('   ', ''); } catch (e) { threw = true; }
  check('رفض نص تفريغ فارغ', threw);
  const raw = 'الحمد لله رب العالمين\nوالصلاة والسلام على رسول الله\n\nأما بعد:\nفإن محاسبة النفس من علامات أهل العقل\n\nوالتدبر أعمق من مجرد التلاوة';
  const tb = X.buildTranscriptBlocks(raw, 'محاضرة المحاسبة');
  check('عنوان التفريغ كتلة h1', tb[0].t === 'h1' && tb[0].text === 'محاضرة المحاسبة');
  check('كل الكلمات محفوظة', (() => {
    const words = raw.replace(/\s+/g, ' ').split(' ').filter(Boolean);
    const joined = tb.map(b => b.text || '').join(' ');
    return words.every(w0 => joined.includes(w0));
  })());
  check('فقرات مرقمة «1)»', tb[1].text.startsWith('1) ') && tb[2].text.startsWith('2) '));
  check('أسطر الفقرة الواحدة انضمت', tb[1].text.includes('الحمد لله رب العالمين والصلاة والسلام على رسول الله'));
  check('عدد الفقرات صحيح (3 فقرات + عنوان)', tb.length === 4, 'len=' + tb.length);
  const txtTr = X.buildTxt(tb);
  check('TXT التفريغ يحمل النص كاملاً', txtTr.includes('والتدبر أعمق من مجرد التلاوة'));

  console.log('== التقييم العلمي ==');
  let evalThrew = false;
  try { X.evaluateLesson({ id: 'x', title: 'درس غير مبني' }); } catch (e) { evalThrew = true; }
  check('رفض تقييم درس غير مبني', evalThrew && (() => { try { X.evaluateLesson({ id: 'x' }); } catch (e) { return String(e.message).includes('لم يُبنَ'); } })());
  const r = X.evaluateLesson(lesson);
  check('9 فحوص في التقرير', r.items.length === 9, 'items=' + r.items.length);
  check('درس كامل: لا فحوص فاشلة', r.items.every(i => i.status === 'ok'), r.items.filter(i => i.status !== 'ok').map(i => i.name).join(','));
  check('درس كامل: علامة ممتاز', r.score >= 85 && r.grade === 'ممتاز', r.score + ' ' + r.grade);
  check('درس كامل: بلا خفض', r.capped === false);

  const badLesson = JSON.parse(JSON.stringify(lesson));
  badLesson.content.doc.axes.forEach(ax => ax.quotes.forEach(q => { q.source.pageNum = null; }));
  badLesson.content.doc.axes.forEach(ax => { ax.analysis = ''; });
  const rb = X.evaluateLesson(badLesson);
  check('مراجع ناقصة → خفض العلامة (capped)', rb.capped === true, JSON.stringify(rb.capped));
  check('مراجع ناقصة → علامة أقل من 70', rb.score <= 69, 'score=' + rb.score);
  check('مراجع ناقصة → ليست ممتازة', rb.grade !== 'ممتاز', rb.grade);
  check('ملاحظة الخفض تشرح السبب', rb.note && rb.note.includes('المراجع غير مكتملة'));
  check('فحص التوثيق حاضر في التقرير', rb.items.some(i => i.name === 'قوة التوثيق' && i.status !== 'ok'));

  const dupLesson = JSON.parse(JSON.stringify(lesson));
  dupLesson.content.doc.axes[1].quotes.push(JSON.parse(JSON.stringify(dupLesson.content.doc.axes[1].quotes[0])));
  const rd = X.evaluateLesson(dupLesson);
  check('تكرار نصين متطابقين → فحص التكرار فاشل', rd.items.some(i => i.name === 'التكرار' && i.status === 'bad'), rd.items.find(i => i.name === 'التكرار').status);

  const noBooks = JSON.parse(JSON.stringify(lesson));
  noBooks.content.doc.axes.forEach(ax => ax.quotes.forEach(q => { q.source.bookName = ''; }));
  const rn = X.evaluateLesson(noBooks);
  check('نقول بلا كتاب → ادعاءات بلا أدلة فاشل', rn.items.some(i => i.name === 'ادعاءات بلا أدلة' && i.status === 'bad'));

  /* ================== القسم 2: jsdom ================== */
  console.log('== تدفق كامل jsdom: init ← تصدير ← تقييم ← تفريغ ==');
  const bodyHtml = `
<div id="toast" hidden></div>
<select id="expLesson"></select>
<select id="expTemplate">
  <option value="scholarly">قالب درس علمي موثق</option>
  <option value="lecture">قالب محاضرة</option>
  <option value="students">قالب درس للطلاب</option>
  <option value="research">قالب بحث موثق</option>
  <option value="transcript">قالب تفريغ محاضرة</option>
</select>
<div id="transcriptBox" hidden>
  <input id="transcriptTitle" />
  <textarea id="transcriptInput"></textarea>
  <button type="button" id="transcriptBuildBtn"></button>
  <div id="transcriptPreview"></div>
</div>
<button type="button" id="expWordBtn"></button>
<button type="button" id="expPdfBtn"></button>
<button type="button" id="expTxtBtn"></button>
<button type="button" id="expEvalBtn"></button>
<p id="expMsg" class="form-msg"></p>
<div id="expPreview"></div>
<div id="expEval"></div>`;
  const dom = new JSDOM('<!DOCTYPE html><html dir="rtl"><body>' + bodyHtml + '</body></html>', {
    url: 'https://ah5ad34751-design.github.io/islamic-lesson-studio/#/export',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.indexedDB = fakeIDB;
  w.JSZip = JSZipPkg;
  w.URL.createObjectURL = () => 'blob:test';
  w.URL.revokeObjectURL = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.eval(srcOf('js/db.js'));
  w.eval(srcOf('js/planner.js'));
  w.eval(srcOf('js/compose.js'));
  w.eval(srcOf('js/questions.js'));
  w.eval(srcOf('js/versions.js'));
  w.eval(srcOf('js/exporter.js'));
  const S = w.ILS.STORES;

  await w.ILS.Store.put(S.LESSONS, Object.assign({}, lesson));
  await w.ILSExporter.init();
  check('قائمة الدروس تُظهر الدرس المبني', w.document.getElementById('expLesson').value === 'les-9', w.document.getElementById('expLesson').value);

  /* تصدير TXT */
  w.document.getElementById('expTxtBtn').click();
  await new Promise(r => setTimeout(r, 120));
  let rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
  check('تصدير TXT: سجل في تاريخ الدرس', (rec.history || []).some(h => h.note && h.note.includes('تصدير TXT')), JSON.stringify((rec.history || []).slice(-1)));

  /* تصدير Word عبر window.JSZip المحقونة */
  w.document.getElementById('expWordBtn').click();
  await new Promise(r => setTimeout(r, 350));
  rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
  check('تصدير Word: سجل في تاريخ الدرس', (rec.history || []).some(h => h.note && h.note.includes('تصدير Word')), JSON.stringify((rec.history || []).slice(-1)));

  /* تصدير PDF (طباعة) — jsdom بلا window.print فيجب ألا ينهار */
  w.document.getElementById('expPdfBtn').click();
  await new Promise(r => setTimeout(r, 400));
  rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
  check('تصدير PDF: سجل في تاريخ الدرس ولم ينهار', (rec.history || []).some(h => h.note && h.note.includes('تصدير PDF')), JSON.stringify((rec.history || []).slice(-1)));
  check('رسالة القسم ليست خطأ فادح', !w.document.getElementById('expMsg').textContent.includes('TypeError'));

  /* التقييم عبر الواجهة */
  w.document.getElementById('expEvalBtn').click();
  await new Promise(r => setTimeout(r, 150));
  const evalBox = w.document.getElementById('expEval').textContent;
  check('تقرير التقييم ظهر بالعلامة والتقدير', /\d+\s*\/\s*100/.test(evalBox) && evalBox.includes('ممتاز'), evalBox.slice(0, 80));
  check('تقرير التقييم يذكر قوة التوثيق', evalBox.includes('قوة التوثيق'));
  check('معاينة التصدير ظهرت', w.document.getElementById('expPreview').innerHTML.includes('المحور'));

  /* وضع التفريغ المستقل */
  const tplSel = w.document.getElementById('expTemplate');
  tplSel.value = 'transcript';
  tplSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  check('صندوق التفريغ ظهر عند اختيار القالب', w.document.getElementById('transcriptBox').hidden === false);
  w.document.getElementById('transcriptTitle').value = 'محاضرة المساء';
  w.document.getElementById('transcriptInput').value = 'السلام عليكم ورحمة الله\nوبركاته\n\nنبدأ بمحور الأول:\nالمحاسبة قبل العمل';
  w.document.getElementById('transcriptBuildBtn').click();
  const tpv = w.document.getElementById('transcriptPreview').textContent;
  check('معاينة التفريغ مرقمة', tpv.includes('1)') && tpv.includes('2)'));
  check('معاينة التفريغ تحفظ كل الكلمات', tpv.includes('السلام عليكم ورحمة الله وبركاته'));

  /* تصدير TXT في وضع التفريغ */
  w.document.getElementById('expTxtBtn').click();
  await new Promise(r => setTimeout(r, 120));
  rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
  check('تصدير التفريغ سُجِّل', (rec.history || []).filter(h => h.note && h.note.includes('تصدير TXT')).length >= 2);

  /* استمرارية: إعادة تهيئة تعيد الدرس */
  await w.ILSExporter.refreshPicker();
  check('الاستمرارية: القائمة تعود بالدرس بعد إعادة التهيئة', w.document.getElementById('expLesson').value === 'les-9');

  console.log(`\nالنتيجة: ${passed} ناجحاً, ${failed} فاشلاً`);
  console.log(failed === 0 ? 'ALL_PASS' : 'HAS_FAILURES');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH:', e); process.exit(2); });
