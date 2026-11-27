/* مصنع الدروس والمحاضرات — مختبر الفوائد والنقول (المرحلة D)
   يستخرج مواضع مرشّحة من نصوص كتب المستخدم نفسها، ويعرض فائدة واحدة في كل مرة،
   ويفصل صراحةً بين النص المنقول (كما في الكتاب) وكلام المعدّ (تحليل المستخدم). */
(function () {
  'use strict';

  const BENEFIT_TYPES = {
    rare: 'فائدة نادرة',
    deep: 'فائدة عميقة',
    edu: 'فائدة تربوية',
    faith: 'فائدة إيمانية',
    behavioral: 'فائدة سلوكية',
    scholarly: 'فائدة علمية',
    latif: 'لطيفة واستنباط'
  };

  /* كلمات دالّة على مواضع الفوائد والنقول في التراث */
  const BENEFIT_MARKERS = [
    'فائدة', 'فائده', 'فوائد', 'الفرق بين', 'لاحظ', 'انتبه', 'نبه',
    'تنبغي', 'ينبغي', 'يستنبط', 'وفي هذا', 'وعندنا', 'قال العلماء',
    'قال بعضهم', 'ومما ذكره'
  ];

  function el(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------- دوال نقية: مسح المواضع المرشّحة ---------- */

  /* docs: [{ book, doc }] — يعيد موضعاً واحداً كحد أقصى لكل صفحة */
  function findBenefitCandidates(docs, opts) {
    opts = opts || {};
    const from = opts.from || 1;
    const to = opts.to || Infinity;
    const limit = opts.limit || 60;
    const markers = (opts.markers || BENEFIT_MARKERS).map(m => window.ILSSearch.normalize(m));
    const out = [];
    for (const { book, doc } of docs) {
      if (!doc || !doc.pages) continue;
      for (const page of doc.pages) {
        if (page.num < from || page.num > to) continue;
        if (!page.text || !page.text.trim()) continue;
        const ctx = window.ILSSearch.normalizeWithMap(page.text);
        const map = Object.assign(ctx, { orig: page.text });
        let hit = null;
        for (const mk of markers) {
          const idx = map.norm.indexOf(mk);
          if (idx >= 0 && (!hit || idx < hit.idx)) hit = { idx, len: mk.length, marker: mk };
        }
        if (!hit) continue;
        const snip = window.ILSSearch.buildSnippet(map, hit.idx, hit.idx + hit.len - 1, 220);
        out.push({
          bookId: book.id, bookName: book.name, author: book.author || '',
          pageNum: page.num, chapter: page.chapter || null, ocr: !!page.ocr,
          marker: hit.marker,
          quoteText: (snip.before + snip.match + snip.after).replace(/^\s*…\s*/, '').replace(/\s*…\s*$/, '').trim(),
          snippet: snip,
          fullText: page.text
        });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  /* ---------- الواجهة ---------- */

  let booksCache = [];
  let queue = [];
  let qIdx = 0;
  let busy = false;
  const rejectedKeys = new Set();

  function key(c) { return c.bookId + ':' + c.pageNum; }

  async function refreshPicker() {
    booksCache = await window.ILSLibrary.refresh();
    const sel = el('labScanBook');
    if (!sel) return;
    const extracted = booksCache.filter(b => b.meta && b.meta.extractionStatus === 'done');
    sel.innerHTML = '<option value="all">كل الكتب المستخرجة</option>' +
      extracted.map(b => `<option value="${b.id}">${escapeHtml(b.name)}${b.author ? ' — ' + escapeHtml(b.author) : ''}</option>`).join('');
    renderSaved();
    updateCounts();
  }

  function updateCounts() {
    const c = el('labSavedCount');
    if (!c) return;
    window.ILS.Store.all(window.ILS.Store.STORES.BENEFITS).then(list => {
      c.textContent = `${list.length} فائدة معتمدة`;
    });
  }

  async function scan(e) {
    if (e) e.preventDefault();
    if (busy) return;
    const status = el('labStatus');
    status.className = 'hint';
    status.textContent = '';

    const bookSel = el('labScanBook').value;
    let from = parseInt(el('labFrom').value, 10) || null;
    let to = parseInt(el('labTo').value, 10) || null;
    if (from && to && from > to) { const t = from; from = to; to = t; }

    const chosen = bookSel === 'all'
      ? booksCache.filter(b => b.meta && b.meta.extractionStatus === 'done')
      : booksCache.filter(b => b.id === bookSel && b.meta && b.meta.extractionStatus === 'done');
    if (!chosen.length) {
      status.textContent = 'اختر كتاباً مستخرَج النص — إن لم تُستخرج نصوص كتبك بعد فافتح كل كتاب في القارئ واضغط «استخراج نص الكتاب».';
      status.className = 'err';
      return;
    }

    busy = true;
    el('labScanBtn').disabled = true;
    status.textContent = 'جارٍ مسح نصوص كتبك محلياً بحثاً عن مواضع الفوائد...';
    try {
      const docs = [];
      for (const b of chosen) {
        const doc = await window.ILSExtract.getTextDoc(b.id);
        if (doc && doc.pages && doc.pages.length) docs.push({ book: b, doc });
      }
      queue = findBenefitCandidates(docs, { from, to }).filter(c => !rejectedKeys.has(key(c)));
      qIdx = 0;
      if (!queue.length) {
        status.textContent = 'لم يُعثر على مواضع مرشّحة في هذا النطاق. جرّب نطاق صفحات أوسع، أو ابحث عن كلمة في «جمع المادة العلمية» وأضف النتيجة إلى المختبر من زرها.';
        hideCard();
        return;
      }
      status.textContent = `وُجد ${queue.length} موضعاً مرشّحاً — تُعرض واحدة تلو الأخرى، وأنت صاحب القرار.`;
      showCard();
    } catch (err) {
      status.textContent = 'فشل المسح: ' + (err && err.message || err);
      status.className = 'err';
    } finally {
      busy = false;
      el('labScanBtn').disabled = false;
    }
  }

  function showCard() {
    const c = queue[qIdx] || pendingExternal;
    if (!c) { hideCard(); el('labStatus').textContent = 'انتهت المواضع المرشّحة. يمكنك مسح نطاق آخر أو مراجعة الفوائد المعتمدة أدناه.'; return; }
    const card = el('labCard');
    card.hidden = false;
    el('labCardPos').textContent = `مرشّح ${qIdx + 1} من ${queue.length}`;
    el('labQuote').innerHTML = `…${escapeHtml(c.snippet.before)}<mark>${escapeHtml(c.snippet.match)}</mark>${escapeHtml(c.snippet.after)}…`;
    el('labSource').innerHTML =
      `${escapeHtml(c.bookName)}${c.author ? ' — ' + escapeHtml(c.author) : ''} · ` +
      `الصفحة/المقطع ${c.pageNum}${c.chapter ? ' · الفصل ' + c.chapter : ''}${c.ocr ? ' · نص OCR' : ''} ` +
      `<a href="#/read?book=${encodeURIComponent(c.bookId)}&page=${c.pageNum}">📖 افتح في القارئ</a>`;
    el('labFullText').textContent = c.fullText || '';
    el('labType').value = 'scholarly';
    el('labTitle').value = '';
    el('labAuthorComment').value = '';
    el('labAnalysis').value = '';
    el('labImportance').value = '';
    el('labApplications').value = '';
    el('labNotes').value = '';
    el('labMsg').textContent = '';
    el('labMsg').className = 'form-msg';
    el('labMoreResults').innerHTML = '';
    el('labMoreQuery').value = '';
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function hideCard() { el('labCard').hidden = true; }

  function collectFields() {
    const c = queue[qIdx] || pendingExternal;
    return {
      benefitType: el('labType').value,
      title: el('labTitle').value.trim(),
      authorComment: el('labAuthorComment').value.trim(),
      analysis: el('labAnalysis').value.trim(),
      importance: el('labImportance').value.trim(),
      applications: el('labApplications').value.trim(),
      notes: el('labNotes').value.trim()
    };
  }

  /* مرشّح خارجي قادم من نتائج البحث (collect.js) — وقائمة انتظار للإضافة الجماعية */
  let pendingExternal = null;
  let pendingBatch = [];

  function toCandidate(result) {
    return {
      bookId: result.bookId, bookName: result.bookName, author: result.author || '',
      pageNum: result.pageNum, chapter: result.chapter || null, ocr: !!result.ocr,
      quoteText: (result.before + result.match + result.after).replace(/^\s*…\s*/, '').replace(/\s*…\s*$/, '').trim(),
      snippet: { before: result.before, match: result.match, after: result.after },
      fullText: ''
    };
  }

  /* إضافة جماعية: النتائج المحددة تُعرض كمرشحين واحدًا تلو الآخر — والاعتماد بيد المستخدم */
  function pushCandidates(results) {
    const list = (results || []).filter(Boolean);
    if (!list.length) return;
    pendingBatch = list.slice(1).map(toCandidate);
    pushCandidate(list[0]);
    if (pendingBatch.length) {
      const status = el('labStatus');
      if (status) status.textContent = `أُضيفت ${list.length} نتائج محددة كمرشحين — تُعرض واحدة تلو الأخرى، وأنت صاحب القرار في كل واحدة.`;
    }
  }

  async function approve() {
    const c = queue[qIdx] || pendingExternal;
    if (!c) return;
    const msg = el('labMsg');
    const fields = collectFields();
    const rec = Object.assign({
      id: window.ILS.uuid(),
      createdAt: Date.now(),
      quoteText: c.quoteText,
      bookId: c.bookId, bookName: c.bookName, author: c.author,
      pageNum: c.pageNum, chapter: c.chapter || null, ocr: !!c.ocr,
      status: 'approved'
    }, fields);

    const v = window.ILSVerify.validateBenefit(rec);
    if (!v.ok) {
      msg.className = 'form-msg err';
      msg.textContent = '⛔ ' + v.errors.join(' ');
      return;
    }
    const q = await window.ILSVerify.checkQuote({ quoteText: rec.quoteText, bookId: rec.bookId, pageNum: rec.pageNum });
    if (!q.ok) {
      msg.className = 'form-msg err';
      msg.textContent = '⛔ ' + q.message;
      return;
    }
    rec.verification = { quoteFound: true, pageNum: rec.pageNum, totalPages: q.totalPages, checkedAt: Date.now() };
    await window.ILS.Store.put(window.ILS.Store.STORES.BENEFITS, rec);
    if (pendingExternal) {
      pendingExternal = null;
      if (pendingBatch.length) { pendingExternal = pendingBatch.shift(); showCard(); }
      else hideCard();
    }
    else { rejectedKeys.add(key(c)); qIdx++; showCard(); }
    msg.className = 'form-msg ok';
    msg.textContent = '✅ اعتُمدت الفائدة وحُفظت مع توثيق موضعها.';
    renderSaved();
    updateCounts();
  }

  function reject() {
    if (pendingExternal) {
      pendingExternal = null;
      if (pendingBatch.length) { pendingExternal = pendingBatch.shift(); showCard(); }
      else hideCard();
      return;
    }
    const c = queue[qIdx];
    if (c) rejectedKeys.add(key(c));
    qIdx++;
    showCard();
  }

  function edit() {
    el('labTitle').focus();
    const msg = el('labMsg');
    msg.className = 'hint';
    msg.textContent = 'عدِّل الحقول ثم اضغط «اعتماد» — النص المنقول وحده لا يُعدَّل؛ لتغييره استخدم «طلب مزيد من البحث» أو افتح القارئ.';
  }

  /* طلب مزيد من البحث: يبحث في الكتب المحددة عن نصوص داعمة للفائدة الحالية */
  async function moreSearch() {
    const c = queue[qIdx] || pendingExternal;
    if (!c) return;
    const msg = el('labMsg');
    const query = el('labMoreQuery').value.trim() || (el('labTitle').value.trim() || '');
    if (!query) {
      msg.className = 'form-msg err';
      msg.textContent = 'اكتب كلمة أو عبارة تبحث عنها أولاً (حقل «ابحث عن نصوص داعمة»).';
      return;
    }
    msg.className = 'hint';
    msg.textContent = 'جارٍ البحث في نصوص كتبك...';
    try {
      const books = booksCache.filter(b => b.meta && b.meta.extractionStatus === 'done' &&
        (queue[qIdx] ? b.id === queue[qIdx].bookId : true));
      const pool = books.length ? books : booksCache.filter(b => b.meta && b.meta.extractionStatus === 'done');
      const { results } = await window.ILSSearch.searchAll({ query, mode: 'word', books: pool, limit: 12 });
      const box = el('labMoreResults');
      if (!results.length) {
        msg.textContent = 'لم يُعثر على نصوص داعمة لهذه الكلمة — صرّح بذلك في الملاحظات البحثية (القاعدة 7).';
        return;
      }
      msg.textContent = `وُجد ${results.length} نصاً داعماً — يمكنك استبدال النص المنقول بواحدٍ منها (بموضعه الحقيقي).`;
      box.innerHTML = results.map((r, i) => `
        <article class="card more-hit">
          <div class="card-sub">${escapeHtml(r.bookName)} · الصفحة/المقطع ${r.pageNum}${r.chapter ? ' · الفصل ' + r.chapter : ''}</div>
          <blockquote class="result-text">…${escapeHtml(r.before)}<mark>${escapeHtml(r.match)}</mark>${escapeHtml(r.after)}…</blockquote>
          <div class="card-actions"><button class="btn btn-secondary btn-sm act-use" data-i="${i}">↩️ استخدم هذا النص</button></div>
        </article>`).join('');
      box.querySelectorAll('.act-use').forEach(btn =>
        btn.addEventListener('click', () => {
          const r = results[parseInt(btn.dataset.i, 10)];
          c.quoteText = (r.before + r.match + r.after).replace(/^\s*…\s*/, '').replace(/\s*…\s*$/, '').trim();
          c.bookId = r.bookId; c.bookName = r.bookName; c.author = r.author || '';
          c.pageNum = r.pageNum; c.chapter = r.chapter || null; c.ocr = !!r.ocr;
          if (queue[qIdx] && key(queue[qIdx]) === key(c)) queue[qIdx] = c;
          el('labQuote').innerHTML = `…${escapeHtml(r.before)}<mark>${escapeHtml(r.match)}</mark>${escapeHtml(r.after)}…`;
          el('labSource').innerHTML = `${escapeHtml(r.bookName)}${r.author ? ' — ' + escapeHtml(r.author) : ''} · الصفحة/المقطع ${r.pageNum} <a href="#/read?book=${encodeURIComponent(r.bookId)}&page=${r.pageNum}">📖 افتح في القارئ</a>`;
          btn.textContent = '✔ استُخدم هذا النص';
        }));
    } catch (err) {
      msg.className = 'form-msg err';
      msg.textContent = 'فشل البحث: ' + (err && err.message || err);
    }
  }

  async function renderSaved(filterType) {
    const box = el('labSavedList');
    if (!box) return;
    const list = (await window.ILS.Store.all(window.ILS.Store.STORES.BENEFITS))
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter(b => !filterType || b.benefitType === filterType);
    if (!list.length) {
      box.innerHTML = '<p class="empty-msg">لا فوائد معتمدة بعد. امسح الكتب أو أضف نتيجة من «جمع المادة العلمية».</p>';
      return;
    }
    box.innerHTML = list.map(b => `
      <article class="card">
        <div class="card-top">
          <div style="flex:1;min-width:0">
            <div class="card-title">${escapeHtml(b.title)}</div>
            <div class="card-sub">${window.ILSVerify && BENEFIT_TYPES[b.benefitType] ? BENEFIT_TYPES[b.benefitType] : ''} · ${escapeHtml(b.bookName)} · ${b.pageNum}${b.ocr ? ' · OCR' : ''}</div>
          </div>
          <span class="badge">✔ معتمدة</span>
        </div>
        <blockquote class="result-text">${escapeHtml((b.quoteText || '').slice(0, 220))}${(b.quoteText || '').length > 220 ? '…' : ''}</blockquote>
        ${b.analysis ? `<p class="hint"><strong>تحليل المعدّ:</strong> ${escapeHtml(b.analysis.slice(0, 160))}${b.analysis.length > 160 ? '…' : ''}</p>` : ''}
        <div class="card-actions">
          <a class="btn btn-secondary btn-sm" href="#/read?book=${encodeURIComponent(b.bookId)}&page=${b.pageNum}">📖 المصدر</a>
          <button class="btn btn-danger btn-sm act-del" data-id="${b.id}">🗑 حذف</button>
        </div>
      </article>`).join('');
    box.querySelectorAll('.act-del').forEach(btn =>
      btn.addEventListener('click', async () => {
        if (!confirm('حذف هذه الفائدة المعتمدة نهائياً؟')) return;
        await window.ILS.Store.delete(window.ILS.Store.STORES.BENEFITS, btn.dataset.id);
        renderSaved(el('labTypeFilter') ? el('labTypeFilter').value : '');
        updateCounts();
      }));
  }

  /* إضافة مرشّح من نتيجة بحث (من collect.js) */
  function pushCandidate(result) {
    pendingExternal = toCandidate(result);
    queue = []; qIdx = 0;
    location.hash = '#/benefits';
    const status = el('labStatus');
    if (status) {
      status.className = 'hint';
      status.textContent = 'أُضيف النص الذي اخترته من البحث كمرشّح — راجعه واملأ الحقول ثم اعتمده.';
    }
    showCard();
  }

  function init() {
    if (!el('labCard') && !el('labScanForm')) return Promise.resolve();
    el('labScanForm').addEventListener('submit', scan);
    el('labApproveBtn').addEventListener('click', approve);
    el('labEditBtn').addEventListener('click', edit);
    el('labRejectBtn').addEventListener('click', reject);
    el('labMoreBtn').addEventListener('click', moreSearch);
    el('labTypeFilter').addEventListener('change', () => renderSaved(el('labTypeFilter').value));
    return refreshPicker();
  }

  window.ILSBenefits = {
    init, refreshPicker, pushCandidate, pushCandidates, renderSaved,
    findBenefitCandidates, BENEFIT_TYPES, BENEFIT_MARKERS
  };
})();
