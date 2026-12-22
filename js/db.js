/**
 * МатБақылау — Бірыңғай дерекқор адаптері (Local IndexedDB + Firebase)
 */
(function () {
  const LS_PIN_KEY = 'matbak_teacher_pin_hash';
  const LS_FB_KEY = 'matbak_firebase_config';
  const LS_SEEDED_KEY = 'matbak_seeded_v1';
  const IDB_NAME = 'matbakylau_db';
  const IDB_VERSION = 1;

  // ---- Simple SHA-256 hash helper ----
  async function sha256(text) {
    const data = new TextEncoder().encode(String(text));
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function makeId(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  // ---- IndexedDB Wrapper ----
  function openIDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('exams')) {
          db.createObjectStore('exams', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sessions')) {
          const s = db.createObjectStore('sessions', { keyPath: 'id' });
          s.createIndex('examId', 'examId', { unique: false });
        }
        if (!db.objectStoreNames.contains('screenshots')) {
          const sh = db.createObjectStore('screenshots', { keyPath: 'id' });
          sh.createIndex('sessionId', 'sessionId', { unique: false });
        }
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGetAll(storeName) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(storeName, key) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, val) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(val);
      req.onsuccess = () => resolve(val);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(storeName, key) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function idbClear(storeName) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGetByIndex(storeName, indexName, val) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const idx = tx.objectStore(storeName).index(indexName);
      const req = idx.getAll(val);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  // ---- Database Manager ----
  const DB = {
    mode: 'local', // 'local' | 'firebase'
    fb: null,
    fbError: null,
    listeners: new Set(),

    getActiveFirebaseConfig() {
      // Priority 1: localStorage override from Teacher Settings
      try {
        const saved = localStorage.getItem(LS_FB_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && parsed.apiKey && parsed.projectId) return parsed;
        }
      } catch (_) {}
      // Priority 2: js/config.js (committed to GitHub Pages for all students)
      const cfg = window.MATBAK_CONFIG && window.MATBAK_CONFIG.firebase;
      if (cfg && cfg.apiKey && cfg.projectId) return cfg;
      return null;
    },

    async init() {
      // Ensure default teacher PIN hash exists
      if (!localStorage.getItem(LS_PIN_KEY)) {
        const def = (window.MATBAK_CONFIG && window.MATBAK_CONFIG.defaultTeacherPin) || '1234';
        localStorage.setItem(LS_PIN_KEY, await sha256(def));
      }

      const fbCfg = this.getActiveFirebaseConfig();
      if (fbCfg) {
        try {
          await this.connectFirebase(fbCfg);
          this.mode = 'firebase';
          this.fbError = null;
          return this.mode;
        } catch (err) {
          console.warn('Firebase қосылмады, жергілікті режимге ауысуда:', err);
          this.fbError = err.message || String(err);
          this.mode = 'local';
        }
      } else {
        this.mode = 'local';
      }

      // Seed demo data once in local mode
      await this.ensureDemoSeed();
      return this.mode;
    },

    async connectFirebase(cfg) {
      const [appMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
      ]);

      const appName = 'matbakylau';
      const existing = appMod.getApps().find((a) => a.name === appName);
      if (existing) {
        await appMod.deleteApp(existing);
      }
      const app = appMod.initializeApp(cfg, appName);
      const firestore = fsMod.getFirestore(app);

      // Quick connectivity check (read exams limit 1)
      const q = fsMod.query(fsMod.collection(firestore, 'exams'), fsMod.limit(1));
      await fsMod.getDocs(q);

      this.fb = { app, firestore, fs: fsMod, cfg };
    },

    async saveFirebaseConfig(cfg) {
      if (!cfg) {
        localStorage.removeItem(LS_FB_KEY);
        this.fb = null;
        this.mode = 'local';
        await this.ensureDemoSeed();
        return { mode: 'local' };
      }
      await this.connectFirebase(cfg);
      localStorage.setItem(LS_FB_KEY, JSON.stringify(cfg));
      this.mode = 'firebase';
      this.fbError = null;
      return { mode: 'firebase' };
    },

    // ---- PIN Auth ----
    async verifyPin(pin) {
      const hash = await sha256(pin);
      return hash === localStorage.getItem(LS_PIN_KEY);
    },

    async changePin(newPin) {
      localStorage.setItem(LS_PIN_KEY, await sha256(newPin));
    },

    // ---- Demo Seeding ----
    async ensureDemoSeed() {
      const seeded = localStorage.getItem(LS_SEEDED_KEY);
      if (seeded) return;
      const existingExams = await idbGetAll('exams');
      if (existingExams.length === 0 && window.MATBAK_SEED) {
        const { exams, sessions, screenshots } = window.MATBAK_SEED.createDemoData();
        for (const e of exams) await idbPut('exams', e);
        for (const s of sessions) await idbPut('sessions', s);
        for (const sh of screenshots) await idbPut('screenshots', sh);
      }
      localStorage.setItem(LS_SEEDED_KEY, '1');
    },

    async clearDemoData() {
      const exams = await this.listExams();
      const sessions = await this.listSessions();
      for (const e of exams) {
        if (e.isDemo) await this.deleteExam(e.id);
      }
      for (const s of sessions) {
        if (s.isDemo) await this.deleteSession(s.id);
      }
      localStorage.setItem(LS_SEEDED_KEY, '1');
    },

    async resetAllLocal() {
      await idbClear('exams');
      await idbClear('sessions');
      await idbClear('screenshots');
      await idbClear('files');
      localStorage.removeItem(LS_SEEDED_KEY);
    },

    // ---- Exams CRUD ----
    async listExams() {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        const snap = await fs.getDocs(fs.collection(firestore, 'exams'));
        return snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      }
      const list = await idbGetAll('exams');
      return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    },

    async getExamByCode(code) {
      const clean = String(code || '').trim().toUpperCase();
      if (!clean) return null;
      const exams = await this.listExams();
      return exams.find((e) => String(e.code || '').toUpperCase() === clean) || null;
    },

    async getExamById(id) {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        const snap = await fs.getDoc(fs.doc(firestore, 'exams', id));
        return snap.exists() ? snap.data() : null;
      }
      return idbGet('exams', id);
    },

    async saveExam(exam) {
      const item = Object.assign({}, exam);
      if (!item.id) item.id = makeId('exam');
      if (!item.createdAt) item.createdAt = Date.now();
      item.updatedAt = Date.now();
      item.code = String(item.code || '').trim().toUpperCase();

      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        await fs.setDoc(fs.doc(firestore, 'exams', item.id), item);
        return item;
      }
      return idbPut('exams', item);
    },

    async deleteExam(id) {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        await fs.deleteDoc(fs.doc(firestore, 'exams', id));
        return;
      }
      return idbDelete('exams', id);
    },

    // ---- File storage (for PDFs in local mode) ----
    async saveFileBlob(fileObj) {
      const id = makeId('file');
      if (this.mode === 'firebase') {
        // Store small PDFs (<700 KB) directly as dataUrl in Firestore 'files' collection
        // so Spark projects without Storage billing still work smoothly!
        if (fileObj.size <= 700 * 1024) {
          const dataUrl = await blobToDataUrl(fileObj);
          const { firestore, fs } = this.fb;
          await fs.setDoc(fs.doc(firestore, 'files', id), {
            id,
            name: fileObj.name,
            type: fileObj.type,
            size: fileObj.size,
            dataUrl,
            createdAt: Date.now(),
          });
          return { id, name: fileObj.name, size: fileObj.size, storage: 'firestore' };
        }
        throw new Error('PDF файл 700 КБ-тан үлкен. Google Drive сілтемесін қойыңыз немесе файлды қысып жүктеңіз.');
      }
      const dataUrl = await blobToDataUrl(fileObj);
      await idbPut('files', { id, name: fileObj.name, type: fileObj.type, size: fileObj.size, dataUrl });
      return { id, name: fileObj.name, size: fileObj.size, storage: 'idb' };
    },

    async getFileRecord(id) {
      if (!id) return null;
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        const snap = await fs.getDoc(fs.doc(firestore, 'files', id));
        return snap.exists() ? snap.data() : null;
      }
      return idbGet('files', id);
    },

    // ---- Sessions CRUD ----
    async listSessions() {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        const snap = await fs.getDocs(fs.collection(firestore, 'sessions'));
        return snap.docs.map((d) => d.data()).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
      }
      const list = await idbGetAll('sessions');
      return list.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
    },

    subscribeSessions(callback) {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        return fs.onSnapshot(
          fs.collection(firestore, 'sessions'),
          (snap) => {
            const list = snap.docs
              .map((d) => d.data())
              .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
            callback(list);
          },
          (err) => console.warn('Realtime subscription error:', err)
        );
      }
      return () => {};
    },

    async saveSession(session) {
      const item = Object.assign({}, session);
      if (!item.id) item.id = makeId('sess');
      item.updatedAt = Date.now();
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        await fs.setDoc(fs.doc(firestore, 'sessions', item.id), item);
        return item;
      }
      return idbPut('sessions', item);
    },

    async deleteSession(id) {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        const shots = await this.listScreenshots(id);
        for (const sh of shots) {
          await fs.deleteDoc(fs.doc(firestore, 'sessions', id, 'screenshots', sh.id));
        }
        await fs.deleteDoc(fs.doc(firestore, 'sessions', id));
        return;
      }
      const shots = await idbGetByIndex('screenshots', 'sessionId', id);
      for (const sh of shots) {
        await idbDelete('screenshots', sh.id);
      }
      await idbDelete('sessions', id);
    },

    // ---- Screenshots CRUD ----
    async saveScreenshot(shot) {
      const item = Object.assign({}, shot);
      if (!item.id) item.id = makeId('shot');
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        await fs.setDoc(fs.doc(firestore, 'sessions', item.sessionId, 'screenshots', item.id), item);
        return item;
      }
      return idbPut('screenshots', item);
    },

    async listScreenshots(sessionId) {
      if (this.mode === 'firebase') {
        const { firestore, fs } = this.fb;
        const snap = await fs.getDocs(fs.collection(firestore, 'sessions', sessionId, 'screenshots'));
        return snap.docs.map((d) => d.data()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      }
      const list = await idbGetByIndex('screenshots', 'sessionId', sessionId);
      return list.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    },

    async exportAllLocal() {
      const [exams, sessions, screenshots] = await Promise.all([
        this.listExams(),
        this.listSessions(),
        this.mode === 'local' ? idbGetAll('screenshots') : Promise.resolve([]),
      ]);
      return { exportedAt: Date.now(), version: 1, exams, sessions, screenshots };
    },

    makeId,
  };

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  window.MATBAK_DB = DB;
})();
