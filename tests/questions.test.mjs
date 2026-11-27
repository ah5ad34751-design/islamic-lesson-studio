/* اختبارات المرحلة F: مولد الأسئلة (7 أنواع مرتبطة بالمحتوى الفعلي فقط) + نسخ الجمهور الخمس
   القسم 1: دوال نقية عبر vm — توليد الأسئلة من وثيقة درس حقيقية، فحوص validateQuestions، كتل النسخ الخمس
   القسم 2: تدفق كامل عبر jsdom + fake-indexeddb — توليد → حذف → حفظ → اعتماد → نسخة طلاب → استمرارية */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';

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
  console
};
sandbox.window.document = sandbox.document;
vm.createContext(sandbox);
const srcOf = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
for (const f of ['js/db.js', 'js/planner.js', 'js/compose.js', 'js/questions.js', 'js/versions.js']) {
  vm.runInContext(srcOf(f), sandbox);
}
const P = sandbox.window.ILSPlanner;
const C = sandbox.window.ILSCompose;
const Q = sandbox.window.ILSQuestions;
const V = sandbox.window.ILSVersions;

/* درس حقيقي مبني من الخطة والفوائد والشواهد المعتمدة — نفس بنية المتصفح تماماً */
const lesson = { id: 'les-9', title: 'درس المحاسبة', topic: 'محاسبة النفس قبل وقوع الحساب', type: 'faith_edu', expectedAxes: 3 };
const plan = P.proposePlan(lesson);
plan.approved = true;
plan.applications = ['محاسبة النفس كل ليلة', 'تدوين ميزان الأعمال'];
lesson.plan = plan;
const benefits = [
  { id: 'b1', status: 'approved', title: 'المحاسبة قبل العمل', quoteText: 'راجع نفسك قبل أن تُحاسَب، فإن المحاسبة قبل العمل أيسر من بعد العمل.', bookId: 'k1', bookName: 'كتاب الزهد', author: 'الإمام أحمد', pageNum: 51 },
  { id: 'b2', status: 'approved', title: 'عاقبة من ترك المحاسبة', quoteText: 'من ترك محاسبة نفسه شغلته نفسه عن نفعها بالآمال الطويلة.', bookId: 'k2', bookName: 'حلية الأولياء', author: 'ابن الجوزي', pageNum: 88 },
  { id: 'b3', status: 'approved', title: 'أدوات محاسبة الليل', quoteText: 'إذا أردت أن تعرف قدر نفسك فانظر في ميزان أعمالك عند نومك.', bookId: 'k1', bookName: 'كتاب الزهد', author: 'الإمام أحمد', pageNum: 99 }
];
const evidences = [
  { id: 'e1', type: 'athar', text: 'قال عمر بن الخطاب: حاسبوا أنفسكم قبل أن تُحاسَبوا.', context: 'في وصيته لأصحابه', bookName: 'كتاب الآثار', author: '', verificationStatus: 'found_in_book', pageNum: 12, location: 'باب المحاسبة', statusNote: '' },
  { id: 'e2', type: 'hadith', text: 'حديث لم يُعثر عليه في المصادر.', verificationStatus: 'not_found', bookName: '' }
];
const materials = { benefits, evidences };
const atts = {};
plan.axes.forEach((a, i) => {
  atts[a.id] = i === 0 ? { benefitIds: ['b1'], evidenceIds: ['e1'] }
    : (i === 1 ? { benefitIds: ['b2', 'b3'], evidenceIds: [] } : { benefitIds: [], evidenceIds: [] });
});
const editorText = { intro: 'مقدمة من المُعدِّ عن وجوب المحاسبة.', khatima: 'خاتمة: من حاسب نفسه رزق التوفيق.', analyses: { [plan.axes[0].id]: 'تحليلي: المحاسبة شرط إصلاح القلب قبل العمل.' } };
const doc = C.buildLessonDoc({ lesson, plan, materials, attachments: atts, editorText });
lesson.content = { doc, attachments: atts, editorText };

