/* مصنع الدروس والمحاضرات — المرحلة E: اقتراح الخطة واعتمادها وإدارة المحاور
   مبدأ ثابت: الاقتراحات هنا هيكلية فقط (عناوين محاور وأسئلة وأنواع أدلة).
   لا نصوص منسوبة لكتب من غير وجودها؛ الأدلة الفعلية تُجمع بعد الاعتماد من كتب المستخدم. */
(function () {
  'use strict';
  const { Store, LESSON_TYPES, uuid } = window.ILS;

  /* قوالب اقتراح حسب نوع الدرس: كل قالب محاور هيكلية + أسئلة + أنواع الشواهد المناسبة */
  const PROPOSAL_TEMPLATES = {
    doc_scholarly: {
      axes: [
        { title: 'تمهيد: تحديد المسألة ومصطلحاتها', sub: ['معنى الموضوع في لغة العُرف', 'تحديد حدود المسألة'], questions: ['ما المقصود بالمسألة؟', 'ما حدودها وما يخرج عنها؟'], evidenceTypes: ['quran', 'scholars'] },
        { title: 'الأدلة من المصادر', sub: ['الأدلة من كتاب المستخدم المحدد', 'قراءة السياق لكل دليل'], questions: ['ما الدليل الأصلي على المسألة؟', 'ما سياقه في المصدر؟'], evidenceTypes: ['quran', 'hadith', 'athar'] },
        { title: 'مناقشة الأقوال وترجيحها', sub: ['عرض الأقوال الواردة في المصادر', 'تمييز النقل الحرفي عن الشرح'], questions: ['ما أقوال العلماء الواردة في كتبك؟', 'هل توجد أقوال متعارضة؟'], evidenceTypes: ['scholars'] },
        { title: 'الفوائد العلمية والنتائج', sub: ['النتائج المباشرة', 'ما يُبنى عليها'], questions: ['ما الثمرات العلمية للبحث؟'], evidenceTypes: ['scholars', 'edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'athar', 'scholars']
    },
    faith_edu: {
      axes: [
        { title: 'تأصيل المسألة في النصوص الإيمانية', sub: ['نصوص من كتابك عن المسألة'], questions: ['ما أصل المسألة في النصوص؟'], evidenceTypes: ['quran', 'hadith'] },
        { title: 'الثمرات الإيمانية', sub: ['أثر المسألة في القلب'], questions: ['كيف تُثمر المسألة في الإيمان؟'], evidenceTypes: ['quran', 'stories'] },
        { title: 'صور واقتباسات من الأعلام', sub: ['مواقف أثرية من مصادرك'], questions: ['ما الصور العملية الواردة في كتبك؟'], evidenceTypes: ['athar', 'stories'] },
        { title: 'التربية العملية', sub: ['تطبيقات الحياة اليومية'], questions: ['كيف نترجم المسألة سلوكاً؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'athar', 'stories', 'edu_witnesses']
    },
    self_purification: {
      axes: [
        { title: 'المسألة في كتاب الله وسنته', sub: ['النصوص الأصلية'], questions: ['ما النصوص الدالة؟'], evidenceTypes: ['quran', 'hadith'] },
        { title: 'مظاهر المسألة وأمراضها', sub: ['تشخيص الحال'], questions: ['كيف تظهر في النفس؟'], evidenceTypes: ['athar', 'scholars'] },
        { title: 'العلاج من المصادر', sub: ['ما ذكره الأئمة في كتبك'], questions: ['ما وصف العلاج في المصادر؟'], evidenceTypes: ['scholars', 'athar'] },
        { title: 'خطة سلوكية بعد الدرس', sub: ['خطوات عملية'], questions: ['ما أول خطوة تطبيقية؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'athar', 'scholars']
    },
    tafsir: {
      axes: [
        { title: 'سياق الآيات وموضعها', sub: ['موضع الآيات في السورة', 'سبيل اللفظ'], questions: ['في أي سياق نزلت الآيات كما في مصادرك؟'], evidenceTypes: ['quran', 'scholars'] },
        { title: 'شرح الألفاظ والغريب', sub: ['معاني الألفاظ عند المفسرين'], questions: ['ما معاني الألفاظ عند المفسرين في كتبك؟'], evidenceTypes: ['scholars'] },
        { title: 'أقوال المفسرين ومناسبات الآيات', sub: ['عرض الأقوال بأسانيدها المصدرية'], questions: ['ما أقوال المفسرين في كتبك؟'], evidenceTypes: ['scholars'] },
        { title: 'التدبر والثمرات', sub: ['الاستفادة العملية من الآيات'], questions: ['ما الثمرات التدبرية للآيات؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'scholars']
    },
    seerah_history: {
      axes: [
        { title: 'خلفية الحدث وسياقه الزمني', sub: ['موضع الحدث في التسلسل التاريخي'], questions: ['ما الظروف المحيطة بالحدث في مصادرك؟'], evidenceTypes: ['stories', 'scholars'] },
        { title: 'عرض الحدث من مصادره', sub: ['الروايات الواردة في كتبك', 'قراءة السياق'], questions: ['ما روايات الحدث في كتبك؟'], evidenceTypes: ['athar', 'stories'] },
        { title: 'الدروس والعِبر', sub: ['العبرة العملية لكل موقف'], questions: ['ما العبر المستفادة؟'], evidenceTypes: ['edu_witnesses'] },
        { title: 'أثر الحدث في المرحلة التالية', sub: ['نتائجه المباشرة'], questions: ['ما أثر الحدث لاحقاً؟'], evidenceTypes: ['scholars', 'stories'] }
      ],
      evidenceTypes: ['athar', 'stories', 'scholars']
    },
    ethics: {
      axes: [
        { title: 'مكانة القيمة الأخلاقية في النصوص', sub: ['نصوص الثواب والعقاب المرتبطة'], questions: ['ما منزلتها في النصوص؟'], evidenceTypes: ['quran', 'hadith'] },
        { title: 'صورها وضوابطها', sub: ['ما يصح منها وما ينافيها'], questions: ['ما ضوابطها في كتبك؟'], evidenceTypes: ['scholars', 'athar'] },
        { title: 'ثمراتها في الفرد والمجتمع', sub: ['الأثر المباشر'], questions: ['ما ثمراتها العملية؟'], evidenceTypes: ['stories', 'edu_witnesses'] },
        { title: 'الطريق إلى تحصيلها', sub: ['خطوات عملية'], questions: ['كيف نتحصل عليها؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'athar', 'scholars', 'edu_witnesses']
    },
    students: {
      axes: [
        { title: 'تمهيد مبسط للموضوع', sub: ['مدخل من خبرة الطلاب'], questions: ['ما سبق معرفة الطلاب؟'], evidenceTypes: ['quran'] },
        { title: 'المفاهيم الأساسية', sub: ['تعريف كل مفهوم بدقة'], questions: ['ما المفاهيم الجوهرية؟'], evidenceTypes: ['quran', 'hadith', 'scholars'] },
        { title: 'أمثلة وتطبيقات', sub: ['أمثلة من مصادرك', 'تطبيق جماعي'], questions: ['ما الأمثلة المناسبة للفئة؟'], evidenceTypes: ['stories', 'edu_witnesses'] },
        { title: 'تلخيص وأسئلة مراجعة', sub: ['نقاط الحفظ'], questions: ['ما النقاط التي يجب حفظها؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'stories', 'edu_witnesses']
    },
    general_lecture: {
      axes: [
        { title: 'افتتاحية جذابة', sub: ['مدخل يمسك السامع'], questions: ['كيف نبدأ بشكل مؤثر؟'], evidenceTypes: ['quran', 'stories'] },
        { title: 'طرح المسألة وأهميتها', sub: ['لماذا هذه المسألة الآن؟'], questions: ['ما أهمية المسألة للسامع؟'], evidenceTypes: ['quran', 'hadith'] },
        { title: 'أهم ما في الموضوع', sub: ['المحور الجوهري الأول', 'المحور الجوهري الثاني'], questions: ['ما الجوهر الذي يجب أن يخرج به السامع؟'], evidenceTypes: ['hadith', 'athar', 'stories'] },
        { title: 'خاتمة تحفيزية', sub: ['رسالة أخيرة قابلة للتطبيق'], questions: ['ما الرسالة الأخيرة؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'stories']
    },
    story_lecture: {
      axes: [
        { title: 'عرض القصة من مصادرها', sub: ['الرواية الأصلية كما في كتبك'], questions: ['ما رواية القصة في مصادرك؟'], evidenceTypes: ['stories', 'athar'] },
        { title: 'المواقف المفصلية', sub: ['أهم ثلاثة مواقف'], questions: ['ما المواقف الحاسمة؟'], evidenceTypes: ['stories'] },
        { title: 'الدروس المستفادة', sub: ['درس لكل موقف'], questions: ['ما الدروس العملية؟'], evidenceTypes: ['edu_witnesses'] },
        { title: 'أثر القصة في حياتنا', sub: ['تشبيهات معاصرة'], questions: ['كيف نستفيد منها اليوم؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['stories', 'athar', 'edu_witnesses']
    },
    khutbah: {
      axes: [
        { title: 'الحمد والتمهيد', sub: ['افتتاح موحّد ومختصر'], questions: ['كيف نتمهل للخطبة؟'], evidenceTypes: ['quran'] },
        { title: 'المسألة وأهميتها', sub: ['جعل المسألة قريبة من الواقع'], questions: ['ما وجوه الأهمية؟'], evidenceTypes: ['quran', 'hadith'] },
        { title: 'الأدلة والثمرات', sub: ['نصوص قصيرة مؤثرة من مصادرك'], questions: ['ما أدلة الخطبة في كتبك؟'], evidenceTypes: ['hadith', 'athar'] },
        { title: 'الوصية والدعاء', sub: ['وصية عملية واحدة', 'دعاء ختامي'], questions: ['ما الوصية الجامعة؟'], evidenceTypes: ['edu_witnesses'] }
      ],
      evidenceTypes: ['quran', 'hadith', 'edu_witnesses']
    }
  };

  const EVIDENCE_TYPE_LABELS = {
    quran: 'آيات قرآنية', hadith: 'أحاديث', athar: 'آثار', scholars: 'أقوال علماء', stories: 'قصص ومواقف', edu_witnesses: 'شواهد تربوية'
  };

  /* اقتراح خطة هيكلية من مدخلات الدرس — لا نصوص منسوبة لمصادر غير موجودة */
  function proposePlan(lesson) {
    if (!lesson) throw new Error('لا يوجد درس لاقتراح خطة له.');
    const tpl = PROPOSAL_TEMPLATES[lesson.type] || PROPOSAL_TEMPLATES.doc_scholarly;
    const n = Math.max(1, Math.min(12, lesson.expectedAxes || tpl.axes.length));
    const topic = (lesson.topic || lesson.title || 'الموضوع').trim();
    const axes = [];
    for (let i = 0; i < n; i++) {
      const base = tpl.axes[Math.min(i, tpl.axes.length - 1)];
      const generic = i >= tpl.axes.length;
      axes.push({
        id: uuid(),
        title: generic ? 'محور إضافي (عدّل عنوانه)' : base.title,
        sub: (generic ? ['نقطة فرعية (عدّلها)'] : base.sub.slice()),
        questions: (generic ? ['ما سؤال هذا المحور؟'] : base.questions.slice()),
        evidenceTypes: (generic ? tpl.evidenceTypes.slice() : base.evidenceTypes.slice()),
        notes: ''
      });
    }
    return {
      version: 1,
      approved: false,
      title: lesson.title || 'درس: ' + topic,
      intro: 'تمهيد موجز يعرّف بموضوع «' + topic + '» ويبيّن أهميته، مع بيان ربطه بالفئة المستهدفة، ثم الانتقال إلى المحاور مرتبةً. هذا نص هيكلي من المعدّ يُعدَّل بحرية.',
      goals: [
        'أن يتعرف السامع على ' + topic + ' تعريفاً دقيقاً من مصادره.',
        'أن يثبت المسألة بالأدلة المأخوذة من الكتب المحددة في هذا الدرس.',
        'أن يستخلص الثمرات العملية ويعرف وجه التطبيق.'
      ],
      axes,
      applications: [
        'تطبيق عملي مباشر يخرج به السامع من الدرس.',
        'ربط ما دُرِس بواقعة من حياته.'
      ],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  /* إدارة المحاور — كل دالة تعيد نسخة معدّلة (لا تحريف الأصل) */
  function clonePlan(plan) {
    return JSON.parse(JSON.stringify(plan));
  }
  function addAxis(plan, title) {
    const p = clonePlan(plan);
    p.axes.push({ id: uuid(), title: title && title.trim() ? title.trim() : 'محور جديد', sub: [], questions: [], evidenceTypes: [], notes: '' });
    p.updatedAt = Date.now();
    return p;
  }
  function removeAxis(plan, axisId) {
    const p = clonePlan(plan);
    p.axes = p.axes.filter(a => a.id !== axisId);
    p.updatedAt = Date.now();
    return p;
  }
  function moveAxis(plan, axisId, delta) {
    const p = clonePlan(plan);
    const i = p.axes.findIndex(a => a.id === axisId);
    if (i === -1) return p;
    const j = i + delta;
    if (j < 0 || j >= p.axes.length) return p;
    const tmp = p.axes[i]; p.axes[i] = p.axes[j]; p.axes[j] = tmp;
    p.updatedAt = Date.now();
    return p;
  }
  function updateAxis(plan, axisId, patch) {
    const p = clonePlan(plan);
    const i = p.axes.findIndex(a => a.id === axisId);
    if (i === -1) return p;
    p.axes[i] = Object.assign(p.axes[i], patch || {});
    p.updatedAt = Date.now();
    return p;
  }

  /* فحص الخطة قبل الاعتماد — لا اعتماد لخطة بلا محاور أو بعناوين فارغة */
  function validatePlan(plan) {
    const errors = [];
    if (!plan) return { ok: false, errors: ['لا توجد خطة.'] };
    if (!plan.title || !plan.title.trim()) errors.push('عنوان الدرس مطلوب.');
    if (!plan.axes || !plan.axes.length) errors.push('يجب أن تحتوي الخطة على محور واحد على الأقل.');
    (plan.axes || []).forEach((a, i) => {
      if (!a.title || !a.title.trim()) errors.push(`المحور رقم ${i + 1} بلا عنوان.`);
      if (a.title && a.title.trim() === 'محور إضافي (عدّل عنوانه)') errors.push(`المحور رقم ${i + 1} لا يزال بعنوانه الافتراضي — عدّله قبل الاعتماد.`);
    });
    return { ok: !errors.length, errors };
  }

  /* ================= الواجهة: قسم «بناء المحاور» ================= */

  let cache = [];
  let currentPlan = null;
  let currentLessonId = null;

  async function refresh() {
    cache = await Store.all(Store.STORES.LESSONS);
    cache.sort((a, b) => b.createdAt - a.createdAt);
    return cache;
  }

  async function refreshPicker() {
    await refresh();
    const sel = document.getElementById('axesLesson');
    if (!sel) return;
    const prev = currentLessonId;
    sel.innerHTML = cache.length
      ? cache.map(l => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join('')
      : '<option value="">لا توجد دروس — أنشئ درساً أولاً</option>';
    const m = (location.hash.match(/[?&]lesson=([\w-]+)/) || [])[1];
    const chosen = m || prev || (cache[0] && cache[0].id) || '';
    if (chosen) sel.value = chosen;
    onLessonPicked();
  }

  function onLessonPicked() {
    const sel = document.getElementById('axesLesson');
    if (!sel || !sel.value) { currentLessonId = null; currentPlan = null; renderEditor(); return; }
    currentLessonId = sel.value;
    const lesson = cache.find(l => l.id === currentLessonId);
    if (lesson && lesson.plan) {
      currentPlan = lesson.plan;
      renderEditor();
      showPlanMsg(lesson.plan.approved
        ? 'ℹ️ هذه الخطة معتمدة. يمكنك تعديلها وإعادة اعتمادها، وستُحدَّث نسخة الدرس.'
        : 'ℹ️ لديك خطة محفوظة غير معتمدة لهذا الدرس — أكملها واعتمدها.', 'ok');
    } else {
      currentPlan = null;
      renderEditor();
    }
  }

  function suggest() {
    const lesson = cache.find(l => l.id === currentLessonId);
    if (!lesson) { showPlanMsg('⚠️ اختر درساً أولاً — أو أنشئ درساً من صفحة «إنشاء درس جديد».', 'err'); return; }
    if (lesson.plan && lesson.plan.approved && !confirm('لديك خطة معتمدة لهذا الدرس. الاقتراح الجديد سيستبدلها في المحرر (لا يُحفظ حتى تعتمد). متابعة؟')) return;
    currentPlan = proposePlan(lesson);
    renderEditor();
    showPlanMsg('✨ اقترحتُ خطة هيكلية. عدّل ما تشاء ثم اضغط «اعتماد الخطة». تذكير: هذه عناوين وأسئلة هيكلية، والأدلة الفعلية تُجمع لاحقاً من كتبك فقط.', 'ok');
  }

  /* بناء الخطة الحالية من حقول المحرر ثم إعادتها */
  function readEditor() {
    if (!currentPlan) return null;
    const p = clonePlan(currentPlan);
    p.title = document.getElementById('planTitle').value.trim();
    p.intro = document.getElementById('planIntro').value.trim();
    p.goals = linesOf(document.getElementById('planGoals').value);
    p.applications = linesOf(document.getElementById('planApplications').value);
    p.axes = p.axes.map((a, i) => {
      const card = document.querySelector(`[data-axis="${a.id}"]`);
      if (!card) return a;
      return {
        id: a.id,
        title: card.querySelector('.ax-title').value.trim(),
        sub: linesOf(card.querySelector('.ax-sub').value),
        questions: linesOf(card.querySelector('.ax-questions').value),
        evidenceTypes: Array.from(card.querySelectorAll('.ax-ev:checked')).map(c => c.value),
        notes: card.querySelector('.ax-notes').value.trim()
      };
    });
    p.updatedAt = Date.now();
    return p;
  }

  function linesOf(text) {
    return (text || '').split('\n').map(s => s.trim()).filter(Boolean);
  }

  function approve() {
    if (!currentLessonId) { showPlanMsg('⚠️ اختر درساً أولاً.', 'err'); return; }
    const plan = readEditor();
    if (!plan) { showPlanMsg('⚠️ لا توجد خطة — اضغط «اقترح الخطة» أو أنشئ محوراً.', 'err'); return; }
    const v = validatePlan(plan);
    if (!v.ok) { showPlanMsg('✖ ' + v.errors.join(' '), 'err'); return; }
    plan.approved = true;
    savePlan(plan);
  }

  function savePlan(plan) {
    const lesson = cache.find(l => l.id === currentLessonId);
    if (!lesson) return;
    lesson.plan = plan;
    lesson.status = plan.approved ? 'plan_approved' : 'draft_project';
    lesson.history = (lesson.history || []).concat([{ at: Date.now(), note: plan.approved ? 'اعتماد الخطة (' + plan.axes.length + ' محاور)' : 'حفظ خطة غير معتمدة' }]);
    lesson.updatedAt = Date.now();
    Store.put(Store.STORES.LESSONS, lesson).then(() => {
      currentPlan = plan;
      updateApprovalBadge();
      if (plan.approved) {
        showPlanMsg(`✅ تم اعتماد الخطة وحفظها في سجل الدرس (${plan.axes.length} محاور). يمكنك الآن الانتقال إلى <a href="#/write?lesson=${lesson.id}">كتابة الدرس</a> وجمع المادة العلمية.`, 'ok');
        toast('تم اعتماد الخطة');
      } else {
        showPlanMsg('💾 حُفظت الخطة مسودةً دون اعتماد.', 'ok');
      }
      document.dispatchEvent(new CustomEvent('ils:lessons-changed'));
    }).catch(err => showPlanMsg('تعذر الحفظ: ' + (err && err.message || err), 'err'));
  }

  function renderEditor() {
    const box = document.getElementById('planEditor');
    const empty = document.getElementById('planEmpty');
    if (!box || !empty) return;
    if (!currentPlan) { box.hidden = true; empty.hidden = false; return; }
    empty.hidden = true;
    box.hidden = false;
    document.getElementById('planTitle').value = currentPlan.title || '';
    document.getElementById('planIntro').value = currentPlan.intro || '';
    document.getElementById('planGoals').value = (currentPlan.goals || []).join('\n');
    document.getElementById('planApplications').value = (currentPlan.applications || []).join('\n');
    document.getElementById('planAxes').innerHTML = currentPlan.axes.map(axisCard).join('');
    bindAxisButtons();
    updateApprovalBadge();
  }

  function updateApprovalBadge() {
    const b = document.getElementById('planApprovalBadge');
    if (!b) return;
    b.textContent = currentPlan && currentPlan.approved ? 'معتمدة ✔' : 'غير معتمدة';
    b.className = 'badge' + (currentPlan && currentPlan.approved ? ' ok' : ' gray');
  }

  function axisCard(a, i) {
    const evBoxes = Object.entries(EVIDENCE_TYPE_LABELS).map(([k, label]) =>
      `<label class="book-check"><input type="checkbox" class="ax-ev" value="${k}" ${a.evidenceTypes.includes(k) ? 'checked' : ''}> <span>${label}</span></label>`
    ).join('');
    return `
    <article class="card axis-card" data-axis="${a.id}">
      <div class="card-top">
        <span class="badge gray">محور ${i + 1}</span>
        <span style="flex:1"></span>
        <button class="btn btn-ghost btn-sm act-ax-up" title="أعلى">↑</button>
        <button class="btn btn-ghost btn-sm act-ax-down" title="أسفل">↓</button>
        <button class="btn btn-danger btn-sm act-ax-del" title="حذف">🗑️</button>
      </div>
      <label class="field"><span class="field-label">عنوان المحور</span>
        <input class="input ax-title" value="${escapeHtml(a.title)}" placeholder="عنوان المحور"></label>
      <label class="field"><span class="field-label">المحاور الفرعية (سطر لكل واحدة)</span>
        <textarea class="input ax-sub" rows="3">${escapeHtml((a.sub || []).join('\n'))}</textarea></label>
      <label class="field"><span class="field-label">الأسئلة التي يعالجها المحور (سطر لكل سؤال)</span>
        <textarea class="input ax-questions" rows="3">${escapeHtml((a.questions || []).join('\n'))}</textarea></label>
      <fieldset class="field"><legend class="field-label">نوع الشواهد المطلوبة</legend>${evBoxes}</fieldset>
      <label class="field"><span class="field-label">ملاحظات بحثية (اختياري)</span>
        <input class="input ax-notes" value="${escapeHtml(a.notes || '')}" placeholder="ملاحظاتك على هذا المحور"></label>
    </article>`;
  }

  function bindAxisButtons() {
    const box = document.getElementById('planAxes');
    box.querySelectorAll('.act-ax-up').forEach(b => b.addEventListener('click', () => {
      currentPlan = moveAxis(readEditor(), b.closest('[data-axis]').dataset.axis, -1);
      renderEditor();
    }));
    box.querySelectorAll('.act-ax-down').forEach(b => b.addEventListener('click', () => {
      currentPlan = moveAxis(readEditor(), b.closest('[data-axis]').dataset.axis, 1);
      renderEditor();
    }));
    box.querySelectorAll('.act-ax-del').forEach(b => b.addEventListener('click', () => {
      if (!confirm('حذف هذا المحور من الخطة؟')) return;
      currentPlan = removeAxis(readEditor(), b.closest('[data-axis]').dataset.axis);
      renderEditor();
    }));
  }

  function addAxisBtn() {
    if (!currentPlan) { showPlanMsg('⚠️ اختر درساً واقترح خطة أولاً، أو أنشئ خطة يدوياً.', 'err'); return; }
    const p = clonePlan(readEditor());
    currentPlan = addAxis(p, 'محور جديد');
    renderEditor();
    const cards = document.querySelectorAll('#planAxes .axis-card');
    const last = cards[cards.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function showPlanMsg(html, kind) {
    const el = document.getElementById('planMsg');
    if (!el) return;
    el.innerHTML = html;
    el.className = 'form-msg' + (kind ? ' ' + kind : '');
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
    clearTimeout(toast._t3);
    toast._t3 = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function init() {
    document.getElementById('axesLesson')?.addEventListener('change', onLessonPicked);
    document.getElementById('axesSuggestBtn')?.addEventListener('click', suggest);
    document.getElementById('planAddAxis')?.addEventListener('click', addAxisBtn);
    document.getElementById('planApproveBtn')?.addEventListener('click', approve);
    document.getElementById('planSaveDraftBtn')?.addEventListener('click', () => {
      if (!currentPlan) return;
      const plan = readEditor();
      if (!plan) return;
      plan.approved = false;
      savePlan(plan);
    });
    return refreshPicker();
  }

  window.ILSPlanner = {
    init, refreshPicker, proposePlan, addAxis, removeAxis, moveAxis, updateAxis, validatePlan,
    PROPOSAL_TEMPLATES, EVIDENCE_TYPE_LABELS
  };
})();
