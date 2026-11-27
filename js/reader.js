/* مصنع الدروس والمحاضرات — قارئ الكتاب الداخلي (المرحلة B)
   عرض النص المستخرج صفحة بصفحة، مع استخراج كامل أو نطاق، وOCR عند الحاجة. */
(function () {
  'use strict';
  const { formatBytes } = window.ILS;
  const { extractBook, ocrBook, getTextStatus, getTextDoc } = window.ILSExtract;

  let book = null;
  let doc = null;
  let page = 1;
  let busy = false;

  function el(id) { return document.getElementById(id); }

  async function openFromHash() {
    const m = location.hash.match(/^#\/read\?book=([^&]+)/);
    if (!m) return false;
    const id = decodeURIComponent(m[1]);
    const pm = location.hash.match(/[?&]page=(\d+)/);
    const wanted = pm ? parseInt(pm[1], 10) : null;
    const books = await window.ILS.Store.all(window.ILS.STORES.BOOKS);
    book = books.find(b => b.id === id) || null;
    if (!book) return false;
    doc = await getTextDoc(book.id);
    if (wanted && doc && doc.pages.some(p => p.num === wanted)) {
      page = wanted;
    } else {
      const saved = await window.ILS.Store.getSetting('reader:pos:' + book.id);
      page = saved && doc && saved <= doc.totalPages ? saved : 1;
    }
    render();
    return true;
  }

  function render() {
    el('readerTitle').textContent = book.name;
    el('readerSub').textContent =
      `${book.author ? 'المؤلف: ' + book.author + ' · ' : ''}${book.format.toUpperCase()} · ${formatBytes(book.size)}`;
    renderExtractionPanel();
    renderPageNav();
    renderPage();
  }

  function renderExtractionPanel() {
    const panel = el('readerExtractPanel');
    const info = el('readerExtractInfo');
    const ocrRow = el('readerOcrRow');
    if (!doc) {
      info.innerHTML = 'لم يُستخرج نص هذا الكتاب بعد. الاستخراج يجري <strong>داخل متصفحك</strong> ولا يُرسل الملف لأي جهة.';
      el('readerRangeRow').style.display = book.format === 'pdf' ? 'flex' : 'none';
      ocrRow.style.display = 'none';
      panel.hidden = false;
      return;
    }
    const kind = doc.logicalPages
      ? 'مقاطع نصية (هذه الصيغة لا تحمل ترقيماً حقيقياً للصفحات، والترقيم منطقي داخلي)'
      : 'صفحات حقيقية من الملف';
    const looksScanned = doc.pages.length > 0 && doc.pages.every(p => p.ocr !== true && (!p.text || p.text.length < 40));
    const noText = book.meta && book.meta.extractionStatus === 'no_text';
    info.innerHTML = `النص المستخرج: <strong>${doc.pages.length} من ${doc.totalPages}</strong> ${kind} — الحالة: ${doc.status === 'full' ? 'كامل ✅' : 'جزئي'}` +
      (looksScanned && book.format === 'pdf' ? '<br>يبدو أن هذا الكتاب <strong>مصور بلا نص</strong> — استخدم القراءة الضوئية OCR أدناه.' : '') +
      (noText ? '<br>⚠️ هذا الكتاب مصوَّر بلا نص — لن يظهر في البحث. استخدم نسخة نصية أو OCR.' : '');
    el('readerRangeRow').style.display = 'none';
    ocrRow.style.display = book.format === 'pdf' ? 'flex' : 'none';
    panel.hidden = false;
  }

  function renderPageNav() {
    const nav = el('readerPageNav');
    if (!doc || !doc.pages.length) { nav.hidden = true; return; }
    nav.hidden = false;
    const label = el('readerPageLabel');
    if (label) label.textContent = doc.logicalPages ? 'مقطع' : 'صفحة';
    el('readerPageInput').value = page;
    el('readerPageTotal').textContent = doc.totalPages;
    el('readerPrev').disabled = page <= 1;
    el('readerNext').disabled = page >= doc.totalPages;
  }

  function renderPage() {
    const box = el('readerText');
    if (!doc) { box.innerHTML = '<p class="empty-msg">لا يوجد نص مستخرج بعد.</p>'; return; }
    const p = doc.pages.find(x => x.num === page);
    if (!p) {
      box.innerHTML = '<p class="empty-msg">هذه الصفحة غير مستخرجة بعد. استخدم أزرار الاستخراج في الأعلى (يمكنك تحديد نطاق صفحات).</p>';
      return;
    }
    const badge = p.ocr ? '<span class="badge gray">مستخرجة بالقراءة الضوئية OCR</span>' : '';
    el('readerPageBadge').innerHTML = (doc.hasRealPages ? 'صفحة ' + p.num : 'مقطع ' + p.num) + (p.chapter ? ' · الفصل ' + p.chapter : '') + ' ' + badge;
    box.textContent = p.text || '(صفحة بلا نص قابل للاستخراج — إن كانت مصورة استخدم OCR)';
    window.ILS.Store.putSetting('reader:pos:' + book.id, page);
  }

  async function doExtract(from, to) {
    if (busy || !book) return;
    busy = true;
    setBusy(true);
    const bar = el('readerProgress'), barIn = bar.firstElementChild, status = el('readerStatus');
    bar.hidden = false; status.hidden = false;
    status.textContent = ''; status.className = '';
    let ok = false;
    try {
      doc = await extractBook(book, {
        from, to,
        onProgress: (done, total) => {
          barIn.style.width = Math.round(done / Math.max(1, total) * 100) + '%';
          status.textContent = `استخراج النص: ${done} من ${total}...`;
        }
      });
      page = doc.pages.length ? doc.pages[0].num : 1;
      ok = true;
      toast(doc.status === 'full' ? 'اكتمل استخراج النص وحُفظ محلياً' : 'تم استخراج الجزء المطلوب — يمكنك استئناف الباقي لاحقاً');
    } catch (e) {
      status.textContent = 'فشل الاستخراج: ' + (e && e.message || e);
      status.className = 'err';
    } finally {
      busy = false;
      setBusy(false);
      render();
      bar.hidden = true;
      if (ok) { status.hidden = true; status.className = ''; }
    }
  }

  async function doOcr() {
    if (busy || !book) return;
    const agree = confirm(
      'القراءة الضوئية OCR للنصوص المصورة:\n' +
      '• سينزّل متصفحك نموذج التعرف على العربية (حوالي 15 م.ب) مرة واحدة.\n' +
      '• المعالجة تتم بالكامل داخل هاتفك، ولا يُرفع أي جزء من كتابك إلى الإنترنت.\n' +
      '• الاستخراج بطيء (دقيقة أو أكثر لكل صفحة)، لذا ابدأ بنطاق صفحات صغير.\n\n' +
      'هل توافق على المتابعة؟');
    if (!agree) return;
    const rangeStr = prompt('نطاق الصفحات المراد قراءته ضوئياً (مثال: 5-8). اتركه فارغاً للصفحة الأولى فقط:', '1-3');
    if (rangeStr === null) return;
    const doc0 = await getTextStatus(book.id);
    const maxP = doc0.totalPages || 500;
    const range = rangeStr.trim() ? window.ILSExtract.parsePageRange(rangeStr, maxP) : [1, 1];
    if (!range) { toast('نطاق غير صالح'); return; }
    busy = true;
    setBusy(true);
    const bar = el('readerProgress'), barIn = bar.firstElementChild, status = el('readerStatus');
    bar.hidden = false; status.hidden = false;
    status.textContent = ''; status.className = '';
    let ok = false;
    try {
      doc = await ocrBook(book, {
        from: range[0], to: range[1],
        onProgress: (done, total) => {
          barIn.style.width = Math.round(done / Math.max(1, total) * 100) + '%';
          status.textContent = `قراءة ضوئية: ${done} من ${total}...`;
        },
        onStatus: s => { status.textContent = s; }
      });
      page = doc.pages.length ? doc.pages[0].num : 1;
      ok = true;
      toast('اكتملت القراءة الضوئية وحُفظ النص محلياً');
    } catch (e) {
      status.textContent = 'فشل OCR: ' + (e && e.message || e);
      status.className = 'err';
    } finally {
      busy = false;
      setBusy(false);
      render();
      bar.hidden = true;
      if (ok) { status.hidden = true; status.className = ''; }
    }
  }

  function setBusy(on) {
    ['readerExtractAll', 'readerExtractRange', 'readerOcrBtn', 'readerPrev', 'readerNext'].forEach(id => {
      const b = el(id); if (b) b.disabled = on;
    });
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 3600);
  }

  function init() {
    el('readerBack').addEventListener('click', () => { location.hash = '#/library'; });
    el('readerPrev').addEventListener('click', () => { if (page > 1) { page--; renderPage(); renderPageNav(); } });
    el('readerNext').addEventListener('click', () => { if (doc && page < doc.totalPages) { page++; renderPage(); renderPageNav(); } });
    el('readerGo').addEventListener('click', () => {
      if (!doc) return;
      const n = parseInt(el('readerPageInput').value, 10);
      if (n >= 1 && n <= doc.totalPages) { page = n; renderPage(); }
      else toast('أدخل رقماً بين 1 و' + doc.totalPages);
    });
    el('readerExtractAll').addEventListener('click', () => doExtract(null, null));
    el('readerExtractRange').addEventListener('click', () => {
      const maxP = 5000;
      const range = window.ILSExtract.parsePageRange(el('readerRangeInput').value, maxP);
      if (!range) { toast('أدخل نطاقاً صحيحاً مثل: 12-30'); return; }
      doExtract(range[0], range[1]);
    });
    el('readerOcrBtn').addEventListener('click', doOcr);
  }

  window.ILSReader = { init, openFromHash, isReaderRoute: () => /^#\/read\?book=/.test(location.hash) };
})();
