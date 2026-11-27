/* مصنع الدروس والمحاضرات — مشاريع الدروس: النموذج، الأرشيف، لوحة التحكم */
(function () {
  'use strict';
  const { Store, formatBytes, formatDate, LESSON_TYPES, AUDIENCES } = window.ILS;

  let cache = [];

  async function refresh() {
    cache = await Store.all(Store.STORES.LESSONS);
    cache.sort((a, b) => b.createdAt - a.createdAt);
    return cache;
  }

  /* ================= النموذج ================= */

  function fillBooksPicker() {
    const box = document.getElementById('lessonBooksPicker');
    if (!box) return;
    window.ILSLibrary.refresh().then(books => {
      if (!books.length) {
        box.innerHTML = '<p class="hint">لا توجد كتب في المكتبة بعد. <a href="#/library">أضف كتباً أولاً</a>.</p>';
        return;
      }
      const selected = new Set(window.ILSLibrary.currentFiltered ? [] : []);
      box.innerHTML = books.map(b => `
        <label class="book-check">
          <input type="checkbox" name="sourceBook" value="${b.id}">
          <span>${escapeHtml(b.name)} <span class="badge gray">${b.format.toUpperCase()}</span></span>
        </label>`).join('');
      box.addEventListener('change', syncGlobalSelection);
      void selected;
    });
  }

  /* مزامنة اختيار الكتب في النموذج مع تحديد المكتبة العام */
  async function syncGlobalSelection() {
    const checked = Array.from(document.querySelectorAll('#lessonBooksPicker input[name="sourceBook"]:checked'))
      .map(i => i.value);
    window.ILSLibrary._setSelectedForTest(checked);
    await Store.putSetting('selectedBookIds', checked);
  }

  async function submitForm(e) {
    e.preventDefault();
    const form = e.target;
    const msg = document.getElementById('lessonFormMsg');
    const data = new FormData(form);
    const title = (data.get('title') || '').trim();
    const type = data.get('type');
    msg.className = 'form-msg';

    if (!title) { msg.textContent = '⚠️ أدخل عنوان الدرس أولاً.'; msg.classList.add('err'); return; }
    if (!type) { msg.textContent = '⚠️ اختر نوع الدرس.'; msg.classList.add('err'); return; }

    const sourceBookIds = Array.from(document.querySelectorAll('#lessonBooksPicker input[name="sourceBook"]:checked')).map(i => i.value);
    const lesson = {
      id: window.ILS.uuid(),
      title,
      topic: (data.get('topic') || '').trim(),
      type,
      audience: data.get('audience') || 'general',
      duration: data.get('duration') || '30',
      detailLevel: data.get('detailLevel') || 'medium',
      materialType: data.get('materialType') || 'mixed',
      expectedAxes: clampInt(data.get('expectedAxes'), 1, 12, 4),
      wantedBenefits: clampInt(data.get('wantedBenefits'), 0, 30, 5),
      style: data.get('style') || 'academic',
      sourceBookIds,
      status: 'draft_project',
      plan: null, benefits: [], evidence: [], content: null, questions: null,
      history: [{ at: Date.now(), note: 'إنشاء مشروع الدرس' }],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    try {
      await Store.put(Store.STORES.LESSONS, lesson);
      msg.textContent = `✔ تم حفظ مشروع الدرس «${title}» في أرشيفك. ستبني عليه الخطط والمواد في المراحل القادمة.`;
      msg.classList.add('ok');
      form.reset();
      await refresh();
      document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
      if (window.ILSApp) window.ILSApp.renderDashboard();
    } catch (err) {
      msg.textContent = 'تعذر الحفظ: ' + (err && err.message || err);
      msg.classList.add('err');
    }
  }

  function clampInt(v, min, max, dflt) {
    const n = parseInt(v, 10);
    if (isNaN(n)) return dflt;
    return Math.min(max, Math.max(min, n));
  }

  /* ================= الأرشيف ================= */

  function renderArchive(filter) {
    const list = document.getElementById('archiveList');
    const empty = document.getElementById('archiveEmpty');
    if (!list) return;
    const q = (filter || '').trim().toLowerCase();
    const items = cache.filter(l => !q || (l.title || '').toLowerCase().includes(q) || (l.topic || '').toLowerCase().includes(q));
    empty.hidden = items.length > 0;
    list.innerHTML = items.map(lessonCard).join('');
    list.querySelectorAll('.act-del-lesson').forEach(btn =>
      btn.addEventListener('click', async () => {
        const l = cache.find(x => x.id === btn.dataset.id);
        if (!l || !confirm(`حذف مشروع «${l.title}» نهائياً؟`)) return;
        await Store.delete(Store.STORES.LESSONS, l.id);
        await refresh();
        renderArchive(document.getElementById('lessonSearch').value);
        document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
        if (window.ILSApp) window.ILSApp.renderDashboard();
        toast('تم حذف المشروع');
      }));
    list.querySelectorAll('.act-dup-lesson').forEach(btn =>
      btn.addEventListener('click', async () => {
        const l = cache.find(x => x.id === btn.dataset.id);
        if (!l) return;
        const copy = JSON.parse(JSON.stringify(l));
        copy.id = window.ILS.uuid();
        copy.title = l.title + ' — نسخة جديدة';
        copy.status = 'draft_project';
        copy.createdAt = Date.now();
        copy.updatedAt = Date.now();
        copy.history = [{ at: Date.now(), note: 'استنساخ من: ' + l.title }];
        await Store.put(Store.STORES.LESSONS, copy);
        await refresh();
        renderArchive(document.getElementById('lessonSearch').value);
        document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
        if (window.ILSApp) window.ILSApp.renderDashboard();
        toast('تم إنشاء نسخة قابلة للتعديل');
      }));
  }

  function lessonCard(l) {
    const nBooks = (l.sourceBookIds || []).length;
    return `
    <article class="card">
      <div class="card-top">
        <div style="flex:1;min-width:0">
          <div class="card-title">${escapeHtml(l.title)}</div>
          <div class="card-sub">${LESSON_TYPES[l.type] || l.type} · ${AUDIENCES[l.audience] || l.audience} · ${l.duration} دقيقة</div>
        </div>
        <span class="badge">مشروع</span>
      </div>
      <div class="card-meta">
        <span>📅 ${formatDate(l.createdAt)}</span>
        <span>📚 ${(nBooks ? nBooks + ' مصدر محدد' : 'بلا مصادر محددة بعد')}</span>
        <span>🧭 ${l.expectedAxes} محاور متوقعة</span>
      </div>
      ${l.topic ? `<p class="hint" style="margin-top:8px">${escapeHtml(l.topic).slice(0, 180)}${l.topic.length > 180 ? '…' : ''}</p>` : ''}
      <div class="card-actions">
        <a class="btn btn-primary btn-sm" href="#/axes?lesson=${l.id}">🧭 الخطة والمحاور</a>
        ${l.plan && l.plan.approved ? `<a class="btn btn-secondary btn-sm" href="#/write?lesson=${l.id}">📝 كتابة الدرس</a>` : ''}
        ${l.content && l.content.doc ? `<a class="btn btn-secondary btn-sm" href="#/qa?lesson=${l.id}">❓ الأسئلة والنسخ</a>` : ''}
        ${l.content && l.content.doc ? `<a class="btn btn-secondary btn-sm" href="#/export?lesson=${l.id}">📤 إخراج</a>` : ''}
        <button class="btn btn-danger btn-sm act-del-lesson" data-id="${l.id}">🗑️ حذف</button>
        <button class="btn btn-secondary btn-sm act-dup-lesson" data-id="${l.id}">📄 استنساخ</button>
      </div>
    </article>`;
  }

  /* ================= لوحة التحكم ================= */

  function renderDashboardStats(stats) {
    document.getElementById('statBooks').textContent = stats.books;
    document.getElementById('statLessons').textContent = stats.lessons;
    document.getElementById('statStorage').textContent = stats.storage;
  }

  function renderRecentLessons() {
    const box = document.getElementById('dashRecentLessons');
    if (!box) return;
    const items = cache.slice(0, 3);
    if (!items.length) {
      box.innerHTML = '<p class="empty-msg">لا توجد مشاريع بعد — ابدأ من «إنشاء درس جديد».</p>';
      return;
    }
    box.innerHTML = items.map(l => `
      <article class="card">
        <div class="card-title">${escapeHtml(l.title)}</div>
        <div class="card-sub">${LESSON_TYPES[l.type] || l.type} · ${formatDate(l.createdAt)}</div>
      </article>`).join('');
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
    clearTimeout(toast._t2);
    toast._t2 = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function init() {
    document.getElementById('lessonForm')?.addEventListener('submit', submitForm);
    document.getElementById('lessonSearch')?.addEventListener('input', e => renderArchive(e.target.value));
    fillBooksPicker();
    return refresh();
  }

  window.ILSLessons = { init, refresh, renderArchive, renderDashboardStats, renderRecentLessons };
})();
