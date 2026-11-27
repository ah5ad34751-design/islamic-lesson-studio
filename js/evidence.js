/* مصنع الدروس والمحاضرات — مكتبة الشواهد والأدلة (المرحلة D)
   ستة أقسام، وحالة تحقق صادقة: العثور على الرواية شيء والحكم على صحتها شيء آخر،
   ولا يُخترع تخريج ولا جزء ولا صفحة ولا طبعة. */
(function () {
  'use strict';

  function el(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  let booksCache = [];
  let busy = false;

  function updateStatusPreview() {
    const line = el('evidenceStatusLine');
    if (!line) return;
    const input = {
      rulingText: el('evidenceRuling').value,
      rulingSource: el('evidenceRulingSource').value,
      bookId: el('evidenceBook').value,
      pageNum: parseInt(el('evidencePage').value, 10) || null,
      declaredNotFound: el('evidenceNotFound').checked
    };
    const d = window.ILSVerify.deriveEvidenceStatus(input);
    line.innerHTML = `<strong>${window.ILSVerify.VERIFY_STATUSES[d.status]}</strong><br>${d.note}`;
  }

  function updateSourceMode() {
    const fromBook = el('evidenceSourceBook').checked;
    el('evidenceBookRow').style.display = fromBook ? 'flex' : 'none';
    const pageRow = el('evidencePageRow');
    if (pageRow) pageRow.style.display = fromBook ? 'flex' : 'none';
    el('evidenceNotFoundRow').style.display = fromBook ? 'none' : 'flex';
    updateStatusPreview();
  }

  async function refreshPicker() {
    booksCache = await window.ILSLibrary.refresh();
    const sel = el('evidenceBook');
    if (!sel) return;
    const extracted = booksCache.filter(b => b.meta && b.meta.extractionStatus === 'done');
    sel.innerHTML = '<option value="">اختر الكتاب...</option>' +
      extracted.map(b => `<option value="${b.id}">${escapeHtml(b.name)}${b.author ? ' — ' + escapeHtml(b.author) : ''}</option>`).join('');
    renderList();
    updateCounts();
  }

  function updateCounts() {
    const c = el('evidenceCount');
    if (!c) return;
    window.ILS.Store.all(window.ILS.Store.STORES.EVIDENCES).then(list => {
      c.textContent = `${list.length} شاهد محفوظ`;
    });
  }

  async function save(e) {
    if (e) e.preventDefault();
    if (busy) return;
    const msg = el('evidenceMsg');
    msg.className = 'form-msg';
    msg.textContent = '';

    const type = el('evidenceType').value;
    const text = el('evidenceText').value.trim();
    const context = el('evidenceContext').value.trim();
    const fromBook = el('evidenceSourceBook').checked;
    const bookId = fromBook ? el('evidenceBook').value : '';
    const pageNum = fromBook ? (parseInt(el('evidencePage').value, 10) || null) : null;
    const location = fromBook ? '' : el('evidenceLocation').value.trim();
    const rulingText = el('evidenceRuling').value.trim();
    const rulingSource = el('evidenceRulingSource').value.trim();
    const declaredNotFound = el('evidenceNotFound').checked;

    if (!text) { msg.className = 'form-msg err'; msg.textContent = '⛔ اكتب نص الشاهد أولاً.'; return; }
    if (fromBook && !bookId) { msg.className = 'form-msg err'; msg.textContent = '⛔ اختر الكتاب الذي ورد فيه النص.'; return; }

    busy = true;
    try {
      const d = window.ILSVerify.deriveEvidenceStatus({ rulingText, rulingSource, bookId, pageNum, declaredNotFound });
      const book = booksCache.find(b => b.id === bookId);
      const rec = {
        id: window.ILS.uuid(),
        createdAt: Date.now(),
        type, text, context,
        bookId: bookId || null,
        bookName: book ? book.name : null,
        author: book ? (book.author || '') : '',
        pageNum, location,
        rulingText: rulingText || null,
        rulingSource: rulingSource || null,
        verificationStatus: d.status,
        statusNote: d.note
      };

      const v = window.ILSVerify.validateEvidence(rec);
      if (!v.ok) {
        msg.className = 'form-msg err';
        msg.textContent = '⛔ ' + v.errors.join(' ');
        return;
      }
      if (rec.verificationStatus === 'found_in_book' && rec.bookId && rec.pageNum) {
        const q = await window.ILSVerify.checkQuote({ quoteText: text, bookId: rec.bookId, pageNum: rec.pageNum });
        if (!q.ok) {
          msg.className = 'form-msg err';
          msg.textContent = '⛔ ' + q.message + ' يمكنك تصحيح الصفحة، أو إدخال النص كـ«مُدخل يدوياً» دون إسناد، أو الإقرار بأنه لم يُعثر عليه.';
          return;
        }
        rec.verification = { quoteFound: true, pageNum: rec.pageNum, totalPages: q.totalPages, checkedAt: Date.now() };
      }
      await window.ILS.Store.put(window.ILS.Store.STORES.EVIDENCES, rec);
      msg.className = 'form-msg ok';
      msg.textContent = '✅ حُفظ الشاهد في قسم «' + window.ILSVerify.EVIDENCE_TYPES[type] + '» بحالة: ' + window.ILSVerify.VERIFY_STATUSES[rec.verificationStatus];
      el('evidenceForm').reset();
      updateSourceMode();
      renderList();
      updateCounts();
    } catch (err) {
      msg.className = 'form-msg err';
      msg.textContent = 'فشل الحفظ: ' + (err && err.message || err);
    } finally {
      busy = false;
    }
  }

  async function renderList(filterType) {
    const box = el('evidenceList');
    if (!box) return;
    const list = (await window.ILS.Store.all(window.ILS.Store.STORES.EVIDENCES))
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter(x => !filterType || x.type === filterType);
    if (!list.length) {
      box.innerHTML = '<p class="empty-msg">لا شواهد محفوظة بعد في هذا القسم.</p>';
      return;
    }
    box.innerHTML = list.map(x => {
      const src = x.verificationStatus === 'found_in_book' && x.bookName
        ? `${escapeHtml(x.bookName)}${x.author ? ' — ' + escapeHtml(x.author) : ''} · الصفحة/المقطع ${x.pageNum}`
        : (x.location ? escapeHtml(x.location) : 'بلا مصدر محدد بعد');
      const readLink = x.verificationStatus === 'found_in_book' && x.bookId
        ? `<a class="btn btn-secondary btn-sm" href="#/read?book=${encodeURIComponent(x.bookId)}&page=${x.pageNum}">📖 المصدر</a>` : '';
      return `
      <article class="card">
        <div class="card-top">
          <div style="flex:1;min-width:0">
            <div class="card-title">${window.ILSVerify.EVIDENCE_TYPES[x.type] || ''}</div>
            <div class="card-sub">${src}</div>
          </div>
          <span class="badge gray">${window.ILSVerify.VERIFY_STATUSES[x.verificationStatus] ? window.ILSVerify.VERIFY_STATUSES[x.verificationStatus].split(' — ')[0] : ''}</span>
        </div>
        <blockquote class="result-text">${escapeHtml(x.text.slice(0, 300))}${x.text.length > 300 ? '…' : ''}</blockquote>
        ${x.context ? `<p class="hint"><strong>السياق:</strong> ${escapeHtml(x.context.slice(0, 160))}${x.context.length > 160 ? '…' : ''}</p>` : ''}
        ${x.rulingText ? `<p class="hint"><strong>الحكم المنقول:</strong> ${escapeHtml(x.rulingText)} — <strong>مصدر الحكم:</strong> ${escapeHtml(x.rulingSource)}</p>` : ''}
        <p class="hint">${escapeHtml(x.statusNote || '')}</p>
        <div class="card-actions">
          ${readLink}
          <button class="btn btn-danger btn-sm act-del" data-id="${x.id}">🗑 حذف</button>
        </div>
      </article>`;
    }).join('');
    box.querySelectorAll('.act-del').forEach(btn =>
      btn.addEventListener('click', async () => {
        if (!confirm('حذف هذا الشاهد نهائياً؟')) return;
        await window.ILS.Store.delete(window.ILS.Store.STORES.EVIDENCES, btn.dataset.id);
        renderList(el('evidenceTypeFilter') ? el('evidenceTypeFilter').value : '');
        updateCounts();
      }));
  }

  /* إضافة شاهد من نتيجة بحث (من collect.js): نص أصلي بموضعه الحقيقي */
  function pushFromResult(result) {
    location.hash = '#/evidence';
    const form = el('evidenceForm');
    if (!form) return;
    el('evidenceType').value = 'hadith';
    el('evidenceText').value = (result.before + result.match + result.after).replace(/^\s*…\s*/, '').replace(/\s*…\s*$/, '').trim();
    el('evidenceContext').value = '';
    el('evidenceSourceBook').checked = true;
    el('evidenceNotFound').checked = false;
    el('evidenceRuling').value = '';
    el('evidenceRulingSource').value = '';
    el('evidencePage').value = result.pageNum;
    refreshPicker().then(() => {
      el('evidenceBook').value = result.bookId;
      updateSourceMode();
      const msg = el('evidenceMsg');
      msg.className = 'hint';
      msg.textContent = 'نُقل النص من نتيجة البحث بموضعه — راجعه، واختر القسم الصحيح، ثم احفظ.';
    });
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function init() {
    if (!el('evidenceForm')) return Promise.resolve();
    el('evidenceForm').addEventListener('submit', save);
    el('evidenceSourceBook').addEventListener('change', updateSourceMode);
    el('evidenceSourceManual').addEventListener('change', updateSourceMode);
    el('evidenceNotFound').addEventListener('change', updateStatusPreview);
    el('evidenceRuling').addEventListener('input', updateStatusPreview);
    el('evidenceRulingSource').addEventListener('input', updateStatusPreview);
    el('evidenceBook').addEventListener('change', updateStatusPreview);
    el('evidencePage').addEventListener('input', updateStatusPreview);
    el('evidenceTypeFilter').addEventListener('change', () => renderList(el('evidenceTypeFilter').value));
    updateSourceMode();
    const box = el('evidenceRules');
    if (box) box.innerHTML = window.ILSVerify.RULES.map(r => `<li>${r}</li>`).join('');
    return refreshPicker();
  }

  window.ILSEvidence = { init, refreshPicker, renderList, pushFromResult };
})();
