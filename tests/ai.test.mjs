/* اختبارات المرحلة الأولى للذكاء الاصطناعي (Mistral) — دون اتصال حقيقي (محاكاة fetch)
   - المفتاح لا يظهر في تصدير البيانات ويُحذف مع «حذف كل شيء».
   - لا يُرسل شيء قبل الموافقة، ويُلغى الإرسال بزر «إلغاء».
   - معرّف غير موجود في مخرجات النموذج يُحذف.
   - النقل المعروض في الواجهة يطابق السجل المحفوظ حرفيًا حتى لو غيّر النموذج نصه.
   - JSON تالف من النموذج لا يكسر الواجهة وتظهر رسالة واضحة. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(name, ok, extra) {
  if (ok) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.log('  ✘ ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra.slice(0, 300) : JSON.stringify(extra)) : '')); }
}
const wait = ms => new Promise(r => setTimeout(r, ms));

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.indexedDB = fakeIDB;

const srcs = [...html.matchAll(/<script src="(js\/[^"?]+)[^"]*"><\/script>/g)].map(m => m[1]);
check('فهرسة السكربتات: 17 سكربتًا محليًا من index.html (شاملة ai.js)', srcs.length === 17, srcs);
for (const s of srcs) w.eval(fs.readFileSync(path.join(ROOT, s), 'utf8'));

const ST = w.ILS.STORES;

/* بذور: درس + فائدة معتمدة + شاهد */
await w.ILS.Store.put(ST.LESSONS, {
  id: 'les1', title: 'درس التجربة الآلي', topic: 'الإخلاص', type: 'doc_scholarly',
  status: 'draft_project', createdAt: Date.now(), updatedAt: Date.now()
});
await w.ILS.Store.put(ST.BENEFITS, {
  id: 'ben1', title: 'فائدة أولى', quoteText: 'النص الأصلي الموثق من الكتاب',
  bookId: null, bookName: 'كتاب تجريبي', author: '', pageNum: 1,
  status: 'approved', benefitType: 'scholarly', createdAt: Date.now()
});
await w.ILS.Store.put(ST.EVIDENCES, {
  id: 'ev1', type: 'athar', text: 'نص الشاهد الأول',
  bookId: null, bookName: null, author: '', pageNum: null, location: '',
  verificationStatus: 'manual_entry', createdAt: Date.now()
});

/* مفاتيح ومحاكاة fetch */
await w.ILS.Store.putSetting('mistralKey', 'test-key-12345');
await w.ILS.Store.putSetting('mistralModel', '');

let fetchCount = 0;
let lastOpts = null;
let fetchImpl = async () => { throw new Error('unexpected fetch'); };
w.fetch = (url, opts) => { fetchCount++; lastOpts = { url, opts }; return fetchImpl(url, opts); };
const aiReply = obj => async () => ({
  ok: true, status: 200,
  json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }] })
});

/* افتح قسم بناء المحاور مع الدرس */
w.location.hash = '#/axes?lesson=les1';
w.dispatchEvent(new w.Event('hashchange'));
await wait(400);

console.log('== لا إرسال قبل الموافقة ==');
const aiBtn = w.document.getElementById('axesAiBtn');
check('زر «اقترح المحاور من مادتي» موجود في الصفحة', !!aiBtn);
aiBtn.click();
await wait(150);
let overlay = w.document.getElementById('aiConfirmOverlay');
check('نافذة الموافقة تظهر قبل أي إرسال', !!overlay, !overlay);
check('لا استدعاء شبكة قبل الموافقة', fetchCount === 0, fetchCount);
check('نافذة الموافقة تعرض عدد الأحرف وعدد المقاطع', !!overlay && overlay.textContent.includes('عدد الأحرف') && overlay.textContent.includes('2'), overlay && overlay.textContent.slice(0, 200));
overlay.querySelector('#aiCancelBtn').click();
await wait(100);
check('زر «إلغاء» يمنع الإرسال نهائيًا', fetchCount === 0 && !w.document.getElementById('aiConfirmOverlay'));
check('رسالة الإلغاء تظهر للمستخدم', w.document.getElementById('planMsg').textContent.includes('أُلغي'));

console.log('== الاقتراح الآلي للمحاور + تنظيف المعرّفات الوهمية ==');
fetchImpl = aiReply({
  axes: [
    { title: 'محور من النموذج', sub: ['نقطة فرعية'], questions: ['سؤال المحور؟'], itemIds: ['ben1', 'ghost-id'], text: 'نص معدل من النموذج' },
    { title: 'محور ثانٍ', sub: [], questions: [], itemIds: ['ev1'] }
  ]
});
aiBtn.click();
await wait(150);
overlay = w.document.getElementById('aiConfirmOverlay');
check('نافذة الموافقة الثانية ظهرت', !!overlay);
overlay.querySelector('#aiApproveBtn').click();
await wait(500);

check('تم الإرسال مرة واحدة بالضبط بعد الموافقة', fetchCount === 1, fetchCount);
check('الطلب موجَّه إلى api.mistral.ai', (lastOpts.url || '').includes('api.mistral.ai'), lastOpts.url);
check('المفتاح يُستخدم من الإعدادات في الترويسة', lastOpts.opts.headers.Authorization === 'Bearer test-key-12345', lastOpts.opts.headers);
check('حرارة النموذج منخفضة (0.2)', JSON.parse(lastOpts.opts.body).temperature === 0.2);
check('تعليمات النظام تمنع اختراع النقول', JSON.parse(lastOpts.opts.body).messages[0].content.includes('لا تخترع آية'));
check('طلب صيغة JSON مفعّل', JSON.parse(lastOpts.opts.body).response_format.type === 'json_object');

