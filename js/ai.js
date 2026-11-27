/* مصنع الدروس والمحاضرات — الذكاء الاصطناعي Mistral (المرحلة الأولى)
   قواعد ثابتة لكل عملية:
   - المفتاح يضعه المستخدم في الإعدادات ويُحفظ محليًا في IndexedDB فقط؛ لا مفاتيح في الكود ولا في المستودع،
     ولا يدخل في «تصدير البيانات»، ويُحذف مع «حذف كل شيء».
   - لا يُرسل شيء إلى Mistral قبل نافذة موافقة صريحة تعرض ما سيُرسل وعدد أحرفه، في كل عملية.
   - النموذج لا يكتب نقلًا ولا مصدرًا ولا حكمًا على حديث؛ يعمل على المعرّفات والنصوص المرسلة إليه فقط،
     وأي نقل يُعرض في التطبيق يُقرأ من السجل المحفوظ بالمعرّف لا من مخرجات النموذج.
   - كل ناتج آلي يُعلَّم بشارة «اقتراح آلي — راجعه» ولا يُعتمد إلا بضغط المستخدم. */
(function () {
  'use strict';

  const API_URL = 'https://api.mistral.ai/v1/chat/completions';
  const DEFAULT_MODEL = 'mistral-small-latest';
  const TIMEOUT_MS = 30000;

  /* تعليمات النظام الإلزامية لكل استدعاء — لا يجوز تجاوزها */
  const BASE_SYSTEM = 'أجب بالعربية فقط. استخدم النصوص المرسلة إليك في هذه الرسالة فقط ولا تعتمد على أي شيء آخر. لا تخترع آية ولا حديثًا ولا قولًا ولا مصدرًا ولا رقم صفحة ولا تخريجًا. إن كانت المادة المرسلة غير كافية فقل ذلك صراحة. المخرجات JSON صالح فقط دون أي شرح خارج JSON.';

  async function getAiSettings() {
    const { Store } = window.ILS;
    const key = await Store.getSetting('mistralKey');
    const model = await Store.getSetting('mistralModel');
    return { key: (key || '').trim(), model: (model || '').trim() || DEFAULT_MODEL };
  }

  function describeError(err) {
    if (err && err.aiMsg) return err.aiMsg;
    if (err && err.name === 'AbortError') return 'انقطعت المهلة (30 ثانية) — تحقق من الاتصال وحجم المادة المرسلة.';
    return 'تعذر الاتصال: ' + ((err && err.message) || err);
  }

  function aiError(msg) {
    const e = new Error(msg);
    e.aiMsg = msg;
    return e;
  }

  /* الاستدعاء الوحيد للخدمة: يعالج الأخطاء ويحدد المهلة ويرجع نص الرد */
  async function callMistral({ system, user, json }) {
    if (!window.ILS || !window.ILS.Store) throw aiError('طبقة التخزين غير محمّلة.');
    const { key, model } = await getAiSettings();
    if (!key) throw aiError('لا يوجد مفتاح Mistral — أضف مفتاحك من صفحة الإعدادات أولًا.');
    const messages = [
      { role: 'system', content: BASE_SYSTEM + (system ? '\n' + system : '') },
      { role: 'user', content: user }
    ];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify(Object.assign(
          { model, messages, temperature: 0.2 },
          json ? { response_format: { type: 'json_object' } } : {}
        )),
        signal: ctrl.signal
      });
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw aiError('انقطعت المهلة (30 ثانية) — تحقق من الاتصال وحجم المادة المرسلة.');
      throw aiError('فشل الاتصال بخدمة Mistral — تحقق من الإنترنت، أو أن حاجب إعلانات أو إضافة تمنع الطلب، أو أن المتصفح يمنعه (CORS).');
    }
    clearTimeout(timer);
    if (res.status === 401 || res.status === 403) throw aiError('مفتاح Mistral خاطئ أو غير مصرَّح له (HTTP ' + res.status + ') — راجعه من الإعدادات.');
    if (res.status === 429) throw aiError('تجاوزت حد الاستخدام عند Mistral (HTTP 429) — انتظر قليلًا ثم أعد المحاولة.');
    if (!res.ok) throw aiError('خطأ من خدمة Mistral (HTTP ' + res.status + ').');
    let data;
    try { data = await res.json(); }
    catch (err) { throw aiError('رد غير مفهوم من خدمة Mistral.'); }
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof content !== 'string' || !content.trim()) throw aiError('رد فارغ من النموذج.');
    return content;
  }

  /* استخراج JSON من رد النموذج — JSON تالف لا يكسر الواجهة بل يرفع رسالة واضحة */
  function extractJson(text) {
    const t = String(text || '').trim()
      .replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a === -1 || b === -1 || b < a) throw aiError('لم يفهم النظام رد النموذج (JSON تالف) — أعد المحاولة.');
    try { return JSON.parse(t.slice(a, b + 1)); }
    catch (err) { throw aiError('لم يفهم النظام رد النموذج (JSON تالف) — أعد المحاولة.'); }
  }

  /* نافذة الموافقة: تعرض ما سيُرسل وعدد المقاطع والأحرف، ولا يبدأ الإرسال إلا بالموافقة */
  function confirmSend({ title, summary, preview }) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.id = 'aiConfirmOverlay';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
      const esc = s => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const list = (summary || []).map(s => '<li>' + esc(s) + '</li>').join('');
      wrap.innerHTML =
        '<div style="background:var(--surface,#fff);color:var(--ink,#1f2937);border-radius:14px;max-width:560px;width:100%;max-height:85vh;overflow:auto;padding:18px">' +
        '<h3 style="margin:0 0 10px">⚠️ ' + esc(title || 'إرسال إلى Mistral') + '</h3>' +
        '<ul style="margin:0 0 10px;padding-inline-start:20px;line-height:1.9">' + list + '</ul>' +
        (preview ? '<div style="font-size:12px;color:var(--ink-soft,#6b7280);margin-bottom:6px">معاينة ما سيُرسل:</div>' +
          '<pre style="white-space:pre-wrap;max-height:180px;overflow:auto;background:var(--surface-2,#f3f4f6);padding:10px;border-radius:8px;font-size:12px">' + esc(preview) + '</pre>' : '') +
        '<p class="hint" style="margin:10px 0">سيُرسل النص أعلاه فقط إلى خدمة Mistral. لا يُرسل شيء دون موافقتك في كل عملية.</p>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
        '<button type="button" id="aiApproveBtn" class="btn btn-primary">أوافق وأرسل</button>' +
        '<button type="button" id="aiCancelBtn" class="btn btn-ghost">إلغاء</button>' +
        '</div></div>';
      const done = val => { wrap.remove(); resolve(val); };
      wrap.querySelector('#aiApproveBtn').addEventListener('click', () => done(true));
      wrap.querySelector('#aiCancelBtn').addEventListener('click', () => done(false));
      document.body.appendChild(wrap);
      wrap.querySelector('#aiCancelBtn').focus();
    });
  }

  /* ---------- الإعدادات ---------- */
  async function saveFromInputs() {
    const { Store } = window.ILS;
    const keyI = document.getElementById('mistralKeyInput');
    const modelI = document.getElementById('mistralModelInput');
    if (!keyI) return;
    await Store.putSetting('mistralKey', keyI.value.trim());
    await Store.putSetting('mistralModel', modelI ? modelI.value.trim() : '');
  }

  async function loadSettingsUI() {
    const keyI = document.getElementById('mistralKeyInput');
    if (!keyI) return;
    const { key, model } = await getAiSettings();
    keyI.value = key;
    const modelI = document.getElementById('mistralModelInput');
    if (modelI) modelI.value = model;
  }

  async function testConnection() {
    const msg = document.getElementById('mistralTestMsg');
    if (!msg) return;
    await saveFromInputs();
    msg.className = 'hint';
    msg.textContent = 'جارٍ اختبار الاتصال بمكتبة Mistral...';
    try {
      const content = await callMistral({ system: '', user: 'هذه رسالة اختبار اتصال فقط. أجب بكلمة واحدة: تم', json: false });
      msg.className = 'form-msg ok';
      msg.textContent = '✅ الاتصال ناجح — رد النموذج: ' + String(content).trim().slice(0, 80);
    } catch (err) {
      msg.className = 'form-msg err';
      msg.textContent = '❌ ' + describeError(err);
    }
  }

  function init() {
    const keyI = document.getElementById('mistralKeyInput');
    if (!keyI) return Promise.resolve();
    keyI.addEventListener('change', saveFromInputs);
    const modelI = document.getElementById('mistralModelInput');
    if (modelI) modelI.addEventListener('change', saveFromInputs);
    const testBtn = document.getElementById('mistralTestBtn');
    if (testBtn) testBtn.addEventListener('click', testConnection);
    return loadSettingsUI();
  }

  window.ILSAi = {
    callMistral, extractJson, confirmSend, describeError, getAiSettings,
    BASE_SYSTEM, DEFAULT_MODEL, init
  };
})();
