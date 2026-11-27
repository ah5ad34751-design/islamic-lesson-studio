/* مصنع الدروس والمحاضرات — المرحلة F: مولد الأسئلة والأنشطة
   قاعدة صارمة: كل سؤال يُشتق من المحتوى الفعلي للدرس (المحاور، النقول، الفوائد، المصادر).
   لا يُولَّد سؤال عن معلومة لم يتضمنها الدرس، ولا جواب مختلق. */
(function () {
  'use strict';

  const QUESTION_TYPES = {
    comprehension: 'سؤال فهم',
    tadabbur: 'سؤال تدبر',
    discussion: 'سؤال نقاش',
    application: 'سؤال تطبيقي',
    mcq: 'اختيار من متعدد',
    truefalse: 'صح أو خطأ',
    review: 'مراجعة بعد الدرس'
  };

  const MAX_TEXT = 90;

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* يولد أسئلة من وثيقة الدرس المبنية (lesson.content.doc) وخطته
     يعيد { generatedAt, items: [{id, type, text, options?, answer?, answerNote?, sourceRef}] } */
  function generateQuestions(lesson) {
    if (!lesson) throw new Error('لا يوجد درس.');
    const doc = lesson.content && lesson.content.doc;
    if (!doc || !doc.axes) throw new Error('لم يُبنَ الدرس بعد — ابنه من قسم «كتابة الدرس» أولاً.');
    const plan = lesson.plan || {};
    const items = [];
    let seq = 0;
    const push = (type, text, extra) => {
      items.push(Object.assign({ id: 'q' + (++seq), type, text }, extra || {}));
    };

    doc.axes.forEach((ax, i) => {
      /* فهم: مرتبط بعنوان المحور وفرعياته الفعلية */
      push('comprehension', `ما الفكرة الجوهرية التي يعالجها محور «${ax.title}» في هذا الدرس؟`, {
        answerNote: (ax.sub && ax.sub.length) ? 'عناصر المحور كما في الدرس: ' + ax.sub.join('، ') : 'أجب انطلاقاً من نقل المحور نفسه.'
      });
      /* تدبر: من النقول الفعلية في المحور */
      const evQuote = ax.quotes.find(q => q.kind === 'evidence');
      if (evQuote && evQuote.text) {
        push('tadabbur', `تدبّر النص الآتي الوارد في محور «${ax.title}»: «${clip(evQuote.text, MAX_TEXT)}» — استخرج ثلاث ثمرات من تدبره.`, {
          sourceRef: [evQuote.source.bookName, evQuote.source.pageNum ? 'ص' + evQuote.source.pageNum : ''].filter(Boolean).join(' — ')
        });
      }
      /* نقاش: من أسئلة الخطة نفسها */
      const q0 = ax.questions && ax.questions[0];
      if (q0) push('discussion', `ناقش مع مجموعتك: ${q0}`, { sourceRef: 'سؤال من الخطة المعتمدة — المحور ' + (i + 1) });
    });

    /* تطبيقي: من تطبيقات الخطة المعتمدة */
    (plan.applications || []).forEach(a => push('application', `كيف نطبق عملياً: ${a}؟`, { sourceRef: 'من التطبيقات المعتمدة في خطة الدرس' }));

    /* اختيار من متعدد: خيارات حقيقية من عناوين فوائد الدرس نفسه */
    const benefitQuotes = [];
    doc.axes.forEach(ax => ax.quotes.forEach(q => { if (q.kind === 'benefit' && q.title) benefitQuotes.push(q); }));
    if (benefitQuotes.length >= 2) {
      benefitQuotes.forEach((q, i) => {
        const others = benefitQuotes.filter((_, j) => j !== i).map(b => b.title);
        const options = [q.title].concat(others.slice(0, 3));
        const answerIdx = i % options.length;
        /* وضع الجواب الصحيح في موضع متبدل بتبديل مع العنصر في ذلك الموضع */
        const tmp = options[answerIdx]; options[answerIdx] = options[0]; options[0] = tmp;
        push('mcq', `أيّ العناوين الآتية تعود للنص: «${clip(q.text, MAX_TEXT)}»؟`, {
          options,
          answer: answerIdx,
          answerNote: 'العنوان كما اعتُمد في الدرس، والنص منقول من ' + (q.source.bookName || 'مصدر الدرس') + '.'
        });
      });
    }

    /* صح أو خطأ: عبارات قابلة للتحقق من بيانات الدرس نفسها */
    const benRefs = [];
    doc.axes.forEach(ax => ax.quotes.forEach(q => {
      if (q.kind === 'benefit' && q.source.bookName && q.source.pageNum) benRefs.push(q);
    }));
    benRefs.slice(0, 3).forEach(q => {
      push('truefalse', `ورد في الدرس نقل عن «${q.source.bookName}» في الصفحة ${q.source.pageNum}.`, {
        answer: 'صح',
        sourceRef: 'من نقل المحاور'
      });
      push('truefalse', `ورد في الدرس نقل عن «${q.source.bookName}» في الصفحة ${q.source.pageNum + 500}.`, {
        answer: 'خطأ',
        answerNote: `الصفحة المذكورة فعلاً في الدرس: ${q.source.pageNum}.`
      });
    });

    /* مراجعة: من ملخص الدرس الفعلي */
    const benefitTitles = benefitQuotes.map(q => q.title);
    push('review', 'اذكر محاور الدرس بالترتيب كما عُرضت.', { answer: doc.axes.map(a => a.title).join('، ') });
    if (benefitTitles.length) push('review', 'ما أهم الفوائد التي تضمنها الدرس؟', { answer: benefitTitles.join('، ') });
    const totalQuotes = doc.axes.reduce((n, ax) => n + ax.quotes.length, 0);
    push('review', 'كم عدد النقول والأدلة الموثقة في هذا الدرس؟', { answer: String(totalQuotes) });

    return { generatedAt: Date.now(), approved: false, items };
  }

  /* فحص أسئلة محفوظة قبل الاعتماد */
  function validateQuestions(qset) {
    if (!qset || !Array.isArray(qset.items)) return { ok: false, errors: ['لا توجد أسئلة.'] };
    if (!qset.items.length) return { ok: false, errors: ['لم يُولَّد أي سؤال.'] };
    const errors = [];
    qset.items.forEach((q, i) => {
      if (!QUESTION_TYPES[q.type]) errors.push(`السؤال رقم ${i + 1} بنوع غير معروف.`);
      if (!q.text || !q.text.trim()) errors.push(`السؤال رقم ${i + 1} بنص فارغ.`);
      if (q.type === 'mcq' && (!Array.isArray(q.options) || q.options.length < 2 || typeof q.answer !== 'number')) errors.push(`سؤال الاختيار رقم ${i + 1} بلا خيارات كافية.`);
      if (q.type === 'truefalse' && q.answer !== 'صح' && q.answer !== 'خطأ') errors.push(`سؤال الصح/الخطأ رقم ${i + 1} بجواب غير صالح.`);
    });
    return { ok: !errors.length, errors };
  }

  /* ================= الواجهة: قسم «الأسئلة والأنشطة» — جزء الأسئلة ================= */

  let cache = [];
  let current = null;
  let draftItems = null;

  async function refresh() {
    cache = (await window.ILS.Store.all(window.ILS.Store.STORES.LESSONS))
      .filter(l => l.content && l.content.doc);
    cache.sort((a, b) => b.createdAt - a.createdAt);
    return cache;
  }

  async function refreshPicker() {
    await refresh();
    const sel = document.getElementById('qaLesson');
    if (!sel) return;
    sel.innerHTML = cache.length
      ? cache.map(l => `<option value="${l.id}">${escapeHtml(l.title)} (${docQuoteCount(l)} نقلاً)</option>`).join('')
      : '<option value="">لا توجد دروس مبنية — ابنِ درساً أولاً</option>';
    const m = (location.hash.match(/[?&]lesson=([\w-]+)/) || [])[1];
    if (m && cache.some(l => l.id === m)) sel.value = m;
    await loadLesson();
  }

  function docQuoteCount(l) {
    return l.content.doc.axes.reduce((n, ax) => n + ax.quotes.length, 0);
  }

  async function loadLesson() {
    const sel = document.getElementById('qaLesson');
    const body = document.getElementById('qaBody');
    const empty = document.getElementById('qaEmpty');
    if (!sel || !body || !empty) return;
    current = cache.find(l => l.id === sel.value) || null;
    if (!current) { body.hidden = true; empty.hidden = false; return; }
    empty.hidden = true;
    body.hidden = false;
    if (current.questions && current.questions.items) {
      draftItems = current.questions.items.slice();
      renderItems();
      showMsg(current.questions.approved
        ? 'ℹ️ هذه الأسئلة معتمدة. أي تعديل أو توليد جديد يتطلب حفظاً واعتماداً من جديد.'
        : 'ℹ️ لديك أسئلة محفوظة غير معتمدة — راجعها واعتمدها.', 'ok');
    } else {
      draftItems = null;
      document.getElementById('qaList').innerHTML = '';
      showMsg('اضغط «✨ توليد الأسئلة من الدرس» — ستُشتق الأسئلة من محاور درسك ونقولك معتمدةً أنت لا غير.', '');
    }
    if (window.ILSVersions) window.ILSVersions.renderVersionPanel(current);
  }

  function generate() {
    if (!current) return;
    try {
      const qset = generateQuestions(current);
      draftItems = qset.items;
      renderItems();
      showMsg(`✨ وُلِّد ${draftItems.length} سؤالاً من محتوى درسك الفعلي. احذف ما لا تريده ثم احفظ واعتمد.`, 'ok');
    } catch (e) {
      showMsg('✖ ' + (e && e.message || e), 'err');
    }
  }

  function renderItems() {
    const box = document.getElementById('qaList');
    if (!draftItems || !draftItems.length) {
      box.innerHTML = '<p class="hint">لا أسئلة — ولّد أسئلة أولاً.</p>';
      return;
    }
    box.innerHTML = draftItems.map((q, i) => {
      let body = '';
      if (q.type === 'mcq') {
        body = '<ol class="qa-options">' + q.options.map((o, j) =>
          `<li class="${j === q.answer ? 'qa-correct' : ''}">${escapeHtml(o)}${j === q.answer ? ' ✔' : ''}</li>`).join('') + '</ol>';
      } else if (q.type === 'truefalse') {
        body = `<p class="qa-answer">الجواب: <strong>${q.answer}</strong>${q.answerNote ? ' — ' + escapeHtml(q.answerNote) : ''}</p>`;
      } else if (q.answerNote) {
        body = `<p class="qa-answer">${escapeHtml(q.answerNote)}</p>`;
      }
      return `
      <article class="card qa-item" data-idx="${i}">
        <div class="card-top">
          <span class="badge gray">${QUESTION_TYPES[q.type] || q.type}</span>
          <span style="flex:1"></span>
          <button class="btn btn-danger btn-sm act-qa-del">🗑️ حذف</button>
        </div>
        <div class="card-title" style="margin-top:8px">${escapeHtml(q.text)}</div>
        ${body}
        ${q.sourceRef ? `<p class="hint">🔗 ${escapeHtml(q.sourceRef)}</p>` : ''}
      </article>`;
    }).join('');
    box.querySelectorAll('.act-qa-del').forEach(b => b.addEventListener('click', () => {
      draftItems.splice(Number(b.closest('[data-idx]').dataset.idx), 1);
      renderItems();
    }));
  }

  async function save(approve) {
    const msg = document.getElementById('qaMsg');
    if (!current) return;
    if (!draftItems || !draftItems.length) { showMsg('⚠️ لا أسئلة للحفظ — ولّد أسئلة أولاً.', 'err'); return; }
    const qset = { generatedAt: Date.now(), approved: !!approve, items: draftItems };
    const v = validateQuestions(qset);
    if (!v.ok) { showMsg('✖ ' + v.errors.join(' '), 'err'); return; }
    current.questions = qset;
    current.history = (current.history || []).concat([{ at: Date.now(), note: (approve ? 'اعتماد' : 'حفظ') + ' الأسئلة (' + qset.items.length + ' سؤالاً)' }]);
    current.updatedAt = Date.now();
    try {
      await window.ILS.Store.put(window.ILS.Store.STORES.LESSONS, current);
      showMsg(approve
        ? `✅ اعتُمدت ${qset.items.length} أسئلة وحُفظت في سجل الدرس.`
        : `💾 حُفظت ${qset.items.length} أسئلة دون اعتماد.`, 'ok');
      toast(approve ? 'تم اعتماد الأسئلة' : 'تم حفظ الأسئلة');
      document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
    } catch (e) {
      showMsg('تعذر الحفظ: ' + (e && e.message || e), 'err');
    }
  }

  function showMsg(text, kind) {
    const el = document.getElementById('qaMsg');
    if (!el) return;
    el.textContent = text;
    el.className = 'form-msg' + (kind ? ' ' + kind : '');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t5);
    toast._t5 = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function init() {
    document.getElementById('qaLesson')?.addEventListener('change', loadLesson);
    document.getElementById('qaGenerateBtn')?.addEventListener('click', generate);
    document.getElementById('qaSaveBtn')?.addEventListener('click', () => save(false));
    document.getElementById('qaApproveBtn')?.addEventListener('click', () => save(true));
    return refreshPicker();
  }

  window.ILSQuestions = { init, refreshPicker, generateQuestions, validateQuestions, QUESTION_TYPES };
})();
