/* مصنع الدروس والمحاضرات — وحدة استخراج النصوص (المرحلة B)
   استخراج محلي بالكامل في المتصفح: PDF عبر PDF.js، DOCX عبر mammoth،
   EPUB عبر JSZip، وOCR عربي عبر Tesseract.js بموافقة صريحة.
   النص الأصلي يُخزن كما هو، ولا يُعدل ولا يُلخص. */
(function () {
  'use strict';
  const { Store, STORES } = window.ILS;

  /* مخزن النصوص داخل نفس قاعدة البيانات المحلية (يتعامل عبر Store العامة) */
  const Texts = {
    get: bookId => Store.get(STORES.TEXTS, bookId),
    put: doc => Store.put(STORES.TEXTS, doc),
    delete: bookId => Store.delete(STORES.TEXTS, bookId)
  };

  /* ================= دوال نقيّة قابلة للاختبار ================= */

  /* تنظيف كود HTML إلى نص عربي مقروء دون تغيير الكلمات */
  function stripHtml(html) {
    let s = String(html || '');
    s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ');
    s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n');
    s = s.replace(/<[^>]+>/g, ' ');
    const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ', '&laquo;': '«', '&raquo;': '»' };
    s = s.replace(/&[a-zA-Z#0-9]+;/g, m => entities[m] !== undefined ? entities[m] : m);
    s = s.replace(/[ \t\u00a0]+/g, ' ');
    s = s.replace(/ +([،؛,:؛.؟!])/g, '$1');
    s = s.replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n');
    return s.trim();
  }

  /* تقسيم نص متصل إلى "صفحات" منطقية بحدود الفقرات (لِـ DOCX/EPUB بلا ترقيم حقيقي) */
  function splitIntoChunks(text, target) {
    target = target || 1800;
    const out = [];
    let current = '';
    const parts = String(text || '').split(/\n+/);
    for (const part of parts) {
      const p = part.trim();
      if (!p) continue;
      if (p.length > target * 2) {
        if (current) { out.push(current.trim()); current = ''; }
        for (let i = 0; i < p.length; i += target) out.push(p.slice(i, i + target).trim());
        continue;
      }
      if (current && (current.length + p.length + 1) > target) {
        out.push(current.trim());
        current = p;
      } else {
        current = current ? current + '\n' + p : p;
      }
    }
    if (current.trim()) out.push(current.trim());
    return out;
  }

  /* تحليل نطاق صفحات مثل "12-20" أو "7" إلى [from, to] مع حدود آمنة */
  function parsePageRange(str, maxPage) {
    const s = String(str || '').trim();
    if (!s) return null;
    let m = s.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (m) {
      let a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      if (a > b) { const t = a; a = b; b = t; }
      a = Math.max(1, a); b = Math.min(maxPage, b);
      return a <= b ? [a, b] : null;
    }
    m = s.match(/^(\d+)$/);
    if (m) { const a = parseInt(m[1], 10); return (a >= 1 && a <= maxPage) ? [a, a] : null; }
    return null;
  }

  /* دمج صفحات مستخرجة جديدة مع المخزونة سابقاً (استئناف دون إعادة رفع) */
  function mergePages(existing, added) {
    const map = new Map();
    for (const p of existing || []) map.set(p.num, p);
    for (const p of added || []) map.set(p.num, p);
    return Array.from(map.values()).sort((a, b) => a.num - b.num);
  }

  /* تحليل META-INF/container.xml للحصول على مسار ملف OPF */
  function parseContainerPath(containerXml) {
    const m = String(containerXml || '').match(/full-path\s*=\s*"([^"]+)"/);
    return m ? m[1] : null;
  }

  /* تحليل OPF: قائمة spine بالترتيب + عناوين/روابط manifest */
  function parseOpf(opfXml) {
    const xml = String(opfXml || '');
    const manifest = {};
    const itemRe = /<item\b[^>]*>/g;
    let m;
    while ((m = itemRe.exec(xml)) !== null) {
      const tag = m[0];
      const id = getAttr(tag, 'id');
      const href = getAttr(tag, 'href');
      const type = getAttr(tag, 'media-type') || '';
      if (id && href && /xhtml|html|xml/.test(type + '|' + href)) manifest[id] = href;
    }
    const spine = [];
    const refRe = /<itemref\b[^>]*>/g;
    while ((m = refRe.exec(xml)) !== null) {
      const idref = getAttr(m[0], 'idref');
      if (idref && manifest[idref]) spine.push(manifest[idref]);
    }
    return { manifest, spine };
  }

  function getAttr(tag, name) {
    const m = tag.match(new RegExp(name + '\\s*=\\s*"([^"]*)"')) || tag.match(new RegExp(name + "\\s*=\\s*'([^']*)'"));
    return m ? m[1] : null;
  }

  /* حل مسار نسبي بالنسبة لملف OPF */
  function resolveOpfPath(opfPath, href) {
    const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const parts = (dir + href).split('/');
    const out = [];
    for (const p of parts) {
      if (p === '.' || p === '') continue;
      if (p === '..') out.pop(); else out.push(p);
    }
    return out.join('/');
  }

  /* ================= تحميل المكتبات من CDN عند الحاجة ================= */

  /* ================= تحميل المكتبات: محلياً من vendor/ أولاً ثم CDN احتياطاً ================= */

  function injectScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('تعذّر تحميل ' + src));
      document.head.appendChild(s);
    });
  }

  let pdfjsPromise = null;
  function loadPdfJs() {
    /* في الاختبارات: التجاوز عبر window.ILSExtract.loadPdfJs يُحترم هنا أيضاً */
    if (window.ILSExtract && window.ILSExtract.loadPdfJs !== loadPdfJs) return Promise.resolve(window.ILSExtract.loadPdfJs());
    if (pdfjsPromise) return pdfjsPromise;
    const localBase = './vendor/pdfjs/';
    const cdnBase = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/';
    pdfjsPromise = import(localBase + 'pdf.min.mjs')
      .then(m => ({ m, base: localBase }))
      .catch(() => import(cdnBase + 'pdf.min.mjs').then(m => ({ m, base: cdnBase })))
      .then(({ m, base }) => {
        const lib = m.GlobalWorkerOptions ? m : window.pdfjsLib;
        lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
        return lib;
      })
      .catch(err => { pdfjsPromise = null; throw err; });
    return pdfjsPromise;
  }

  let jszipPromise = null;
  function loadJsZip() {
    if (window.ILSExtract && window.ILSExtract.loadJsZip !== loadJsZip) return Promise.resolve(window.ILSExtract.loadJsZip());
    if (jszipPromise) return jszipPromise;
    jszipPromise = (async () => {
      try {
        await injectScript('./vendor/jszip.min.js');
        if (window.JSZip) return window.JSZip;
        throw new Error('تحميل مجلد vendor وCDN فشلا معا');
      } catch (e) {
        await injectScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');
        return window.JSZip;
      }
    })().catch(err => { jszipPromise = null; throw err; });
    return jszipPromise;
  }

  let mammothPromise = null;
  function loadMammoth() {
    if (window.ILSExtract && window.ILSExtract.loadMammoth !== loadMammoth) return Promise.resolve(window.ILSExtract.loadMammoth());
    if (mammothPromise) return mammothPromise;
    mammothPromise = (async () => {
      try {
        await injectScript('./vendor/mammoth.browser.min.js');
        if (window.mammoth) return window.mammoth;
        throw new Error('تحميل مجلد vendor وCDN فشلا معا');
      } catch (e) {
        await injectScript('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js');
        return window.mammoth;
      }
    })().catch(err => { mammothPromise = null; throw err; });
    return mammothPromise;
  }

  let tesseractPromise = null;
  function loadTesseract() {
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => { tesseractPromise = null; reject(new Error('تعذّر تحميل مكتبة القارئ الضوئية OCR من الإنترنت. تحتاج هذه الميزة اتصالاً بالإنترنت في المرة الأولى فقط (لتنزيل المكتبة ونموذج اللغة العربية ~15 م.ب). إن كنت تستخدم VPN أو حاجب إعلانات فقد يمنعهما — أوقفهما مؤقتاً ثم أعد المحاولة. نص كتابك نفسه لا يُرفع إلى أي جهتة.')); };
      document.head.appendChild(s);
    });
    return tesseractPromise;
  }

  /* ================= الاستخراج ================= */

  /* PDF: نص كل صفحة كما هو من ملف الكتاب */
  async function extractPdfPages(blob, from, to, onProgress) {
    const pdfjs = await loadPdfJs();
    const data = await blob.arrayBuffer();
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    const total = doc.numPages;
    const start = Math.max(1, from || 1);
    const end = Math.min(total, to || total);
    const pages = [];
    for (let i = start; i <= end; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let text = '';
      let lastY = null;
      for (const item of content.items) {
        if (item.str === undefined) continue;
        const y = item.transform ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) text += '\n';
        else if (text && !text.endsWith(' ') && !text.endsWith('\n')) text += ' ';
        text += item.str;
        if (y !== null) lastY = y;
      }
      pages.push({ num: i, text: text.trim() });
      page.cleanup();
      if (onProgress) onProgress(i - start + 1, end - start + 1);
      await new Promise(r => setTimeout(r, 0));
    }
    doc.destroy();
    return { pages, total };
  }

  /* DOCX: النص الكامل ثم تقسيمه لصفحات منطقية (Word لا يحمل ترقيماً ثابتاً) */
  async function extractDocxPages(blob, onProgress) {
    const mammoth = await loadMammoth();
    const arrayBuffer = await blob.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const chunks = splitIntoChunks(result.value, 1800);
    const pages = chunks.map((text, i) => ({ num: i + 1, text }));
    if (onProgress) onProgress(pages.length, pages.length);
    return { pages, total: pages.length, logicalPages: true };
  }

  /* EPUB: فصول بترتيب spine، كل فصل صفحة أو أكثر حسب طوله */
  async function extractEpubPages(blob, onProgress) {
    const JSZip = await loadJsZip();
    const zip = await JSZip.loadAsync(blob);
    const containerFile = zip.file('META-INF/container.xml');
    if (!containerFile) throw new Error('ملف EPUB غير سليم (container.xml مفقود)');
    const opfPath = parseContainerPath(await containerFile.async('string'));
    if (!opfPath) throw new Error('ملف EPUB غير سليم (مسار OPF مفقود)');
    const opfFile = zip.file(opfPath);
    if (!opfFile) throw new Error('ملف EPUB غير سليم (OPF مفقود)');
    const { spine } = parseOpf(await opfFile.async('string'));
    if (!spine.length) throw new Error('EPUB بلا فصول في الفهرس (spine)');
    const pages = [];
    let pageNo = 0;
    for (let c = 0; c < spine.length; c++) {
      const href = resolveOpfPath(opfPath, spine[c]);
      const file = zip.file(href) || zip.file(decodeURIComponent(href));
      if (!file) continue;
      const html = await file.async('string');
      const text = stripHtml(html);
      if (!text) continue;
      const chunks = splitIntoChunks(text, 2200);
      for (const chunk of chunks) {
        pageNo++;
        pages.push({ num: pageNo, text: chunk, chapter: c + 1 });
      }
      if (onProgress) onProgress(c + 1, spine.length);
      await new Promise(r => setTimeout(r, 0));
    }
    if (!pages.length) throw new Error('لم يُعثر على نص داخل ملف EPUB');
    return { pages, total: pages.length, logicalPages: true, chapters: spine.length };
  }

  /* OCR عربي لصفحات PDF المصورة — يتطلب موافقة المستخدم (تنزيل نموذج عربي) */
  async function ocrPdfPages(blob, from, to, onProgress, onStatus) {
    const Tesseract = await loadTesseract();
    const pdfjs = await loadPdfJs();
    const data = await blob.arrayBuffer();
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    const total = doc.numPages;
    const start = Math.max(1, from || 1);
    const end = Math.min(total, to || total);

    if (onStatus) onStatus('جارٍ تنزيل نموذج التعرف على العربية (مرة واحدة، حوالي 15 م.ب)...');
    const worker = await Tesseract.createWorker('ara', 1, {
      workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0'
    });

    const pages = [];
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      for (let i = start; i <= end; i++) {
        if (onStatus) onStatus('قراءة ضوئية للصفحة ' + i + ' من ' + end + '...');
        const page = await doc.getPage(i);
        const viewport = page.getViewport({ scale: 2 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const { data: imgData } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = await worker.recognize(imgData);
        pages.push({ num: i, text: (result.data.text || '').trim(), ocr: true });
        page.cleanup();
        if (onProgress) onProgress(i - start + 1, end - start + 1);
        await new Promise(r => setTimeout(r, 0));
      }
    } finally {
      await worker.terminate();
      doc.destroy();
    }
    return { pages, total };
  }

  /* تصنيف حالة النص بعد الاستخراج (يُستخدم في extractBook و ocrBook):
     - كل الصفحات فارغة (بعد trim) → no_text: كتاب مصوَّر بلا نص، لن يدخل البحث
     - أقل من نصف الصفحات فيها نص → done مع partialText=true و textPages = الصفحات غير الفارغة فقط
     - وإلا → done و textPages = عدد الصفحات غير الفارغة */
  function classifyTextPages(meta, pages, extra) {
    const list = Array.isArray(pages) ? pages : [];
    const nonEmpty = list.filter(p => p && typeof p.text === 'string' && p.text.trim()).length;
    const out = Object.assign({}, meta, extra || {});
    delete out.partialText;
    if (!list.length || nonEmpty === 0) {
      out.extractionStatus = 'no_text';
      out.textPages = 0;
    } else if (nonEmpty * 2 < list.length) {
      out.extractionStatus = 'done';
      out.textPages = nonEmpty;
      out.partialText = true;
    } else {
      out.extractionStatus = 'done';
      out.textPages = nonEmpty;
    }
    return out;
  }

  /* ================= واجهة الاستخراج العامة ================= */

  /* استخراج (أو إكمال) نص كتاب وحفظه محلياً */
  async function extractBook(book, opts) {
    opts = opts || {};
    const onProgress = opts.onProgress || (() => {});
    const onStatus = opts.onStatus || null;
    const existing = await Texts.get(book.id);
    const existingPages = existing ? existing.pages : [];

    let result;
    if (book.format === 'pdf') result = await extractPdfPages(book.blob, opts.from, opts.to, onProgress);
    else if (book.format === 'docx') result = await extractDocxPages(book.blob, onProgress);
    else if (book.format === 'epub') result = await extractEpubPages(book.blob, onProgress);
    else throw new Error('صيغة غير مدعومة للاستخراج');

    const pages = mergePages(existingPages, result.pages);
    const covered = countCovered(pages, result.total);
    const doc = {
      bookId: book.id,
      pages,
      totalPages: result.total,
      logicalPages: !!result.logicalPages,
      hasRealPages: book.format === 'pdf',
      status: covered >= result.total ? 'full' : 'partial',
      updatedAt: Date.now()
    };
    await Texts.put(doc);

    const b = { ...book };
    b.meta = classifyTextPages(book.meta, pages);
    await Store.put(STORES.BOOKS, b);
    return doc;
  }

  async function ocrBook(book, opts) {
    opts = opts || {};
    const result = await ocrPdfPages(book.blob, opts.from, opts.to,
      opts.onProgress || (() => {}), opts.onStatus || null);
    const existing = await Texts.get(book.id);
    const pages = mergePages(existing ? existing.pages : [], result.pages);
    const covered = countCovered(pages, result.total);
    const doc = {
      bookId: book.id,
      pages,
      totalPages: result.total,
      logicalPages: false,
      hasRealPages: true,
      status: covered >= result.total ? 'full' : 'partial',
      updatedAt: Date.now()
    };
    await Texts.put(doc);
    const b = { ...book };
    b.meta = classifyTextPages(book.meta, pages, { ocrUsed: true });
    await Store.put(STORES.BOOKS, b);
    return doc;
  }

  function countCovered(pages, total) {
    const set = new Set(pages.map(p => p.num));
    let n = 0;
    for (let i = 1; i <= total; i++) if (set.has(i)) n++;
    return n;
  }

  /* حالة استخراج كتاب: بلا نص / جزئي / كامل */
  async function getTextStatus(bookId) {
    const doc = await Texts.get(bookId);
    if (!doc) return { status: 'none' };
    return { status: doc.status, pages: doc.pages.length, totalPages: doc.totalPages, logicalPages: doc.logicalPages };
  }

  async function getTextDoc(bookId) { return Texts.get(bookId); }

  async function deleteTexts(bookId) {
    try { await Texts.delete(bookId); } catch (e) { /* المخزن غير مهيأ بعد */ }
  }

  window.ILSExtract = {
    Texts, stripHtml, splitIntoChunks, parsePageRange, mergePages,
    parseContainerPath, parseOpf, resolveOpfPath,
    loadPdfJs, loadJsZip, loadMammoth,
    extractBook, ocrBook, getTextStatus, getTextDoc, deleteTexts, classifyTextPages
  };
})();