console.log('== توليد الأسئلة من درس مبني فعلاً ==');
let lessonNoDoc = null;
try {
  Q.generateQuestions({ id: 'x', title: 'درس غير مبني' });
  check('رفض التوليد لدرس غير مبني', false, 'لم يرمَ خطأ');
} catch (e) {
  check('رفض التوليد لدرس غير مبني', String(e.message).includes('لم يُبنَ الدرس'), e.message);
}
const qset = Q.generateQuestions(lesson);
const items = qset.items;
const byType = t => items.filter(q => q.type === t);
check('الأنواع السبعة كلها حاضرة', Object.keys(Q.QUESTION_TYPES).every(t => byType(t).length >= 1),
  Object.keys(Q.QUESTION_TYPES).filter(t => !byType(t).length).join(','));
check('سؤال فهم لكل محور', byType('comprehension').length === doc.axes.length && byType('comprehension').every((q, i) => q.text.includes(doc.axes[i].title)));
check('مصادر التدبر غير فارغة', byType('tadabbur').length >= 1 && byType('tadabbur').every(q => q.sourceRef && q.sourceRef.trim()));

console.log('== الاختيار من متعدد من عناوين الفوائد نفسها ==');
const mcqs = byType('mcq');
check('ثلاثة أسئلة اختيار (فائدة لكل سؤال)', mcqs.length === 3, 'mcqs=' + mcqs.length);
mcqs.forEach((q, i) => {
  const m = q.text.match(/«([^»]+)»/);
  const snippet = m ? m[1] : '';
  const owner = benefits.find(b => b.quoteText.includes(snippet));
  check(`MCQ ${i + 1}: الخيارات من فوائد الدرس`, Array.isArray(q.options) && q.options.length === 3 && q.options.every(o => benefits.some(b => b.title === o)), JSON.stringify(q.options));
  check(`MCQ ${i + 1}: الجواب عنوان الفائدة صاحبة النص`, !!owner && q.options[q.answer] === owner.title, 'snippet=' + snippet.slice(0, 30));
});

console.log('== صح أو خطأ من أرقام الصفحات الحقيقية فقط ==');
const tfs = byType('truefalse');
check('ستة أسئلة صح/خطأ (ثلاثة أزواج)', tfs.length === 6, 'tfs=' + tfs.length);
const trues = tfs.filter(q => q.answer === 'صح'), falses = tfs.filter(q => q.answer === 'خطأ');
check('ثلاثة أسئلة صحيحة بأرقام صفحات حقيقية', trues.length === 3 && trues.every(q => benefits.some(b => q.text.includes(b.bookName) && q.text.includes('الصفحة ' + b.pageNum))));
check('ثلاثة أسئلة خاطئة بتصحيح في answerNote', falses.length === 3 && falses.every(q => {
  const m = q.text.match(/الصفحة (\d+)/);
  const fake = m ? Number(m[1]) : 0;
  const real = benefits.find(b => b.pageNum + 500 === fake);
  return real && q.answerNote && q.answerNote.includes(String(real.pageNum));
}));
check('لا أحكام صحة روايات في النصوص المولدة', items.every(q => !/صحيح|ضعيف|أخرجه|إسناد/.test(q.text)));

console.log('== المراجعة من ملخص الدرس الفعلي ==');
const reviews = byType('review');
check('مراجعة: المحاور بترتيبها', reviews.some(q => q.answer === doc.axes.map(a => a.title).join('، ')), reviews.map(r => r.answer).join(' | '));
check('مراجعة: عناوين الفوائد', reviews.some(q => q.answer === benefits.map(b => b.title).join('، ')));
check('مراجعة: عدد النقول من الوثيقة نفسها', reviews.some(q => q.answer === String(doc.axes.reduce((n, a) => n + a.quotes.length, 0))) && reviews.some(q => q.answer === '4'), reviews.map(r => r.answer).join(' | '));