check('محرر الخطة امتلأ بالمقترح', w.document.getElementById('planEditor').hidden === false);
check('شارة «اقتراح آلي — راجعه» ظاهرة', w.document.getElementById('planAiBadge').hidden === false &&
  w.document.getElementById('planAiBadge').textContent.includes('اقتراح آلي'));
const axTitles = [...w.document.querySelectorAll('.ax-title')].map(i => i.value);
check('عناوين المحاور من النموذج في المحرر', axTitles.includes('محور من النموذج') && axTitles.includes('محور ثانٍ'), axTitles);

/* حفظ مسودة ثم التحقق من تنظيف المعرّفات في السجل */
w.document.getElementById('planSaveDraftBtn').click();
await wait(400);
const lessonSaved = await w.ILS.Store.get(ST.LESSONS, 'les1');
const ids0 = (lessonSaved.plan.axes[0].itemIds || []).slice().sort();
check('المعرّف الوهمي ghost-id حُذف تلقائيًا', ids0.length === 1 && ids0[0] === 'ben1', ids0);
check('المعرّف الحقيقي ev1 بقي في محوره', (lessonSaved.plan.axes[1].itemIds || []).join(',') === 'ev1');

console.log('== النقل المعروض يطابق السجل المحفوظ حرفيًا ==');
await w.ILSBenefits.renderSaved();
const savedBlockquote = w.document.querySelector('#labSavedList blockquote');
check('نص النقل في الواجهة = السجل المحفوظ', savedBlockquote.textContent.includes('النص الأصلي الموثق من الكتاب'), savedBlockquote.textContent);
check('نص النموذج المُعدَّل لا يظهر في الواجهة إطلاقًا', !w.document.body.textContent.includes('نص معدل من النموذج'));

console.log('== JSON تالف لا يكسر الواجهة ==');
fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'not json at all' } }] }) });
aiBtn.click();
await wait(150);
overlay = w.document.getElementById('aiConfirmOverlay');
overlay.querySelector('#aiApproveBtn').click();
await wait(400);
const planMsg = w.document.getElementById('planMsg');
check('رسالة JSON تالف ظاهرة بوضوح', planMsg.textContent.includes('JSON تالف'), planMsg.textContent);
check('الواجهة لم تنكسر (المحرر لا يزال ظاهرًا)', w.document.getElementById('planEditor').hidden === false);
check('لم يُفسد السجل المحفوظ', (await w.ILS.Store.get(ST.LESSONS, 'les1')).plan.axes.length === 2);

console.log('== خصوصية المفتاح: التصدير والحذف ==');
let capturedBlob = null, clickedDownload = null;
w.URL.createObjectURL = blob => { capturedBlob = blob; return 'blob:test'; };
w.HTMLAnchorElement.prototype.click = function () { clickedDownload = this.download; };
w.document.getElementById('exportDataBtn').click();
await wait(300);
const exportText = await new Promise((res, rej) => {
  const fr = new w.FileReader();
  fr.onload = () => res(fr.result);
  fr.onerror = rej;
  fr.readAsText(capturedBlob);
});
check('تصدير البيانات لا يحتوي المفتاح', !exportText.includes('test-key-12345'));
check('التصدير ينتج ملف JSON', (clickedDownload || '').endsWith('.json'), clickedDownload);

/* إعدادات: اختبار الاتصال مع تصنيف الأخطاء */
const keyInput = w.document.getElementById('mistralKeyInput');
const testMsg = w.document.getElementById('mistralTestMsg');
keyInput.value = 'test-key-12345';
keyInput.dispatchEvent(new w.Event('change'));
await wait(200);
check('حقل المفتاح موجود في الإعدادات (نوع password)', !!keyInput && keyInput.type === 'password' && keyInput.value === 'test-key-12345', keyInput && keyInput.type);
fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({}) });
w.document.getElementById('mistralTestBtn').click();
await wait(400);
check('فشل 401 يُفسَّر: مفتاح خاطئ', testMsg.textContent.includes('مفتاح') && testMsg.textContent.includes('خاطئ'), testMsg.textContent);
keyInput.value = '';
keyInput.dispatchEvent(new w.Event('change'));
await wait(200);
w.document.getElementById('mistralTestBtn').click();
await wait(400);
check('غياب المفتاح يُشرح بوضوح', testMsg.textContent.includes('لا يوجد مفتاح'), testMsg.textContent);
check('عدم وجود مفتاح = صفر استدعاءات شبكة إضافية', fetchCount === 3, fetchCount);

/* حذف كل شيء يحذف المفتاح */
w.confirm = () => true;
w.document.getElementById('wipeDataBtn').click();
await wait(500);
check('المفتاح يُحذف مع «حذف كل شيء»', (await w.ILS.Store.getSetting('mistralKey')) === undefined);
check('اسم النموذج يُحذف مع «حذف كل شيء»', (await w.ILS.Store.getSetting('mistralModel')) === undefined);

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
