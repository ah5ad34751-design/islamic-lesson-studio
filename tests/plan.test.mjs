/* اختبارات المرحلة E: اقتراح الخطة واعتمادها وبناء الدرس من المادة المعتمدة فقط
   القسم 1: دوال نقية عبر vm — القوالب العشرة، إدارة المحاور، فحوص الخطة، بناء الوثيقة
   القسم 2: تدفق كامل عبر jsdom + fake-indexeddb — اقتراح → تعديل → اعتماد → بناء → استمرارية */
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
    ILS: {
      Store: {},
      LESSON_TYPES: {},
      uuid: () => 'id-' + Math.random().toString(36).slice(2, 10)
    }
  },
  document: { getElementById: () => null },
  console
};
sandbox.window.document = sandbox.document;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'planner.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'compose.js'), 'utf8'), sandbox);
const P = sandbox.window.ILSPlanner;
const C = sandbox.window.ILSCompose;

console.log('== اقتراح الخطة لأنواع الدروس العشرة ==');
const ALL_TYPES = ['doc_scholarly', 'faith_edu', 'self_purification', 'tafsir', 'seerah_history',
  'ethics', 'students', 'general_lecture', 'story_lecture', 'khutbah'];
for (const t of ALL_TYPES) {
  const plan = P.proposePlan({ title: 'درس ' + t, topic: 'موضوع ' + t, type: t, expectedAxes: 4 });
  check(`نوع ${t}: خطة بأربعة محاور`, plan.axes.length === 4, 'axes=' + plan.axes.length);
  check(`نوع ${t}: أهداف وتطبيقات ومقدمة`, plan.goals.length >= 1 && plan.applications.length >= 1 && !!plan.intro);
  check(`نوع ${t}: غير معتمدة عند الاقتراح`, plan.approved === false);
  check(`نوع ${t}: كل محور بأسئلة وأنواع شواهد`, plan.axes.every(a => a.questions.length >= 1 && a.evidenceTypes.length >= 1));
}

console.log('== ضبط عدد المحاور المطلوب ==');
const p2 = P.proposePlan({ title: 'x', topic: 'y', type: 'tafsir', expectedAxes: 2 });
check('expectedAxes=2 يعطي محورين', p2.axes.length === 2, 'axes=' + p2.axes.length);
const p12 = P.proposePlan({ title: 'x', topic: 'y', type: 'tafsir', expectedAxes: 12 });
check('expectedAxes=12 يعطي 12 محوراً (تعبئة عامة)', p12.axes.length === 12, 'axes=' + p12.axes.length);
check('المحاور الزائدة بعنوان قابل للتعديل', p12.axes[5].title.includes('محور إضافي'), p12.axes[5].title);
const pClamp = P.proposePlan({ title: 'x', topic: 'y', type: 'tafsir', expectedAxes: 999 });
check('الحد الأقصى 12 محوراً', pClamp.axes.length === 12);

console.log('== إدارة المحاور ==');
const base = P.proposePlan({ title: 'x', topic: 'y', type: 'ethics', expectedAxes: 4 });
const id0 = base.axes[0].id, id1 = base.axes[1].id;
let m = P.moveAxis(base, id0, 1);
check('نقل محور إلى أسفل يبدّل الترتيب', m.axes[0].id === id1 && m.axes[1].id === id0);
check('الأصل لم يتحرف (نسخة)', base.axes[0].id === id0 && base.axes[1].id === id1);
check('النقل قبل الأول لا يغيّر شيئاً', P.moveAxis(base, id0, -1).axes[0].id === id0);
check('النقل بعد الأخير لا يغيّر شيئاً', P.moveAxis(base, base.axes[3].id, 1).axes[3].id === base.axes[3].id);
const added = P.addAxis(base, '  محور مضاف  ');
check('إضافة محور', added.axes.length === 5 && added.axes[4].title === 'محور مضاف');
const removed = P.removeAxis(added, added.axes[4].id);
check('حذف محور', removed.axes.length === 4);
const upd = P.updateAxis(base, id0, { title: 'عنوان جديد', notes: 'ملاحظة' });
check('تعديل محور', upd.axes[0].title === 'عنوان جديد' && upd.axes[0].notes === 'ملاحظة');
check('لا تتأثر المحاور الأخرى بالتعديل', upd.axes[1].title === base.axes[1].title);

