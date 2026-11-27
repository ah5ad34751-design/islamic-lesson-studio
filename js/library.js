/* مصنع الدروس والمحاضرات — المكتبة العلمية
   رفع الكتب من الهاتف، البيانات الوصفية، التصنيف، البحث، الإدارة، التحديد للدرس.
   المعالجة كلها محلية في المتصفح. */
(function () {
  'use strict';
  const { Store, uuid, formatBytes, formatDate, CATEGORY_LABELS, FORMATS, makeBookRecord } = window.ILS;

  const SEL_KEY = 'selectedBookIds';
  let cache = [];
  let selectedIds = [];
  let extracting = 0;

  /* ================= الرفع ================= */

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const statusBox = document.getElementById('uploadStatus');
    statusBox.hidden = false;
    const lines = [];
    let ok = 0, fail = 0;

    for (const file of files) {
      const { record, error } = makeBookRecord(file);
      if (error) {
        fail++;
        lines.push(`<div class="line err">✖ ${escapeHtml(file.name)}: صيغة غير مدعومة (المطلوب PDF أو DOCX أو EPUB)</div>`);
        continue;
      }
      try {
        await Store.put(Store.STORES.BOOKS, record);
        ok++;
        lines.push(`<div class="line ok">✔ ${escapeHtml(record.name)} (${FORMATS[record.format]}، ${formatBytes(record.size)}) — تم الحفظ</div>`);
      } catch (e) {
        fail++;
        lines.push(`<div class="line err">✖ ${escapeHtml(file.name)}: تعذر الحفظ (${escapeHtml(String(e && e.message || e))})</div>`);
      }
    }

    lines.push(`<div class="progress"><div style="width:100%"></div></div>`);
    if (extracting > 0) lines.push(`<div class="line">⏳ جارٍ استخراج عدد الصفحات والفصول...</div>`);
    statusBox.innerHTML = lines.join('');

    await refresh();

    for (const record of cache.filter(b => b.meta.extractionStatus === 'pending')) {
      extracting++;
      try {
        const meta = await extractMeta(record);
        record.meta = Object.assign({}, record.meta, meta, { extractionStatus: 'done' });
        await Store.put(Store.STORES.BOOKS, record);
        await refresh();
        if (statusBox && !statusBox.hidden) {
          statusBox.insertAdjacentHTML('beforeend',
            `<div class="line ok">✔ بيانات «${escapeHtml(record.name)}»: ${describeMeta(record.meta)}</div>`);
        }
      } catch (e) {
        record.meta.extractionStatus = 'failed';
        await Store.put(Store.STORES.BOOKS, record);
        await refresh();
        if (statusBox && !statusBox.hidden) {
          statusBox.insertAdjacentHTML('beforeend',
            `<div class="line err">✖ تعذر استخراج بيانات «${escapeHtml(record.name)}» — سيبقى الكتاب محفوظاً ومتاحاً</div>`);
        }
      } finally {
        extracting--;
      }
    }
    if (statusBox && !statusBox.hidden && extracting === 0) {
      const summary = document.createElement('div');
      summary.className = 'line';
      summary.textContent = `تم: ${ok} كتاب محفوظ${fail ? '، وفشل ' + fail : ''}. يمكنك إخفاء هذه النافذة ثم العودة لكتبك في أي وقت.`;
      statusBox.appendChild(summary);
    }
    if (ok > 0) toast(`تم حفظ ${ok} كتاب في مكتبتك محلياً`);
  }

  /* ================= استخراج البيانات الوصفية (محلي بالكامل) ================= */

  function describeMeta(meta) {
    const parts = [];
    if (meta.pages) parts.push(meta.pages + ' صفحة');
    if (meta.chapters) parts.push(meta.chapters + ' فصلاً/باباً');
    return parts.length ? parts.join('، ') : 'لم يُعثر على بيانات داخلية';
  }

  async function extractMeta(record) {
    if (record.format === 'pdf') return await extractPdfMeta(record.blob);
    if (record.format === 'epub') return await extractEpubMeta(record.blob);
    if (record.format === 'docx') return await extractDocxMeta(record.blob);
    return {};
  }

  /* PDF عبر PDF.js — تحميل مكتفي بعدد الصفحات دون قراءة النص */
  async function extractPdfMeta(blob) {
    const pdfjs = await loadPdfJs();
    const data = await blob.arrayBuffer();
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    const pages = doc.numPages;
    let chapters = null;
    try {
      const outline = await doc.getOutline();
      if (Array.isArray(outline)) chapters = countOutline(outline);
    } catch (e) { /* بعض الملفات بلا فهرس */ }
    doc.destroy();
    return { pages, chapters };
  }

  function countOutline(items, depth) {
    let n = 0;
    for (const it of items) {
      if (it && it.title) n++;
      if (Array.isArray(it.items) && it.items.length) n += countOutline(it.items);
    }
    return n;
  }

  let pdfjsPromise = null;
  function loadPdfJs() {
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.min.mjs').then(m => {
      const lib = m.GlobalWorkerOptions ? m : window.pdfjsLib;
      lib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.worker.min.mjs';
      return lib;
    });
    return pdfjsPromise;
  }

  /* EPUB عبر JSZip: عدد فصول الـ spine وعناوين الفهرس */
  async function extractEpubMeta(blob) {
    const JSZip = await loadJsZip();
    const zip = await JSZip.loadAsync(blob);
    let chapters = null;
    try {
      const containerXml = await zip.file('META-INF/container.xml').async('string');
      const opfPath = new DOMParser().parseFromString(containerXml, 'application/xml')
        .querySelector('rootfile')?.getAttribute('full-path');
      if (opfPath) {
        const opf = new DOMParser().parseFromString(await zip.file(opfPath).async('string'), 'application/xml');
        const spine = opf.getElementsByTagNameNS('*', 'itemref');
        chapters = spine ? spine.length : null;
      }
    } catch (e) { /* بنية غير قياسية */ }
    return { chapters };
  }

  /* DOCX عبر JSZip: قراءة document.xml وحصر الفقرات والعناوين */
  async function extractDocxMeta(blob) {
    const JSZip = await loadJsZip();
    const zip = await JSZip.loadAsync(blob);
    const docXml = await zip.file('word/document.xml').async('string');
    const doc = new DOMParser().parseFromString(docXml, 'application/xml');
    const paras = doc.getElementsByTagNameNS('*', 'p');
    let headings = 0;
    for (const p of paras) {
      const style = p.getElementsByTagNameNS('*', 'pStyle')[0];
      const val = style && (style.getAttribute('w:val') || style.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'val') || '');
      if (/^Heading\d|^(عنوان|Titr)/i.test(val || '')) headings++;
    }
    return { chapters: headings > 0 ? headings : null };
  }

  let jszipPromise = null;
  function loadJsZip() {
    if (jszipPromise) return jszipPromise;
    jszipPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
      s.onload = () => resolve(window.JSZip);
      s.onerror = () => { jszipPromise = null; reject(new Error('تعذر تحميل مكتبة فك الضغط من الإنترنت')); };
      document.head.appendChild(s);
    });
    return jszipPromise;
  }

  /* ================= العرض والإدارة ================= */

  async function refresh() {
    cache = await Store.all(Store.STORES.BOOKS);
    cache.sort((a, b) => b.addedAt - a.addedAt);
    const stored = await Store.getSetting(SEL_KEY);
    selectedIds = Array.isArray(stored) ? stored.filter(id => cache.some(b => b.id === id)) : [];
    render();
    return cache;
  }

  function currentFiltered() {
    const q = (document.getElementById('bookSearch')?.value || '').trim().toLowerCase();
    const cat = document.getElementById('bookFilterCategory')?.value || '';
    return cache.filter(b => {
      if (cat && b.category !== cat) return false;
      if (!q) return true;
      return (b.name || '').toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q);
    });
  }

  function render() {
    const list = document.getElementById('booksList');
    const empty = document.getElementById('booksEmpty');
    if (!list) return;
    const items = currentFiltered();
    empty.hidden = items.length > 0;
    list.innerHTML = items.map(bookCard).join('');
    bindCardActions(list);
  }

  function bookCard(b) {
    const metaText = b.meta && (b.meta.pages || b.meta.chapters)
      ? `${b.meta.pages ? b.meta.pages + ' صفحة' : ''}${b.meta.pages && b.meta.chapters ? '، ' : ''}${b.meta.chapters ? b.meta.chapters + ' فصل/باب' : ''}`
      : 'بيانات داخلية غير مستخرجة بعد';
    return `
    <article class="card" data-id="${b.id}">
      <div class="card-top">
        <input type="checkbox" class="book-select" data-id="${b.id}" ${selectedIds.includes(b.id) ? 'checked' : ''}
               aria-label="تحديد هذا الكتاب للدرس">
        <div style="flex:1;min-width:0">
          <div class="card-title">${escapeHtml(b.name)}</div>
          <div class="card-sub">${b.author ? 'المؤلف: ' + escapeHtml(b.author) : 'المؤلف غير محدد'}</div>
        </div>
        <span class="badge">${FORMATS[b.format] || b.format}</span>
      </div>
      <div class="card-meta">
        <span>📦 ${formatBytes(b.size)}</span>
        <span>📄 ${metaText}</span>
        <span>📅 ${formatDate(b.addedAt)}</span>
        <span>🔒 محفوظ محلياً</span>
      </div>
      <div class="card-actions">
        <label class="badge gray" style="cursor:pointer">المجال:
          <select class="book-category input" data-id="${b.id}" style="min-height:32px;padding:2px 6px;font-size:.78rem">
            ${Object.entries(CATEGORY_LABELS).map(([k, v]) =>
              `<option value="${k}" ${b.category === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </label>
        <button class="btn btn-secondary btn-sm act-rename" data-id="${b.id}">✏️ إعادة تسمية</button>
        <button class="btn btn-danger btn-sm act-delete" data-id="${b.id}">🗑️ حذف</button>
      </div>
    </article>`;
  }

  function bindCardActions(list) {
    list.querySelectorAll('.act-rename').forEach(btn =>
      btn.addEventListener('click', () => renameBook(btn.dataset.id)));
    list.querySelectorAll('.act-delete').forEach(btn =>
      btn.addEventListener('click', () => deleteBook(btn.dataset.id)));
    list.querySelectorAll('.book-category').forEach(sel =>
      sel.addEventListener('change', async () => {
        const b = cache.find(x => x.id === sel.dataset.id);
        if (!b) return;
        b.category = sel.value;
        await Store.put(Store.STORES.BOOKS, b);
        toast('تم تحديث مجال الكتاب');
      }));
    list.querySelectorAll('.book-select').forEach(cb =>
      cb.addEventListener('change', async () => {
        if (cb.checked) {
          if (!selectedIds.includes(cb.dataset.id)) selectedIds.push(cb.dataset.id);
        } else {
          selectedIds = selectedIds.filter(id => id !== cb.dataset.id);
        }
        await Store.putSetting(SEL_KEY, selectedIds);
        document.dispatchEvent(new CustomEvent('ils:selection-changed'));
      }));
  }

  async function renameBook(id) {
    const b = cache.find(x => x.id === id);
    if (!b) return;
    const name = prompt('العنوان الجديد للكتاب:', b.name);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed) { toast('العنوان لا يمكن أن يكون فارغاً'); return; }
    b.name = trimmed;
    await Store.put(Store.STORES.BOOKS, b);
    render();
    toast('تمت إعادة التسمية');
  }

  async function deleteBook(id) {
    const b = cache.find(x => x.id === id);
    if (!b) return;
    if (!confirm(`حذف الكتاب «${b.name}» نهائياً من مكتبتك المحلية؟`)) return;
    await Store.delete(Store.STORES.BOOKS, id);
    selectedIds = selectedIds.filter(x => x !== id);
    await Store.putSetting(SEL_KEY, selectedIds);
    await refresh();
    document.dispatchEvent(new CustomEvent('ils:selection-changed'));
    toast('تم حذف الكتاب');
  }

  async function getSelectedBooks() {
    const all = await Store.all(Store.STORES.BOOKS);
    return all.filter(b => selectedIds.includes(b.id));
  }

  async function getStorageEstimate() {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    try { return await navigator.storage.estimate(); } catch (e) { return null; }
  }

  /* ================= أدوات واجهة ================= */

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function init() {
    const input = document.getElementById('bookInput');
    document.getElementById('uploadBtn')?.addEventListener('click', () => input.click());
    input?.addEventListener('change', () => {
      handleFiles(input.files);
      input.value = '';
    });
    document.getElementById('bookSearch')?.addEventListener('input', render);
    document.getElementById('bookFilterCategory')?.addEventListener('change', render);
    const catSel = document.getElementById('bookFilterCategory');
    if (catSel) {
      Object.entries(CATEGORY_LABELS).forEach(([k, v]) => {
        const opt = document.createElement('option');
        opt.value = k; opt.textContent = v;
        catSel.appendChild(opt);
      });
    }
    return refresh();
  }

  window.ILSLibrary = { init, refresh, render, handleFiles, getSelectedBooks, getStorageEstimate, currentFiltered, _setSelectedForTest: (ids) => { selectedIds = ids; } };
})();
