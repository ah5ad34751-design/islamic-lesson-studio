/* اختبارات المرحلة D: مختبر الفوائد ومكتبة الشواهد ونظام التحقيق (verify)
   دوال نقية عبر vm + تدفقات كاملة عبر jsdom وfake-indexeddb */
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

/* ---------- القسم 1: دوال نقية عبر vm (بدون document) ---------- */
const sb = { window: {}, console, performance: { now: () => Date.now() } };
vm.createContext(sb);
for (const f of ['js/db.js', 'js/extract.js', 'js/search.js', 'js/verify.js', 'js/benefits.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), sb);
}
const V = sb.window.ILSVerify;
const B = sb.window.ILSBenefits;
const S = sb.window.ILSSearch;

console.log('== 1) القواعد والأنواع ==');
check('عشر قواعد ملزمة', V.RULES.length === 10, V.RULES.length);
check('سبعة أنواع فوائد', Object.keys(B.BENEFIT_TYPES).length === 7, Object.keys(B.BENEFIT_TYPES).length);
check('ستة أقسام شواهد', Object.keys(V.EVIDENCE_TYPES).length === 6, Object.keys(V.EVIDENCE_TYPES).length);
check('أربع حالات تحقق صادقة (بلا حكم صحي/ضعيف آلي)', Object.keys(V.VERIFY_STATUSES).length === 4 && !Object.keys(V.VERIFY_STATUSES).some(k => /sahih|daif|صحيح|ضعيف/.test(k)));

console.log('== 2) مسح مواضع الفوائد ==');
const PAGE_A = 'قال شيخ الإسلام في كتابه: فائدة: اعتبار قلب المتوكل على الله أبلغ من اللسان، ولاحظ كيف قرن الصبر باليقين.';
const PAGE_B = 'قال العلماء: فائدة عميقة: أن القلب إذا سكن إلى الله طابت الحياة كلها، وانتبه أن السكينة من ثمار الذكر.';
const PAGE_C = 'هذه صفحة بلا أي مواضع مرشحة فيه.';
const book = { id: 'bk1', name: 'كتاب التجارب', author: 'مؤلف التجارب' };
const docs = [
  { book, doc: { pages: [
    { num: 1, text: PAGE_A },
    { num: 2, text: PAGE_B },
    { num: 3, text: PAGE_C }
  ] } }
];
{
  const cands = B.findBenefitCandidates(docs);
  check('عُثر على موضعين مرشحين', cands.length === 2, cands.length);
  check('موضع واحد لكل صفحة كحد أقصى', cands.filter(c => c.pageNum === 1).length === 1);
  check('النص المنقول يحوي كلمة الفائدة الأصلية', cands[0].quoteText.includes('فائدة'), cands[0].quoteText.slice(0, 60));
  check('المصدر من الكتاب نفسه', cands.every(c => c.bookId === 'bk1' && c.bookName === 'كتاب التجارب'));
  check('السياق الكامل (fullText) مرفق', cands[0].fullText === PAGE_A);
  const range = B.findBenefitCandidates(docs, { from: 2, to: 3 });
  check('نطاق الصفحات يُحترم', range.length === 1 && range[0].pageNum === 2);
  const snippet = cands[0].snippet;
  check('المقطع {before, match, after} سليم', snippet && typeof snippet.before === 'string' && typeof snippet.match === 'string' && typeof snippet.after === 'string');
  check('كلمة المسح match واضحة', snippet.match.includes('فائدة') || snippet.match.length > 0, JSON.stringify(snippet.match));
}

console.log('== 3) فحص النقل في الصفحة (checkQuote) ==');
/* حقن نصوص الكتاب في ILSExtract داخل بيئة vm */
sb.window.ILSExtract.getTextDoc = async (bookId) => bookId === 'bk1'
  ? { bookId, totalPages: 3, pages: [{ num: 1, text: PAGE_A }, { num: 2, text: PAGE_B }, { num: 3, text: PAGE_C }] }
  : null;
{
  const ok = await V.checkQuote({ quoteText: 'اعتبار قلب المتوكل على الله أبلغ من اللسان', bookId: 'bk1', pageNum: 1 });
  check('نقل موجود فعلاً في الصفحة → ناجح', ok.ok === true && ok.code === 'verified', JSON.stringify(ok));
  const withTashkeel = await V.checkQuote({ quoteText: 'اعتبار قلب المتوكل على الله أبلغ من اللسان'.replace('المتوكل', 'المُتوكِّل'), bookId: 'bk1', pageNum: 1 });
  check('الفحص يتجاوز التشكيل', withTashkeel.ok === true, JSON.stringify(withTashkeel));
  const wrongPage = await V.checkQuote({ quoteText: 'اعتبار قلب المتوكل على الله أبلغ من اللسان', bookId: 'bk1', pageNum: 3 });
  check('نقل غير موجود في تلك الصفحة → مرفوض', wrongPage.ok === false && wrongPage.code === 'not_in_page', JSON.stringify(wrongPage.code));
  const noPage = await V.checkQuote({ quoteText: 'نص ما', bookId: 'bk1', pageNum: 99 });
  check('صفحة غير موجودة → مرفوض', noPage.ok === false && noPage.code === 'no_page');
  const noBook = await V.checkQuote({ quoteText: 'نص ما', bookId: '', pageNum: 1 });
  check('بلا كتاب → مرفوض', noBook.ok === false && noBook.code === 'no_book');
  const empty = await V.checkQuote({ quoteText: '  ', bookId: 'bk1', pageNum: 1 });
  check('نقل فارغ → مرفوض', empty.ok === false && empty.code === 'empty');
}

console.log('== 4) تحقق سجل الفائدة (validateBenefit) ==');
{
  const good = { quoteText: 'نص المنقول', bookId: 'bk1', pageNum: 1, title: 'فائدة في التوكل', analysis: 'شرح المعدّ.' };
  check('سجل سليم → مقبول', V.validateBenefit(good).ok === true);
  const noQuote = V.validateBenefit({ bookId: 'bk1', pageNum: 1, title: 'ت' });
  check('بلا نص منقول → مرفوض', noQuote.ok === false && noQuote.errors.length === 1);
  const noBook = V.validateBenefit({ quoteText: 'نص', pageNum: 1, title: 'ت' });
  check('بلا كتاب → مرفوض', noBook.ok === false);
  const noPage = V.validateBenefit({ quoteText: 'نص', bookId: 'bk1', title: 'ت' });
  check('بلا رقم صفحة → مرفوض', noPage.ok === false);
  const noTitle = V.validateBenefit({ quoteText: 'نص', bookId: 'bk1', pageNum: 1 });
  check('بلا عنوان → مرفوض', noTitle.ok === false);
  const copied = V.validateBenefit({ quoteText: 'نص', bookId: 'bk1', pageNum: 1, title: 'ت', analysis: 'نص' });
  check('التحليل المنسوخ حرفياً من النقل → مرفوض', copied.ok === false);
}

console.log('== 5) تحقق الشاهد وحالاته الصادقة ==');
{
  const d1 = V.deriveEvidenceStatus({ rulingText: 'ضعيف', rulingSource: 'العلامة فلان في كتابه' });
  check('حكم مع مصدر → ruling_cited', d1.status === 'ruling_cited' && d1.note.includes('فلان'));
  const d2 = V.deriveEvidenceStatus({ bookId: 'bk1', pageNum: 2 });
  check('كتاب + صفحة → found_in_book', d2.status === 'found_in_book' && d2.note.includes('لا يعني الحكم'));
  const d3 = V.deriveEvidenceStatus({ declaredNotFound: true });
  check('إقرار صريح → not_found', d3.status === 'not_found');
  const d4 = V.deriveEvidenceStatus({});
  check('غير ذلك → manual', d4.status === 'manual');
  const r1 = V.validateEvidence({ text: 'نص الشاهد', type: 'hadith', verificationStatus: 'ruling_cited', rulingText: 'ضعيف', rulingSource: '' });
  check('حكم بلا مصدر → مرفوض', r1.ok === false && r1.errors.some(e => e.includes('مصدر الحكم')));
  const r2 = V.validateEvidence({ text: 'نص', type: 'hadith', verificationStatus: 'found_in_book' });
  check('found_in_book بلا كتاب/صفحة → مرفوض', r2.ok === false);
  const r3 = V.validateEvidence({ text: 'نص', type: 'hadith', verificationStatus: 'manual', bookId: 'bk1' });
  check('يدوي مع إسناد لكتاب → مرفوض', r3.ok === false);
  const r4 = V.validateEvidence({ text: 'نص', type: 'xyz', verificationStatus: 'manual' });
  check('نوع خارج الأقسام الستة → مرفوض', r4.ok === false);
  const r5 = V.validateEvidence({ text: '', type: 'hadith', verificationStatus: 'manual' });
  check('نص فارغ → مرفوض', r5.ok === false);
  const r6 = V.validateEvidence({ text: 'نص الشاهد', type: 'quran', verificationStatus: 'not_found' });
  check('إقرار بعدم العثور بلا إسناد → مقبول (القاعدة 7)', r6.ok === true);
}

/* ---------- القسم 2: تدفق كامل عبر jsdom + fake-indexeddb ---------- */
const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>
<div id="toast" hidden></div><div id="booksList"></div><p id="booksEmpty"></p><div id="uploadStatus" hidden></div>
<form id="labScanForm"><select id="labScanBook"></select><input id="labFrom"><input id="labTo"><button id="labScanBtn">مسح</button></form>
<div id="labStatus"></div><div id="labCard" hidden><div id="labCardPos"></div><div id="labQuote"></div><div id="labSource"></div>
<textarea id="labFullText"></textarea><select id="labType"><option value="rare">نادرة</option><option value="deep">عميقة</option><option value="edu">تربوية</option><option value="faith">إيمانية</option><option value="behavioral">سلوكية</option><option value="scholarly">علمية</option><option value="latif">لطائف</option></select><input id="labTitle"><textarea id="labAuthorComment"></textarea>
<textarea id="labAnalysis"></textarea><textarea id="labImportance"></textarea><textarea id="labApplications"></textarea>
<textarea id="labNotes"></textarea><div id="labMsg"></div><input id="labMoreQuery"><div id="labMoreResults"></div>
<button id="labApproveBtn">اعتماد</button><button id="labEditBtn">تعديل</button><button id="labRejectBtn">رفض</button><button id="labMoreBtn">مزيد</button></div>
<select id="labTypeFilter"></select><div id="labSavedList"></div><span id="labSavedCount"></span>
<form id="evidenceForm"><select id="evidenceType"><option value="quran">الآيات</option><option value="hadith">الأحاديث</option><option value="athar">الآثار</option><option value="scholars">أقوال العلماء</option><option value="stories">القصص</option><option value="edu">التربوية</option></select><textarea id="evidenceText"></textarea><textarea id="evidenceContext"></textarea>
<input type="radio" id="evidenceSourceBook" name="evsrc"><input type="radio" id="evidenceSourceManual" name="evsrc">
<div id="evidenceBookRow"><select id="evidenceBook"></select></div><div id="evidencePageRow"><input id="evidencePage"></div>
<div id="evidenceLocationRow"><input id="evidenceLocation"></div><div id="evidenceNotFoundRow"><label><input type="checkbox" id="evidenceNotFound"></label></div>
<textarea id="evidenceRuling"></textarea><input id="evidenceRulingSource"><div id="evidenceStatusLine"></div>
<ul id="evidenceRules"></ul><div id="evidenceMsg"></div></form><span id="evidenceCount"></span>
<select id="evidenceTypeFilter"></select><div id="evidenceList"></div>
</body></html>`, {
  url: 'https://ah5ad34751-design.github.io/islamic-lesson-studio/',
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const w = dom.window;
w.indexedDB = fakeIDB;

for (const f of ['js/db.js', 'js/extract.js', 'js/search.js', 'js/library.js', 'js/verify.js', 'js/benefits.js', 'js/evidence.js']) {
  w.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
}
w.HTMLElement.prototype.scrollIntoView = () => {};
/* حقن نصوص الكتاب: بدون ملف PDF حقيقي، نضع نص الصفحات مباشرة في مخزن texts */
const TEXTS_STORE = w.ILS.Store.STORES.TEXTS;
await w.ILS.Store.put(TEXTS_STORE, {
  bookId: 'bk1', extractedAt: Date.now(), totalPages: 3,
  pages: [{ num: 1, text: PAGE_A }, { num: 2, text: PAGE_B }, { num: 3, text: PAGE_C }]
});
await w.ILS.Store.put(w.ILS.Store.STORES.BOOKS, {
  id: 'bk1', name: 'كتاب التجارب', author: 'مؤلف التجارب', category: 'general',
  format: 'pdf', size: 12345, addedAt: Date.now(), meta: { pages: 3, chapters: null, extractionStatus: 'done' }
});

console.log('== 6) مسح الفوائد واعتمادها (تدفق كامل) ==');
await w.ILSBenefits.init();
{
  const sel = w.document.getElementById('labScanBook');
  check('قائمة الكتب الممتلئة بالكتاب المستخرج', sel.innerHTML.includes('كتاب التجارب'));
  sel.value = 'bk1';
  w.document.getElementById('labScanForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 50));
  check('البطاقة ظهرت بمرشح', !w.document.getElementById('labCard').hidden);
  check('النص المنقول ظاهر في البطاقة', w.document.getElementById('labQuote').textContent.includes('فائدة'));
  w.document.getElementById('labTitle').value = 'فائدة في اعتبار القلب';
  w.document.getElementById('labAnalysis').value = 'هذه من كلام المعدّ: تحليل لمعنى اعتبار القلب.';
  w.document.getElementById('labApproveBtn').click();
  await new Promise(r => setTimeout(r, 50));
  const saved = await w.ILS.Store.all(w.ILS.Store.STORES.BENEFITS);
  check('الفائدة معتمدة ومحفوظة', saved.length === 1, saved.length);
  check('توثيق الموضع معها (quoteFound)', saved[0] && saved[0].verification && saved[0].verification.quoteFound === true);
  check('فصل كلام المعدّ عن النقل (حقل analysis منفصل)', saved[0].analysis.includes('كلام المعدّ') && saved[0].quoteText.includes('اعتبار قلب'));
  check('ظهرت في القائمة المعتمدة', w.document.getElementById('labSavedList').innerHTML.includes('فائدة في اعتبار القلب'));
}

console.log('== 7) رفض الشاهد بلا مصدر حكم، ورفض نقل بلا موضع حقيقي ==');
{
  const E = w.ILSEvidence;
  await E.init();
  const msg = w.document.getElementById('evidenceMsg');
  const form = w.document.getElementById('evidenceForm');
  /* حكم بلا مصدر */
  w.document.getElementById('evidenceType').value = 'hadith';
  w.document.getElementById('evidenceText').value = 'نص شاهد للتجربة';
  w.document.getElementById('evidenceRuling').value = 'ضعيف';
  w.document.getElementById('evidenceRulingSource').value = '';
  form.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 30));
  const evAfterRuling = await w.ILS.Store.all(w.ILS.Store.STORES.EVIDENCES);
  check('شاهد بحكم بلا مصدر → مرفوض وغير محفوظ', evAfterRuling.length === 0 && msg.className.includes('err'), msg.textContent.slice(0, 80));
  /* نقل بلا موضع حقيقي */
  w.document.getElementById('evidenceSourceBook').checked = true;
  w.document.getElementById('evidenceBook').value = 'bk1';
  w.document.getElementById('evidencePage').value = '3';
  w.document.getElementById('evidenceText').value = 'نص غير موجود إطلاقا في الكتاب';
  w.document.getElementById('evidenceRuling').value = '';
  form.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 30));
  const evAfterWrongPage = await w.ILS.Store.all(w.ILS.Store.STORES.EVIDENCES);
  check('found_in_book لصفحة لا تحوي النص → مرفوض', evAfterWrongPage.length === 0 && msg.textContent.includes('لا يظهر حرفياً'), msg.textContent.slice(0, 100));
  /* نقل صحيح بموضعه الحقيقي */
  w.document.getElementById('evidencePage').value = '1';
  w.document.getElementById('evidenceText').value = 'اعتبار قلب المتوكل على الله أبلغ من اللسان';
  form.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 30));
  const evSaved = await w.ILS.Store.all(w.ILS.Store.STORES.EVIDENCES);
  check('شاهد بموضعه الحقيقي → محفوظ بحالة found_in_book', evSaved.length === 1 && evSaved[0].verificationStatus === 'found_in_book', JSON.stringify(evSaved.map(x => x.verificationStatus)));
  check('حالة العرض صادقة (رواية دون حكم)', w.document.getElementById('evidenceList').innerHTML.includes('رواية') || w.document.getElementById('evidenceList').innerHTML.includes('عُثر'));
}

console.log('== 8) مرشح من نتائج البحث (pushCandidate / pushFromResult) ==');
{
  const result = {
    bookId: 'bk1', bookName: 'كتاب التجارب', author: 'مؤلف التجارب',
    pageNum: 2, chapter: null, ocr: false,
    before: 'قال العلماء: ', match: 'فائدة عميقة', after: ': أن القلب إذا سكن'
  };
  w.ILSBenefits.pushCandidate(result);
  await new Promise(r => setTimeout(r, 30));
  check('انتقل إلى مختبر الفوائد', w.location.hash === '#/benefits');
  check('البطاقة ظهرت بالنص المختار', !w.document.getElementById('labCard').hidden && w.document.getElementById('labQuote').textContent.includes('فائدة عميقة'));
  w.document.getElementById('labTitle').value = 'فائدة من نتيجة البحث';
  w.document.getElementById('labApproveBtn').click();
  await new Promise(r => setTimeout(r, 50));
  const saved = await w.ILS.Store.all(w.ILS.Store.STORES.BENEFITS);
  check('الفائدة القادمة من البحث معتمدة وموثقة بصفحتها', saved.some(x => x.title === 'فائدة من نتيجة البحث' && x.pageNum === 2 && x.verification && x.verification.quoteFound));
}
{
  const result = {
    bookId: 'bk1', bookName: 'كتاب التجارب', author: '', pageNum: 1, chapter: null, ocr: false,
    before: 'قال شيخ الإسلام في كتابه: ', match: 'فائدة: اعتبار قلب المتوكل', after: ' على الله أبلغ من اللسان، ولاحظ كيف قرن الصبر باليقين.'
  };
  w.ILSEvidence.pushFromResult(result);
  await new Promise(r => setTimeout(r, 50));
  check('انتقل إلى الشواهد', w.location.hash === '#/evidence');
  check('النص والموضع نُقلا للنموذج', w.document.getElementById('evidenceText').value.includes('اعتبار قلب المتوكل') && w.document.getElementById('evidencePage').value === '1');
  check('الكتاب محدد تلقائياً', w.document.getElementById('evidenceBook').value === 'bk1');
  const form = w.document.getElementById('evidenceForm');
  w.document.getElementById('evidenceType').value = 'athar';
  form.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 30));
  const ev = await w.ILS.Store.all(w.ILS.Store.STORES.EVIDENCES);
  check('الشاهد القادم من البحث محفوظ بصفحته الحقيقية', ev.some(x => x.text.includes('اعتبار قلب المتوكل') && x.pageNum === 1));
}

console.log('== 9) استمرارية الحفظ (IndexedDB نفسها) ==');
{
  const benefits = await w.ILS.Store.all(w.ILS.Store.STORES.BENEFITS);
  const evs = await w.ILS.Store.all(w.ILS.Store.STORES.EVIDENCES);
  check('الفوائد باقية بعد انتهاء التدفق', benefits.length === 2, benefits.length);
  check('الشواهد باقية بعد انتهاء التدفق', evs.length === 2, evs.length);
  check('كل فائدة تحمل توثيق موضعها', benefits.every(b => b.verification && b.verification.pageNum));
}

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
