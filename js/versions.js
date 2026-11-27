/* مصنع الدروس والمحاضرات — المرحلة F: تكييف الدرس حسب الجمهور
   خمس نسخ مشتقة بنيوياً من وثيقة الدرس المبنية (كلام المستخدم ونقولاته المعتمدة فقط):
   teacher / students / lecture / brief / review
   كل نسخة تُبنى ككتل [{t, text|items}] قابلة للعرض الآن وللتصدير في المرحلة G. */
(function () {
  'use strict';

  const VERSION_KEYS = {
    teacher: 'نسخة المدرس (تفصيل كامل مع المصادر والهوامش)',
    students: 'نسخة الطلاب (لغة مبسطة ونقاط واضحة)',
    lecture: 'نسخة المحاضرة العامة (صياغة سلسة وانتقالات)',
    brief: 'نسخة مختصرة (ملخص مركز)',
    review: 'نسخة المراجعة (عناوين وأسئلة ونقاط)'
  };

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* بناء كتلي — دالة نقية */
  function buildVersionBlocks(lesson, kind) {
    if (!VERSION_KEYS[kind]) throw new Error('نسخة غير معروفة: ' + kind);
    const doc = lesson && lesson.content && lesson.content.doc;
    if (!doc) throw new Error('لم يُبنَ الدرس بعد — ابنه من قسم «كتابة الدرس» أولاً.');
    const blocks = [];
    const H1 = t => blocks.push({ t: 'h1', text: t });
    const H2 = t => blocks.push({ t: 'h2', text: t });
    const P = t => blocks.push({ t: 'p', text: t });
    const TR = t => blocks.push({ t: 'transition', text: t });
    const BUL = items => blocks.push({ t: 'bullets', items });
    const QUOTE = (text, src, note) => blocks.push({ t: 'quote', text, src: src || '', note: note || '' });

    const benefitQuotes = [];
    doc.axes.forEach(ax => ax.quotes.forEach(q => { if (q.kind === 'benefit') benefitQuotes.push(q); }));

    H1(doc.title + ' — ' + VERSION_KEYS[kind].split(' (')[0]);

    if (kind === 'teacher') {
      if (doc.intro.text) P(doc.intro.text);
      doc.axes.forEach((ax, i) => {
        if (i > 0 && doc.transitions[i - 1]) TR(doc.transitions[i - 1].text);
        H2('المحور ' + (i + 1) + ': ' + ax.title);
        if (ax.sub && ax.sub.length) BUL(ax.sub);
        ax.quotes.forEach(q => {
          const src = [q.source.bookName, q.source.author, q.source.pageNum ? 'ص' + q.source.pageNum : '', q.source.location].filter(Boolean).join(' — ');
          QUOTE(q.text, src);
          if (q.authorComment) P('هامش: ' + q.authorComment);
        });
        if (ax.analysis) P('شرح وتحليل المُعدِّ: ' + ax.analysis);
      });
      if (doc.khatima.text) P('الخاتمة: ' + doc.khatima.text);
      if (doc.sources.length) {
        H2('المصادر');
        BUL(doc.sources.map(s => s.bookName + (s.author ? ' — ' + s.author : '') + (s.pages.length ? ' (صفحات: ' + s.pages.join('، ') + ')' : '')));
      }
    }

    if (kind === 'students') {
      P('دليل مبسط مرتب بدرسك: اقرأ النقاط ثم المقتطف، وحاول الإجابة عن الأسئلة في نهاية كل محور.');
      if (doc.intro.text) P('مقدمة مبسطة: ' + clip(doc.intro.text, 200));
      doc.axes.forEach((ax, i) => {
        H2((i + 1) + '. ' + ax.title);
        BUL((ax.sub && ax.sub.length ? ax.sub : [ax.title]).map(s => s));
        ax.quotes.filter(q => q.kind === 'benefit').forEach(q => P('💡 ' + (q.title || clip(q.text, 120))));
        if (ax.questions && ax.questions.length) P('❓ فكّر: ' + ax.questions[0]);
      });
      if (doc.khatima.text) P('خلاصة: ' + doc.khatima.text);
    }

    if (kind === 'lecture') {
      if (doc.intro.text) P(doc.intro.text);
      doc.axes.forEach((ax, i) => {
        if (i > 0 && doc.transitions[i - 1]) TR(doc.transitions[i - 1].text);
        H2(ax.title);
        ax.quotes.forEach(q => {
          const src = q.source.bookName + (q.source.pageNum ? '، ص' + q.source.pageNum : '');
          QUOTE(q.text, 'المصدر: ' + src);
        });
        if (ax.analysis) P(ax.analysis);
      });
      if (doc.khatima.text) P(doc.khatima.text);
    }

    if (kind === 'brief') {
      P('ملخص مركز لأهم ما في الدرس.');
      H2('أهم المحاور');
      BUL(doc.axes.map((ax, i) => (i + 1) + '. ' + ax.title));
      if (benefitQuotes.length) {
        H2('أهم الفوائد');
        BUL(benefitQuotes.map(q => (q.title || clip(q.text, 80)) + (q.source.bookName ? ' (' + q.source.bookName + '، ص' + (q.source.pageNum || '—') + ')' : '')));
      }
      H2('التطبيقات');
      BUL((lesson.plan && lesson.plan.applications) ? lesson.plan.applications : ['راجع تطبيقات الخطة المعتمدة.']);
    }

    if (kind === 'review') {
      P('بطاقة مراجعة سريعة: عناوين، أسئلة، ونقاط أساسية من درسك.');
      doc.axes.forEach((ax, i) => {
        H2('س' + (i + 1) + ': ماذا يعالج محور «' + ax.title + '»؟');
        BUL((ax.sub && ax.sub.length) ? ax.sub : ['راجع نقل المحور في النسخة الكاملة.']);
        if (ax.quotes.length) P('🔑 نقطة أساسية: ' + clip(ax.quotes[0].text, 120));
      });
      H2('النقاط الجامعة');
      BUL(doc.summary || []);
    }

    return { builtAt: Date.now(), kind, blocks };
  }

  function renderBlocks(blocks) {
    return (blocks || []).map(b => {
      if (b.t === 'h1') return `<h3 class="lesson-doc-title">${escapeHtml(b.text)}</h3>`;
      if (b.t === 'h2') return `<h4 class="lesson-axis-title">${escapeHtml(b.text)}</h4>`;
      if (b.t === 'transition') return `<p class="lesson-transition">↹ ${escapeHtml(b.text)}</p>`;
      if (b.t === 'bullets') return '<ul class="hint">' + (b.items || []).map(i => '<li>' + escapeHtml(i) + '</li>').join('') + '</ul>';
      if (b.t === 'quote') return `<blockquote class="quote-block"><span class="badge">نقل من المصدر</span>
        <div class="result-text">${escapeHtml(b.text)}</div>${b.src ? `<div class="quote-src">📖 ${escapeHtml(b.src)}</div>` : ''}${b.note ? `<div class="quote-src">${escapeHtml(b.note)}</div>` : ''}</blockquote>`;
      return `<p class="lesson-sec-body">${escapeHtml(b.text)}</p>`;
    }).join('');
  }

  /* ================= الواجهة: جزء نسخ الجمهور في قسم الأسئلة والأنشطة ================= */

  let pendingVersion = null;
  let currentLessonRef = null;

  function renderVersionPanel(lesson) {
    const panel = document.getElementById('versionBody');
    currentLessonRef = lesson || null;
    if (!panel) return;
    if (!lesson || !lesson.content || !lesson.content.doc) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const sel = document.getElementById('qaVersion');
    sel.value = sel.value || 'teacher';
    document.getElementById('versionPreview').innerHTML = '';
    document.getElementById('versionSaveBtn').hidden = true;
    pendingVersion = null;
    const saved = document.getElementById('versionSavedState');
    const keys = Object.keys(VERSION_KEYS);
    saved.innerHTML = keys.map(k => lesson.versions && lesson.versions[k]
      ? `<span class="badge ok">✔ ${escapeHtml(VERSION_KEYS[k].split(' (')[0])}</span>`
      : '').join(' ') || '<p class="hint">لم تُحفظ أي نسخة بعد لهذا الدرس.</p>';
  }

  function buildVersion() {
    const sel = document.getElementById('qaVersion');
    const msg = document.getElementById('versionMsg');
    msg.className = 'form-msg';
    try {
      const v = buildVersionBlocks(currentLesson(), sel.value);
      pendingVersion = { key: sel.value, v };
      document.getElementById('versionPreview').innerHTML = renderBlocks(v.blocks);
      document.getElementById('versionSaveBtn').hidden = false;
      msg.textContent = '📦 وُلِّدت النسخة من محتوى درسك — راجعها ثم احفظها.';
      msg.classList.add('ok');
    } catch (e) {
      msg.textContent = '✖ ' + (e && e.message || e);
      msg.classList.add('err');
    }
  }

  function currentLesson() {
    return currentLessonRef;
  }

  async function saveVersion() {
    const msg = document.getElementById('versionMsg');
    if (!pendingVersion) return;
    const lesson = currentLesson();
    if (!lesson) return;
    lesson.versions = lesson.versions || {};
    lesson.versions[pendingVersion.key] = pendingVersion.v;
    lesson.history = (lesson.history || []).concat([{ at: Date.now(), note: 'توليد نسخة: ' + VERSION_KEYS[pendingVersion.key] }]);
    lesson.updatedAt = Date.now();
    try {
      await window.ILS.Store.put(window.ILS.Store.STORES.LESSONS, lesson);
      msg.textContent = '✅ حُفظت النسخة في سجل الدرس — يمكنك توليد نسخة أخرى أو الرجوع إليها لاحقاً.';
      msg.className = 'form-msg ok';
      document.getElementById('versionSaveBtn').hidden = true;
      pendingVersion = null;
      renderVersionPanel(lesson);
      document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
    } catch (e) {
      msg.textContent = 'تعذر الحفظ: ' + (e && e.message || e);
      msg.className = 'form-msg err';
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function init() {
    document.getElementById('qaVersion')?.addEventListener('change', () => {
      document.getElementById('versionPreview').innerHTML = '';
      document.getElementById('versionSaveBtn').hidden = true;
      pendingVersion = null;
    });
    document.getElementById('versionBuildBtn')?.addEventListener('click', buildVersion);
    document.getElementById('versionSaveBtn')?.addEventListener('click', saveVersion);
    return Promise.resolve();
  }

  window.ILSVersions = { init, buildVersionBlocks, renderBlocks, renderVersionPanel, VERSION_KEYS };
})();
