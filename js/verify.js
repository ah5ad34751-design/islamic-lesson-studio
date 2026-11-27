/* مصنع الدروس والمحاضرات — نظام التحقيق والتوثيق (المرحلة D)
   قواعد ملزمة تُفحص آلياً قبل حفظ أي نقل أو شاهد.
   مبدأ ثابت: النص المنقول من الكتاب كما هو، وكل حكم أو تحليل يُذكر مصدره أو يُنسب للمعدّ. */
(function () {
  'use strict';

  /* القواعد العشر الملزمة — تُعرض للمستخدم وتُفحص القابلة للفحص الآلي */
  const RULES = [
    'لا تنسب نصاً إلى مؤلف دون العثور عليه في المصدر.',
    'لا تخترع جزءاً أو صفحة أو طبعة.',
    'لا تنقل قولاً مبتوراً يغيّر معناه.',
    'اقرأ السياق السابق واللاحق قبل الاعتماد.',
    'ميّز بين النقل الحرفي والشرح.',
    'ميّز بين النص الموثق والاستنتاج.',
    'إذا لم يُعثر على المصدر، صرّح بذلك بوضوح.',
    'لا تقرر اتفاق العلماء من مجرد تشابه بعض الأقوال.',
    'لا تضيف مادة من المعرفة العامة وتنسبها إلى الكتب.',
    'راجع كل نقل بنفسك واعتمده صراحةً قبل دخوله درساً.'
  ];

  /* فحص أن النص المنقول موجود فعلاً في الصفحة المذكورة من الكتاب المذكور.
     يعتمد التطبيع العربي في ILSSearch (تجاهل التشكيل والهمزات). */
  async function checkQuote(opts) {
    const { quoteText, bookId, pageNum } = opts || {};
    if (!quoteText || !quoteText.trim()) {
      return { ok: false, code: 'empty', message: 'النص المنقول فارغ — لا يمكن اعتماد فائدة بلا نص أصلي.' };
    }
    if (!bookId) {
      return { ok: false, code: 'no_book', message: 'لا يوجد كتاب مرتبط بالنص — لا تُنسب نصوصاً دون مصدر.' };
    }
    if (!pageNum || pageNum < 1) {
      return { ok: false, code: 'no_page', message: 'لا يوجد رقم صفحة — لا يُخترع موضع للنقل.' };
    }
    const doc = await window.ILSExtract.getTextDoc(bookId);
    if (!doc || !doc.pages || !doc.pages.length) {
      return { ok: false, code: 'no_text', message: 'نص هذا الكتاب غير مستخرج بعد — افتح الكتاب في القارئ واستخرج نصه أولاً.' };
    }
    const page = doc.pages.find(p => p.num === pageNum);
    if (!page) {
      return { ok: false, code: 'no_page', message: `رقم الصفحة ${pageNum} غير موجود في النص المستخرج لهذا الكتاب (عدد الصفحات: ${doc.totalPages}) — لا يُخترع موضع.` };
    }
    const nPage = window.ILSSearch.normalize(page.text || '');
    const nQuote = window.ILSSearch.normalize(quoteText);
    if (nPage.includes(nQuote)) return { ok: true, code: 'verified', pageNum, totalPages: doc.totalPages };
    return {
      ok: false, code: 'not_in_page', pageNum,
      message: `النص المنقول لا يظهر حرفياً في الصفحة ${pageNum} من هذا الكتاب. راجع النص، أو غيّر الموضع، أو اضغط «طلب مزيد من البحث» — ولا تُبقِ نقلًا بلا موضع حقيقي.`
    };
  }

  /* فحص سجل فائدة قبل الحفظ (متزامن؛ فحص النص في الصفحة عبر checkQuote) */
  function validateBenefit(rec) {
    const errors = [];
    if (!rec) return { ok: false, errors: ['سجل الفائدة فارغ.'] };
    if (!rec.quoteText || !rec.quoteText.trim()) errors.push('النص الأصلي (المنقول من الكتاب) مطلوب — لا فائدة بلا نقل.');
    if (!rec.bookId) errors.push('النقل يجب أن يكون من كتاب في مكتبتك — لا تُنسب نصوصاً دون مصدر.');
    if (!rec.pageNum || rec.pageNum < 1) errors.push('رقم الصفحة مطلوب ولا يُخترع.');
    if (!rec.title || !rec.title.trim()) errors.push('عنوان الفائدة مطلوب.');
    if (rec.analysis && rec.analysis.trim() && (rec.analysis || '').trim() === (rec.quoteText || '').trim()) {
      errors.push('حقل التحليل يطابق النص المنقول — التحليل كلام المعدّ وليس نسخةً من النص.');
    }
    return { ok: !errors.length, errors };
  }

  /* أنواع الشواهد الستة */
  const EVIDENCE_TYPES = {
    quran: 'الآيات القرآنية',
    hadith: 'الأحاديث النبوية',
    athar: 'آثار الصحابة والتابعين',
    scholars: 'أقوال العلماء',
    stories: 'القصص والمواقف التاريخية',
    edu: 'الشواهد التربوية'
  };

  /* حالات التحقق الصادقة — لا حكم صحيح/ضعيف آلياً إطلاقاً */
  const VERIFY_STATUSES = {
    found_in_book: 'عُثر على النص في كتابك — روايةٌ دون حكم على الصحة',
    manual: 'مُدخل يدوياً — لم يُتحقق من مصدره بعد',
    not_found: 'لم يُعثر على النص في كتبك المحددة — صراحةٌ بطلبك',
    ruling_cited: 'له حكمٌ منقول من كتاب تحقيق أوردتَه أنت (الحكم لمالكتاب التحقيق)'
  };

  /* فحص سجل شاهد قبل الحفظ */
  function validateEvidence(rec) {
    const errors = [];
    if (!rec) return { ok: false, errors: ['سجل الشاهد فارغ.'] };
    if (!rec.text || !rec.text.trim()) errors.push('نص الشاهد فارغ.');
    if (!EVIDENCE_TYPES[rec.type]) errors.push('اختر نوع الشاهد من الأقسام الستة.');
    if (!VERIFY_STATUSES[rec.verificationStatus]) errors.push('حالة التحقق غير معروفة.');
    if (rec.verificationStatus === 'found_in_book') {
      if (!rec.bookId) errors.push('التوثيق «من كتابك» يتطلب اختيار الكتاب — لا تُنسب نصوصاً دون مصدر.');
      if (!rec.pageNum || rec.pageNum < 1) errors.push('التوثيق «من كتابك» يتطلب رقم الصفحة — لا يُخترع موضع.');
    }
    if (rec.verificationStatus === 'manual' && rec.bookId) {
      errors.push('لا يمكن أن يكون النص «يدوياً غير متحقق منه» مع إسناده لكتاب — اختر «من كتابك» مع صفحة حقيقية أو احذف الإسناد.');
    }
    if (rec.rulingText && rec.rulingText.trim() && (!rec.rulingSource || !rec.rulingSource.trim())) {
      errors.push('أي حكم على الصحة أو الضعف يتطلب ذكر مصدر الحكم (كتاب التحقيق أو العلامة) — لا يُقبل حكم بلا مصدر.');
    }
    return { ok: !errors.length, errors };
  }

  /* الحالة الصادقة المُستنتَجة من مدخلات النموذج — دون أي حكم آلي على الصحة */
  function deriveEvidenceStatus(input) {
    if (input.rulingText && input.rulingText.trim() && input.rulingSource && input.rulingSource.trim()) {
      return { status: 'ruling_cited', note: 'الحكم منقول عن: ' + input.rulingSource.trim() + ' — وليس حكماً من التطبيق.' };
    }
    if (input.bookId && input.pageNum) {
      return { status: 'found_in_book', note: 'الرواية موضعها في كتابك؛ وجود النص في كتاب لا يعني الحكم على صحته.' };
    }
    if (input.declaredNotFound) {
      return { status: 'not_found', note: 'صرّحتَ بأنه لم يُعثر على المصدر بعد.' };
    }
    return { status: 'manual', note: 'لم يُتحقق من المصدر بعد — انقله إلى الشواهد الموثقة بعد التحقق.' };
  }

  window.ILSVerify = { RULES, checkQuote, validateBenefit, EVIDENCE_TYPES, VERIFY_STATUSES, validateEvidence, deriveEvidenceStatus };
})();
