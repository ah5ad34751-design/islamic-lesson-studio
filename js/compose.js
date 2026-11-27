/* مصنع الدروس والمحاضرات — المرحلة E: بناء الدرس الكامل
   يبني الدرس من الخطة المعتمدة + الفوائد المعتمدة + الشواهد المحفوظة فقط.
   تمييز صريح: كل نص منقول يعرض بمصدره وحالة توثيقه، وكل كلام للمعدّ يُعلَّم بذلك. */
(function () {
  'use strict';
  const { Store } = window.ILS;

  /* ============ بناء وثيقة الدرس (دالة نقية) ============
     materials: { benefits: [معتمدة], evidences: [مستثناة منها not_found] }
     attachments: { [axisId]: { benefitIds: [], evidenceIds: [] } }
     editorText: { intro, khatima, analyses: { [axisId]: '' } } */
  function buildLessonDoc(opts) {
    const { lesson, plan, materials, attachments, editorText } = opts || {};
    if (!lesson) throw new Error('لا يوجد درس للبناء.');
    if (!plan) throw new Error('لا توجد خطة لهذا الدرس — اعتمد خطة في «بناء المحاور» أولاً.');
    if (!plan.approved) throw new Error('الخطة غير معتمدة — لا يُبنى الدرس قبل اعتماد الخطة في «بناء المحاور».');
    const mats = materials || { benefits: [], evidences: [] };
    const atts = attachments || {};
    const texts = editorText || { intro: '', khatima: '', analyses: {} };
    texts.analyses = texts.analyses || {};

    const benefitById = new Map((mats.benefits || []).map(b => [b.id, b]));
    const evidenceById = new Map((mats.evidences || []).filter(e => e.verificationStatus !== 'not_found').map(e => [e.id, e]));

    const axes = (plan.axes || []).map(a => {
      const picked = atts[a.id] || { benefitIds: [], evidenceIds: [] };
      const quotes = [];
      (picked.evidenceIds || []).forEach(id => {
        const e = evidenceById.get(id);
        if (!e) return;
        quotes.push({
          kind: 'evidence', id: e.id,
          text: e.text || '',
          context: e.context || '',
          source: {
            bookName: e.bookName || (e.location || ''),
            author: e.author || '',
            pageNum: e.pageNum || null,
            location: e.location || ''
          },
          status: e.verificationStatus || 'manual',
          statusNote: e.statusNote || '',
          authorComment: e.rulingText && e.verificationStatus === 'ruling_cited' ? e.rulingText + (e.rulingSource ? ' (المصدر: ' + e.rulingSource + ')' : '') : ''
        });
      });
      (picked.benefitIds || []).forEach(id => {
        const b = benefitById.get(id);
        if (!b) return;
        quotes.push({
          kind: 'benefit', id: b.id,
          title: b.title || '',
          text: b.quoteText || '',
          context: '',
          source: {
            bookName: b.bookName || '',
            author: b.author || '',
            pageNum: b.pageNum || null,
            location: b.chapter ? 'الفصل: ' + b.chapter : ''
          },
          status: 'found_in_book',
          statusNote: '',
          authorComment: b.authorComment || ''
        });
      });
      return {
        id: a.id,
        title: a.title,
        sub: (a.sub || []).slice(),
        questions: (a.questions || []).slice(),
        quotes,
        analysis: texts.analyses[a.id] || ''
      };
    });

    /* قائمة المصادر من النقول المستخدمة فعلاً فقط */
    const sourcesMap = new Map();
    axes.forEach(ax => ax.quotes.forEach(q => {
      const key = (q.source.bookName || '—') + '|' + (q.source.author || '');
      if (!sourcesMap.has(key)) sourcesMap.set(key, { bookName: q.source.bookName || '—', author: q.source.author || '', pages: [] });
      const s = sourcesMap.get(key);
      if (q.source.pageNum && !s.pages.includes(q.source.pageNum)) s.pages.push(q.source.pageNum);
    }));
    const sources = Array.from(sourcesMap.values()).map(s => ({ bookName: s.bookName, author: s.author, pages: s.pages.sort((x, y) => x - y) }));

    const summary = [];
    axes.forEach(ax => summary.push('المحور: ' + ax.title));
    axes.forEach(ax => ax.quotes.forEach(q => {
      if (q.kind === 'benefit') { const b = benefitById.get(q.id); if (b && b.title) summary.push('فائدة: ' + b.title); }
    }));

    return {
      builtAt: Date.now(),
      lessonId: lesson.id,
      title: plan.title || lesson.title,
      intro: { text: texts.intro || plan.intro || '', by: 'compiler' },
      axes,
      transitions: axes.slice(1).map((ax, i) => ({
        afterIndex: i,
        text: 'بعد إتمام «' + axes[i].title + '» ننتقل إلى «' + ax.title + '».',
        by: 'compiler'
      })),
      khatima: { text: texts.khatima || '', by: 'compiler' },
      summary,
      sources
    };
  }

  /* ============ الواجهة: قسم «كتابة الدرس» ============ */

  let cache = [];
  let currentLesson = null;
  let approvedBenefits = [];
  let approvedEvidences = [];

  async function refresh() {
    cache = (await Store.all(Store.STORES.LESSONS)).filter(l => l.plan && l.plan.approved);
    cache.sort((a, b) => b.createdAt - a.createdAt);
    return cache;
  }

  async function refreshPicker() {
    await refresh();
    approvedBenefits = (await Store.all(Store.STORES.BENEFITS)).filter(b => b.status === 'approved');
    approvedBenefits.sort((a, b) => b.createdAt - a.createdAt);
    approvedEvidences = (await Store.all(Store.STORES.EVIDENCES)).filter(e => e.verificationStatus && e.verificationStatus !== 'not_found');
    approvedEvidences.sort((a, b) => b.createdAt - a.createdAt);
    const sel = document.getElementById('writeLesson');
    if (!sel) return;
    sel.innerHTML = cache.length
      ? cache.map(l => `<option value="${l.id}">${escapeHtml(l.title)} (${(l.plan.axes || []).length} محاور)</option>`).join('')
      : '<option value="">لا توجد دروس بخطة معتمدة</option>';
    const m = (location.hash.match(/[?&]lesson=([\w-]+)/) || [])[1];
    if (m && cache.some(l => l.id === m)) sel.value = m;
    await renderComposeForm();
  }

  async function renderComposeForm() {
    const sel = document.getElementById('writeLesson');
    const body = document.getElementById('composeBody');
    const empty = document.getElementById('composeEmpty');
    if (!sel || !body || !empty) return;
    currentLesson = cache.find(l => l.id === sel.value) || null;
    if (!currentLesson) { body.hidden = true; empty.hidden = false; return; }
    empty.hidden = true;
    body.hidden = false;

    const plan = currentLesson.plan;
    const atts = (currentLesson.content && currentLesson.content.attachments) || {};
    const texts = (currentLesson.content && currentLesson.content.editorText) || { intro: '', khatima: '', analyses: {} };

    document.getElementById('writeIntro').value = texts.intro || '';
    document.getElementById('writeKhatima').value = texts.khatima || '';

    const axesBox = document.getElementById('composeAxes');
    axesBox.innerHTML = plan.axes.map(a => {
      const picked = atts[a.id] || { benefitIds: [], evidenceIds: [] };
      const evList = approvedEvidences.length
        ? approvedEvidences.map(e => `
            <label class="book-check"><input type="checkbox" class="cmp-ev" data-axis="${a.id}" value="${e.id}" ${picked.evidenceIds.includes(e.id) ? 'checked' : ''}>
            <span>${escapeHtml(e.text).slice(0, 90)}${(e.text || '').length > 90 ? '…' : ''} <span class="badge gray">${statusLabel(e.verificationStatus)}</span></span></label>`).join('')
        : '<p class="hint">لا شواهد محفوظة بعد — أضفها من <a href="#/evidence">مكتبة الشواهد</a>.</p>';
      const bList = approvedBenefits.length
        ? approvedBenefits.map(b => `
            <label class="book-check"><input type="checkbox" class="cmp-bn" data-axis="${a.id}" value="${b.id}" ${picked.benefitIds.includes(b.id) ? 'checked' : ''}>
            <span>${escapeHtml(b.title)} <span class="badge gray">${escapeHtml(b.bookName)} · ص${b.pageNum}</span></span></label>`).join('')
        : '<p class="hint">لا فوائد معتمدة بعد — اعتمدها من <a href="#/benefits">مختبر الفوائد</a>.</p>';
      return `
      <article class="card axis-card">
        <div class="card-title">🧭 ${escapeHtml(a.title)}</div>
        ${(a.sub || []).length ? `<ul class="hint">${a.sub.map(s => '<li>' + escapeHtml(s) + '</li>').join('')}</ul>` : ''}
        <fieldset class="field"><legend class="field-label">الشواهد المرفقة بهذا المحور</legend>${evList}</fieldset>
        <fieldset class="field"><legend class="field-label">الفوائد المعتمدة المرفقة</legend>${bList}</fieldset>
        <label class="field"><span class="field-label">شرح وتحليل المُعدِّ لهذا المحور (كلامك — لا يُنسب لأحد)</span>
          <textarea class="input cmp-analysis" data-axis="${a.id}" rows="3" placeholder="اكتب تحليلك وشرحك هنا — يُعرض مميّزاً ككلام المعدّ">${escapeHtml(texts.analyses[a.id] || '')}</textarea></label>
      </article>`;
    }).join('');

    const prevState = document.getElementById('composePrevState');
    if (currentLesson.content && currentLesson.content.doc) {
      prevState.hidden = false;
      prevState.innerHTML = `<p class="hint ok">📄 بُني هذا الدرس سابقاً (${new Date(currentLesson.content.doc.builtAt).toLocaleString('ar')}) — يمكنك إعادة البناء بعد أي تعديل.</p>`;
    } else {
      prevState.hidden = true;
    }
  }

  function statusLabel(s) {
    const M = {
      found_in_book: 'رُوِيَ في الكتاب دون حكم', manual: 'توثيق يدوي', ruling_cited: 'حكم منقول عن محقق', not_found: 'إقرار بعدم العثور'
    };
    return M[s] || s || '';
  }

  async function build() {
    const msg = document.getElementById('composeMsg');
    const box = document.getElementById('writePreview');
    msg.className = 'form-msg';
    if (!currentLesson) { msg.textContent = '⚠️ اختر درساً بخطة معتمدة أولاً.'; msg.classList.add('err'); return; }

    const attachments = {};
    const analyses = {};
    document.querySelectorAll('.cmp-analysis').forEach(t => { analyses[t.dataset.axis] = t.value.trim(); });
    const benefitIdsByAxis = {};
    const evidenceIdsByAxis = {};
    document.querySelectorAll('.cmp-bn:checked').forEach(c => {
      (benefitIdsByAxis[c.dataset.axis] = benefitIdsByAxis[c.dataset.axis] || []).push(c.value);
    });
    document.querySelectorAll('.cmp-ev:checked').forEach(c => {
      (evidenceIdsByAxis[c.dataset.axis] = evidenceIdsByAxis[c.dataset.axis] || []).push(c.value);
    });
    currentLesson.plan.axes.forEach(a => {
      attachments[a.id] = { benefitIds: benefitIdsByAxis[a.id] || [], evidenceIds: evidenceIdsByAxis[a.id] || [] };
    });

    let doc;
    try {
      doc = buildLessonDoc({
        lesson: currentLesson,
        plan: currentLesson.plan,
        materials: { benefits: approvedBenefits, evidences: approvedEvidences },
        attachments,
        editorText: {
          intro: document.getElementById('writeIntro').value.trim(),
          khatima: document.getElementById('writeKhatima').value.trim(),
          analyses
        }
      });
    } catch (err) {
      msg.textContent = '✖ ' + (err && err.message || err);
      msg.classList.add('err');
      return;
    }

    const totalQuotes = doc.axes.reduce((n, ax) => n + ax.quotes.length, 0);
    if (!totalQuotes) {
      msg.textContent = '✖ لا يوجد أي نقل أو شاهد مرفق — الدرس بلا أدلة لا يُبنى. أرفق فوائد معتمدة أو شواهداً لمحور واحد على الأقل.';
      msg.classList.add('err');
      return;
    }

    currentLesson.content = { doc, attachments, editorText: { intro: doc.intro.text, khatima: doc.khatima.text, analyses } };
    currentLesson.status = 'composed';
    currentLesson.history = (currentLesson.history || []).concat([{ at: Date.now(), note: 'بناء الدرس (' + doc.axes.length + ' محاور، ' + totalQuotes + ' نقلاً)' }]);
    currentLesson.updatedAt = Date.now();
    try {
      await Store.put(Store.STORES.LESSONS, currentLesson);
      msg.textContent = `✅ بُني الدرس وحُفظ في أرشيفك: ${doc.axes.length} محاور، ${totalQuotes} نقلاً موثقاً بمصادره.`;
      msg.classList.add('ok');
      renderPreview(doc);
      toast('تم بناء الدرس');
      document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
    } catch (err) {
      msg.textContent = 'تعذر الحفظ: ' + (err && err.message || err);
      msg.classList.add('err');
    }
  }

  function renderPreview(doc) {
    const box = document.getElementById('writePreview');
    box.hidden = false;
    const parts = [];
    parts.push(`<h3 class="lesson-doc-title">${escapeHtml(doc.title)}</h3>`);
    if (doc.intro.text) parts.push(section('المقدمة', escapeHtml(doc.intro.text), 'compiler'));
    doc.axes.forEach((ax, i) => {
      if (i > 0 && doc.transitions[i - 1]) parts.push(`<p class="lesson-transition">↹ ${escapeHtml(doc.transitions[i - 1].text)}</p>`);
      parts.push(`<h4 class="lesson-axis-title">المحور ${i + 1}: ${escapeHtml(ax.title)}</h4>`);
      (ax.sub || []).forEach(s => parts.push(`<p class="lesson-sub">• ${escapeHtml(s)}</p>`));
      ax.quotes.forEach(q => {
        const src = [q.source.bookName, q.source.author, q.source.pageNum ? 'ص' + q.source.pageNum : '', q.source.location].filter(Boolean).join(' — ');
        parts.push(`<blockquote class="quote-block"><span class="badge">نقل من المصدر</span>
          <div class="result-text">${escapeHtml(q.text)}</div>
          <div class="quote-src">📖 ${escapeHtml(src)}</div>
          <div class="quote-src">🔎 ${escapeHtml(statusLabel(q.status))}${q.authorComment ? ' — ' + escapeHtml(q.authorComment) : ''}</div></blockquote>`);
        if (q.kind === 'benefit' && q.statusNote) parts.push(`<p class="quote-src">${escapeHtml(q.statusNote)}</p>`);
      });
      if (ax.analysis) parts.push(section('شرح وتحليل المُعدِّ (كلام المعدّ، ليس نقلاً)', escapeHtml(ax.analysis), 'compiler'));
    });
    if (doc.khatima.text) parts.push(section('الخاتمة', escapeHtml(doc.khatima.text), 'compiler'));
    parts.push(section('ملخص أهم النقاط', '<ul>' + doc.summary.map(s => '<li>' + escapeHtml(s) + '</li>').join('') + '</ul>', 'compiler'));
    if (doc.sources.length) {
      parts.push(section('المصادر المستخدمة', '<ul>' + doc.sources.map(s =>
        '<li>' + escapeHtml(s.bookName) + (s.author ? ' — ' + escapeHtml(s.author) : '') + (s.pages.length ? ' (صفحات: ' + s.pages.join('، ') + ')' : '') + '</li>').join('') + '</ul>', 'system'));
    }
    box.innerHTML = parts.join('');
  }

  function section(title, html, by) {
    const label = by === 'compiler' ? '<span class="badge gray">كلام المعدّ</span>' : '';
    return `<div class="lesson-section"><h5 class="lesson-sec-title">${title} ${label}</h5><div class="lesson-sec-body">${html}</div></div>`;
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
    clearTimeout(toast._t4);
    toast._t4 = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function init() {
    document.getElementById('writeLesson')?.addEventListener('change', renderComposeForm);
    document.getElementById('composeBuildBtn')?.addEventListener('click', build);
    document.getElementById('composeReloadBtn')?.addEventListener('click', refreshPicker);
    return refreshPicker();
  }

  window.ILSCompose = {
    init, refreshPicker, buildLessonDoc, statusLabel
  };
})();