console.log('== فحوص validateQuestions ==');
check('مجموعة فارغة تُرفض', Q.validateQuestions(null).ok === false);
check('مجموعة بلا أسئلة تُرفض', Q.validateQuestions({ items: [] }).ok === false);
check('MCQ بلا خيارات يُرفض', Q.validateQuestions({ items: [{ id: 'q1', type: 'mcq', text: 'س' }] }).ok === false);
check('صح/خطأ بجواب «ربما» يُرفض', Q.validateQuestions({ items: [{ id: 'q1', type: 'truefalse', text: 'س', answer: 'ربما' }] }).ok === false);
check('المجموعة المولدة سليمة', Q.validateQuestions(qset).ok === true, Q.validateQuestions(qset).errors.join(' '));

console.log('== نسخ الجمهور الخمس (كتل قابلة للتصدير لاحقاً) ==');
const KINDS = ['teacher', 'students', 'lecture', 'brief', 'review'];
const built = {};
for (const k of KINDS) {
  const v = V.buildVersionBlocks(lesson, k);
  built[k] = v;
  check(`${k}: كتل ≥3 وتبدأ بعنوان الدرس`, v.blocks.length >= 3 && v.blocks[0].t === 'h1' && v.blocks[0].text.includes(doc.title), 'blocks=' + v.blocks.length);
}
try {
  V.buildVersionBlocks(lesson, 'hack');
  check('رفض نسخة غير معروفة', false, 'لم يرمَ خطأ');
} catch (e) {
  check('رفض نسخة غير معروفة', String(e.message).includes('غير معروفة'), e.message);
}
const teacherHtml = V.renderBlocks(built.teacher.blocks);
check('نسخة المدرس: اقتباسات ومصادر وهوامش', teacherHtml.includes('quote-block') && teacherHtml.includes('كتاب الزهد') && teacherHtml.includes('ص51') && teacherHtml.includes('المصادر'));
check('نسخة المدرس: تمييز كلام المُعدِّ', teacherHtml.includes('شرح وتحليل المُعدِّ'));
const studentsHtml = V.renderBlocks(built.students.blocks);
check('نسخة الطلاب: لغة مبسطة وتفكير', studentsHtml.includes('فكّر') && studentsHtml.includes('💡'));
const briefHtml = V.renderBlocks(built.brief.blocks);
check('النسخة المختصرة: أهم المحاور والفوائد', briefHtml.includes('أهم المحاور') && briefHtml.includes('أهم الفوائد'));
check('نسخة المراجعة: أسئلة عن كل محور', V.renderBlocks(built.review.blocks).includes('ماذا يعالج محور'));

