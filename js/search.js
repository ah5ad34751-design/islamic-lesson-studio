/* مصنع الدروس والمحاضرات — محرك البحث العربي (المرحلة C)
   بحث محلي بالكامل في النصوص المستخرجة من كتب المستخدم.
   يعرض النص الأصلي دائماً، ولا يولد ولا يلخص شيئاً. */
(function () {
  'use strict';

  /* حركات وتشكيل وتطويل يُزال عند التطبيع فقط (النص الأصلي يبقى كما هو) */
  const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;

  const ALEF_MAP = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا' };

  /* تطبيع مع خريطة رجوع لمواضع النص الأصلي: map[j] = موضع الحرف الأصلي للمنطَق j */
  function normalizeWithMap(text) {
    const src = String(text || '');
    let norm = '';
    const map = [];
    for (let i = 0; i < src.length; i++) {
      /* NFKC يحوّل أشكال العرض (ﺍﻟﻌﻠﻢ) إلى حروفها الأساسية — للمطابقة فقط، النص الأصلي لا يُغيَّر */
      const nfkc = src[i].normalize('NFKC');
      for (let n = 0; n < nfkc.length; n++) {
        const ch = nfkc[n];
        if (DIACRITICS.test(ch)) continue;
        let out = ch;
        if (ALEF_MAP[ch]) out = 'ا';
        else if (ch === 'ى') out = 'ي';
        else if (ch === 'ة') out = 'ه';
        else if (ch === 'ؤ') out = 'و';
        else if (ch === 'ئ') out = 'ي';
        else out = ch.toLowerCase();
        for (let k = 0; k < out.length; k++) { norm += out[k]; map.push(i); }
      }
    }
    return { norm, map };
  }

  function normalize(text) {
    return normalizeWithMap(text).norm;
  }

  /* تجذير مبسط: إزالة السوابق واللواحق الشائعة (لتقريب المشتقات لا لاستنباط الجذر) */
  const PREFIXES = ['بال', 'كال', 'فال', 'لل', 'ال', 'ب', 'ك', 'ل', 'ي', 'ت', 'ن', 'أ'];
  const SUFFIXES = ['هم', 'هن', 'كم', 'كن', 'ها', 'ات', 'ان', 'ون', 'ين', 'ية', 'وا', 'ي', 'ه', 'نا', 'ة'];

  function stripOnePrefix(w) {
    for (const p of PREFIXES) {
      if (w.startsWith(p) && w.length - p.length >= 3) return w.slice(p.length);
    }
    return w;
  }

  function stem(word) {
    let w = String(word || '');
    if (w.length > 3 && (w[0] === 'و' || w[0] === 'ف')) {
      const inner = w.slice(1);
      const t = stripOnePrefix(inner);
      w = (t !== inner || inner.length < 3) ? t : inner;
    } else {
      w = stripOnePrefix(w);
    }
    for (let n = 0; n < 2 && w.length > 3; n++) {
      let changed = false;
      for (const s of SUFFIXES) {
        if (w.endsWith(s) && w.length - s.length >= 3) { w = w.slice(0, w.length - s.length); changed = true; break; }
      }
      if (!changed) break;
    }
    return w;
  }

  function commonPrefixLen(a, b) {
    let n = 0;
    const max = Math.min(a.length, b.length);
    while (n < max && a[n] === b[n]) n++;
    return n;
  }

  /* مطابقة مشتقات: جذع مشترك أو بادئة مشتركة ≥ 3 أحرف */
  function stemMatch(token, queryStem) {
    const t = stem(token);
    if (t === queryStem) return true;
    if (queryStem.length >= 3 && t.startsWith(queryStem)) return true;
    if (t.length >= 3 && queryStem.startsWith(t)) return true;
    return commonPrefixLen(t, queryStem) >= 3;
  }

  /* تقطيع نص منطقي إلى كلمات مع مواضعها في النص المنطَق */
  function tokenize(norm) {
    const tokens = [];
    const re = /[\u0621-\u064Aa-z0-9]+/g;
    let m;
    while ((m = re.exec(norm)) !== null) tokens.push({ w: m[0], i: m.index });
    return tokens;
  }

  /* مقطع سياق من النص الأصلي حول موضع مطابقة منطقي (start,end) — النص الأصلي لا يُمس */
  /* map هو كائن {norm, map, orig} الناتج من normalizeWithMap مع إضافة orig */
  function buildSnippet(map, start, end, context) {
    const origText = map.orig;
    const idxMap = map.map || [];
    context = context || 110;
    if (!idxMap.length) return { before: '', match: '', after: '' };
    const os = idxMap[Math.max(0, Math.min(idxMap.length - 1, start))] || 0;
    const oe = (idxMap[Math.min(idxMap.length - 1, end)] !== undefined ? idxMap[Math.min(idxMap.length - 1, end)] : origText.length - 1) + 1;
    let s = Math.max(0, os - context);
    let e = Math.min(origText.length, oe + context);
    while (s > 0 && !/[\s]/.test(origText[s - 1])) s--;
    while (e < origText.length && !/[\s]/.test(origText[e])) e++;
    /* النص الأصلي كما هو حرفياً: قبل + المقطع + بعد يساوي تماماً شريحة من الأصل
       (بلا مسافات مضافة تُفسد النقل — علامة الحذف وعلامتها المسافية فقط). */
    const before = (s > 0 ? '… ' : '') + origText.slice(s, os);
    const mid = origText.slice(os, oe);
    const after = origText.slice(oe, e) + (e < origText.length ? ' …' : '');
    return { before, match: mid, after };
  }

  /* ================= المطابقات ================= */

  function matchWord(norm, map, query) {
    const q = normalize(query);
    if (!q) return null;
    const idx = norm.indexOf(q);
    if (idx < 0) return null;
    return buildSnippet(map, idx, idx + q.length - 1);
  }

  function matchPhrase(norm, map, query) {
    const q = normalize(query).replace(/\s+/g, ' ').trim();
    if (!q) return null;
    const idx = norm.indexOf(q);
    if (idx < 0) return null;
    return buildSnippet(map, idx, idx + q.length - 1);
  }

  function matchDerivatives(norm, map, query) {
    const tokens = tokenize(norm);
    const qStem = stem(normalize(query));
    if (!qStem || qStem.length < 2) return null;
    for (const t of tokens) {
      if (stemMatch(t.w, qStem)) {
        const end = t.i + t.w.length - 1;
        return buildSnippet(map, t.i, end);
      }
    }
    return null;
  }

  /* المصطلحات القريبة: كل الكلمات ضمن نافذة من الكلمات المتتالية */
  function findProximityWindow(tokens, termStems, windowSize) {
    const n = tokens.length;
    if (!termStems.length || n < termStems.length) return null;
    for (let start = 0; start < n; start++) {
      const found = new Map();
      for (let j = start; j < n && j - start < windowSize; j++) {
        for (let k = 0; k < termStems.length; k++) {
          if (!found.has(k) && stemMatch(tokens[j].w, termStems[k])) found.set(k, j);
        }
        if (found.size === termStems.length) {
          let lo = Infinity, hi = -Infinity;
          for (const j of found.values()) { lo = Math.min(lo, j); hi = Math.max(hi, j); }
          return [lo, hi];
        }
      }
    }
    return null;
  }

  function matchProximity(norm, map, query, windowSize) {
    const terms = query.trim().split(/\s+/).map(t => stem(normalize(t))).filter(Boolean);
    if (!terms.length) return null;
    const tokens = tokenize(norm);
    const win = findProximityWindow(tokens, terms, Math.max(2, windowSize || 12));
    if (!win) return null;
    return buildSnippet(map, tokens[win[0]].i, tokens[win[1]].i + tokens[win[1]].w.length - 1);
  }

  /* البحث الموضوعي: كلمات مفتاحية متعددة، عدّاد الكلمات المتوفرة في الصفحة */
  function matchTopic(norm, map, query, requireAll) {
    const terms = query.trim().split(/\s+/).map(t => normalize(t)).filter(t => t.length >= 2);
    if (!terms.length) return null;
    let hits = 0;
    let firstHit = null;
    for (const t of terms) {
      const idx = norm.indexOf(t);
      if (idx >= 0) {
        hits++;
        if (!firstHit) firstHit = [idx, idx + t.length - 1];
      }
    }
    if (requireAll ? hits < terms.length : hits < 1) return null;
    const snip = firstHit ? buildSnippet(map, firstHit[0], firstHit[1]) : null;
    return { snippet: snip, hits, total: terms.length };
  }

  /* ================= محرك البحث العام ================= */

  /* ينفذ البحث في النصوص المستخرجة للكتب المحددة (أو كل الكتب المستخرجة) */
  async function searchAll(opts) {
    const {
      query, mode = 'word', windowSize = 12, requireAll = false,
      books = [], from = null, to = null, limit = 300
    } = opts || {};
    const results = [];
    const searched = [];
    if (!query || !query.trim()) return { results, searched, truncated: false };

    for (const book of books) {
      const doc = await window.ILSExtract.getTextDoc(book.id);
      if (!doc || !doc.pages.length) continue;
      searched.push({ id: book.id, name: book.name, author: book.author, pages: doc.pages.length });
      const fromP = from || 1;
      const toP = to || doc.totalPages;
      for (const page of doc.pages) {
        if (page.num < fromP || page.num > toP) continue;
        if (!page.text || !page.text.trim()) continue;
        const ctx = normalizeWithMap(page.text);
        const map = Object.assign(ctx, { orig: page.text });
        let hit = null;
        if (mode === 'phrase') hit = matchPhrase(map.norm, map, query);
        else if (mode === 'derivatives') hit = matchDerivatives(map.norm, map, query);
        else if (mode === 'proximity') hit = matchProximity(map.norm, map, query, windowSize);
        else if (mode === 'topic') hit = matchTopic(map.norm, map, query, requireAll);
        else hit = matchWord(map.norm, map, query);
        if (hit) {
          const snip = hit.snippet || hit;
          results.push({
            bookId: book.id,
            bookName: book.name,
            author: book.author || '',
            category: book.category || 'general',
            pageNum: page.num,
            chapter: page.chapter || null,
            ocr: !!page.ocr,
            logicalPages: !!doc.logicalPages,
            topicHits: hit.hits || null,
            topicTotal: hit.total || null,
            before: snip.before || '',
            match: snip.match || '',
            after: snip.after || ''
          });
          if (results.length >= limit) {
            return { results, searched, truncated: true };
          }
        }
      }
    }
    /* ترتيب موضوعي: الصفحات الأغنى بالكلمات المفتاحية أولاً */
    if (mode === 'topic') results.sort((a, b) => (b.topicHits || 0) - (a.topicHits || 0));
    return { results, searched, truncated: false };
  }

  window.ILSSearch = {
    normalizeWithMap, normalize, stem, stemMatch, tokenize, commonPrefixLen,
    buildSnippet, matchWord, matchPhrase, matchDerivatives, matchProximity,
    matchTopic, findProximityWindow, searchAll
  };
})();
