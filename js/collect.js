/* مصنع الدروس والمحاضرات — جمع المادة العلمية (المرحلة C)
   بحث في كتب المستخدم المستخرجة، وعرض النص الأصلي مع مصدره وفتحه في القارئ. */
(function () {
  'use strict';

  let booksCache = [];
  let lastResults = [];
  let busy = false;

  function el(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  async function refreshPicker() {
    booksCache = await window.ILSLibrary.refresh();
    const box = el('collectBooks');
    if (!box) return;
    const extracted = booksCache.filter(b => b.meta && b.meta.extractionStatus === 'done');
    if (!booksCache.length) {
      box.innerHTML = '<p class="hint">لا توجد كتب بعد. <a href="#/library">أضف كتباً أولاً</a> ثم استخرج نصها من القارئ.</p>';
      return;
    }
    box.innerHTML = extracted.length ? extracted.map(b => `
      <label class="book-check">
        <input type="checkbox" class="collect-book" value="${b.id}" checked>
        <span>${escapeHtml(b.name)} ${b.author ? '— ' + escapeHtml(b.author) : ''} <span class="badge gray">${b.meta.textPages || 0} صفحة نص</span></span>
      </label>`).join('')
      : '<p class="hint">لا كتاب مستخرج النص بعد. افتح كل كتاب في <strong>القارئ</strong> من المكتبة واضغط «استخراج نص الكتاب» أولاً.</p>';
    const noText = booksCache.filter(b => b.meta && b.meta.extractionStatus === 'no_text');
    const notExtracted = booksCache.filter(b => !(b.meta && (b.meta.extractionStatus === 'done' || b.meta.extractionStatus === 'no_text')));
    if (noText.length) {
      box.insertAdjacentHTML('beforeend', `<p class="hint">⛔ ${noText.map(b => escapeHtml(b.name)).join('، ')}: هذا الكتاب مصوَّر بلا نص — لن يظهر في البحث. استخدم نسخة نصية أو OCR</p>`);
    }
    if (notExtracted.length) {
      box.insertAdjacentHTML('beforeend', `<p class="hint">⚠️ ${notExtracted.length} كتاب لم يُستخرج نصه بعد ولن يدخل البحث: ${notExtracted.map(b => escapeHtml(b.name)).join('، ')}</p>`);
    }
  }

  function updateModeFields() {
    const mode = el('collectMode').value;
    el('collectWindowRow').style.display = mode === 'proximity' ? 'flex' : 'none';
    el('collectStrictRow').style.display = mode === 'topic' ? 'flex' : 'none';
    el('collectQuery').placeholder = {
      word: 'اكتب الكلمة... مثال: الإخلاص',
      phrase: 'اكتب العبارة الحرفية بين قوسين أو كما هي... مثال: «رفع درجات أهله»',
      derivatives: 'اكتب الكلمة لتظهر مشتقاتها... مثال: علم (يجلب: العلم، العالِم، تعلّم)',
      proximity: 'اكتب مصطلحين أو أكثر مفصولة بمسافة... مثال: الإخلاص النية',
      topic: 'اكتب كلمات الموضوع مفصولة بمسافة... مثال: فضل العلم طلب'
    }[mode] || 'اكتب ما تبحث عنه...';
  }

  async function runSearch(e) {
    if (e) e.preventDefault();
    if (busy) return;
    const query = el('collectQuery').value;
    const status = el('collectStatus');
    const box = el('collectResults');
    status.className = 'hint';
    status.textContent = '';

    if (!query.trim()) { status.textContent = 'اكتب ما تبحث عنه أولاً.'; status.className = 'err'; return; }

    const selectedIds = Array.from(document.querySelectorAll('.collect-book:checked')).map(i => i.value);
    const selectedBooks = booksCache.filter(b => selectedIds.includes(b.id));
    if (!selectedBooks.length) { status.textContent = 'اختر كتاباً واحداً على الأقل (يجب أن يكون نصه مستخرجاً).'; status.className = 'err'; return; }

    let from = parseInt(el('collectFrom').value, 10) || null;
    let to = parseInt(el('collectTo').value, 10) || null;
    if (from && to && from > to) { const t = from; from = to; to = t; }

    busy = true;
    el('collectSearchBtn').disabled = true;
    status.textContent = 'جارٍ البحث في نصوص كتبك محلياً...';
    const t0 = performance.now();
    try {
      const { results, searched, truncated } = await window.ILSSearch.searchAll({
        query,
        mode: el('collectMode').value,
        windowSize: parseInt(el('collectWindow').value, 10) || 12,
        requireAll: el('collectStrict').checked,
        books: selectedBooks,
        from, to
      });
      const ms = Math.round(performance.now() - t0);
      renderResults(results, query, el('collectMode').value, selectedBooks);
      status.innerHTML = `بحث في <strong>${searched.length}</strong> كتاب (${searched.map(b => escapeHtml(b.name)).join('، ')}) خلال ${ms} م.ث — <strong>${results.length}</strong> نتيجة` +
        (truncated ? ' (العرض مقتطع عند 300 نتيجة — ضيّق البحث)' : '') +
        ' · النصوص معروضة كما هي من كتبك دون أي تعديل.';
    } catch (err) {
      status.textContent = 'فشل البحث: ' + (err && err.message || err);
      status.className = 'err';
    } finally {
      busy = false;
      el('collectSearchBtn').disabled = false;
    }
  }

  function renderResults(results, query, mode, searchedBooks) {
    const box = el('collectResults');
    lastResults = results || [];
    if (!results.length) {
      const pool = Array.isArray(searchedBooks) ? searchedBooks : booksCache;
      const partial = pool.filter(b => b.meta && b.meta.partialText).map(b => b.name);
      box.innerHTML = '<p class="empty-msg">لا نتائج في الكتب المحددة. جرّب: كلمة أقصر، أو وضع «مشتقات»، أو توسيع نطاق الكتب والصفحات.</p>' +
        (partial.length ? `<p class="hint">⚠️ بعض الكتب المبحوثة (${escapeHtml(partial.join('، '))}) أقل من نصف صفحاتها يحتوي نصاً قابلاً للبحث — استخرج بقية الصفحات من القارئ أو استخدم OCR للصفحات المصوَّرة.</p>` : '');
      return;
    }
    const q = escapeHtml(query.trim());
    box.innerHTML = `<p class="hint">💡 وُجد ${results.length} موضعاً — النص الأصلي كما في كتابك، والمصدر من بيانات الملف نفسه دون أي إضافة.</p>` +
      `<div class="form-actions" id="collectBulkBar" style="margin-bottom:12px">
        <button type="button" id="collectAddSelected" class="btn btn-secondary">💎 أضف المحدد إلى مختبر الفوائد</button>
        <button type="button" id="collectAiTitleBtn" class="btn btn-secondary">🤖 اقترح عنوانًا ونوعًا (ذكاء اصطناعي)</button>
      </div>` +
      results.map((r, i) => `
      <article class="card result-card">
        <div class="card-top">
          <label class="book-check" style="margin:0"><input type="checkbox" class="result-check" data-i="${i}" aria-label="تحديد هذه النتيجة"></label>
          <div style="flex:1;min-width:0">
            <div class="card-title">${escapeHtml(r.bookName)}</div>
            <div class="card-sub">${r.author ? 'المؤلف: ' + escapeHtml(r.author) + ' · ' : ''}${r.logicalPages ? 'مقطع' : 'صفحة'} ${r.pageNum}${r.chapter ? ' · الفصل ' + r.chapter : ''}${r.ocr ? ' · نص OCR' : ''}</div>
          </div>
          ${mode === 'topic' && r.topicHits ? `<span class="badge">${r.topicHits}/${r.topicTotal} كلمة</span>` : ''}
        </div>
        <blockquote class="result-text">…${escapeHtml(r.before)}<mark>${escapeHtml(r.match)}</mark>${escapeHtml(r.after)}…</blockquote>
        <div class="card-actions">
          <a class="btn btn-primary btn-sm" href="#/read?book=${encodeURIComponent(r.bookId)}&page=${r.pageNum}">📖 فتح في القارئ عند هذا الموضع</a>
          <button class="btn btn-secondary btn-sm act-copy" data-i="${i}">📋 نسخ النص مع المصدر</button>
          <button class="btn btn-secondary btn-sm act-to-lab" data-i="${i}">💎 إلى مختبر الفوائد</button>
          <button class="btn btn-secondary btn-sm act-to-ev" data-i="${i}">🏛️ إلى الشواهد</button>
        </div>
      </article>`).join('');

    box.querySelectorAll('.act-copy').forEach(btn =>
      btn.addEventListener('click', () => {
        const r = results[parseInt(btn.dataset.i, 10)];
        const text = `${(r.before + r.match + r.after).trim()}\n\nالمصدر: ${r.bookName}${r.author ? ' — ' + r.author : ''}، ${r.logicalPages ? 'مقطع' : 'ص'} ${r.pageNum}.`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => toast('نُسخ النص مع المصدر')).catch(() => fallbackCopy(text));
        } else fallbackCopy(text);
      }));

    box.querySelectorAll('.act-to-lab').forEach(btn =>
      btn.addEventListener('click', () => {
        const r = results[parseInt(btn.dataset.i, 10)];
        if (window.ILSBenefits && window.ILSBenefits.pushCandidate) window.ILSBenefits.pushCandidate(r);
        else toast('مختبر الفوائد غير محمل بعد — حدّث الصفحة.');
      }));

    box.querySelectorAll('.act-to-ev').forEach(btn =>
      btn.addEventListener('click', () => {
        const r = results[parseInt(btn.dataset.i, 10)];
        if (window.ILSEvidence && window.ILSEvidence.pushFromResult) window.ILSEvidence.pushFromResult(r);
        else toast('مكتبة الشواهد غير محملة بعد — حدّث الصفحة.');
      }));
  }

  /* النتائج المحددة بخانات التحديد — يستخدمها الزران الجديدان وقسم بناء المحاور */
  function getSelectedResults() {
    if (!lastResults.length) return [];
    return Array.from(document.querySelectorAll('#collectResults .result-check:checked'))
      .map(c => lastResults[parseInt(c.dataset.i, 10)])
      .filter(Boolean);
  }

  /* اقتراح عنوان الفائدة ونوعها بالذكاء الاصطناعي — يملأ الحقلين والاعتماد يدوي */
  async function suggestTitleType(selected) {
    if (!window.ILSAi) { toast('وحدة الذكاء الاصطناعي غير محمّلة — حدّث الصفحة.'); return; }
    const text = selected.map(r => (r.before + r.match + r.after).trim()).join('\n\n---\n\n').slice(0, 6000);
    const system = 'أنت تقترح عنوانًا قصيرًا لفائدة علمية ونوعها. الأنواع المسموحة فقط: rare, deep, edu, faith, behavioral, scholarly, latif. أعد JSON فقط بالشكل {"title":"...","type":"one_of_the_seven"}. لا تكتب نصًا من عندك ولا مصدرًا ولا نقلًا.';
    const user = 'نص النتائج المحددة من كتب المستخدم:\n' + text;
    const ok = await window.ILSAi.confirmSend({
      title: 'إرسال النص المحدد إلى Mistral لاقتراح عنوان ونوع الفائدة',
      summary: [
        'عدد النتائج المحددة: ' + selected.length,
        'عدد الأحرف الإرسالية: ' + user.length,
        'الوجهة: خدمة Mistral (api.mistral.ai)'
      ],
      preview: user
    });
    if (!ok) { toast('أُلغي الإرسال — لم يُرسل شيء إلى Mistral.'); return; }
    toast('جارٍ الاقتراح...');
    try {
      const content = await window.ILSAi.callMistral({ system, user, json: true });
      const parsed = window.ILSAi.extractJson(content);
      const TYPES = (window.ILSBenefits && window.ILSBenefits.BENEFIT_TYPES) || {};
      const type = Object.keys(TYPES).includes(parsed.type) ? parsed.type : 'scholarly';
      if (window.ILSBenefits && window.ILSBenefits.pushCandidates) window.ILSBenefits.pushCandidates(selected);
      const titleEl = document.getElementById('labTitle');
      const typeEl = document.getElementById('labType');
      if (titleEl) titleEl.value = String(parsed.title || '').trim().slice(0, 120);
      if (typeEl && Object.keys(TYPES).includes(type)) typeEl.value = type;
      const status = document.getElementById('labStatus');
      if (status) {
        status.textContent = '🤖 اقتراح آلي — راجعه: العنوان والنوع من النموذج، والنص المنقول من كتابك كما هو، والاعتماد بيدك.';
        status.className = 'hint';
      }
    } catch (err) {
      toast('✖ ' + (window.ILSAi ? window.ILSAi.describeError(err) : (err && err.message || err)));
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('نُسخ النص مع المصدر'); } catch (e) { toast('تعذر النسخ — انسخه يدوياً'); }
    ta.remove();
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 3000);
  }

  function init() {
    if (!el('collectForm')) return;
    el('collectForm').addEventListener('submit', runSearch);
    el('collectMode').addEventListener('change', updateModeFields);
    const box = el('collectResults');
    if (box) box.addEventListener('click', ev => {
      const addBtn = ev.target.closest('#collectAddSelected');
      const aiBtn = ev.target.closest('#collectAiTitleBtn');
      if (!addBtn && !aiBtn) return;
      const sel = getSelectedResults();
      if (!sel.length) { toast('حدد نتيجة واحدة على الأقل (خانة التحديد في أعلى النتيجة) أولًا.'); return; }
      if (addBtn) {
        if (window.ILSBenefits && window.ILSBenefits.pushCandidates) window.ILSBenefits.pushCandidates(sel);
        else toast('مختبر الفوائد غير محمّل بعد — حدّث الصفحة.');
      } else {
        suggestTitleType(sel);
      }
    });
    updateModeFields();
    return refreshPicker();
  }

  window.ILSCollect = { init, refreshPicker, getSelectedResults };
})();