/* ================== القسم 2: تدفق كامل jsdom + IndexedDB ================== */
console.log('== تدفق كامل: توليد → حذف → حفظ → اعتماد → نسخة الطلاب → استمرارية ==');
const bodyHtml = `
<div id="toast" hidden></div>
<select id="qaLesson"></select>
<div id="qaEmpty"></div>
<div id="qaBody" hidden>
  <select id="qaVersion" class="input">
    <option value="teacher">نسخة المدرس</option>
    <option value="students">نسخة الطلاب</option>
    <option value="lecture">نسخة المحاضرة</option>
    <option value="brief">نسخة مختصرة</option>
    <option value="review">نسخة المراجعة</option>
  </select>
  <button type="button" id="qaGenerateBtn"></button>
  <button type="button" id="qaSaveBtn"></button>
  <button type="button" id="qaApproveBtn"></button>
  <p id="qaMsg" class="form-msg"></p>
  <div id="qaList" class="cards-list"></div>
</div>
<div id="versionSavedState" class="card"></div>
<div id="versionBody">
  <button type="button" id="versionBuildBtn"></button>
  <button type="button" id="versionSaveBtn" hidden></button>
  <p id="versionMsg" class="form-msg"></p>
  <div id="versionPreview" class="lesson-doc" hidden></div>
</div>`;
const dom = new JSDOM('<!DOCTYPE html><html dir="rtl"><body>' + bodyHtml + '</body></html>', {
  url: 'https://ah5ad34751-design.github.io/islamic-lesson-studio/#/qa',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const w = dom.window;
w.indexedDB = fakeIDB;
w.HTMLElement.prototype.scrollIntoView = () => {};
w.eval(srcOf('js/db.js'));
w.eval(srcOf('js/planner.js'));
w.eval(srcOf('js/compose.js'));
w.eval(srcOf('js/questions.js'));
w.eval(srcOf('js/versions.js'));

const S = w.ILS.STORES;
const now = Date.now();
await w.ILS.Store.put(S.LESSONS, Object.assign({}, lesson, {
  status: 'lesson_built', createdAt: now, updatedAt: now, history: [], content: lesson.content
}));

await w.ILSQuestions.init();
await w.ILSVersions.init();
check('تهيئة القسمين بلا خطأ', true);
check('قائمة الدروس تُظهر الدرس المبني', w.document.getElementById('qaLesson').value === 'les-9');
check('لوح الأسئلة ظاهر', w.document.getElementById('qaBody').hidden === false);

w.document.getElementById('qaGenerateBtn').click();
let cards = w.document.querySelectorAll('#qaList .qa-item');
check('التوليد من الزر: 21 بطاقة سؤال', cards.length === 21, 'cards=' + cards.length);
check('رسالة النجاح ذكرت العدد', w.document.getElementById('qaMsg').textContent.includes('21'));

w.document.querySelector('#qaList .act-qa-del').click();
cards = w.document.querySelectorAll('#qaList .qa-item');
check('حذف أول بطاقة: 20 بطاقة', cards.length === 20, 'cards=' + cards.length);

w.document.getElementById('qaSaveBtn').click();
await new Promise(r => setTimeout(r, 80));
let rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
check('الحفظ دون اعتماد: approved=false', rec.questions && rec.questions.approved === false);
check('الحفظ دون اعتماد: 20 سؤالاً محفوظاً', rec.questions.items.length === 20, 'items=' + rec.questions.items.length);
check('الحفظ ظهر في سجل الدرس', (rec.history || []).some(h => h.note.includes('حفظ الأسئلة')));

w.document.getElementById('qaApproveBtn').click();
await new Promise(r => setTimeout(r, 80));
rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
check('الاعتماد: approved=true', rec.questions.approved === true);
check('سجل الدرس يذكر اعتماد الأسئلة', (rec.history || []).some(h => h.note.includes('اعتماد الأسئلة')));
check('رسالة الاعتماد ظهرت', w.document.getElementById('qaMsg').textContent.includes('✅') && w.document.getElementById('qaMsg').textContent.includes('20'), w.document.getElementById('qaMsg').textContent);

/* نسخة الطلاب */
w.document.getElementById('qaVersion').value = 'students';
w.document.getElementById('versionBuildBtn').click();
check('معاينة النسخة ظهرت بمحتوى حقيقي', w.document.getElementById('versionPreview').innerHTML.length > 100);
check('زر حفظ النسخة ظهر بعد التوليد', w.document.getElementById('versionSaveBtn').hidden === false);
w.document.getElementById('versionSaveBtn').click();
await new Promise(r => setTimeout(r, 80));
rec = await w.ILS.Store.get(S.LESSONS, 'les-9');
check('نسخة الطلاب محفوظة في سجل الدرس', rec.versions && rec.versions.students && rec.versions.students.blocks.length > 3,
  rec.versions ? Object.keys(rec.versions).join(',') : 'لا versions');
check('شارة النسخة المحفوظة ظهرت', w.document.getElementById('versionSavedState').textContent.includes('نسخة الطلاب'));
check('سجل الدرس يذكر توليد النسخة', (rec.history || []).some(h => h.note.includes('نسخة')));

/* استمرارية بعد إعادة التحميل */
await w.ILSQuestions.refreshPicker();
cards = w.document.querySelectorAll('#qaList .qa-item');
check('الاستمرارية: الأسئلة المعتمدة تعود بعد إعادة التهيئة', cards.length === 20 && w.document.getElementById('qaBody').hidden === false, 'cards=' + cards.length);

console.log(`\nالنتيجة: ${passed} ناجحاً, ${failed} فاشلاً`);
console.log(failed === 0 ? 'ALL_PASS' : 'HAS_FAILURES');
process.exit(failed ? 1 : 0);
