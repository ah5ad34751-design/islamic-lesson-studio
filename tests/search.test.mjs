/* اختبارات المرحلة C: محرك البحث العربي على نصوص حقيقية */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { JSDOM } from 'jsdom';
import { indexedDB as fakeIDB } from 'fake-indexeddb';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let passed = 0, failed = 0;
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.log('  ✖ ' + name + (extra ? ' — ' + extra : '')); }
};

/* بيئة معزولة: db.js + extract.js + search.js (بدون document) */
const sb = { window: {}, console, performance: { now: () => Date.now() } };
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'extract.js'), 'utf8'), sb);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'search.js'), 'utf8'), sb);
const S = sb.window.ILSSearch;
sb.window.ILSExtract.loadJsZip = async () => JSZip;

console.log('== 1) التطبيع العربي ==');
check('إزالة التشكيل', S.normalize('العِلْمُ النَّافِعُ') === 'العلم النافع');
check('توحيد الهمزات والألف', S.normalize('أَحَدَ إِخْوَانَ آخَرِينَ') === 'احد اخوان اخرين');
check('التاء المربوطة والألف المقصورة', S.normalize('مدرسةً على طريق') === 'مدرسه علي طريق');
check('خريطة الرجوع تحفظ المواضع', (() => {
  const { norm, map } = S.normalizeWithMap('مَكْتَب');
  return norm === 'مكتب' && map[0] === 0 && map[3] === 6;
})());

console.log('== 2) التجذير والمشتقات ==');
check('تجذير (ال) واللواحق', S.stem('الكتب') === 'كتب' && S.stem('يكتبون') === 'كتب' && S.stem('بالكتاب') === 'كتاب');
check('مطابقة مشتقة مباشرة', S.stemMatch('كتب', 'كتب') && S.stemMatch('الكتب', 'كتب'));
check('عدم خلط كلمات مختلفة الجذع', !S.stemMatch('كرم', 'كتب') && !S.stemMatch('علم', 'عمل'));
check('إيجاد مشتقة في نص', (() => {
  const orig = 'قال العلماء: طلب العلم فرض.';
  const m = Object.assign(S.normalizeWithMap(orig), { orig });
  const hit = S.matchDerivatives(m.norm, m, 'علم');
  return hit && hit.match.includes('العلماء');
})());

console.log('== 3) العبارة الحرفية والسياق ==');
{
  const orig = 'وقد قال أهل العلم: من طلب العلم بلا نية ضاع، وهذا كلام جماعات من أهل العلم سلفا.';
  const ctx = S.normalizeWithMap(orig);
  const map = Object.assign(ctx, { orig });
  const hit = S.matchPhrase(map.norm, map, 'من طلب العلم بلا نيّة ضاع');
  check('عبارة حرفية رغم اختلاف التشكيل', hit && hit.match.includes('ضاع'), JSON.stringify(hit));
  check('السياق قبل وبعد الموضع', hit && S.normalize(hit.before).includes('قال اهل') && S.normalize(hit.after).includes('كلام'));
  check('عبارة غير موجودة تعيد null', S.matchPhrase(map.norm, map, 'لا يوجد هذا النص هنا') === null);
}

console.log('== 4) المصطلحات القريبة ==');
{
  const orig = 'الإخلاص شرط في قبول العمل، والنية محلها القلب، فمن أخلص لله قبل عمله قبل.';
  const ctx = S.normalizeWithMap(orig);
  const map = Object.assign(ctx, { orig });
  const hit = S.matchProximity(map.norm, map, 'الإخلاص النية', 8);
  check('مصطلحان قريبان في نافذة 8', hit && hit.match.includes('الإخلاص'));
  const far = 'الإخلاص أصل العمل. ' + 'وهذا حديث طويل لا علاقة له. '.repeat(30) + 'والنية أساس الدين.';
  const c2 = S.normalizeWithMap(far);
  const map2 = Object.assign(c2, { orig: far });
  check('لا قرب في نافذة ضيقة لمصطلحين بعيدين', S.matchProximity(map2.norm, map2, 'الإخلاص النية', 8) === null);
  check('القرب يتسع بنافذة أكبر', S.matchProximity(map2.norm, map2, 'الإخلاص النية', 200) !== null);
}

