/* مصنع الدروس والمحاضرات — طبقة التخزين المحلي (IndexedDB)
   كل شيء يُخزن محلياً في متصفح المستخدم؛ لا شيء يُرسل للخارج. */
(function () {
  'use strict';

  const DB_NAME = 'ils-db';
  const DB_VERSION = 3;
  const STORES = { BOOKS: 'books', LESSONS: 'lessons', SETTINGS: 'settings', TEXTS: 'texts', BENEFITS: 'benefits', EVIDENCES: 'evidences' };

  let dbPromise = null;

  function attemptOpen(version) {
    return new Promise((resolve, reject) => {
      const req = version ? indexedDB.open(DB_NAME, version) : indexedDB.open(DB_NAME);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.BOOKS)) {
          const s = db.createObjectStore(STORES.BOOKS, { keyPath: 'id' });
          s.createIndex('category', 'category');
          s.createIndex('addedAt', 'addedAt');
        }
        if (!db.objectStoreNames.contains(STORES.LESSONS)) {
          const s = db.createObjectStore(STORES.LESSONS, { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS);
        }
        if (!db.objectStoreNames.contains(STORES.TEXTS)) {
          db.createObjectStore(STORES.TEXTS, { keyPath: 'bookId' });
        }
        if (!db.objectStoreNames.contains(STORES.BENEFITS)) {
          const s = db.createObjectStore(STORES.BENEFITS, { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains(STORES.EVIDENCES)) {
          const s = db.createObjectStore(STORES.EVIDENCES, { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
          s.createIndex('type', 'type');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /* فتح قاعدة البيانات مع تحمّل تعارض الإصدارات (صفحة قديمة مخبأة) */
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = attemptOpen(DB_VERSION).catch(err => {
      if (err && err.name === 'VersionError') return attemptOpen(undefined);
      throw err;
    });
    return dbPromise;
  }

  function tx(db, store, mode) {
    return db.transaction(store, mode).objectStore(store);
  }

  function wrap(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  const Store = {
    STORES,
    async add(storeName, value) {
      const db = await openDB();
      return wrap(tx(db, storeName, 'readwrite').add(value));
    },
    async put(storeName, value) {
      const db = await openDB();
      return wrap(tx(db, storeName, 'readwrite').put(value));
    },
    async putSetting(key, value) {
      const db = await openDB();
      return wrap(tx(db, STORES.SETTINGS, 'readwrite').put(value, key));
    },
    async get(storeName, key) {
      const db = await openDB();
      return wrap(tx(db, storeName, 'readonly').get(key));
    },
    async getSetting(key) {
      const db = await openDB();
      return wrap(tx(db, STORES.SETTINGS, 'readonly').get(key));
    },
    async delete(storeName, key) {
      const db = await openDB();
      return wrap(tx(db, storeName, 'readwrite').delete(key));
    },
    async clear(storeName) {
      const db = await openDB();
      return wrap(tx(db, storeName, 'readwrite').clear());
    },
    async all(storeName) {
      const db = await openDB();
      const items = await wrap(tx(db, storeName, 'readonly').getAll());
      return items || [];
    }
  };

  /* ---------- أدوات مساعدة ---------- */

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 0) return '0';
    const units = ['بايت', 'ك.ب', 'م.ب', 'غ.ب'];
    let i = 0, n = bytes;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + ' ' + units[i];
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch (e) { return new Date(ts).toLocaleDateString(); }
  }

  const CATEGORIES = [
    'tafsir', 'hadith', 'seerah', 'biographies', 'fiqh', 'aqidah',
    'zuhd', 'ethics', 'tazkiyah', 'education', 'language', 'general'
  ];

  const CATEGORY_LABELS = {
    tafsir: 'التفسير وعلوم القرآن',
    hadith: 'الحديث وشرحه',
    seerah: 'السيرة والتاريخ',
    biographies: 'التراجم والطبقات',
    fiqh: 'الفقه وأصوله',
    aqidah: 'العقيدة',
    zuhd: 'الزهد والرقائق',
    ethics: 'الأخلاق والآداب',
    tazkiyah: 'التزكية والسلوك',
    education: 'التربية والتعليم',
    language: 'اللغة العربية',
    general: 'عام / متفرقات'
  };

  const LESSON_TYPES = {
    doc_scholarly: 'درس علمي موثق',
    faith_edu: 'درس إيماني وتربوي',
    self_purification: 'درس في تزكية النفس',
    tafsir: 'درس في التفسير والتدبر',
    seerah_history: 'درس في السيرة والتاريخ',
    ethics: 'درس في الأخلاق والآداب',
    students: 'درس للطلاب',
    general_lecture: 'محاضرة عامة',
    story_lecture: 'محاضرة قصصية',
    khutbah: 'خطبة وموعظة'
  };

  const AUDIENCES = {
    general: 'عامة الناس', students: 'طلاب العلم', beginners: 'مبتدئون',
    advanced: 'متقدمون / متخصصون', youth: 'الشباب', women: 'نساء', kids: 'أطفال'
  };

  const FORMATS = {
    pdf: 'PDF', docx: 'DOCX', epub: 'EPUB'
  };

  /* التعرف على الصيغة من الامتداد أو نوع MIME */
  function detectFormat(file) {
    const ext = (file.name || '').toLowerCase().split('.').pop();
    if (ext === 'pdf' || file.type === 'application/pdf') return 'pdf';
    if (ext === 'docx') return 'docx';
    if (ext === 'epub' || file.type === 'application/epub+zip') return 'epub';
    return null;
  }

  /* إنشاء سجل كتاب جديد من ملف مرفوع */
  function makeBookRecord(file) {
    const format = detectFormat(file);
    if (!format) return { error: 'unsupported' };
    const name = (file.name || '').replace(/\.(pdf|docx|epub)$/i, '').trim() || 'كتاب بدون عنوان';
    return {
      record: {
        id: uuid(),
        name,
        originalName: file.name,
        author: '',
        category: 'general',
        format,
        size: file.size,
        addedAt: Date.now(),
        meta: { pages: null, chapters: null, extractionStatus: 'pending' },
        blob: file
      }
    };
  }

  window.ILS = {
    Store, STORES, uuid, formatBytes, formatDate,
    CATEGORIES, CATEGORY_LABELS, LESSON_TYPES, AUDIENCES, FORMATS,
    makeBookRecord, detectFormat
  };
})();