console.log('== فحوص الخطة قبل الاعتماد ==');
check('خطة سليمة تُقبل', P.validatePlan(base).ok === true);
check('خطة بلا محاور تُرفض', P.validatePlan({ title: 't', axes: [] }).ok === false);
check('محور بلا عنوان يُرفض', P.validatePlan({ title: 't', axes: [{ title: '', id: 'a' }] }).ok === false);
check('محور بالعنوان الافتراضي يُرفض', P.validatePlan({ title: 't', axes: [{ title: 'محور إضافي (عدّل عنوانه)', id: 'a' }] }).ok === false);
check('خطة بلا عنوان تُرفض', P.validatePlan({ title: '', axes: base.axes }).ok === false);
check('خطة معدومة تُرفض', P.validatePlan(null).ok === false);

console.log('== بناء وثيقة الدرس (دالة نقية) ==');
const lesson = { id: 'L1', title: 'درس التوكل', type: 'faith_edu' };
const approvedPlan = Object.assign(P.proposePlan(lesson), { approved: true });
const benefit = { id: 'B1', status: 'approved', title: 'فائدة نادرة', quoteText: 'قال شيخ الإسلام: إن القلب إذا سلم سلم البدن كله.', bookId: 'K1', bookName: 'مجمع الفوائد', author: 'المؤلف', pageNum: 33 };
const benefit2 = { id: 'B2', status: 'approved', title: 'فائدة أخرى', quoteText: 'نص ثانٍ من الكتاب نفسه.', bookId: 'K1', bookName: 'مجمع الفوائد', author: 'المؤلف', pageNum: 40 };
const evidence = { id: 'E1', type: 'athar', text: 'قال عمر: حاسبوا أنفسكم.', bookName: 'كتاب الآثار', author: 'صاحبه', verificationStatus: 'found_in_book', pageNum: 12 };
const notFound = { id: 'E2', type: 'hadith', text: 'حديث لم يُعثر عليه', verificationStatus: 'not_found', bookName: '' };
const materials = { benefits: [benefit, benefit2], evidences: [evidence, notFound] };

try {
  C.buildLessonDoc({ lesson, plan: Object.assign({}, approvedPlan, { approved: false }), materials, attachments: {}, editorText: {} });
  check('رفض البناء بخطة غير معتمدة', false, 'لم يرمِ خطأ');
} catch (e) {
  check('رفض البناء بخطة غير معتمدة', String(e.message).includes('غير معتمدة'), e.message);
}
try {
  C.buildLessonDoc({ lesson, plan: null, materials, attachments: {}, editorText: {} });
  check('رفض البناء بلا خطة', false, 'لم يرمِ خطأ');
} catch (e) {
  check('رفض البناء بلا خطة', true);
}

const atts = {};
approvedPlan.axes.forEach((a, i) => {
  atts[a.id] = i === 0
    ? { benefitIds: ['B1', 'B3-غير-موجود'], evidenceIds: ['E1', 'E2'] }
    : (i === 1 ? { benefitIds: ['B2'], evidenceIds: [] } : { benefitIds: [], evidenceIds: [] });
});
const doc = C.buildLessonDoc({
  lesson, plan: approvedPlan, materials, attachments: atts,
  editorText: { intro: 'مقدمة من المعدّ', khatima: 'خاتمة من المعدّ', analyses: { [approvedPlan.axes[0].id]: 'تحليلي الخاص' } }
});
check('وثيقة بعنوان الخطة', doc.title === approvedPlan.title);
check('المقدمة معلّمة بكلام المعدّ', doc.intro.by === 'compiler' && doc.intro.text === 'مقدمة من المعدّ');
check('نقل الفائدة المعتمدة ورد بمصدره', doc.axes[0].quotes.some(q => q.id === 'B1' && q.source.bookName === 'مجمع الفوائد' && q.source.pageNum === 33));
check('شاهد الآثار ورد بحالته الصادقة', doc.axes[0].quotes.some(q => q.id === 'E1' && q.status === 'found_in_book'));
check('شاهد الإقرار بعدم العثور لا يدخل الدرس', !doc.axes[0].quotes.some(q => q.id === 'E2'));
check('معرّف غير موجود يُتجاهل بلا انهيار', !doc.axes[0].quotes.some(q => q.id === 'B3-غير-موجود'));
check('الفوائد موزعة على محاورها', doc.axes[1].quotes.some(q => q.id === 'B2'));
check('لا نقول في محاور بلا إرفاق', doc.axes.slice(2).every(ax => ax.quotes.length === 0));
check('تحليل المعدّ محفوظ مميّزاً', doc.axes[0].analysis === 'تحليلي الخاص');
check('قائمة المصادر من المستخدم فعلاً فقط', doc.sources.length === 2 && doc.sources.some(s => s.bookName === 'مجمع الفوائد' && s.pages.join(',') === '33,40'));
check('الملخص يتضمن المحاور والفوائد', doc.summary.some(s => s.startsWith('المحور:')) && doc.summary.some(s => s.includes('فائدة نادرة')));
check('انتقالات بين المحاور', doc.transitions.length === 3 && doc.transitions[0].by === 'compiler');
check('الخاتمة معلّمة بكلام المعدّ', doc.khatima.by === 'compiler' && doc.khatima.text === 'خاتمة من المعدّ');

