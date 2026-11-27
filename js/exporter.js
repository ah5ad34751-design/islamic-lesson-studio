/* مصنع الدروس والمحاضرات — وحدة إخراج الملفات (المرحلة G) */
(function () {
  'use strict';
  const { Store, Utils } = window.ILS || {};
  const escapeHtml = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  let _t5 = null;
  function toast(msg, ok) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (ok === false ? ' err' : '');
    clearTimeout(_t5);
    _t5 = setTimeout(() => { el.className = 'toast'; }, 3000);
  }

  const EXPORT_TEMPLATES = {
    scholarly: { label: 'قالب درس علمي موثق', version: 'teacher' },
    lecture: { label: 'قالب محاضرة', version: 'lecture' },
    students: { label: 'قالب درس للطلاب', version: 'students' },
    research: { label: 'قالب بحث موثق', version: 'teacher' },
    transcript: { label: 'قالب تفريغ محاضرة', version: 'transcript' }
  };

  function sanitizeFilename(name) {
    return String(name || 'export').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 80) || 'export';
  }

  /* ---------- DOCX ---------- */
  function escapeXml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  function paraXml(text, o) {
    o = o || {};
    const ind = o.ind ? '<w:ind w:left="560" w:right="200"/>' : '<w:ind w:right="200"/>';
    return '<w:p><w:pPr><w:bidi/><w:jc w:val="right"/>' + ind +
      '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr>' +
      '<w:r><w:rPr>' + (o.bold ? '<w:b/>' : '') + '<w:rtl/><w:rFonts w:cs="Arial"/>' +
      '<w:sz w:val="' + (o.sz || 28) + '"/><w:szCs w:val="' + (o.sz || 28) + '"/></w:rPr>' +
      '<w:t xml:space="preserve">' + escapeXml(text) + '</w:t></w:r></w:p>';
  }

  function buildDocumentXml(blocks, opts) {
    opts = opts || {};
    let body = '';
    blocks.forEach(b => {
      if (b.t === 'h1') body += paraXml(b.text, { sz: 40, bold: true });
      else if (b.t === 'h2') body += paraXml(b.text, { sz: 32, bold: true });
      else if (b.t === 'transition') body += paraXml('◆ ' + b.text, { sz: 24 });
      else if (b.t === 'bullets') (b.items || []).forEach(it => body += paraXml('• ' + it, { sz: 28 }));
      else if (b.t === 'quote') {
        body += paraXml(b.text, { sz: 28, ind: true });
        if (b.src) body += paraXml('[' + b.src + ']', { sz: 22, ind: true });
      } else body += paraXml(b.text || '', { sz: 28 });
    });
    const title = opts.title ? paraXml(opts.title, { sz: 40, bold: true }) : '';
    const sectPr = '<w:sectPr><w:bidi/><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      title + body + sectPr + '</w:body></w:document>';
  }

  async function buildDocx(blocks, opts, JSZipImpl) {
    if (!JSZipImpl) throw new Error('مكتبة JSZip غير متاحة — يحتاج التصدير اتصالاً أو تحميل المكتبة.');
    const zip = new JSZipImpl();
    zip.file('[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>');
    zip.folder('_rels').file('.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>');
    zip.folder('word').file('document.xml', buildDocumentXml(blocks, opts));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  /* ---------- HTML للطباعة (PDF) ---------- */
  function buildExportHtml(blocks, opts) {
    opts = opts || {};
    let body = '';
    blocks.forEach(b => {
      if (b.t === 'h1') body += '<h1>' + escapeHtml(b.text) + '</h1>';
      else if (b.t === 'h2') body += '<h2>' + escapeHtml(b.text) + '</h2>';
      else if (b.t === 'transition') body += '<p class="tr">◆ ' + escapeHtml(b.text) + '</p>';
      else if (b.t === 'bullets') body += '<ul>' + (b.items || []).map(i => '<li>' + escapeHtml(i) + '</li>').join('') + '</ul>';
      else if (b.t === 'quote') {
        body += '<blockquote>' + escapeHtml(b.text) + (b.src ? '<span class="src">[' + escapeHtml(b.src) + ']</span>' : '') + '</blockquote>';
      } else body += '<p>' + escapeHtml(b.text || '') + '</p>';
    });
    return '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8">' +
      '<title>' + escapeHtml(opts.title || 'مستند') + '</title><style>' +
      '@page { margin: 2cm; }' +
      'body { font-family: "Amiri","Traditional Arabic",Arial,sans-serif; direction: rtl; text-align: right; line-height: 1.9; color: #111; }' +
      'h1,h2 { page-break-after: avoid; }' +
      'blockquote { border-inline-start: 4px solid #888; margin-inline-start: 0; padding-inline-start: 12px; background: #fafafa; }' +
      '.src { display: block; font-size: .8em; color: #555; }' +
      '.tr { color: #445; }' +
      '</style></head><body>' + body + '</body></html>';
  }

  function printDocument(html) {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(html);
      doc.close();
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) { /* بيئة بلا طباعة (اختبار) */ }
      setTimeout(() => { try { iframe.remove(); } catch (e2) {} }, 1500);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- TXT ---------- */
  function buildTxt(blocks) {
    const lines = [];
    blocks.forEach(b => {
      if (b.t === 'h1') lines.push('═══ ' + b.text + ' ═══', '');
      else if (b.t === 'h2') lines.push('── ' + b.text + ' ──', '');
      else if (b.t === 'transition') lines.push('◆ ' + b.text, '');
      else if (b.t === 'bullets') (b.items || []).forEach(it => lines.push('• ' + it));
      else if (b.t === 'quote') {
        lines.push('«' + b.text + '»');
        if (b.src) lines.push('[المصدر: ' + b.src + ']');
        lines.push('');
      } else lines.push(b.text || '', '');
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* ---------- تفريغ المحاضرات ---------- */
  function buildTranscriptBlocks(raw, title) {
    if (!raw || !String(raw).trim()) throw new Error('النص فارغ — الصق تفريغ المحاضرة أولاً.');
    const blocks = [];
    if (title && title.trim()) blocks.push({ t: 'h1', text: title.trim() });
    const paras = String(raw).replace(/\r\n/g, '\n').split(/\n\s*\n/).map(p => p.split('\n').map(s => s.trim()).filter(Boolean).join(' ')).filter(Boolean);
    paras.forEach((p, i) => blocks.push({ t: 'p', text: (i + 1) + ') ' + p }));
    return blocks;
  }

  /* ---------- التقييم العلمي ---------- */
  function normalizeAr(s) {
    return String(s || '').replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  }

  function evaluateLesson(lesson) {
    const doc = lesson && lesson.content && lesson.content.doc;
    if (!doc || !doc.axes || !doc.axes.length) {
      throw new Error('الدرس لم يُبنَ بعد — ابنِه من قسم «كتابة الدرس» أولاً.');
    }
    const items = [];
    const add = (name, ok, warn, note) => items.push({ name, status: ok ? 'ok' : (warn ? 'warn' : 'bad'), note: note || '' });

    const axesOk = doc.axes.every(ax => ax.title && ax.quotes && ax.quotes.length);
    add('اكتمال المحاور', axesOk, !axesOk && doc.axes.some(ax => ax.title),
      axesOk ? 'كل محور له عنوان ونقول.' : 'يوجد محور بلا عنوان أو بلا نقول معتمدة.');

    let totalQ = 0, docQ = 0;
    doc.axes.forEach(ax => (ax.quotes || []).forEach(q => {
      totalQ++;
      if (q.source && q.source.bookName && q.source.pageNum) docQ++;
    }));
    const docPct = totalQ ? Math.round(100 * docQ / totalQ) : 0;
    add('قوة التوثيق', docPct >= 90, docPct >= 50,
      'النقول الموثقة بكتاب وصفحة: ' + docQ + ' من ' + totalQ + ' (' + docPct + '%).');

    const books = new Set();
    doc.axes.forEach(ax => (ax.quotes || []).forEach(q => { if (q.source && q.source.bookName) books.add(q.source.bookName); }));
    add('تنوع المصادر', books.size >= 2, books.size === 1,
      'عدد الكتب المستخدمة: ' + books.size + '.');

    const trOk = doc.axes.length <= 1 || doc.transitions.filter(t => t && t.text).length >= doc.axes.length - 1;
    const anOk = doc.axes.filter(ax => ax.analysis).length >= Math.ceil(doc.axes.length / 2);
    add('جودة الترابط', trOk && anOk, trOk || anOk,
      trOk && anOk ? 'انتقالات وشرح موجزان.' : 'ينقص بعض الانتقالات بين المحاور أو الشرح والتحليل.');

    const seen = new Map();
    let dup = 0;
    doc.axes.forEach(ax => (ax.quotes || []).forEach(q => {
      const k = normalizeAr(q.text).slice(0, 80);
      if (seen.has(k)) dup++;
      else seen.set(k, 1);
    }));
    add('التكرار', dup === 0, dup === 0,
      dup ? 'يوجد ' + dup + ' نقل مكرر.' : 'لا تكرار في النقول.');

    let claims = 0;
    doc.axes.forEach(ax => (ax.quotes || []).forEach(q => {
      if (!q.source || !q.source.bookName) claims++;
    }));
    add('ادعاءات بلا أدلة', claims === 0, claims === 0,
      claims ? 'يوجد نقل بلا اسم كتاب — لا يصح نسبته لأحد.' : 'كل النقول مرتبطة بمصدر.');

    add('مناسبة المادة للفئة', true, !!(lesson.plan && lesson.plan.audience),
      lesson.plan && lesson.plan.audience ? 'الفئة المستهدفة: ' + lesson.plan.audience + ' — التقدير النهائي لك.' : 'لم تُحدَّد الفئة في الخطة — راجعها بنفسك.');

    const hasApps = lesson.plan && lesson.plan.applications && lesson.plan.applications.length;
    const hasBenefits = doc.axes.some(ax => (ax.quotes || []).some(q => q.kind === 'benefit'));
    add('التوازن العلمي/التربوي', hasApps && hasBenefits, hasApps || hasBenefits,
      hasApps ? 'يوجد تطبيقات وفوائد.' : 'ينقص التطبيقات العملية في الخطة.');

    add('التطبيقات العملية', !!hasApps, !!hasApps,
      hasApps ? 'عدد التطبيقات: ' + lesson.plan.applications.length + '.' : 'لا توجد تطبيقات عملية في الخطة.');

    const oks = items.filter(i => i.status === 'ok').length;
    const warns = items.filter(i => i.status === 'warn').length;
    let score = Math.round(100 * (oks + 0.5 * warns) / items.length);
    let capped = false;
    let note = '';
    if (docPct < 100) {
      score = Math.min(score, 69);
      capped = true;
      note = 'خُفِّضت العلامة إلى ' + score + ' لأن المراجع غير مكتملة (' + docPct + '% موثقة بكتاب وصفحة). أكمل أرقام الصفحات ثم أعد التقييم.';
    }
    const grade = score >= 85 ? 'ممتاز' : score >= 70 ? 'جيد' : score >= 50 ? 'يحتاج مراجعة' : 'غير مكتمل';
    return { score, grade, capped, note, items };
  }

  /* ---------- تحميل JSZip ---------- */
  function loadJsZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
      s.onload = () => window.JSZip ? res(window.JSZip) : rej(new Error('JSZip لم يُحمَّل.'));
      s.onerror = () => rej(new Error('تعذر تحميل مكتبة JSZip من الشبكة — تحقق من اتصالك.'));
      document.head.appendChild(s);
    });
  }

  /* ---------- تنزيل ---------- */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 500);
  }

  /* ---------- واجهة القسم ---------- */
  function currentLessonId() {
    const m = (location.hash || '').match(/[?&]lesson=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function refreshPicker() {
    const sel = document.getElementById('expLesson');
    if (!sel || !Store) return;
    try {
      const lessons = await Store.all(Store.STORES.LESSONS);
      const built = lessons.filter(l => l.content && l.content.doc);
      const prev = currentLessonId() || sel.value;
      sel.innerHTML = built.length
        ? built.map(l => '<option value="' + l.id + '">' + escapeHtml(l.title || 'بدون عنوان') + '</option>').join('')
        : '<option value="">لا توجد دروس مبنية — ابنِ درساً أولاً</option>';
      if (prev && built.some(l => l.id === prev)) sel.value = prev;
    } catch (e) {
      sel.innerHTML = '<option value="">تعذر تحميل الدروس</option>';
    }
  }

  function loadLesson() {
    const sel = document.getElementById('expLesson');
    const msg = document.getElementById('expMsg');
    if (!sel || !sel.value) {
      if (msg) msg.textContent = 'اختر درساً مبنياً أولاً — أو ابنِ درساً من قسم «كتابة الدرس».';
      return null;
    }
    return Store.get(Store.STORES.LESSONS, sel.value);
  }

  function getBlocksFor(lesson, templateKey) {
    const tpl = EXPORT_TEMPLATES[templateKey];
    if (!tpl) throw new Error('قالب غير معروف.');
    if (tpl.version === 'transcript') {
      const raw = (document.getElementById('transcriptInput') || {}).value || '';
      const title = (document.getElementById('transcriptTitle') || {}).value || '';
      return { blocks: buildTranscriptBlocks(raw, title), title: title || 'تفريغ محاضرة' };
    }
    const v = window.ILSVersions.buildVersionBlocks(lesson, tpl.version);
    return { blocks: v.blocks, title: lesson.title || 'درس' };
  }

  function recordExport(lesson, kind, filename) {
    try {
      lesson.history = lesson.history || [];
      lesson.history.push({ at: Date.now(), note: 'تصدير ' + kind + ' (' + filename + ')' });
      return Store.put(Store.STORES.LESSONS, lesson);
    } catch (e) { return Promise.resolve(); }
  }

  async function doExport(kind) {
    const msg = document.getElementById('expMsg');
    const set = (t) => { if (msg) msg.textContent = t; };
    try {
      const templateKey = (document.getElementById('expTemplate') || {}).value || 'scholarly';
      if (EXPORT_TEMPLATES[templateKey] && EXPORT_TEMPLATES[templateKey].version === 'transcript') {
        const raw = (document.getElementById('transcriptInput') || {}).value || '';
        if (!raw.trim()) { set('الصق نص التفريغ أولاً في صندوق تفريغ المحاضرة.'); return; }
      }
      const lesson = await loadLesson();
      if (!lesson) return;
      const { blocks, title } = getBlocksFor(lesson, templateKey);
      const fname = sanitizeFilename(title);
      set('جارٍ التجهيز…');
      if (kind === 'txt') {
        const txt = buildTxt(blocks);
        downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), fname + '.txt');
        toast('نُزِّل الملف النصي ✅');
        await recordExport(lesson, 'TXT', fname + '.txt');
      } else if (kind === 'docx') {
        const JSZipImpl = await loadJsZip();
        const bytes = await buildDocx(blocks, { title }, JSZipImpl);
        downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), fname + '.docx');
        toast('نُزِّل ملف Word ✅');
        await recordExport(lesson, 'Word', fname + '.docx');
      } else if (kind === 'pdf') {
        const html = buildExportHtml(blocks, { title });
        const ok = printDocument(html);
        toast(ok ? 'فُتحت نافذة الطباعة — اختر «حفظ كـ PDF» من قائمة الطباعة.' : 'تعذر فتح الطباعة في هذا المتصفح.', ok);
        await recordExport(lesson, 'PDF', fname + '.pdf');
      }
      set('تم. سجل التصدير محفوظ في تاريخ الدرس.');
      refreshPreview(lesson, templateKey);
    } catch (e) {
      set('خطأ: ' + (e && e.message ? e.message : e));
      toast('فشل التصدير', false);
    }
  }

  function refreshPreview(lesson, templateKey) {
    const box = document.getElementById('expPreview');
    if (!box || !lesson) return;
    try {
      const { blocks } = getBlocksFor(lesson, templateKey);
      box.innerHTML = blocks.map(b => {
        if (b.t === 'h1') return '<h3>' + escapeHtml(b.text) + '</h3>';
        if (b.t === 'h2') return '<h4>' + escapeHtml(b.text) + '</h4>';
        if (b.t === 'transition') return '<p class="tr">◆ ' + escapeHtml(b.text) + '</p>';
        if (b.t === 'bullets') return '<ul>' + (b.items || []).map(i => '<li>' + escapeHtml(i) + '</li>').join('') + '</ul>';
        if (b.t === 'quote') return '<blockquote>' + escapeHtml(b.text) + (b.src ? '<span class="src">[' + escapeHtml(b.src) + ']</span>' : '') + '</blockquote>';
        return '<p>' + escapeHtml(b.text || '') + '</p>';
      }).join('');
    } catch (e) {
      box.innerHTML = '<p class="muted">' + escapeHtml(e.message || e) + '</p>';
    }
  }

  function runEvaluation() {
    const box = document.getElementById('expEval');
    const msg = document.getElementById('expMsg');
    try {
      const lesson = document.getElementById('expLesson').value;
      if (!lesson) { if (msg) msg.textContent = 'اختر درساً مبنياً أولاً.'; return; }
      Store.get(Store.STORES.LESSONS, lesson).then(l => {
        const r = evaluateLesson(l);
        if (box) box.innerHTML =
          '<div class="eval-score">' + r.score + ' / 100 — ' + escapeHtml(r.grade) + '</div>' +
          (r.capped ? '<p class="eval-cap">⚠️ ' + escapeHtml(r.note) + '</p>' : '') +
          r.items.map(i => '<div class="eval-item eval-' + i.status + '">' +
            (i.status === 'ok' ? '✅' : i.status === 'warn' ? '⚠️' : '❌') + ' ' +
            escapeHtml(i.name) + (i.note ? ' — <span class="muted">' + escapeHtml(i.note) + '</span>' : '') + '</div>').join('');
      }).catch(e => { if (box) box.textContent = 'خطأ: ' + (e.message || e); });
    } catch (e) {
      if (box) box.textContent = 'خطأ: ' + (e.message || e);
    }
  }

  function toggleTranscriptMode() {
    const tpl = (document.getElementById('expTemplate') || {}).value;
    const box = document.getElementById('transcriptBox');
    if (box) box.hidden = tpl !== 'transcript';
  }

  function buildTranscriptPreview() {
    const box = document.getElementById('transcriptPreview');
    try {
      const raw = document.getElementById('transcriptInput').value;
      const title = document.getElementById('transcriptTitle').value;
      const blocks = buildTranscriptBlocks(raw, title);
      if (box) box.innerHTML = blocks.map(b => b.t === 'h1' ? '<h3>' + escapeHtml(b.text) + '</h3>' : '<p>' + escapeHtml(b.text) + '</p>').join('');
    } catch (e) {
      if (box) box.textContent = e.message || String(e);
    }
  }

  async function init() {
    const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    on('expWordBtn', 'click', () => doExport('docx'));
    on('expPdfBtn', 'click', () => doExport('pdf'));
    on('expTxtBtn', 'click', () => doExport('txt'));
    on('expEvalBtn', 'click', runEvaluation);
    on('transcriptBuildBtn', 'click', buildTranscriptPreview);
    on('expTemplate', 'change', toggleTranscriptMode);
    on('expLesson', 'change', refreshPreviewFromPicker);
    return refreshPicker();
  }

  function refreshPreviewFromPicker() {
    const sel = document.getElementById('expLesson');
    const tpl = (document.getElementById('expTemplate') || {}).value || 'scholarly';
    if (!sel || !sel.value) { const b = document.getElementById('expPreview'); if (b) b.innerHTML = ''; return; }
    Store.get(Store.STORES.LESSONS, sel.value).then(l => refreshPreview(l, tpl)).catch(() => {});
  }

  window.ILSExporter = {
    init, refreshPicker,
    EXPORT_TEMPLATES,
    buildExportHtml, buildDocumentXml, buildDocx, buildTxt,
    buildTranscriptBlocks, evaluateLesson, downloadBlob
  };
})();
