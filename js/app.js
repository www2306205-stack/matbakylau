/**
 * МатБақылау — Негізгі интерфейс контроллері
 */
(function () {
  const DB = window.MATBAK_DB;
  const Proctor = window.MATBAK_PROCTOR;

  const state = {
    view: 'landing', // 'landing' | 'checklist' | 'exam' | 'finish' | 'teacher'
    teacherTab: 'monitoring', // 'monitoring' | 'exams' | 'settings'
    teacherUnlocked: sessionStorage.getItem('matbak_teacher_unlocked') === '1',

    exams: [],
    sessions: [],
    unsubSessions: null,

    // Student flow
    studentName: '',
    studentClass: '',
    activeExam: null,
    activeSession: null,
    activeShots: [],
    proctor: null,
    timerId: null,
    remainingSec: 0,
    screenReady: false,
    screenWarning: '',
    pdfObjectUrls: [],

    // Filters
    filterExamId: 'all',
    filterRisk: 'all',
    filterQuery: '',

    // Lightbox state
    lightboxItems: [],
    lightboxIndex: 0,

    // Draft exam inside modal
    draftExam: null,
  };

  // ---- Utilities ----
  function $(sel, root = document) {
    return root.querySelector(sel);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtTime(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleTimeString('kk-KZ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }

  function fmtDateShort(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleString('kk-KZ', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    if (s < 60) return `${s} сек`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m < 60) return rem ? `${m} мин ${rem} сек` : `${m} мин`;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h} сағ ${rm} мин`;
  }

  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function riskInfo(sess) {
    const exits = Number(sess.tabExitCount || 0);
    const away = Number(sess.totalAwaySec || 0);
    const stops = Number(sess.screenShareStops || 0);
    const copies = Number(sess.copyAttempts || 0);
    const score = exits * 25 + Math.floor(away / 5) + stops * 40 + copies * 12;

    if (stops > 0 || exits >= 3 || away >= 60 || score >= 65) {
      return { level: 'high', label: 'Жоғары', badge: 'badge-danger' };
    }
    if (exits >= 1 || away >= 10 || copies >= 1 || (sess.fullscreenExits || 0) >= 1) {
      return { level: 'medium', label: 'Орташа', badge: 'badge-warn' };
    }
    return { level: 'low', label: 'Таза', badge: 'badge-ok' };
  }

  function renderMath(container) {
    if (!container || typeof window.renderMathInElement !== 'function') return;
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true },
        ],
        throwOnError: false,
      });
    } catch (_) {}
  }

  function toast(msg, type = '') {
    const stack = $('#toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 180ms ease';
      setTimeout(() => el.remove(), 200);
    }, 3200);
  }

  function copyText(text, successMsg = 'Көшірілді!') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(successMsg, 'ok')).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, msg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast(msg, 'ok');
    } catch (_) {
      toast('Көшіру мүмкін болмады', 'warn');
    }
    ta.remove();
  }

  function downloadFile(filename, content, mime = 'application/json;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function compressImageFile(file, maxW = 1400, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxW / img.width);
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function normalizePdfEmbedUrl(url) {
    const u = String(url || '').trim();
    if (!u) return '';
    // Convert Google Drive share link to embeddable /preview
    const driveMatch = u.match(/drive\.google\.com\/file\/d\/([^/]+)/);
    if (driveMatch) {
      return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
    }
    return u;
  }

  function cleanupPdfUrls() {
    state.pdfObjectUrls.forEach((u) => URL.revokeObjectURL(u));
    state.pdfObjectUrls = [];
  }

  function randomExamCode() {
    const prefixes = ['MAT', 'ALG', 'GEO', 'BJB', 'TJB'];
    const p = prefixes[Math.floor(Math.random() * prefixes.length)];
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return `${p}-${s}`;
  }

  function updateModeIndicator() {
    const ind = $('#modeIndicator');
    const foot = $('#footerModeText');
    if (DB.mode === 'firebase') {
      if (ind) {
        ind.textContent = 'Онлайн (Firebase)';
        ind.classList.add('cloud');
      }
      if (foot) foot.textContent = `Firebase қосулы • ${DB.fb.cfg.projectId}`;
    } else {
      if (ind) {
        ind.textContent = 'Жергілікті режим';
        ind.classList.remove('cloud');
      }
      if (foot) foot.textContent = 'GitHub Pages • Firebase қосуға дайын';
    }
  }

  function triggerLabel(trigger) {
    const map = {
      start: 'Бастау сәті',
      auto: 'Автоматты',
      exit: 'Беттен шығу',
      return: 'Қайтқан сәт',
      away: 'Сыртта жүргенде',
    };
    return map[trigger] || 'Скриншот';
  }

  // ---- Icons ----
  const ICONS = {
    shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    eye: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    screen: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    sigma: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 7V4H6l6 8-6 8h12v-3"/></svg>',
    paper: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
    check: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    alert: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>',
    edit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    download: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    upload: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    print: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
  };

  // ---- Data Loading ----
  async function reloadData() {
    state.exams = await DB.listExams();
    state.sessions = await DB.listSessions();
  }

  function ensureRealtimeSubscription() {
    if (state.unsubSessions) {
      state.unsubSessions();
      state.unsubSessions = null;
    }
    if (DB.mode === 'firebase') {
      state.unsubSessions = DB.subscribeSessions((list) => {
        state.sessions = list;
        if (state.view === 'teacher' && state.teacherTab === 'monitoring') {
          renderTeacherMonitoring();
        }
      });
    }
  }

  // ---- Main Render Router ----
  function render() {
    const topbar = $('#topbar');
    const foot = $('#siteFoot');
    const root = $('#appRoot');

    const inExam = state.view === 'exam';
    topbar.classList.toggle('hidden', inExam);
    foot.classList.toggle('hidden', inExam);

    updateModeIndicator();

    if (state.view === 'landing') {
      renderLanding(root);
    } else if (state.view === 'checklist') {
      renderChecklist(root);
    } else if (state.view === 'exam') {
      renderExamView(root);
    } else if (state.view === 'finish') {
      renderFinish(root);
    } else if (state.view === 'teacher') {
      renderTeacher(root);
    }
  }

  // ========================================================================
  // VIEW 1: LANDING / STUDENT ENTRY
  // ========================================================================
  function renderLanding(root) {
    const urlCode = new URLSearchParams(window.location.search).get('code') || '';
    const activeExams = state.exams.filter((e) => e.active);

    root.innerHTML = `
      <div class="page">
        <section class="hero-shell">
          <div>
            <h1 class="hero-title">Математикалық БЖБ және ТЖБ-ны адал бақылаумен өткізіңіз</h1>
            <p class="hero-lead">
              Оқушы сайтта тек тапсырма берілгенін көріп, шығару жолын дәптерге жазады.
              Жүйе басқа вкладкаға шығу санын, сыртта болған уақытын және экран скриншоттарын мұғалімге тіркейді.
            </p>
            <ul class="hero-points">
              <li class="hero-point">
                <span class="hero-point-icon">${ICONS.sigma}</span>
                <div>
                  <strong>Формула, сурет және PDF тапсырмалар</strong>
                  <span>LaTeX формулалар, дайын фотосурет немесе PDF файл түрінде оңай салынады.</span>
                </div>
              </li>
              <li class="hero-point">
                <span class="hero-point-icon">${ICONS.eye}</span>
                <div>
                  <strong>Вкладка ауыстыру мен уақытты дәл есептеу</strong>
                  <span>Әр шығу сәті, сағат нешеде және неше секундқа кеткені хронологияда сақталады.</span>
                </div>
              </li>
              <li class="hero-point">
                <span class="hero-point-icon">${ICONS.screen}</span>
                <div>
                  <strong>Экран бөлісу арқылы скриншот бақылау</strong>
                  <span>Қалауыңызша әр жұмысқа міндетті экран скриншотын қосып, басқа бетті қарағанын көре аласыз.</span>
                </div>
              </li>
            </ul>

            <div class="sample-formula-strip" id="heroFormulaStrip">
              <span>Қолдайтын өрнек үлгісі:</span>
              <span>$x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$</span>
              <span>$\\int_0^1 x^2\\,dx = \\frac{1}{3}$</span>
            </div>
          </div>

          <div class="entry-card">
            <h2>Жұмысты бастау</h2>
            <p class="entry-sub">Мұғалім берген кодты және аты-жөніңізді енгізіңіз.</p>

            <form class="entry-form" id="studentEntryForm">
              <div class="field">
                <label for="entryCode">Тапсырма коды</label>
                <input id="entryCode" class="input input-mono" type="text" placeholder="Мысалы: ALG-8B" value="${esc(urlCode.toUpperCase())}" autocomplete="off" required />
              </div>

              <div class="form-grid">
                <div class="field">
                  <label for="entryName">Аты-жөні</label>
                  <input id="entryName" class="input" type="text" placeholder="Мысалы: Әлиев Арман" value="${esc(state.studentName)}" required />
                </div>
                <div class="field">
                  <label for="entryClass">Сыныбы</label>
                  <input id="entryClass" class="input" type="text" placeholder="Мысалы: 8Б" value="${esc(state.studentClass)}" required />
                </div>
              </div>

              <button type="submit" class="btn btn-primary btn-lg btn-block">
                Тапсырмаға өту
              </button>
            </form>

            ${activeExams.length > 0 ? `
              <div class="quick-codes">
                <span class="quick-codes-label">Қолжетімді жұмыстар (жылдам таңдау):</span>
                <div class="quick-code-list">
                  ${activeExams.slice(0, 4).map((e) => `
                    <button type="button" class="quick-code-btn" data-pick-code="${esc(e.code)}">
                      <span class="code-chip">${esc(e.code)}</span>
                      <span>${esc(e.type)} • ${esc(e.grade)}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            <div class="entry-teacher-note">
              <span>Мұғалімсіз бе?</span>
              <button type="button" class="btn btn-ghost btn-sm" id="inlineTeacherBtn">Панельге кіру →</button>
            </div>
          </div>
        </section>
      </div>
    `;

    renderMath($('#heroFormulaStrip'));

    root.querySelectorAll('[data-pick-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#entryCode').value = btn.dataset.pickCode;
        $('#entryName').focus();
      });
    });

    $('#inlineTeacherBtn').addEventListener('click', openTeacherGate);

    $('#studentEntryForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const code = $('#entryCode').value.trim().toUpperCase();
      const name = $('#entryName').value.trim();
      const cls = $('#entryClass').value.trim();
      if (!code || !name || !cls) {
        toast('Барлық өрісті толтырыңыз', 'warn');
        return;
      }

      const exam = await DB.getExamByCode(code);
      if (!exam) {
        toast(`«${code}» коды бойынша тапсырма табылмады`, 'danger');
        return;
      }
      if (!exam.active) {
        toast('Бұл жұмыс қазір жабық. Мұғалімнен тексеруді сұраңыз.', 'warn');
        return;
      }

      state.studentName = name;
      state.studentClass = cls;
      state.activeExam = exam;
      state.screenReady = false;
      state.screenWarning = '';

      if (state.proctor) {
        state.proctor.stop();
      }
      state.proctor = new Proctor.ProctorEngine({
        config: exam.proctoring || {},
        onEvent: handleProctorEvent,
        onScreenshot: handleProctorScreenshot,
        onAwayReturn: handleAwayReturn,
        onLockChange: handleLockChange,
      });

      state.view = 'checklist';
      render();
    });
  }

  // ========================================================================
  // VIEW 2: STUDENT PRE-EXAM CHECKLIST
  // ========================================================================
  function renderChecklist(root) {
    const exam = state.activeExam;
    const p = exam.proctoring || {};
    const needScreen = !!p.requireScreenShare;
    const screenSupported = Proctor.isScreenShareSupported();
    const canStart = (!needScreen || state.screenReady);

    root.innerHTML = `
      <div class="page-narrow">
        <div class="card card-pad">
          <div class="checklist-header">
            <div>
              <span class="badge badge-primary">${esc(exam.type)} • ${esc(exam.grade)}</span>
              <h1>${esc(exam.title)}</h1>
              <div class="meta-row">
                <span>Оқушы: <strong>${esc(state.studentName)}</strong> (${esc(state.studentClass)})</span>
                <span>Ұзақтығы: <strong>${exam.durationMin} минут</strong></span>
                <span>Тапсырма саны: <strong>${(exam.tasks || []).length}</strong></span>
              </div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="backToLandingBtn">← Артқа</button>
          </div>

          ${exam.instructions ? `
            <div class="paper-notice">
              ${ICONS.paper}
              <span>${esc(exam.instructions)}</span>
            </div>
          ` : ''}

          <h3 style="margin:0 0 10px;font-size:0.96rem;">Бақылау ережелері</h3>
          <ul class="rules-list">
            <li class="rule-item">
              ${ICONS.paper}
              <span><strong>Тек қағазға жазасыз:</strong> сайтта жауап енгізу өрісі жоқ — барлық шығару жолын дәптерге ұқыпты жазыңыз.</span>
            </li>
            <li class="rule-item">
              ${ICONS.eye}
              <span><strong>Вкладка бақылауы:</strong> басқа вкладка ашу, браузерді кішірейту немесе басқа бағдарламаға ауысу саны мен уақыты мұғалімге тіркеледі.</span>
            </li>
            ${p.requireFullscreen ? `
              <li class="rule-item">
                ${ICONS.shield}
                <span><strong>Толық экран режимі:</strong> жұмыс кезінде браузер толық экранға өтеді. Шықсаңыз, ескерту көрсетіліп, оқиға жазылады.</span>
              </li>
            ` : ''}
            ${p.blockCopy ? `
              <li class="rule-item">
                ${ICONS.shield}
                <span><strong>Қорғаныс:</strong> мәтін көшіру (Ctrl+C), оң жақ батырма және PrintScreen әрекеттері бұғатталады әрі тіркеледі.</span>
              </li>
            ` : ''}
          </ul>

          ${needScreen ? `
            <div class="screen-share-box ${state.screenReady ? 'ready' : (state.screenWarning ? 'warn' : '')}">
              <div class="screen-share-info">
                <strong>
                  ${state.screenReady ? 'Экранмен бөлісу қосылды ✓' : 'Міндетті қадам: «Бүкіл экранмен» бөлісіңіз'}
                </strong>
                <span>
                  ${state.screenReady
                    ? (state.screenWarning || `Әр ${p.screenshotIntervalSec || 30} сек сайын және басқа бетке шыққанда скриншот түсіріледі.`)
                    : (screenSupported
                        ? 'Батырманы басқан соң терезеде «Бүкіл экран» (Entire Screen) нұсқасын таңдаңыз.'
                        : 'Бұл құрылғы/браузер экранмен бөлісуді қолдамайды. Компьютерде Chrome немесе Edge арқылы ашыңыз.')}
                </span>
              </div>
              <button type="button" class="btn ${state.screenReady ? 'btn-secondary' : 'btn-primary'}" id="enableScreenShareBtn" ${!screenSupported ? 'disabled' : ''}>
                ${ICONS.screen}
                ${state.screenReady ? 'Қайта таңдау' : 'Экранды қосу'}
              </button>
            </div>
          ` : ''}

          <label class="consent-check">
            <input type="checkbox" id="consentCheckbox" />
            <span>Мен бақылау ережелерімен таныстым, өз бетінше жұмыс істейтінімді растаймын.</span>
          </label>

          <button type="button" class="btn btn-primary btn-lg btn-block" id="startExamNowBtn" disabled>
            Жұмысты бастау
          </button>

          ${needScreen && !screenSupported ? `
            <p class="field-hint" style="text-align:center;margin-top:10px;color:var(--danger);">
              Телефонда экран скриншоты істемейді. Егер мұғалім рұқсат етсе, скриншотсыз нұсқаны ашуын сұраңыз.
            </p>
          ` : ''}
        </div>
      </div>
    `;

    $('#backToLandingBtn').addEventListener('click', () => {
      if (state.proctor) state.proctor.stop();
      state.view = 'landing';
      render();
    });

    const consent = $('#consentCheckbox');
    const startBtn = $('#startExamNowBtn');
    const updateStartDisabled = () => {
      startBtn.disabled = !(consent.checked && canStart);
    };
    consent.addEventListener('change', updateStartDisabled);

    const shareBtn = $('#enableScreenShareBtn');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        const res = await state.proctor.requestScreenShare();
        if (res.ok) {
          state.screenReady = true;
          state.screenWarning = res.isEntireScreen
            ? ''
            : 'Ескерту: сіз бүкіл экран емес, жеке вкладка/терезе таңдадыңыз. Дұрыс бақылау үшін «Бүкіл экран» таңдағаныңыз жөн.';
          toast('Экранмен бөлісу қосылды', res.isEntireScreen ? 'ok' : 'warn');
        } else {
          state.screenReady = false;
          state.screenWarning = res.message || '';
          toast(res.message || 'Экранды қосу сәтсіз болды', 'danger');
        }
        renderChecklist(root);
        // Keep consent checked if user already checked it
      });
    }

    startBtn.addEventListener('click', startExamSession);
  }

  async function startExamSession() {
    const exam = state.activeExam;
    const p = exam.proctoring || {};

    if (p.requireFullscreen) {
      await state.proctor.requestFullscreen();
    }

    const now = Date.now();
    const session = {
      id: DB.makeId('sess'),
      examId: exam.id,
      examCode: exam.code,
      examTitle: exam.title,
      studentName: state.studentName,
      studentClass: state.studentClass,
      status: 'active',
      startedAt: now,
      finishedAt: null,
      durationSec: 0,
      tabExitCount: 0,
      totalAwaySec: 0,
      maxAwaySec: 0,
      copyAttempts: 0,
      fullscreenExits: 0,
      screenShareStops: 0,
      screenShareEnabled: state.proctor.hasScreenShare(),
      screenshotCount: 0,
      deviceInfo: Proctor.detectDeviceInfo(),
      events: [
        {
          ts: now,
          type: 'exam_start',
          severity: 'info',
          label: 'Жұмысты бастады',
          detail: state.proctor.hasScreenShare()
            ? 'Экранмен бөлісу белсенді.'
            : 'Тек вкладка бақылауы белсенді.',
        },
      ],
    };

    state.activeSession = session;
    state.activeShots = [];
    state.remainingSec = (Number(exam.durationMin) || 40) * 60;

    await DB.saveSession(session);
    state.proctor.start();

    if (state.timerId) clearInterval(state.timerId);
    state.timerId = setInterval(() => {
      state.remainingSec -= 1;
      const clock = $('#examTimerClock');
      if (clock) {
        clock.textContent = fmtClock(state.remainingSec);
        clock.classList.toggle('low', state.remainingSec <= 300);
      }
      if (state.remainingSec <= 0) {
        clearInterval(state.timerId);
        state.timerId = null;
        toast('Уақыт аяқталды! Жұмыс автоматты түрде жабылуда.', 'warn');
        finishExamSession(true);
      }
    }, 1000);

    state.view = 'exam';
    render();
  }

  // ---- Proctor Callbacks ----
  function handleProctorEvent(ev) {
    const s = state.activeSession;
    if (!s || s.status !== 'active') return;

    const record = {
      ts: Date.now(),
      type: ev.type,
      severity: ev.severity || 'warn',
      label: ev.label,
      detail: ev.detail || '',
    };

    if (ev.type === 'tab_exit') {
      s.tabExitCount = (s.tabExitCount || 0) + 1;
      record.label = `${ev.label} (#${s.tabExitCount})`;
    } else if (ev.type === 'tab_return' && ev.awaySec) {
      s.totalAwaySec = (s.totalAwaySec || 0) + ev.awaySec;
      s.maxAwaySec = Math.max(s.maxAwaySec || 0, ev.awaySec);
    } else if (ev.type === 'copy_attempt' || ev.type === 'context_menu') {
      s.copyAttempts = (s.copyAttempts || 0) + 1;
    } else if (ev.type === 'fullscreen_exit') {
      s.fullscreenExits = (s.fullscreenExits || 0) + 1;
    } else if (ev.type === 'screenshare_stop') {
      s.screenShareStops = (s.screenShareStops || 0) + 1;
      s.screenShareEnabled = false;
    }

    s.events.push(record);
    updateExamIntegrityBadge();
    DB.saveSession(s).catch(() => {});
  }

  function handleProctorScreenshot(shot) {
    const s = state.activeSession;
    if (!s) return;
    const item = {
      id: DB.makeId('shot'),
      sessionId: s.id,
      ts: shot.ts,
      trigger: shot.trigger,
      suspicious: !!shot.suspicious,
      dataUrl: shot.dataUrl,
    };
    state.activeShots.push(item);
    s.screenshotCount = state.activeShots.length;
    DB.saveScreenshot(item).catch(() => {});
    DB.saveSession(s).catch(() => {});
    updateExamIntegrityBadge();
  }

  function handleAwayReturn(awaySec) {
    if (state.view !== 'exam') return;
    const s = state.activeSession;
    showOverlay(`
      <div class="lock-overlay">
        <div class="lock-card">
          <div class="lock-icon">${ICONS.alert}</div>
          <h2>Беттен шығу тіркелді</h2>
          <p>
            Сіз тапсырма бетінен <strong>${fmtDuration(awaySec)}</strong> уақытқа шықтыңыз.<br/>
            Жалпы шығу саны: <strong>${s.tabExitCount} рет</strong> (${fmtDuration(s.totalAwaySec)}).<br/>
            Бұл оқиға мұғалімнің журналына жазылды.
          </p>
          <button type="button" class="btn btn-primary btn-block" id="dismissAwayWarnBtn">Түсіндім, жалғастырамын</button>
        </div>
      </div>
    `);
    $('#dismissAwayWarnBtn').addEventListener('click', () => {
      clearOverlay();
      if (state.activeExam.proctoring && state.activeExam.proctoring.requireFullscreen && !document.fullscreenElement) {
        state.proctor.requestFullscreen();
      }
    });
  }

  function handleLockChange({ locked, reason }) {
    if (!locked || state.view !== 'exam') {
      clearOverlay();
      return;
    }
    if (reason === 'screenshare') {
      showOverlay(`
        <div class="lock-overlay">
          <div class="lock-card">
            <div class="lock-icon">${ICONS.alert}</div>
            <h2>Экранмен бөлісу тоқтатылды</h2>
            <p>Тапсырманы жалғастыру үшін «Бүкіл экранмен» бөлісуді қайта қосыңыз. Бұл оқиға мұғалімге тіркелді.</p>
            <button type="button" class="btn btn-primary btn-block" id="resumeScreenShareBtn">Экранды қайта қосу</button>
          </div>
        </div>
      `);
      $('#resumeScreenShareBtn').addEventListener('click', async () => {
        const res = await state.proctor.requestScreenShare();
        if (res.ok) {
          state.activeSession.screenShareEnabled = true;
          state.activeSession.events.push({
            ts: Date.now(),
            type: 'screenshare_resume',
            severity: 'info',
            label: 'Экранмен бөлісу қайта қосылды',
            detail: res.isEntireScreen ? 'Бүкіл экран таңдалды.' : 'Терезе/вкладка таңдалды.',
          });
          DB.saveSession(state.activeSession).catch(() => {});
          clearOverlay();
          if (state.activeExam.proctoring.requireFullscreen) {
            state.proctor.requestFullscreen();
          }
          updateExamIntegrityBadge();
        } else {
          toast(res.message || 'Қайта қосылмады', 'danger');
        }
      });
    } else if (reason === 'fullscreen') {
      showOverlay(`
        <div class="lock-overlay">
          <div class="lock-card">
            <div class="lock-icon">${ICONS.shield}</div>
            <h2>Толық экран режимінен шықтыңыз</h2>
            <p>Тапсырманы жалғастыру үшін толық экран режиміне қайта оралыңыз. Шығу уақыты тіркелді.</p>
            <button type="button" class="btn btn-primary btn-block" id="resumeFullscreenBtn">Толық экранға оралу</button>
            <button type="button" class="btn btn-ghost btn-sm btn-block" id="continueNoFsBtn" style="margin-top:8px;">Толық экрансыз жалғастыру (мұғалімге тіркеледі)</button>
          </div>
        </div>
      `);
      $('#resumeFullscreenBtn').addEventListener('click', async () => {
        const entered = await state.proctor.requestFullscreen();
        clearOverlay();
        if (!entered) {
          toast('Браузер толық экранды қолдамады. Басқа бетке шығу бақылауы белсенді.', 'warn');
        }
      });
      $('#continueNoFsBtn').addEventListener('click', () => {
        state.proctor.wasInFullscreen = false;
        handleProctorEvent({
          type: 'fullscreen_exit',
          severity: 'warn',
          label: 'Толық экрансыз жалғастырды',
          detail: 'Оқушы толық экран режимінсіз жұмысын жалғастырды.',
        });
        clearOverlay();
      });
    }
  }

  function showOverlay(html) {
    $('#overlayRoot').innerHTML = html;
  }

  function clearOverlay() {
    $('#overlayRoot').innerHTML = '';
  }

  function updateExamIntegrityBadge() {
    const s = state.activeSession;
    const badge = $('#examExitBadge');
    const shotBadge = $('#examShotBadge');
    if (badge && s) {
      badge.textContent = `Шығулар: ${s.tabExitCount}`;
      badge.className = `badge ${s.tabExitCount === 0 ? 'badge-ok' : s.tabExitCount < 3 ? 'badge-warn' : 'badge-danger'}`;
    }
    if (shotBadge && s) {
      shotBadge.textContent = s.screenShareEnabled ? `Экран: белсенді (${s.screenshotCount})` : 'Экран: өшірулі';
      shotBadge.className = `badge ${s.screenShareEnabled ? 'badge-primary' : 'badge-neutral'}`;
    }
  }

  // ========================================================================
  // VIEW 3: STUDENT EXAM SHEET
  // ========================================================================
  async function renderExamView(root) {
    cleanupPdfUrls();
    const exam = state.activeExam;
    const s = state.activeSession;
    const p = exam.proctoring || {};
    const wmText = `${s.studentName} • ${s.studentClass} • ${exam.code}`;
    const wmItems = Array.from({ length: 18 }, () => `<span>${esc(wmText)}</span>`).join('');

    root.innerHTML = `
      <div class="exam-bar">
        <div class="exam-bar-inner">
          <div class="exam-bar-title">
            <strong>${esc(exam.title)}</strong>
            <span>${esc(s.studentName)} (${esc(s.studentClass)}) • ${esc(exam.type)}</span>
          </div>
          <div class="exam-bar-status">
            <span class="badge ${s.screenShareEnabled ? 'badge-primary' : 'badge-neutral'}" id="examShotBadge">
              ${s.screenShareEnabled ? `Экран: белсенді (${s.screenshotCount})` : 'Экран: өшірулі'}
            </span>
            <span class="badge ${s.tabExitCount === 0 ? 'badge-ok' : 'badge-warn'}" id="examExitBadge">
              Шығулар: ${s.tabExitCount}
            </span>
            <span class="timer-pill" id="examTimerClock">${fmtClock(state.remainingSec)}</span>
            <button type="button" class="btn btn-danger-soft btn-sm" id="finishExamBtn">Жұмысты аяқтау</button>
          </div>
        </div>
      </div>

      ${p.watermark ? `<div class="watermark-layer" aria-hidden="true">${wmItems}</div>` : ''}

      <div class="exam-sheet ${p.blockCopy ? 'protected' : ''}" id="examSheetContent">
        <div class="paper-notice">
          ${ICONS.paper}
          <span>Шығару жолын дәптерге / қағазға ұқыпты жазыңыз. Бұл беттен шықпаңыз!</span>
        </div>

        ${(exam.tasks || []).map((t, idx) => renderStudentTaskCard(t, idx)).join('')}
      </div>
    `;

    renderMath($('#examSheetContent'));

    // Load any stored PDF blobs
    for (let i = 0; i < (exam.tasks || []).length; i++) {
      const t = exam.tasks[i];
      if (t.type === 'pdf' && t.fileId) {
        const rec = await DB.getFileRecord(t.fileId);
        const slot = $(`#pdfSlot-${idxSafe(t.id, i)}`);
        if (slot && rec && rec.dataUrl) {
          const blob = await (await fetch(rec.dataUrl)).blob();
          const url = URL.createObjectURL(blob);
          state.pdfObjectUrls.push(url);
          slot.innerHTML = `
            <div class="task-pdf-bar">
              <span>${esc(rec.name || t.pdfName || 'Тапсырма PDF')}</span>
              <span class="badge badge-neutral">Қағазға орындаңыз</span>
            </div>
            <iframe class="task-pdf-frame" src="${url}#toolbar=0&navpanes=0" title="PDF тапсырма"></iframe>
          `;
        } else if (slot) {
          slot.innerHTML = `<div class="task-pdf-bar"><span>PDF файл табылмады. Мұғалімге хабарлаңыз.</span></div>`;
        }
      }
    }

    // Image lightbox clicks
    root.querySelectorAll('[data-zoom-img]').forEach((wrap) => {
      wrap.addEventListener('click', () => {
        const src = wrap.dataset.zoomImg;
        openLightbox([{ dataUrl: src, label: wrap.dataset.zoomLabel || 'Тапсырма суреті' }], 0);
      });
    });

    $('#finishExamBtn').addEventListener('click', () => {
      openConfirmModal({
        title: 'Жұмысты аяқтау',
        body: 'Барлық тапсырмаларды дәптерге жазып болдыңыз ба? Аяқтаған соң бақылау нәтижесі сақталады.',
        confirmText: 'Иә, аяқтау',
        danger: false,
        onConfirm: () => finishExamSession(false),
      });
    });
  }

  function idxSafe(id, i) {
    return String(id || i).replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function renderStudentTaskCard(t, idx) {
    const ptsBadge = t.points ? `<span class="badge badge-neutral">${t.points} ұпай</span>` : '';
    let bodyHtml = '';

    if (t.text) {
      bodyHtml += `<div class="task-content">${esc(t.text)}</div>`;
    }
    if (t.type === 'image' && t.imageDataUrl) {
      bodyHtml += `
        <div class="task-image-wrap" data-zoom-img="${esc(t.imageDataUrl)}" data-zoom-label="${idx + 1}-тапсырма суреті">
          <img src="${esc(t.imageDataUrl)}" alt="${idx + 1}-тапсырма суреті" />
        </div>
        <div class="field-hint" style="margin-top:6px;">Суретті үлкейтіп көру үшін үстінен басыңыз.</div>
      `;
    } else if (t.type === 'pdf') {
      if (t.pdfUrl) {
        const embedUrl = normalizePdfEmbedUrl(t.pdfUrl);
        bodyHtml += `
          <div class="task-pdf-wrap">
            <div class="task-pdf-bar">
              <span>${esc(t.pdfName || 'PDF тапсырма')}</span>
              <span class="badge badge-neutral">Қарап орындау</span>
            </div>
            <iframe class="task-pdf-frame" src="${esc(embedUrl)}" title="PDF тапсырма"></iframe>
          </div>
        `;
      } else {
        bodyHtml += `<div class="task-pdf-wrap" id="pdfSlot-${idxSafe(t.id, idx)}"><div class="task-pdf-bar">PDF жүктелуде...</div></div>`;
      }
    }

    return `
      <article class="task-sheet-card">
        <div class="task-sheet-head">
          <span class="task-num">
            <span class="task-num-dot">${idx + 1}</span>
            ${idx + 1}-тапсырма
          </span>
          ${ptsBadge}
        </div>
        ${bodyHtml}
      </article>
    `;
  }

  async function finishExamSession(autoTimeOut) {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.proctor) {
      state.proctor.stop();
    }
    clearOverlay();
    cleanupPdfUrls();

    const s = state.activeSession;
    if (s) {
      s.status = 'finished';
      s.finishedAt = Date.now();
      s.durationSec = Math.max(1, Math.round((s.finishedAt - s.startedAt) / 1000));
      s.events.push({
        ts: s.finishedAt,
        type: 'exam_finish',
        severity: 'ok',
        label: autoTimeOut ? 'Уақыт аяқталып жабылды' : 'Жұмысты аяқтады',
        detail: `${s.tabExitCount} рет шыққан, жалпы ${fmtDuration(s.totalAwaySec)}.`,
      });
      await DB.saveSession(s);
    }

    await reloadData();
    state.view = 'finish';
    render();
  }

  // ========================================================================
  // VIEW 4: STUDENT FINISH SUMMARY
  // ========================================================================
  function renderFinish(root) {
    const s = state.activeSession;
    const isCloud = DB.mode === 'firebase';

    root.innerHTML = `
      <div class="page-narrow">
        <div class="card finish-card">
          <div class="finish-icon">${ICONS.check}</div>
          <h1 style="margin:0 0 8px;font-size:1.65rem;letter-spacing:-0.02em;">Жұмыс аяқталды</h1>
          <p style="margin:0 auto;max-width:48ch;color:var(--ink-muted);">
            <strong>${esc(s.studentName)}</strong> (${esc(s.studentClass)}) — <strong>${esc(s.examTitle)}</strong>.
            ${isCloud
              ? 'Барлық бақылау нәтижелері мен скриншоттар мұғалім панеліне сәтті жіберілді!'
              : 'Дәптеріңізді мұғалімге тапсырыңыз. Қажет болса, төмендегі бақылау есебін жүктеп мұғалімге жіберіңіз.'}
          </p>

          <div class="finish-stats">
            <div class="stat-tile">
              <span>Жалпы уақыт</span>
              <strong>${fmtDuration(s.durationSec)}</strong>
            </div>
            <div class="stat-tile ${s.tabExitCount > 0 ? (s.tabExitCount >= 3 ? 'danger' : 'warn') : 'ok'}">
              <span>Вкладкадан шығу</span>
              <strong>${s.tabExitCount} рет</strong>
            </div>
            <div class="stat-tile ${s.totalAwaySec > 0 ? 'warn' : 'ok'}">
              <span>Сыртта болған</span>
              <strong>${fmtDuration(s.totalAwaySec)}</strong>
            </div>
            <div class="stat-tile">
              <span>Скриншот</span>
              <strong>${s.screenshotCount} дана</strong>
            </div>
          </div>

          <div class="finish-actions">
            <button type="button" class="btn btn-secondary" id="downloadStudentReportBtn">
              ${ICONS.download} Есепті жүктеу (JSON)
            </button>
            <button type="button" class="btn btn-secondary" id="printStudentReportBtn">
              ${ICONS.print} Басып шығару
            </button>
            <button type="button" class="btn btn-primary" id="returnHomeBtn">
              Басты бетке оралу
            </button>
          </div>
        </div>
      </div>
    `;

    $('#downloadStudentReportBtn').addEventListener('click', () => {
      const payload = {
        exportedAt: Date.now(),
        version: 1,
        type: 'student_report',
        session: s,
        screenshots: state.activeShots,
      };
      const safeName = (s.studentName || 'oqushy').replace(/\s+/g, '_');
      downloadFile(`matbak-${s.examCode}-${safeName}.json`, JSON.stringify(payload, null, 2));
      toast('Есеп файлы жүктелді', 'ok');
    });

    $('#printStudentReportBtn').addEventListener('click', () => window.print());

    $('#returnHomeBtn').addEventListener('click', () => {
      state.activeExam = null;
      state.activeSession = null;
      state.activeShots = [];
      state.view = 'landing';
      render();
    });
  }

  // ========================================================================
  // TEACHER PIN GATE
  // ========================================================================
  function openTeacherGate() {
    if (state.teacherUnlocked) {
      state.view = 'teacher';
      reloadData().then(() => {
        ensureRealtimeSubscription();
        render();
      });
      return;
    }

    const defPin = (window.MATBAK_CONFIG && window.MATBAK_CONFIG.defaultTeacherPin) || '1234';
    openModal(`
      <div class="modal-head">
        <h2>Мұғалім панеліне кіру</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Жабу">${ICONS.close}</button>
      </div>
      <form id="teacherPinForm">
        <div class="modal-body">
          <p style="margin:0 0 14px;font-size:0.9rem;color:var(--ink-muted);">
            БЖБ/ТЖБ қосу, оқушылардың вкладкадан шығу уақытын және скриншоттарын көру үшін PIN кодты енгізіңіз.
          </p>
          <div class="field">
            <label for="teacherPinInput">PIN код / Құпия сөз</label>
            <input id="teacherPinInput" class="input input-mono" type="password" placeholder="••••" autocomplete="current-password" autofocus required />
            <span class="field-hint">Әдепкі PIN код: <code>${esc(defPin)}</code> (кірген соң «Баптаулар» бөлімінде өзгертіңіз).</span>
          </div>
          <p id="pinErrorText" class="hidden" style="color:var(--danger);font-size:0.86rem;margin:10px 0 0;font-weight:600;"></p>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-ghost" data-close-modal>Болдырмау</button>
          <button type="submit" class="btn btn-primary">Кіру</button>
        </div>
      </form>
    `);

    $('#teacherPinForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const pin = $('#teacherPinInput').value.trim();
      const ok = await DB.verifyPin(pin);
      if (!ok) {
        const err = $('#pinErrorText');
        err.textContent = 'PIN код қате. Қайта тексеріңіз.';
        err.classList.remove('hidden');
        return;
      }
      state.teacherUnlocked = true;
      sessionStorage.setItem('matbak_teacher_unlocked', '1');
      closeModal();
      state.view = 'teacher';
      await reloadData();
      ensureRealtimeSubscription();
      render();
    });
  }

  // ========================================================================
  // VIEW 5: TEACHER DASHBOARD
  // ========================================================================
  function renderTeacher(root) {
    const hasDemo = state.exams.some((e) => e.isDemo) || state.sessions.some((s) => s.isDemo);

    root.innerHTML = `
      <div class="page">
        <div class="teacher-head">
          <div>
            <h1>Мұғалім панелі</h1>
            <p>Оқушылардың белсенділігін бақылау, БЖБ/ТЖБ тапсырмаларын басқару және баптаулар.</p>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-primary" id="newExamTopBtn">${ICONS.plus} Жаңа БЖБ / ТЖБ</button>
            <button type="button" class="btn btn-ghost" id="teacherLogoutBtn">Шығу</button>
          </div>
        </div>

        ${hasDemo && DB.mode === 'local' ? `
          <div class="info-banner">
            <span>
              <strong>Демо деректер көрсетілуде:</strong> жүйені сынау үшін 2 үлгі жұмыс пен 2 оқушы логы қосылған.
              Барлық оқушыдан нақты уақытта дерек алу үшін «Баптаулар» → Firebase қосыңыз.
            </span>
            <button type="button" class="btn btn-secondary btn-sm" id="clearDemoBannerBtn">Демо деректерді өшіру</button>
          </div>
        ` : ''}

        <div class="tabs" role="tablist">
          <button type="button" class="tab-btn ${state.teacherTab === 'monitoring' ? 'active' : ''}" data-tab="monitoring">
            ${ICONS.eye} Бақылау (${state.sessions.length})
          </button>
          <button type="button" class="tab-btn ${state.teacherTab === 'exams' ? 'active' : ''}" data-tab="exams">
            ${ICONS.paper} Тапсырмалар (${state.exams.length})
          </button>
          <button type="button" class="tab-btn ${state.teacherTab === 'settings' ? 'active' : ''}" data-tab="settings">
            ${ICONS.shield} Баптаулар
          </button>
        </div>

        <div id="teacherTabContent"></div>
      </div>
    `;

    root.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.teacherTab = btn.dataset.tab;
        renderTeacher(root);
      });
    });

    $('#newExamTopBtn').addEventListener('click', () => openExamBuilder(null));
    $('#teacherLogoutBtn').addEventListener('click', () => {
      state.teacherUnlocked = false;
      sessionStorage.removeItem('matbak_teacher_unlocked');
      if (state.unsubSessions) {
        state.unsubSessions();
        state.unsubSessions = null;
      }
      state.view = 'landing';
      render();
    });

    const clearBtn = $('#clearDemoBannerBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        await DB.clearDemoData();
        await reloadData();
        toast('Демо деректер тазаланды', 'ok');
        renderTeacher(root);
      });
    }

    if (state.teacherTab === 'monitoring') renderTeacherMonitoring();
    else if (state.teacherTab === 'exams') renderTeacherExams();
    else renderTeacherSettings();
  }

  // ---- TAB 1: MONITORING ----
  function renderTeacherMonitoring() {
    const mount = $('#teacherTabContent');
    if (!mount) return;

    const total = state.sessions.length;
    const activeNow = state.sessions.filter((s) => s.status === 'active').length;
    const flagged = state.sessions.filter((s) => riskInfo(s).level !== 'low').length;
    const totalShots = state.sessions.reduce((acc, s) => acc + (s.screenshotCount || 0), 0);

    const filtered = state.sessions.filter((s) => {
      if (state.filterExamId !== 'all' && s.examId !== state.filterExamId) return false;
      if (state.filterRisk !== 'all' && riskInfo(s).level !== state.filterRisk) return false;
      if (state.filterQuery) {
        const q = state.filterQuery.toLowerCase();
        const hay = `${s.studentName} ${s.studentClass} ${s.examTitle} ${s.examCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    mount.innerHTML = `
      <div class="metrics-row">
        <div class="metric-card">
          <div class="metric-label">Жалпы қатысқан оқушы</div>
          <div class="metric-val">${total}</div>
          <div class="metric-sub">${DB.mode === 'firebase' ? 'Нақты уақытта жаңарады' : 'Жергілікті журнал'}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Қазір жазып отыр</div>
          <div class="metric-val">${activeNow}</div>
          <div class="metric-sub">Белсенді сессиялар</div>
        </div>
        <div class="metric-card ${flagged > 0 ? 'alert' : ''}">
          <div class="metric-label">Беттен шыққан / ескерту</div>
          <div class="metric-val">${flagged}</div>
          <div class="metric-sub">Орташа және жоғары тәуекел</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">Түсірілген скриншот</div>
          <div class="metric-val">${totalShots}</div>
          <div class="metric-sub">Барлық сессия бойынша</div>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <input type="search" class="input" id="monSearch" placeholder="Аты-жөні немесе сынып..." value="${esc(state.filterQuery)}" />
          <select class="select" id="monExamFilter">
            <option value="all">Барлық жұмыстар</option>
            ${state.exams.map((e) => `<option value="${esc(e.id)}" ${state.filterExamId === e.id ? 'selected' : ''}>${esc(e.code)} — ${esc(e.title)}</option>`).join('')}
          </select>
          <select class="select" id="monRiskFilter">
            <option value="all" ${state.filterRisk === 'all' ? 'selected' : ''}>Барлық деңгей</option>
            <option value="high" ${state.filterRisk === 'high' ? 'selected' : ''}>Тәуекел: Жоғары</option>
            <option value="medium" ${state.filterRisk === 'medium' ? 'selected' : ''}>Тәуекел: Орташа</option>
            <option value="low" ${state.filterRisk === 'low' ? 'selected' : ''}>Тек таза</option>
          </select>
        </div>

        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="importReportBtn">
            ${ICONS.upload} Есеп импорттау (JSON)
          </button>
          <input type="file" id="importReportFile" accept=".json,application/json" class="hidden" />
          <button type="button" class="btn btn-ghost btn-sm" id="refreshMonBtn">Жаңарту</button>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="table-wrap">
          <div class="empty-state">
            <h3>Әзірге жазба жоқ</h3>
            <p>Оқушылар тапсырма кодымен кіргенде немесе JSON есеп импорттағанда осы жерде көрінеді.</p>
          </div>
        </div>
      ` : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Оқушы</th>
                <th>Жұмыс</th>
                <th>Күйі</th>
                <th>Шығу саны</th>
                <th>Сыртта болған</th>
                <th>Экран / Скрин</th>
                <th>Тәуекел</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((s) => {
                const r = riskInfo(s);
                return `
                  <tr class="row-clickable" data-open-sess="${esc(s.id)}">
                    <td class="student-name-cell">
                      <strong>${esc(s.studentName)} ${s.isDemo ? '<span class="badge badge-neutral" style="font-size:0.65rem;">Демо</span>' : ''}</strong>
                      <span>${esc(s.studentClass)} • ${fmtDateShort(s.startedAt)}</span>
                    </td>
                    <td>
                      <span class="code-chip">${esc(s.examCode)}</span>
                    </td>
                    <td>
                      <span class="badge ${s.status === 'active' ? 'badge-primary' : 'badge-neutral'}">
                        ${s.status === 'active' ? 'Жазуда' : 'Аяқтады'}
                      </span>
                    </td>
                    <td class="mono-num" style="color:${s.tabExitCount > 0 ? (s.tabExitCount >= 3 ? 'var(--danger)' : 'var(--warn)') : 'var(--ok)'}">
                      ${s.tabExitCount || 0} рет
                    </td>
                    <td class="mono-num">${fmtDuration(s.totalAwaySec || 0)}</td>
                    <td>
                      <span class="badge ${s.screenShareEnabled ? 'badge-primary' : 'badge-neutral'}">
                        ${s.screenshotCount || 0} скрин
                      </span>
                    </td>
                    <td><span class="badge ${r.badge}">${r.label}</span></td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn btn-secondary btn-sm" data-open-sess="${esc(s.id)}">Қарау</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;

    $('#monSearch').addEventListener('input', (e) => {
      state.filterQuery = e.target.value;
      renderTeacherMonitoring();
      const input = $('#monSearch');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    $('#monExamFilter').addEventListener('change', (e) => {
      state.filterExamId = e.target.value;
      renderTeacherMonitoring();
    });
    $('#monRiskFilter').addEventListener('change', (e) => {
      state.filterRisk = e.target.value;
      renderTeacherMonitoring();
    });
    $('#refreshMonBtn').addEventListener('click', async () => {
      await reloadData();
      renderTeacherMonitoring();
      toast('Деректер жаңартылды', 'ok');
    });

    const importBtn = $('#importReportBtn');
    const importInput = $('#importReportFile');
    importBtn.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (data.type === 'student_report' && data.session) {
          await DB.saveSession(data.session);
          if (Array.isArray(data.screenshots)) {
            for (const sh of data.screenshots) await DB.saveScreenshot(sh);
          }
          await reloadData();
          renderTeacherMonitoring();
          toast(`${data.session.studentName} есебі сәтті импортталды!`, 'ok');
        } else {
          toast('Есеп файлының форматы дұрыс емес', 'danger');
        }
      } catch (err) {
        toast('Файлды оқу мүмкін болмады: ' + err.message, 'danger');
      }
      importInput.value = '';
    });

    mount.querySelectorAll('[data-open-sess]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openSessionDetail(el.dataset.openSess);
      });
    });
  }

  // ---- Student Session Detail Modal ----
  async function openSessionDetail(sessionId) {
    const s = state.sessions.find((x) => x.id === sessionId);
    if (!s) return;
    const shots = await DB.listScreenshots(sessionId);
    const r = riskInfo(s);
    const events = Array.isArray(s.events) ? s.events : [];

    openModal(`
      <div class="modal-head">
        <div>
          <h2 style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${esc(s.studentName)}
            <span class="badge ${r.badge}">Тәуекел: ${r.label}</span>
          </h2>
          <div style="font-size:0.82rem;color:var(--ink-muted);margin-top:3px;">
            ${esc(s.studentClass)} • ${esc(s.examTitle)} (${esc(s.examCode)}) • ${esc(s.deviceInfo || '')}
          </div>
        </div>
        <button type="button" class="icon-btn" data-close-modal aria-label="Жабу">${ICONS.close}</button>
      </div>

      <div class="modal-body">
        <div class="detail-stats">
          <div class="stat-tile ${s.tabExitCount > 0 ? (s.tabExitCount >= 3 ? 'danger' : 'warn') : 'ok'}">
            <span>Вкладкадан шығу</span>
            <strong>${s.tabExitCount || 0} рет</strong>
          </div>
          <div class="stat-tile ${s.totalAwaySec > 0 ? 'warn' : 'ok'}">
            <span>Жалпы сыртта</span>
            <strong>${fmtDuration(s.totalAwaySec || 0)}</strong>
          </div>
          <div class="stat-tile">
            <span>Ең ұзақ шығу</span>
            <strong>${fmtDuration(s.maxAwaySec || 0)}</strong>
          </div>
          <div class="stat-tile">
            <span>Көшіру / үзіліс</span>
            <strong>${(s.copyAttempts || 0)} / ${(s.screenShareStops || 0)}</strong>
          </div>
        </div>

        <div class="detail-section-title">
          <span>Скриншоттар галереясы (${shots.length})</span>
          <span class="field-hint">Үлкейту үшін суретті басыңыз</span>
        </div>

        ${shots.length === 0 ? `
          <div class="empty-state" style="padding:24px;border:1px dashed var(--border-strong);border-radius:10px;">
            <p style="margin:0;">Скриншот түсірілмеген (бұл жұмыста экран бөлісу өшірулі немесе оқушы телефоннан кірген).</p>
          </div>
        ` : `
          <div class="shot-grid">
            ${shots.map((sh, i) => `
              <div class="shot-card ${sh.suspicious ? 'suspicious' : ''}" data-shot-idx="${i}">
                <div class="shot-thumb">
                  <img src="${esc(sh.dataUrl)}" alt="Скриншот ${i + 1}" loading="lazy" />
                </div>
                <div class="shot-meta">
                  <time>${fmtTime(sh.ts)}</time>
                  <span class="badge ${sh.suspicious ? 'badge-danger' : 'badge-neutral'}">${triggerLabel(sh.trigger)}</span>
                </div>
              </div>
            `).join('')}
          </div>
        `}

        <div class="detail-section-title">
          <span>Оқиғалар хронологиясы (${events.length})</span>
        </div>

        ${events.length === 0 ? `<p class="field-hint">Оқиғалар тіркелмеген.</p>` : `
          <ul class="timeline">
            ${events.map((ev) => `
              <li class="timeline-item">
                <span class="timeline-time">${fmtTime(ev.ts)}</span>
                <span class="timeline-dot ${esc(ev.severity || 'info')}"></span>
                <div class="timeline-text">
                  <strong>${esc(ev.label)}</strong>
                  ${ev.detail ? `<span>${esc(ev.detail)}</span>` : ''}
                </div>
              </li>
            `).join('')}
          </ul>
        `}
      </div>

      <div class="modal-foot" style="justify-content:space-between;flex-wrap:wrap;">
        <button type="button" class="btn btn-danger-soft btn-sm" id="deleteSessionBtn">${ICONS.trash} Өшіру</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="printDetailBtn">${ICONS.print} Басып шығару</button>
          <button type="button" class="btn btn-secondary btn-sm" id="exportDetailJsonBtn">${ICONS.download} JSON</button>
          <button type="button" class="btn btn-primary btn-sm" data-close-modal>Жабу</button>
        </div>
      </div>
    `, 'modal-xl');

    document.querySelectorAll('[data-shot-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const items = shots.map((sh) => ({
          dataUrl: sh.dataUrl,
          label: `${s.studentName} • ${fmtTime(sh.ts)} • ${triggerLabel(sh.trigger)}`,
        }));
        openLightbox(items, Number(card.dataset.shotIdx));
      });
    });

    $('#printDetailBtn').addEventListener('click', () => window.print());
    $('#exportDetailJsonBtn').addEventListener('click', () => {
      const payload = { exportedAt: Date.now(), version: 1, type: 'student_report', session: s, screenshots: shots };
      downloadFile(`matbak-${s.examCode}-${s.studentName.replace(/\s+/g, '_')}.json`, JSON.stringify(payload, null, 2));
    });
    $('#deleteSessionBtn').addEventListener('click', async () => {
      await DB.deleteSession(s.id);
      await reloadData();
      closeModal();
      renderTeacherMonitoring();
      toast('Жазба өшірілді', 'ok');
    });
  }

  // ---- TAB 2: EXAMS ----
  function renderTeacherExams() {
    const mount = $('#teacherTabContent');
    if (!mount) return;

    if (state.exams.length === 0) {
      mount.innerHTML = `
        <div class="card empty-state">
          <h3>Әзірге БЖБ немесе ТЖБ жоқ</h3>
          <p>Алғашқы тапсырмаңызды қосып, формула, сурет немесе PDF файл тіркеп, оқушыларға код таратыңыз.</p>
          <button type="button" class="btn btn-primary" id="emptyNewExamBtn">${ICONS.plus} Алғашқы жұмысты қосу</button>
        </div>
      `;
      $('#emptyNewExamBtn').addEventListener('click', () => openExamBuilder(null));
      return;
    }

    mount.innerHTML = `
      <div class="exams-grid">
        ${state.exams.map((e) => {
          const p = e.proctoring || {};
          const sessCount = state.sessions.filter((s) => s.examId === e.id).length;
          return `
            <article class="exam-card">
              <div class="exam-card-top">
                <div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge ${e.active ? 'badge-ok' : 'badge-neutral'}">${e.active ? 'Белсенді' : 'Жабық'}</span>
                    <span class="badge badge-primary">${esc(e.type)}</span>
                    <span class="code-chip">${esc(e.code)}</span>
                  </div>
                  <h3>${esc(e.title)}</h3>
                </div>
              </div>

              <div class="exam-card-meta">
                <span>${esc(e.grade)}</span>
                <span>• ${e.durationMin} мин</span>
                <span>• ${(e.tasks || []).length} тапсырма</span>
                <span>• ${sessCount} оқушы</span>
              </div>

              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="badge ${p.requireScreenShare ? 'badge-primary' : 'badge-neutral'}">
                  ${p.requireScreenShare ? `Скриншот: әр ${p.screenshotIntervalSec || 30} сек` : 'Скриншот: өшірулі'}
                </span>
                ${p.requireFullscreen ? '<span class="badge badge-neutral">Толық экран</span>' : ''}
              </div>

              <div class="exam-card-foot">
                <button type="button" class="btn btn-secondary btn-sm" data-copy-link="${esc(e.code)}">
                  ${ICONS.copy} Сілтеме көшіру
                </button>
                <div style="display:flex;gap:4px;align-items:center;">
                  <button type="button" class="btn btn-ghost btn-sm" data-toggle-exam="${esc(e.id)}">
                    ${e.active ? 'Жабу' : 'Ашу'}
                  </button>
                  <button type="button" class="icon-btn" title="Өңдеу" data-edit-exam="${esc(e.id)}">${ICONS.edit}</button>
                  <button type="button" class="icon-btn danger" title="Өшіру" data-del-exam="${esc(e.id)}">${ICONS.trash}</button>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;

    mount.querySelectorAll('[data-copy-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const base = window.location.origin + window.location.pathname;
        const url = `${base}?code=${encodeURIComponent(btn.dataset.copyLink)}`;
        copyText(url, 'Оқушыға арналған сілтеме көшірілді!');
      });
    });

    mount.querySelectorAll('[data-toggle-exam]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ex = state.exams.find((x) => x.id === btn.dataset.toggleExam);
        if (!ex) return;
        ex.active = !ex.active;
        await DB.saveExam(ex);
        await reloadData();
        renderTeacherExams();
        toast(ex.active ? 'Жұмыс ашылды' : 'Жұмыс жабылды', 'ok');
      });
    });

    mount.querySelectorAll('[data-edit-exam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exams.find((x) => x.id === btn.dataset.editExam);
        if (ex) openExamBuilder(ex);
      });
    });

    mount.querySelectorAll('[data-del-exam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exams.find((x) => x.id === btn.dataset.delExam);
        if (!ex) return;
        openConfirmModal({
          title: 'Жұмысты өшіру',
          body: `«${ex.title}» тапсырмасын шынымен өшіргіңіз келе ме?`,
          confirmText: 'Өшіру',
          danger: true,
          onConfirm: async () => {
            await DB.deleteExam(ex.id);
            await reloadData();
            renderTeacherExams();
            toast('Жұмыс өшірілді', 'ok');
          },
        });
      });
    });
  }

  // ---- EXAM BUILDER MODAL ----
  function openExamBuilder(existing) {
    state.draftExam = existing
      ? JSON.parse(JSON.stringify(existing))
      : {
          id: null,
          code: randomExamCode(),
          title: '',
          type: 'БЖБ',
          grade: '8-сынып',
          durationMin: 40,
          active: true,
          instructions: 'Әр тапсырманың шығару жолын дәптерге ұқыпты жазыңыз. Басқа сайттар мен калькулятор қолдануға болмайды.',
          proctoring: {
            requireScreenShare: true,
            screenshotIntervalSec: 30,
            captureOnExit: true,
            requireFullscreen: true,
            blockCopy: true,
            watermark: true,
          },
          tasks: [
            { id: DB.makeId('t'), type: 'text', points: 4, text: '' },
          ],
        };
    renderExamBuilderModal();
  }

  function renderExamBuilderModal() {
    const d = state.draftExam;
    const p = d.proctoring;

    openModal(`
      <div class="modal-head">
        <h2>${d.id ? 'Жұмысты өңдеу' : 'Жаңа БЖБ / ТЖБ құру'}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Жабу">${ICONS.close}</button>
      </div>

      <div class="modal-body" id="examBuilderBody">
        <div class="form-grid">
          <div class="field span-2">
            <label>Жұмыс атауы</label>
            <input type="text" class="input" id="ebTitle" placeholder="Мысалы: Квадрат теңдеулер (БЖБ №3)" value="${esc(d.title)}" />
          </div>

          <div class="field">
            <label>Түрі</label>
            <select class="select" id="ebType">
              ${['БЖБ', 'ТЖБ', 'Бақылау жұмысы', 'Өзіндік жұмыс'].map((opt) => `<option ${d.type === opt ? 'selected' : ''}>${opt}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label>Сыныбы</label>
            <input type="text" class="input" id="ebGrade" placeholder="8-сынып" value="${esc(d.grade)}" />
          </div>

          <div class="field">
            <label>Ұзақтығы (минут)</label>
            <input type="number" class="input" id="ebDuration" min="5" max="180" value="${Number(d.durationMin) || 40}" />
          </div>

          <div class="field">
            <label>Кіру коды</label>
            <div style="display:flex;gap:6px;">
              <input type="text" class="input input-mono" id="ebCode" value="${esc(d.code)}" />
              <button type="button" class="btn btn-secondary btn-sm" id="ebGenCode" title="Жаңа код">↻</button>
            </div>
          </div>

          <div class="field span-2">
            <label>Оқушыға нұсқаулық</label>
            <textarea class="textarea" id="ebInstr" style="min-height:68px;">${esc(d.instructions)}</textarea>
          </div>
        </div>

        <h3 style="margin:22px 0 10px;font-size:0.96rem;">Бақылау (прокторинг) баптаулары</h3>
        <div style="display:grid;gap:8px;">
          <div class="toggle-row">
            <div>
              <span class="toggle-title">Міндетті экран бөлісу (скриншот түсіру)</span>
              <span class="toggle-desc">Қосулы болса, оқушы бүкіл экранын бөліспей жұмысты бастай алмайды.</span>
            </div>
            <label class="switch">
              <input type="checkbox" id="ebReqScreen" ${p.requireScreenShare ? 'checked' : ''} />
              <span class="switch-track"></span>
            </label>
          </div>

          <div class="form-grid" id="ebScreenOpts" style="${p.requireScreenShare ? '' : 'opacity:0.5;pointer-events:none;'}">
            <div class="field">
              <label>Скриншот жиілігі</label>
              <select class="select" id="ebShotInterval">
                ${[15, 30, 60, 120].map((sec) => `<option value="${sec}" ${Number(p.screenshotIntervalSec) === sec ? 'selected' : ''}>Әр ${sec} секунд сайын</option>`).join('')}
              </select>
            </div>
            <div class="toggle-row" style="align-items:center;">
              <div>
                <span class="toggle-title" style="font-size:0.84rem;">Шыққан/қайтқан сәтте түсіру</span>
              </div>
              <label class="switch">
                <input type="checkbox" id="ebShotExit" ${p.captureOnExit ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>
            </div>
          </div>

          <div class="form-grid">
            <div class="toggle-row">
              <div>
                <span class="toggle-title">Толық экран режимі</span>
                <span class="toggle-desc">Шықса бет уақытша жабылады.</span>
              </div>
              <label class="switch">
                <input type="checkbox" id="ebFullscreen" ${p.requireFullscreen ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>
            </div>

            <div class="toggle-row">
              <div>
                <span class="toggle-title">Көшіру мен оң жақ батырманы бұғаттау</span>
                <span class="toggle-desc">Ctrl+C, PrintScreen, DevTools тіркеледі.</span>
              </div>
              <label class="switch">
                <input type="checkbox" id="ebBlockCopy" ${p.blockCopy ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>
            </div>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin:24px 0 8px;flex-wrap:wrap;">
          <h3 style="margin:0;font-size:0.96rem;">Тапсырмалар (${d.tasks.length})</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="addTextTaskBtn">${ICONS.plus} Формула / Мәтін</button>
            <button type="button" class="btn btn-secondary btn-sm" id="addImageTaskBtn">${ICONS.plus} Сурет / Фото</button>
            <button type="button" class="btn btn-secondary btn-sm" id="addPdfTaskBtn">${ICONS.plus} PDF файл</button>
          </div>
        </div>

        <div class="task-builder-list" id="taskBuilderList">
          ${d.tasks.map((t, idx) => renderTaskBuilderItem(t, idx)).join('')}
        </div>
      </div>

      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close-modal>Болдырмау</button>
        <button type="button" class="btn btn-primary" id="saveExamBtn">Сақтау</button>
      </div>
    `, 'modal-xl');

    // Sync top fields helper
    const syncDraftMeta = () => {
      d.title = $('#ebTitle').value;
      d.type = $('#ebType').value;
      d.grade = $('#ebGrade').value;
      d.durationMin = Math.max(5, Number($('#ebDuration').value) || 40);
      d.code = $('#ebCode').value.trim().toUpperCase();
      d.instructions = $('#ebInstr').value;
      d.proctoring = {
        requireScreenShare: $('#ebReqScreen').checked,
        screenshotIntervalSec: Number($('#ebShotInterval').value) || 30,
        captureOnExit: $('#ebShotExit').checked,
        requireFullscreen: $('#ebFullscreen').checked,
        blockCopy: $('#ebBlockCopy').checked,
        watermark: true,
      };
    };

    $('#ebGenCode').addEventListener('click', () => {
      $('#ebCode').value = randomExamCode();
    });

    $('#ebReqScreen').addEventListener('change', (e) => {
      const box = $('#ebScreenOpts');
      box.style.opacity = e.target.checked ? '1' : '0.5';
      box.style.pointerEvents = e.target.checked ? 'auto' : 'none';
    });

    $('#addTextTaskBtn').addEventListener('click', () => {
      syncDraftMeta();
      d.tasks.push({ id: DB.makeId('t'), type: 'text', points: 4, text: '' });
      renderExamBuilderModal();
    });
    $('#addImageTaskBtn').addEventListener('click', () => {
      syncDraftMeta();
      d.tasks.push({ id: DB.makeId('t'), type: 'image', points: 4, text: '', imageDataUrl: '' });
      renderExamBuilderModal();
    });
    $('#addPdfTaskBtn').addEventListener('click', () => {
      syncDraftMeta();
      d.tasks.push({ id: DB.makeId('t'), type: 'pdf', points: 5, text: '', pdfName: '', pdfUrl: '', fileId: '' });
      renderExamBuilderModal();
    });

    // Wire task item controls
    d.tasks.forEach((t, idx) => {
      const card = $(`#tbItem-${idx}`);
      if (!card) return;

      const delBtn = $(`[data-del-task="${idx}"]`, card);
      delBtn.addEventListener('click', () => {
        syncDraftMeta();
        d.tasks.splice(idx, 1);
        renderExamBuilderModal();
      });

      const ptsEl = $(`#tbPts-${idx}`, card);
      ptsEl.addEventListener('input', () => {
        t.points = Number(ptsEl.value) || 0;
      });

      const txtEl = $(`#tbText-${idx}`, card);
      const prevEl = $(`#tbPrev-${idx}`, card);
      if (txtEl) {
        const updatePrev = () => {
          t.text = txtEl.value;
          if (prevEl) {
            prevEl.innerHTML = `<span class="math-preview-label">Алдын ала көру</span>${esc(t.text || 'Формула осында көрінеді...')}`;
            renderMath(prevEl);
          }
        };
        txtEl.addEventListener('input', updatePrev);
        updatePrev();

        card.querySelectorAll('[data-insert-tex]').forEach((mbtn) => {
          mbtn.addEventListener('click', () => {
            let snippet = mbtn.dataset.insertTex;
            const start = txtEl.selectionStart || txtEl.value.length;
            const end = txtEl.selectionEnd || start;
            const before = txtEl.value.slice(0, start);
            const singleDollars = (before.replace(/\$\$/g, '').match(/\$/g) || []).length;
            if (singleDollars % 2 === 1 && snippet.startsWith('$') && snippet.endsWith('$') && !snippet.startsWith('$$')) {
              snippet = snippet.slice(1, -1);
            }
            txtEl.value = txtEl.value.slice(0, start) + snippet + txtEl.value.slice(end);
            txtEl.focus();
            txtEl.setSelectionRange(start + snippet.length, start + snippet.length);
            updatePrev();
          });
        });
      }

      if (t.type === 'image') {
        const fileIn = $(`#tbImgFile-${idx}`, card);
        const zone = $(`#tbImgZone-${idx}`, card);
        zone.addEventListener('click', () => fileIn.click());
        fileIn.addEventListener('change', async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          try {
            syncDraftMeta();
            t.imageDataUrl = await compressImageFile(f);
            toast('Сурет жүктелді', 'ok');
            renderExamBuilderModal();
          } catch (_) {
            toast('Суретті өңдеу мүмкін болмады', 'danger');
          }
        });
      }

      if (t.type === 'pdf') {
        const pdfUrlIn = $(`#tbPdfUrl-${idx}`, card);
        pdfUrlIn.addEventListener('input', () => {
          t.pdfUrl = pdfUrlIn.value.trim();
        });
        const pdfFileIn = $(`#tbPdfFile-${idx}`, card);
        const pdfZone = $(`#tbPdfZone-${idx}`, card);
        pdfZone.addEventListener('click', () => pdfFileIn.click());
        pdfFileIn.addEventListener('change', async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          try {
            syncDraftMeta();
            const saved = await DB.saveFileBlob(f);
            t.fileId = saved.id;
            t.pdfName = saved.name;
            t.pdfUrl = '';
            toast('PDF файл сақталды', 'ok');
            renderExamBuilderModal();
          } catch (err) {
            toast(err.message || 'PDF жүктеу сәтсіз', 'danger');
          }
        });
      }
    });

    $('#saveExamBtn').addEventListener('click', async () => {
      syncDraftMeta();
      if (!d.title.trim()) {
        toast('Жұмыс атауын енгізіңіз', 'warn');
        return;
      }
      if (!d.code) {
        toast('Кіру кодын енгізіңіз', 'warn');
        return;
      }
      if (d.tasks.length === 0) {
        toast('Кемінде 1 тапсырма қосыңыз', 'warn');
        return;
      }
      await DB.saveExam(d);
      await reloadData();
      closeModal();
      state.teacherTab = 'exams';
      renderTeacher($('#appRoot'));
      toast('Жұмыс сәтті сақталды!', 'ok');
    });
  }

  function renderTaskBuilderItem(t, idx) {
    const typeLabel = t.type === 'image' ? 'Сурет / Фото' : t.type === 'pdf' ? 'PDF файл' : 'Мәтін + Формула';
    const mathBtns = [
      { l: 'a/b', v: '$\\frac{a}{b}$' },
      { l: '√x', v: '$\\sqrt{x}$' },
      { l: 'x²', v: '$x^{2}$' },
      { l: 'x₁,₂', v: '$x_{1,2}$' },
      { l: '±', v: '$\\pm$' },
      { l: '≤', v: '$\\le$' },
      { l: '≥', v: '$\\ge$' },
      { l: '≠', v: '$\\neq$' },
      { l: 'π', v: '$\\pi$' },
      { l: 'жүйе', v: '$$\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}$$' },
      { l: 'бөлек жол', v: '\n$$  $$\n' },
    ];

    return `
      <div class="task-builder-item" id="tbItem-${idx}">
        <div class="task-builder-head">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="badge badge-primary">${idx + 1}-тапсырма</span>
            <span class="badge badge-neutral">${typeLabel}</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <label style="font-size:0.8rem;color:var(--ink-muted);display:flex;align-items:center;gap:5px;">
              Ұпай:
              <input type="number" class="input" id="tbPts-${idx}" value="${t.points || 0}" min="0" max="100" style="width:68px;padding:5px 8px;" />
            </label>
            <button type="button" class="icon-btn danger" data-del-task="${idx}" title="Тапсырманы өшіру">${ICONS.trash}</button>
          </div>
        </div>

        <div class="math-toolbar">
          ${mathBtns.map((b) => `<button type="button" class="math-btn" data-insert-tex="${esc(b.v)}">${esc(b.l)}</button>`).join('')}
        </div>

        <textarea class="textarea" id="tbText-${idx}" placeholder="Тапсырма мәтінін жазыңыз. Формула үшін $...$ немесе $$...$$ қолданыңыз.">${esc(t.text || '')}</textarea>
        <div class="math-preview" id="tbPrev-${idx}"></div>

        ${t.type === 'image' ? `
          <div style="margin-top:12px;">
            <div class="upload-zone" id="tbImgZone-${idx}">
              ${t.imageDataUrl ? 'Басқа суретпен ауыстыру үшін басыңыз' : 'Есептің суретін / скриншотын жүктеу үшін басыңыз (JPG, PNG)'}
            </div>
            <input type="file" id="tbImgFile-${idx}" accept="image/*" class="hidden" />
            ${t.imageDataUrl ? `
              <div class="upload-preview">
                <img src="${esc(t.imageDataUrl)}" alt="Жүктелген сурет" />
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${t.type === 'pdf' ? `
          <div style="margin-top:12px;display:grid;gap:10px;">
            <div class="upload-zone" id="tbPdfZone-${idx}">
              ${t.fileId ? `Жүктелген файл: <strong>${esc(t.pdfName)}</strong> (ауыстыру үшін басыңыз)` : 'PDF файл жүктеу (жергілікті режимде кез келген өлшем; Firebase-те 700 КБ дейін)'}
            </div>
            <input type="file" id="tbPdfFile-${idx}" accept="application/pdf" class="hidden" />
            <div class="field">
              <label style="font-size:0.8rem;">Немесе Google Drive / тікелей PDF сілтемесі</label>
              <input type="url" class="input" id="tbPdfUrl-${idx}" placeholder="https://drive.google.com/file/d/.../view" value="${esc(t.pdfUrl || '')}" />
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  // ---- TAB 3: SETTINGS (Firebase + Security + Backup) ----
  function renderTeacherSettings() {
    const mount = $('#teacherTabContent');
    if (!mount) return;

    const activeCfg = DB.getActiveFirebaseConfig();
    const cfgJson = activeCfg ? JSON.stringify(activeCfg, null, 2) : '';

    const firestoreRules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /exams/{examId} {
      allow read, write: if true;
    }
    match /files/{fileId} {
      allow read, write: if true;
    }
    match /sessions/{sessionId} {
      allow read, write: if true;
      match /screenshots/{shotId} {
        allow read, write: if true;
      }
    }
  }
}`;

    mount.innerHTML = `
      <div class="settings-grid">
        <div class="card card-pad">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
            <h2 style="margin:0;font-size:1.15rem;">Firebase онлайн синхрондау</h2>
            <span class="badge ${DB.mode === 'firebase' ? 'badge-ok' : 'badge-warn'}">
              ${DB.mode === 'firebase' ? 'Қосулы' : 'Өшірулі (Жергілікті)'}
            </span>
          </div>
          <p style="margin:0 0 14px;font-size:0.88rem;color:var(--ink-muted);">
            GitHub Pages тек статикалық сайт болғандықтан, барлық оқушының вкладкадан шығуы мен скриншоттарын өз компьютеріңізден тікелей көру үшін тегін <strong>Firebase Firestore</strong> базасын қосыңыз.
          </p>

          ${DB.fbError ? `<div class="info-banner" style="background:var(--danger-soft);border-color:var(--danger-border);color:var(--danger);">Қосылу қатесі: ${esc(DB.fbError)}</div>` : ''}

          <div class="field">
            <label for="fbConfigInput">firebaseConfig JSON</label>
            <textarea class="textarea" id="fbConfigInput" style="font-family:var(--font-mono);font-size:0.8rem;min-height:175px;" placeholder='{\n  "apiKey": "AIzaSy...",\n  "authDomain": "your-app.firebaseapp.com",\n  "projectId": "your-app",\n  "storageBucket": "your-app.firebasestorage.app",\n  "messagingSenderId": "1234567890",\n  "appId": "1:1234567890:web:abc..."\n}'>${esc(cfgJson)}</textarea>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
            <button type="button" class="btn btn-primary" id="saveFbCfgBtn">Сақтау және тексеру</button>
            <button type="button" class="btn btn-secondary" id="downloadConfigJsBtn">${ICONS.download} config.js жүктеу</button>
            ${activeCfg ? `<button type="button" class="btn btn-danger-soft" id="disconnectFbBtn">Өшіру</button>` : ''}
          </div>
          <p class="field-hint" style="margin-top:10px;">
            <strong>Маңызды:</strong> «config.js жүктеу» арқылы алынған файлды GitHub репозиторийіңіздегі <code>js/config.js</code> орнына салсаңыз, барлық оқушылар сілтемені ашқанда автоматты түрде сіздің базаңызға қосылады!
          </p>

          <hr style="border:0;border-top:1px solid var(--border);margin:24px 0;" />

          <h3 style="margin:0 0 10px;font-size:1rem;">Мұғалім PIN кодын өзгерту</h3>
          <form id="changePinForm" class="form-grid" style="align-items:end;">
            <div class="field">
              <label for="oldPinInput">Қазіргі PIN</label>
              <input type="password" class="input input-mono" id="oldPinInput" required />
            </div>
            <div class="field">
              <label for="newPinInput">Жаңа PIN (кемі 4 таңба)</label>
              <input type="password" class="input input-mono" id="newPinInput" minlength="4" required />
            </div>
            <div class="span-2">
              <button type="submit" class="btn btn-secondary">PIN кодты жаңарту</button>
            </div>
          </form>

          <hr style="border:0;border-top:1px solid var(--border);margin:24px 0;" />

          <h3 style="margin:0 0 10px;font-size:1rem;">Деректерді басқару</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="exportAllBackupBtn">${ICONS.download} Барлық дерек (JSON)</button>
            <button type="button" class="btn btn-danger-soft btn-sm" id="resetLocalBtn">${ICONS.trash} Жергілікті деректі тазалау</button>
          </div>
        </div>

        <div class="card card-pad">
          <h3 style="margin:0 0 8px;font-size:1.02rem;">Firebase қосу нұсқаулығы (тегін, ~5 мин)</h3>
          <ol class="guide-steps">
            <li><a href="https://console.firebase.google.com" target="_blank" rel="noopener">console.firebase.google.com</a> сайтына Google аккаунтпен кіріп, <strong>Add project</strong> басыңыз.</li>
            <li>Сол жақ мәзірден <strong>Build → Firestore Database → Create database</strong> (Test mode немесе төмендегі ережемен) таңдаңыз.</li>
            <li>Жоба баптауларынан (<strong>Project settings → Your apps → Web &lt;/&gt;</strong>) сайт тіркеп, <code>firebaseConfig</code> объектісін көшіріп сол жақ өріске қойыңыз.</li>
            <li><strong>Firestore → Rules</strong> бөліміне төмендегі ережені қойып, <strong>Publish</strong> басыңыз (кейін нақты қорғаныс үшін Firebase Auth қосу ұсынылады):</li>
          </ol>

          <div class="code-block" id="fsRulesCode">${esc(firestoreRules)}</div>
          <button type="button" class="btn btn-secondary btn-sm" id="copyFsRulesBtn">${ICONS.copy} Ережені көшіру</button>

          <p class="field-hint" style="margin-top:14px;">
            Скриншоттар қысылған JPEG түрінде (әрқайсысы шамамен 35–65 КБ) Firestore ішкі коллекциясында сақталады, сондықтан Firebase-тің тегін <strong>Spark</strong> тарифінде карта тіркеусіз жұмыс істейді.
          </p>
        </div>
      </div>
    `;

    $('#copyFsRulesBtn').addEventListener('click', () => copyText(firestoreRules, 'Firestore ережесі көшірілді'));

    $('#saveFbCfgBtn').addEventListener('click', async () => {
      const raw = $('#fbConfigInput').value.trim();
      if (!raw) {
        toast('Firebase config JSON енгізіңіз', 'warn');
        return;
      }
      try {
        // Support pasting JS snippet like `const firebaseConfig = { ... };`
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          const objMatch = raw.match(/\{[\s\S]*\}/);
          if (!objMatch) throw new Error('JSON объектісі табылмады');
          const jsonified = objMatch[0]
            .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
            .replace(/'/g, '"')
            .replace(/,\s*}/g, '}');
          parsed = JSON.parse(jsonified);
        }
        if (!parsed.apiKey || !parsed.projectId) {
          throw new Error('apiKey және projectId өрістері міндетті');
        }
        toast('Firebase тексерілуде...', '');
        await DB.saveFirebaseConfig(parsed);
        await reloadData();
        ensureRealtimeSubscription();
        updateModeIndicator();
        renderTeacherSettings();
        toast('Firebase сәтті қосылды! Онлайн режим белсенді.', 'ok');
      } catch (err) {
        toast('Қате: ' + (err.message || err), 'danger');
      }
    });

    const discBtn = $('#disconnectFbBtn');
    if (discBtn) {
      discBtn.addEventListener('click', async () => {
        await DB.saveFirebaseConfig(null);
        await reloadData();
        ensureRealtimeSubscription();
        updateModeIndicator();
        renderTeacherSettings();
        toast('Жергілікті режимге ауысты', 'ok');
      });
    }

    $('#downloadConfigJsBtn').addEventListener('click', () => {
      const cfg = DB.getActiveFirebaseConfig();
      if (!cfg) {
        toast('Алдымен Firebase конфигурациясын сақтаңыз', 'warn');
        return;
      }
      const content = `window.MATBAK_CONFIG = {\n  appName: 'МатБақылау',\n  defaultTeacherPin: '${(window.MATBAK_CONFIG && window.MATBAK_CONFIG.defaultTeacherPin) || '1234'}',\n  firebase: ${JSON.stringify(cfg, null, 2)},\n  useFirestoreForScreenshots: true,\n  maxScreenshotWidth: 1024,\n  screenshotQuality: 0.62,\n};\n`;
      downloadFile('config.js', content, 'application/javascript;charset=utf-8');
      toast('config.js жүктелді. Репозиторийдің js/ қалтасына салыңыз.', 'ok');
    });

    $('#changePinForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const oldP = $('#oldPinInput').value.trim();
      const newP = $('#newPinInput').value.trim();
      if (!(await DB.verifyPin(oldP))) {
        toast('Қазіргі PIN код қате', 'danger');
        return;
      }
      await DB.changePin(newP);
      $('#oldPinInput').value = '';
      $('#newPinInput').value = '';
      toast('PIN код жаңартылды!', 'ok');
    });

    $('#exportAllBackupBtn').addEventListener('click', async () => {
      const dump = await DB.exportAllLocal();
      downloadFile(`matbak-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(dump, null, 2));
      toast('Резервтік көшірме жүктелді', 'ok');
    });

    $('#resetLocalBtn').addEventListener('click', () => {
      openConfirmModal({
        title: 'Жергілікті деректерді тазалау',
        body: 'Барлық жергілікті тапсырмалар, сессиялар және скриншоттар өшіріледі. Жалғастырасыз ба?',
        confirmText: 'Тазалау',
        danger: true,
        onConfirm: async () => {
          await DB.resetAllLocal();
          await DB.ensureDemoSeed();
          await reloadData();
          renderTeacher($('#appRoot'));
          toast('Деректер қалпына келтірілді', 'ok');
        },
      });
    });
  }

  // ========================================================================
  // MODALS & LIGHTBOX
  // ========================================================================
  function openModal(innerHtml, extraClass = '') {
    const root = $('#modalRoot');
    root.innerHTML = `
      <div class="modal-backdrop" id="activeModalBackdrop">
        <div class="modal ${extraClass}" role="dialog" aria-modal="true">
          ${innerHtml}
        </div>
      </div>
    `;
    root.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', closeModal);
    });
    $('#activeModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'activeModalBackdrop') closeModal();
    });
  }

  function closeModal() {
    $('#modalRoot').innerHTML = '';
  }

  function openConfirmModal({ title, body, confirmText = 'Растау', danger = false, onConfirm }) {
    openModal(`
      <div class="modal-head">
        <h2>${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Жабу">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <p style="margin:0;color:var(--ink-2);font-size:0.94rem;">${esc(body)}</p>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close-modal>Болдырмау</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmActionBtn">${esc(confirmText)}</button>
      </div>
    `);
    $('#confirmActionBtn').addEventListener('click', async () => {
      closeModal();
      await onConfirm();
    });
  }

  function openLightbox(items, startIdx = 0) {
    state.lightboxItems = items;
    state.lightboxIndex = startIdx;
    renderLightbox();
  }

  function renderLightbox() {
    const root = $('#lightboxRoot');
    const items = state.lightboxItems;
    if (!items || items.length === 0) {
      root.innerHTML = '';
      return;
    }
    const i = state.lightboxIndex;
    const item = items[i];
    root.innerHTML = `
      <div class="lightbox" id="lightboxBackdrop">
        <div class="lightbox-top">
          <strong style="font-size:0.94rem;">${esc(item.label || '')} ${items.length > 1 ? `(${i + 1} / ${items.length})` : ''}</strong>
          <button type="button" class="lightbox-btn" id="closeLightboxBtn" aria-label="Жабу">${ICONS.close}</button>
        </div>
        <div class="lightbox-stage">
          ${items.length > 1 ? `<button type="button" class="lightbox-btn" id="lbPrevBtn" aria-label="Алдыңғы">‹</button>` : ''}
          <img src="${esc(item.dataUrl)}" alt="${esc(item.label || 'Скриншот')}" />
          ${items.length > 1 ? `<button type="button" class="lightbox-btn" id="lbNextBtn" aria-label="Келесі">›</button>` : ''}
        </div>
      </div>
    `;

    $('#closeLightboxBtn').addEventListener('click', closeLightbox);
    $('#lightboxBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'lightboxBackdrop') closeLightbox();
    });
    if ($('#lbPrevBtn')) {
      $('#lbPrevBtn').addEventListener('click', () => {
        state.lightboxIndex = (i - 1 + items.length) % items.length;
        renderLightbox();
      });
    }
    if ($('#lbNextBtn')) {
      $('#lbNextBtn').addEventListener('click', () => {
        state.lightboxIndex = (i + 1) % items.length;
        renderLightbox();
      });
    }
  }

  function closeLightbox() {
    state.lightboxItems = [];
    $('#lightboxRoot').innerHTML = '';
  }

  document.addEventListener('keydown', (e) => {
    if (state.lightboxItems.length > 0) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft' && state.lightboxItems.length > 1) {
        state.lightboxIndex = (state.lightboxIndex - 1 + state.lightboxItems.length) % state.lightboxItems.length;
        renderLightbox();
      } else if (e.key === 'ArrowRight' && state.lightboxItems.length > 1) {
        state.lightboxIndex = (state.lightboxIndex + 1) % state.lightboxItems.length;
        renderLightbox();
      }
    } else if (e.key === 'Escape' && $('#activeModalBackdrop')) {
      closeModal();
    }
  });

  // ---- Global Nav Buttons ----
  $('#brandHomeBtn').addEventListener('click', () => {
    if (state.view === 'exam') return;
    if (state.proctor) state.proctor.stop();
    state.view = 'landing';
    render();
  });
  $('#openTeacherBtn').addEventListener('click', openTeacherGate);

  // ---- Boot ----
  async function boot() {
    await DB.init();
    await reloadData();
    ensureRealtimeSubscription();
    render();

    // Re-render math after deferred KaTeX script finishes loading
    window.addEventListener('load', () => {
      renderMath($('#appRoot'));
    });
  }

  boot();
})();
