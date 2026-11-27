/* مصنع الدروس والمحاضرات — التطبيق: التوجيه، التنقل، التهيئة */
(function () {
  'use strict';

  const ROUTES = ['dashboard', 'library', 'new-lesson', 'lecture', 'collect', 'benefits',
    'evidence', 'axes', 'write', 'qa', 'export', 'archive', 'settings'];
  const TITLES = {
    dashboard: 'لوحة التحكم', library: 'مكتبتي العلمية', 'new-lesson': 'إنشاء درس جديد',
    lecture: 'إنشاء محاضرة', collect: 'جمع المادة العلمية', benefits: 'مختبر الفوائد والنقول',
    evidence: 'مكتبة الشواهد والقصص', axes: 'بناء المحاور', write: 'كتابة الدرس',
    qa: 'الأسئلة والأنشطة', export: 'إخراج الملفات', archive: 'أرشيف الدروس', settings: 'الإعدادات'
  };

  function currentRoute() {
    const hash = location.hash.replace(/^#\//, '').split('?')[0];
    return ROUTES.includes(hash) ? hash : 'dashboard';
  }

  async function render() {
    if (window.ILSReader && window.ILSReader.isReaderRoute()) {
      document.querySelectorAll('.view').forEach(v => { v.hidden = true; });
      document.querySelectorAll('[data-route]').forEach(a => a.classList.remove('active'));
      document.title = 'قارئ الكتاب — مصنع الدروس والمحاضرات';
      closeNav();
      document.getElementById('view-read').hidden = false;
      const opened = await window.ILSReader.openFromHash();
      if (opened) return;
      location.hash = '#/library';
      return;
    }
    const route = currentRoute();
    document.querySelectorAll('.view').forEach(v => { v.hidden = true; });
    const view = document.getElementById('view-' + route);
    if (view) view.hidden = false;
    document.querySelectorAll('[data-route]').forEach(a =>
      a.classList.toggle('active', a.dataset.route === route));
    document.title = TITLES[route] + ' — مصنع الدروس والمحاضرات';
    closeNav();
    window.scrollTo({ top: 0 });
    if (route === 'archive') window.ILSLessons.renderArchive(document.getElementById('lessonSearch')?.value || '');
  }

  /* ---------- التنقل ---------- */
  const navEl = document.getElementById('sideNav');
  const overlay = document.getElementById('overlay');
  const navToggle = document.getElementById('navToggle');

  function openNav() {
    navEl.classList.add('open');
    overlay.hidden = false;
    requestAnimationFrame(() => overlay.classList.add('show'));
    navToggle.setAttribute('aria-expanded', 'true');
  }
  function closeNav() {
    if (!navEl.classList.contains('open')) return;
    navEl.classList.remove('open');
    overlay.classList.remove('show');
    setTimeout(() => { overlay.hidden = true; }, 200);
    navToggle.setAttribute('aria-expanded', 'false');
  }

  navToggle.addEventListener('click', () =>
    navEl.classList.contains('open') ? closeNav() : openNav());
  overlay.addEventListener('click', closeNav);
  document.getElementById('navList').addEventListener('click', closeNav);

  /* ---------- الإعدادات: المساحة والتصدير والحذف ---------- */
  async function renderStorageInfo() {
    const el = document.getElementById('storageInfo');
    if (!el) return;
    const est = await window.ILSLibrary.getStorageEstimate();
    if (!est) { el.textContent = 'متصفحك لا يوفر تقديراً للمساحة، لكن بياناتك محفوظة محلياً.'; return; }
    el.innerHTML = `المستخدم: <strong>${window.ILS.formatBytes(est.usage || 0)}</strong>` +
      (est.quota ? ` من المتاح تقريباً <strong>${window.ILS.formatBytes(est.quota)}</strong>` : '');
  }

  document.getElementById('exportDataBtn')?.addEventListener('click', async () => {
    const books = await window.ILS.Store.all(window.ILS.Store.STORES.BOOKS);
    const lessons = await window.ILS.Store.all(window.ILS.Store.STORES.LESSONS);
    const benefits = await window.ILS.Store.all(window.ILS.Store.STORES.BENEFITS);
    const evidences = await window.ILS.Store.all(window.ILS.Store.STORES.EVIDENCES);
    const data = {
      app: 'islamic-lesson-studio', exportedAt: new Date().toISOString(),
      note: 'هذا فهرس البيانات فقط؛ ملفات الكتب الفعلية تبقى في متصفحك.',
      books: books.map(b => ({ id: b.id, name: b.name, author: b.author, category: b.category, format: b.format, size: b.size, addedAt: b.addedAt })),
      lessons, benefits, evidences
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'بياناتي-مصنع-الدروس.json');
  });

  document.getElementById('wipeDataBtn')?.addEventListener('click', async () => {
    if (!confirm('سيتم حذف جميع الكتب والدروس والإعدادات من متصفحك نهائياً. هل أنت متأكد؟')) return;
    if (!confirm('تأكيد أخير: لا يمكن التراجع عن هذه الخطوة. هل تريد المتابعة؟')) return;
    await window.ILS.Store.clear(window.ILS.Store.STORES.BOOKS);
    await window.ILS.Store.clear(window.ILS.Store.STORES.LESSONS);
    await window.ILS.Store.clear(window.ILS.Store.STORES.SETTINGS);
    await window.ILS.Store.clear(window.ILS.Store.STORES.BENEFITS);
    await window.ILS.Store.clear(window.ILS.Store.STORES.EVIDENCES);
    await window.ILSLibrary.refresh();
    await window.ILSLessons.refresh();
    if (window.ILSBenefits) await window.ILSBenefits.refreshPicker();
    if (window.ILSEvidence) await window.ILSEvidence.refreshPicker();
    renderDashboard();
    toast('تم حذف جميع البيانات المحلية');
  });

  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 3000);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ---------- لوحة التحكم ---------- */
  async function renderDashboard() {
    const books = await window.ILSLibrary.refresh();
    const lessons = await window.ILSLessons.refresh();
    const est = await window.ILSLibrary.getStorageEstimate();
    window.ILSLessons.renderDashboardStats({
      books: books.length,
      lessons: lessons.length,
      storage: est ? window.ILS.formatBytes(est.usage || 0) : '—'
    });
    window.ILSLessons.renderRecentLessons();
  }

  /* ---------- التهيئة ---------- */
  window.ILSApp = { renderDashboard, renderStorageInfo };

  window.addEventListener('hashchange', () => {
    if (currentRoute() === 'collect') window.ILSCollect.refreshPicker();
    if (currentRoute() === 'benefits' && window.ILSBenefits) window.ILSBenefits.refreshPicker();
    if (currentRoute() === 'evidence' && window.ILSEvidence) window.ILSEvidence.refreshPicker();
    if (currentRoute() === 'axes' && window.ILSPlanner) window.ILSPlanner.refreshPicker();
    if (currentRoute() === 'write' && window.ILSCompose) window.ILSCompose.refreshPicker();
    if (currentRoute() === 'qa' && window.ILSQuestions) window.ILSQuestions.refreshPicker();
    if (currentRoute() === 'export' && window.ILSExporter) window.ILSExporter.refreshPicker();
    render();
  });
  document.addEventListener('ils:lessons-changed', () => {
    window.ILSLessons.refresh().then(() => {
      if (currentRoute() === 'archive') window.ILSLessons.renderArchive(document.getElementById('lessonSearch')?.value || '');
    });
  });

  Promise.all([window.ILSLibrary.init(), window.ILSLessons.init(), window.ILSCollect.init(),
    window.ILSBenefits.init(), window.ILSEvidence.init(),
    window.ILSAi.init(),
    window.ILSPlanner.init(), window.ILSCompose.init(),
    window.ILSQuestions.init(), window.ILSVersions.init(), window.ILSExporter.init(),
    window.ILSReader.init()])
    .then(() => renderDashboard())
    .then(render)
    .catch(err => {
      console.error(err);
      render();
      const box = document.createElement('div');
      box.className = 'phase-box pending';
      box.innerHTML = '<strong>تعذر تشغيل التخزين المحلي</strong>: ' +
        String((err && (err.name ? err.name + ': ' : '') + err.message) || err) +
        '. جرّب: حدّث الصفحة، أغلق نوافذ المتصفح الأخرى لهذا الموقع، وتأكد أنك لست في وضع التصفح الخاص.';
      document.getElementById('main').prepend(box);
    });
})();