console.log('== 5) البحث الموضوعي ==');
{
  const rich = 'فضل العلم: طلب العلم فرض، والعلم نور، وأهل العلم ورثة الأنبياء.';
  const poor = 'هذا نص آخر مختلف تماما في موضوعه لا علاقة له بالسؤال.';
  const richMap = Object.assign(S.normalizeWithMap(rich), { orig: rich });
  const poorMap = Object.assign(S.normalizeWithMap(poor), { orig: poor });
  const hr = S.matchTopic(richMap.norm, richMap, 'فضل العلم نور', false);
  const hp = S.matchTopic(poorMap.norm, poorMap, 'فضل العلم نور', false);
  check('الصفحة الغنية تطابق 3 كلمات', hr && hr.hits === 3, hr && JSON.stringify(hr.hits));
  check('الصفحة الضعيفة لا تطابق', hp === null);
  const hAnd = S.matchTopic(S.normalizeWithMap('فضل فقط').norm, Object.assign(S.normalizeWithMap('فضل فقط'), { orig: 'فضل فقط' }), 'فضل العلم نور', true);
  check('الوضع الصارم يطلب كل الكلمات', hAnd === null);
}

console.log('== 6) بحث searchAll على EPUB حقيقي بنص عربي ==');
{
  const buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'test-book.epub'));
  const zip = await JSZip.loadAsync(buf);
  const opfPath = sb.window.ILSExtract.parseContainerPath(await zip.file('META-INF/container.xml').async('string'));
  const { spine } = sb.window.ILSExtract.parseOpf(await zip.file(opfPath).async('string'));
  const pages = [];
  let n = 0;
  for (const href of spine) {
    const f = zip.file(sb.window.ILSExtract.resolveOpfPath(opfPath, href));
    const text = sb.window.ILSExtract.stripHtml(await f.async('string'));
    for (const chunk of sb.window.ILSExtract.splitIntoChunks(text, 2200)) {
      n++;
      pages.push({ num: n, text: chunk, chapter: spine.indexOf(href) + 1 });
    }
  }
  const books = [{ id: 'b-test', name: 'كتاب الاختبار', author: 'المؤلف', category: 'tafsir' }];
  sb.window.ILSExtract.getTextDoc = async () => ({ pages, totalPages: pages.length, logicalPages: true });

  const r1 = await S.searchAll({ query: 'نص عربي للاختبار', mode: 'phrase', books });
  check('عبارة من EPUB حقيقي', r1.results.length >= 1 && r1.results[0].bookName === 'كتاب الاختبار', 'count=' + r1.results.length);
  check('المصدر يظهر: صفحة منطقية وفصل', r1.results[0].logicalPages === true && !!r1.results[0].chapter);
  check('مقتطف النص الأصلي محفوظ حرفياً', (r1.results[0].before + r1.results[0].match + r1.results[0].after).includes('نص عربي للاختبار'));

  const r2 = await S.searchAll({ query: 'خشية', mode: 'derivatives', books });
  check('مشتقات تجد فصل الخشية', r2.results.length >= 1);

  const r3 = await S.searchAll({ query: 'نص عربي', mode: 'word', books, from: 2, to: 99 });
  check('نطاق الصفحات يفلتر البحث', r3.results.length === 0 || r3.results.every(r => r.pageNum >= 2));

  const r4 = await S.searchAll({ query: 'كلمة-غير-موجودة-إطلاقا', mode: 'word', books });
  check('لا نتائج لكلمة غير موجودة', r4.results.length === 0);
}

console.log('== 7) NFKC: أشكال العرض (ﺍﻟﻌﻠﻢ → العلم) ==');
{
  const pres = '\uFE8D\uFEDF\uFECC\uFEE0\uFEE2';
  const ctx = S.normalizeWithMap(pres + ' \uFEE7\uFEEE\uFEAE');
  check('التطبيع: أشكال العرض تعطي العلم', ctx.norm.startsWith('العلم'), ctx.norm);
  const m = Object.assign(ctx, { orig: pres + ' \uFEE7\uFEEE\uFEAE' });
  const hit = S.matchWord(m.norm, m, 'العلم');
  check('البحث عن «العلم» يجد النص بأشكال العرض', !!hit, JSON.stringify(hit));
  check('match يعيد موضع النص الأصلي (بدايةً)', hit && hit.match === pres && m.orig.indexOf(hit.match) === 0, JSON.stringify(hit && hit.match));
  const withPrefix = 'قال وذرته: ' + pres + ' نور.';
  const ctx2 = S.normalizeWithMap(withPrefix);
  const m2 = Object.assign(ctx2, { orig: withPrefix });
  const hit2 = S.matchWord(m2.norm, m2, 'العلم');
  check('match يعيد الموضع الصحيح بعد بادئة', hit2 && withPrefix.indexOf(hit2.match) === withPrefix.indexOf(pres), JSON.stringify(hit2 && hit2.match));
  check('النص الأصلي لا يُغيَّر (التطبيع للمطابقة فقط)', withPrefix.includes(pres));
}