/* ================== القسم 2: تدفق كامل jsdom + IndexedDB ================== */
console.log('== تدفق كامل: اقتراح → تعديل → اعتماد → بناء → استمرارية ==');
const bodyHtml = `
<div id="toast" hidden></div>
<select id="axesLesson"></select>
<div id="planEmpty"></div>
<div id="planEditor" hidden>
  <span id="planApprovalBadge" class="badge gray"></span>
  <input id="planTitle" class="input">
  <textarea id="planIntro" class="input"></textarea>
  <textarea id="planGoals" class="input"></textarea>
  <div id="planAxes" class="cards-list"></div>
  <button id="planAddAxis"></button>
  <textarea id="planApplications" class="input"></textarea>
  <button id="planApproveBtn"></button>
  <button id="planSaveDraftBtn"></button>
  <p id="planMsg" class="form-msg"></p>
</div>
<select id="writeLesson"></select>
<div id="composeEmpty"></div>
<div id="composeBody" hidden>
  <div id="composePrevState" hidden></div>
  <textarea id="writeIntro" class="input"></textarea>
  <div id="composeAxes" class="cards-list"></div>
  <textarea id="writeKhatima" class="input"></textarea>
  <button id="composeBuildBtn"></button>
  <button id="composeReloadBtn"></button>
  <p id="composeMsg" class="form-msg"></p>
  <div id="writePreview" hidden></div>
</div>`;