/* ================== تدفق واجهة الجمع (jsdom): pageNum + التهريب + زر النسخ ================== */
console.log('== 8) واجهة الجمع: pageNum بلا undefined + تهريب HTML + النسخ الخام ==');
{
  const bodyHtml = `
<div id="toast" hidden></div>
<form id="collectForm" class="form">
  <select id="collectMode" class="input"><option value="word">كلمة</option><option value="phrase">عبارة</option><option value="derivatives">مشتقات</option><option value="proximity">قريب</option><option value="topic">موضوع</option></select>
  <div id="collectWindowRow" style="display:none"><input id="collectWindow" value="12"></div>
  <div id="collectStrictRow" style="display:none"><input type="checkbox" id="collectStrict"></div>
  <input type="text" id="collectQuery" class="input">
  <input type="number" id="collectFrom" class="input">
  <input type="number" id="collectTo" class="input">
  <div id="collectBooks" class="books-picker"></div>
  <button type="submit" id="collectSearchBtn">بحث</button>
  <p id="collectStatus" class="form-msg" role="status"></p>
</form>
<div id="collectResults" class="cards-list"></div>`;
  const dom = new JSDOM('<!DOCTYPE html><html dir="rtl"><body>' + bodyHtml + '</body></html>', {
    url: 'https://ah5ad34751-design.github.io/islamic-lesson-studio/#/collect',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.indexedDB = fakeIDB;
  w.eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'extract.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'search.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'library.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'collect.js'), 'utf8'));
  w.ILSExtract.loadJsZip = async () => JSZip;

  const ST = w.ILS.STORES;
  const pres = '\uFE8D\uFEDF\uFECC\uFEE0\uFEE2';
  await w.ILS.Store.put(ST.BOOKS, {
    id: 'kb1', name: 'كتاب الأخلاق', author: 'مؤلف التجربة', category: 'ethics',
    addedAt: Date.now(), meta: { extractionStatus: 'done', textPages: 3 }
  });
  await w.ILS.Store.put(ST.TEXTS, {
    bookId: 'kb1', totalPages: 3, logicalPages: false,
    pages: [
      { num: 1, text: 'هذا نص فيه <b>وسم</b> & علامة، والعلم نور للمتعلّم.' },
      { num: 2, text: pres + ' \uFEE7\uFEEE\uFEAE وأشكال العرض تُقرأ كما هي.' },
      { num: 3, text: 'لا علاقة هنا بالكلمة المطلوبة.' }
    ]
  });
  await w.ILSCollect.init();
  check('قائمة الكتب تعرض الكتاب المستخرج', w.document.querySelectorAll('.collect-book').length === 1);

  w.document.getElementById('collectQuery').value = 'العلم';
  w.document.getElementById('collectForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 150));

  const box = w.document.getElementById('collectResults');
  const html = box.innerHTML;
  check('نتيجتان (صفحة 1 بالحروف العادية + صفحة 2 بأشكال العرض)', box.querySelectorAll('.result-card').length === 2, 'cards=' + box.querySelectorAll('.result-card').length);
  check('البحث يجد أشكال العرض عبر الواجهة أيضاً', html.includes(pres));
  check('نتيجة البحث تحمل pageNum وتُعرض (لا undefined)', html.includes('صفحة 1') && html.includes('صفحة 2') && !html.includes('undefined'), html.slice(0, 200));
  check('نص فيه <b> و & يُعرض مهرَّبًا', html.includes('&lt;b&gt;') && html.includes('&amp;'), html.slice(0, 200));

  const created = [];
  const origCreate = w.document.createElement.bind(w.document);
  w.document.createElement = (tag) => { const e0 = origCreate(tag); if (tag === 'textarea') created.push(e0); return e0; };
  box.querySelector('.act-copy').click();
  await new Promise(r => setTimeout(r, 50));
  check('زر النسخ يحتفظ بالنص الخام (بلا تهريب)', created.length === 1 && created[0].value.includes('<b>') && created[0].value.includes(' & '), JSON.stringify(created[0] && created[0].value));
  w.document.createElement = origCreate;
}

console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
process.exit(failed ? 1 : 0);