const dom = new JSDOM('<!DOCTYPE html><html dir="rtl"><body>' + bodyHtml + '</body></html>', {
  url: 'https://ah5ad34751-design.github.io/islamic-lesson-studio/#/axes',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const w = dom.window;
w.indexedDB = fakeIDB;
w.HTMLElement.prototype.scrollIntoView = () => {};

const srcOf = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
w.eval(srcOf('js/db.js'));
w.eval(srcOf('js/planner.js'));
w.eval(srcOf('js/compose.js'));

const S = w.ILS.STORES;
const now = Date.now();
await w.ILS.Store.put(S.LESSONS, {
  id: 'les-1', title: 'درس الرجاء', topic: 'الرجاء في الله', type: 'faith_edu', expectedAxes: 3,
  status: 'draft_project', plan: null, createdAt: now, updatedAt: now, history: []
});
await w.ILS.Store.put(S.BENEFITS, {
  id: 'ben-1', createdAt: now, status: 'approved', benefitType: 'rare', title: 'فائدة في الرجاء',
  quoteText: 'الرجاء في الله أوسع من كل باب.', bookId: 'bk-1', bookName: 'مجمع المسائل', author: 'ابن الجوزية',
  pageNum: 77, chapter: 'باب الرجاء', ocr: false, authorComment: '', analysis: '', importance: '',
  applications: '', notes: '', verification: { quoteFound: true, pageNum: 77 }
});
await w.ILS.Store.put(S.BENEFITS, {
  id: 'ben-2', createdAt: now - 1, status: 'rejected', benefitType: 'rare', title: 'فائدة مرفوضة',
  quoteText: 'نص مرفوض لا يدخل الدرس.', bookId: 'bk-1', bookName: 'مجمع المسائل', author: '', pageNum: 9
});
await w.ILS.Store.put(S.EVIDENCES, {
  id: 'ev-1', createdAt: now, type: 'athar', text: 'قال ابن مسعود: الرجاء خير للأمة.', context: '',
  bookId: 'bk-1', bookName: 'مصدر الآثار', author: 'رائجه', pageNum: 15, location: 'الجزء 1',
  verificationStatus: 'found_in_book', statusNote: '', verification: {}
});
await w.ILS.Store.put(S.EVIDENCES, {
  id: 'ev-2', createdAt: now - 2, type: 'hadith', text: 'حديث أعلنا عدم العثور عليه.', verificationStatus: 'not_found', bookName: ''
});

try {
  await w.ILSPlanner.init();
  await w.ILSCompose.init();
  check('تهيئة الوحدتين بلا خطأ', true);
  check('قائمة الدروس مملوءة', w.document.getElementById('axesLesson').value === 'les-1');

  /* اقتراح الخطة */
  w.document.getElementById('axesSuggestBtn');
  const lessonRec = (await w.ILS.Store.get(S.LESSONS, 'les-1'));
  check('الدرس بلا خطة قبل الاقتراح', !lessonRec.plan);
  w.ILSPlanner; void w.ILSPlanner;
  await w.ILSPlanner.refreshPicker();
  w.document.getElementById('planEmpty');
  check('محرر الخطة مخفي قبل الاقتراح', w.document.getElementById('planEditor').hidden === true);

  /* محاكاة زر الاقتراح: لا يوجد في DOM — نستدعي المسار نفسه عبر init الأزرار غير الموجودة آمنة.
     الزر axesSuggestBtn غير موجود في DOM الاختبار، لذا نبني الخطة عبر الدالة النقية ثم نعيد الرسم كما يفعل الزر */
  const picked = (await w.ILS.Store.all(S.LESSONS)).find(l => l.id === 'les-1');
  const planFromUI = w.ILSPlanner.proposePlan(picked);
  planFromUI.axes[0].title = 'حقيقة الرجاء ومعناه';
  // نحقنها في المحرر عبر إعادة بناء الحالة الداخلية: نستخدم مسار onLessonPicked بعد وضع plan في الدرس كمسودة
  picked.plan = planFromUI;
  picked.status = 'draft_project';
  await w.ILS.Store.put(S.LESSONS, picked);
  await w.ILSPlanner.refreshPicker();
  check('المحرر ظهر بعد وجود خطة', w.document.getElementById('planEditor').hidden === false);
  check('حقل العنوان مليء بعنوان الخطة', w.document.getElementById('planTitle').value === planFromUI.title);
  const cards = w.document.querySelectorAll('#planAxes .axis-card');
  check('بطاقات المحاور الثلاثة ظهرت', cards.length === 3, 'cards=' + cards.length);
  check('عنوان المحور المعدل انعكس', cards[0] && cards[0].querySelector('.ax-title').value === 'حقيقة الرجاء ومعناه');
  check('شارة الحالة: غير معتمدة', w.document.getElementById('planApprovalBadge').textContent === 'غير معتمدة');

  /* اعتماد الخطة */
  w.document.getElementById('planApproveBtn').click();
  await new Promise(r => setTimeout(r, 60));
  let rec = await w.ILS.Store.get(S.LESSONS, 'les-1');
  check('الخطة معتمدة في السجل', rec.plan && rec.plan.approved === true);
  check('حالة الدرس: plan_approved', rec.status === 'plan_approved');
  check('سجل التاريخ يذكر الاعتماد', (rec.history || []).some(h => h.note.includes('اعتماد الخطة')));
  check('رسالة النجاح ظهرت', w.document.getElementById('planMsg').textContent.includes('تم اعتماد الخطة'));
  check('الشارة تحولت إلى معتمدة', w.document.getElementById('planApprovalBadge').textContent === 'معتمدة ✔');

  /* فحص الاعتماد: عنوان فارغ يمنع الاعتماد */
  w.document.getElementById('planTitle').value = '';
  w.document.getElementById('planApproveBtn').click();
  await new Promise(r => setTimeout(r, 20));
  rec = await w.ILS.Store.get(S.LESSONS, 'les-1');
  check('الاعتماد بعنوان فارغ رُفض والسجل لم يتغير', rec.plan.approved === true && w.document.getElementById('planMsg').className.includes('err'));
  check('رسالة الفشل ذكرت مشكلة العنوان', w.document.getElementById('planMsg').textContent.includes('عنوان الدرس مطلوب'));
  w.document.getElementById('planTitle').value = 'درس الرجاء وأثره في القلوب';

  /* قسم كتابة الدرس */
  await w.ILSCompose.refreshPicker();
  check('قائمة الكتابة تُظهر الدرس المعتمد', w.document.getElementById('writeLesson').value === 'les-1');
  check('جسم الكتابة ظاهر', w.document.getElementById('composeBody').hidden === false);
  const axisCards = w.document.querySelectorAll('#composeAxes .axis-card');
  check('بطاقة لكل محور في قسم الكتابة', axisCards.length === 3, 'cards=' + axisCards.length);
  check('الفائدة المعتمدة ظهرت للإرفاق', w.document.querySelector('.cmp-bn[value="ben-1"]') !== null);
  check('الفائدة المرفوضة لا تُعرض للإرفاق', w.document.querySelector('.cmp-bn[value="ben-2"]') === null);
  check('الشاهد الوعودي ظهر للإرفاق', w.document.querySelector('.cmp-ev[value="ev-1"]') !== null);
  check('شاهد الإقرار بعدم العثور مستثنى', w.document.querySelector('.cmp-ev[value="ev-2"]') === null);

  /* إرفاق فائدة وشاهد بالمحور الأول ثم البناء */
  w.document.querySelector('.cmp-bn[value="ben-1"]').checked = true;
  w.document.querySelector('.cmp-ev[value="ev-1"]').checked = true;
  w.document.getElementById('writeIntro').value = 'مقدمة أعدّتها لهذا الدرس.';
  w.document.getElementById('writeKhatima').value = 'أسأل الله الثبات.';
  const firstAnalysis = w.document.querySelector('.cmp-analysis');
  firstAnalysis.value = 'هذا تحليلي الشخصي للنقل السابق.';
  w.document.getElementById('composeBuildBtn').click();
  await new Promise(r => setTimeout(r, 60));
  rec = await w.ILS.Store.get(S.LESSONS, 'les-1');
  const docR = rec.content && rec.content.doc;
  check('الدرس بُني وحُفظ في السجل', !!docR);
  check('حالة الدرس: composed', rec.status === 'composed');
  check('نقل الفائدة داخل المحور الأول بمصدره', docR && docR.axes[0].quotes.some(q => q.kind === 'benefit' && q.id === 'ben-1' && q.source.pageNum === 77));
  check('نقل الشاهد داخل المحور الأول بحالته', docR && docR.axes[0].quotes.some(q => q.kind === 'evidence' && q.id === 'ev-1' && q.status === 'found_in_book'));
  check('المحاور الباقية بلا نقول', docR && docR.axes.slice(1).every(ax => ax.quotes.length === 0));
  check('تحليل المعدّ محفوظ منفصلاً', docR && docR.axes[0].analysis === 'هذا تحليلي الشخصي للنقل السابق.');
  check('المصادر من النقول المستخدمة فقط', docR && docR.sources.length === 2 && docR.sources.some(s => s.bookName === 'مجمع المسائل' && s.pages.includes(77)));
  check('رسالة نجاح البناء', w.document.getElementById('composeMsg').textContent.includes('بُني الدرس'));
  const prevHtml = w.document.getElementById('writePreview').innerHTML;
  check('المعاينة تُميّز النقل', prevHtml.includes('نقل من المصدر') && prevHtml.includes('مجمع المسائل'));
  check('المعاينة تُميّز كلام المعدّ', prevHtml.includes('كلام المعدّ'));
  check('المعاينة تعرض المصادر', prevHtml.includes('المصادر المستخدمة'));
  check('سجل التاريخ يذكر البناء', (rec.history || []).some(h => h.note.includes('بناء الدرس')));

  /* استمرارية: إعادة التهيئة تعيد كل شيء من IndexedDB (كأن الصفحة فُتحت من جديد) */
  await w.ILSPlanner.refreshPicker();
  check('الاستمرارية: الخطة المعتمدة باقية بعد إعادة التهيئة', w.document.getElementById('planApprovalBadge').textContent === 'معتمدة ✔');
  await w.ILSCompose.refreshPicker();
  const st = w.document.getElementById('composePrevState');
  check('الاستمرارية: الدرس البناؤه باقٍ', st.hidden === false && st.textContent.includes('بُني هذا الدرس'), st.hidden + '|' + st.textContent.slice(0, 60));

} catch (e) {
  failed++;
  console.log('  ✖ انفجر التدفق الكامل: ' + (e && e.stack || e));
}

console.log('------------------------------------------');
console.log(`نتيجة اختبارات المرحلة E: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
