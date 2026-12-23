(function () {
  const ic = window.ICONS;
  const M = window.MATH_UTIL;
  const STORE = window.STORE;

  const CHOICE_LETTERS = ['أ', 'ب', 'ج', 'د'];

  const UNITS_META = [
    { num: 1, numAr: '٠١', term: 'رياضيات ٣-١', termKey: '3-1', title: 'تحليل الدوال' },
    { num: 2, numAr: '٠٢', term: 'رياضيات ٣-١', termKey: '3-1', title: 'الدوال الأسية واللوغاريتمية' },
    { num: 3, numAr: '٠٣', term: 'رياضيات ٣-١', termKey: '3-1', title: 'المتطابقات والمعادلات المثلثية' },
    { num: 4, numAr: '٠٤', term: 'رياضيات ٣-١', termKey: '3-1', title: 'القطوع المخروطية' },
    { num: 5, numAr: '٠٥', term: 'رياضيات ٣-٢', termKey: '3-2', title: 'المتجهات' },
    { num: 6, numAr: '٠٦', term: 'رياضيات ٣-٢', termKey: '3-2', title: 'الإحداثيات القطبية والأعداد المركبة' },
    { num: 7, numAr: '٠٧', term: 'رياضيات ٣-٢', termKey: '3-2', title: 'الاحتمال والإحصاء' },
    { num: 8, numAr: '٠٨', term: 'رياضيات ٣-٢', termKey: '3-2', title: 'النهايات والاشتقاق' },
  ];

  const appState = {
    view: 'home',          // 'home' | 'units' | 'quiz' | 'results' | 'resources' | 'notebook'
    notebookTab: 'saved',  // 'saved' | 'mistakes' | 'history'
    unitsFilter: 'all',
    savedFolder: 'all',
    savedStarFilter: 0,    // 0 = all, 1..3
    revealedSaved: {},     // questionId -> bool
    mistakesUnitFilter: 'all',
    historyFilter: 'all',
    resourcesFilter: 'all',
    drawerFilter: 'all',
    unitsData: {},         // num -> { status: 'ready'|'pending', meta, totalQuestions, tests: [{ testKey, testId, title, shortLabel, questions }] }
    channels: [],
    sources: [],
    dataLoaded: false,
    // Active quiz runtime
    quiz: null,            // { testKey, unitNumber, unitTitle, testTitle, questions, currentIndex, answers, flags, eliminated, elapsedSec, autoAdvance, isPaused, eliminateMode, isMistakeQuiz }
    timerId: null,
    autoAdvanceTimeout: null,
    lastResult: null,      // result object for results screen
    // Modals
    modal: null,           // null | { type:'start', unitNum, testKey } | { type:'drawer' } | { type:'save', question, unitNumber, unitTitle } | { type:'newFolder' } | { type:'confirmFinish' }
  };

  const appRoot = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const scratchRoot = document.getElementById('scratchpad-root');
  const toastRoot = document.getElementById('toast-root');
  const scratchpad = new window.Scratchpad(scratchRoot);

  /* ===================== Toast ===================== */
  function showToast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    toastRoot.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 2100);
  }

  /* ===================== Data Loading ===================== */
  function normalizeUnitPayload(meta, raw) {
    const empty = {
      status: 'pending',
      meta,
      totalQuestions: 0,
      tests: [],
    };
    if (!raw || typeof raw !== 'object' || raw.status === 'pending') return empty;

    const tests = [];
    if (Array.isArray(raw.tests)) {
      raw.tests.forEach((t, idx) => {
        const qs = Array.isArray(t.questions) ? t.questions : [];
        if (qs.length > 0) {
          const testId = t.testId || ('u' + meta.num + '-test-' + (idx + 1));
          tests.push({
            testKey: 'unit-' + meta.num + '::' + testId,
            testId,
            title: t.title || ('الوحدة ' + meta.numAr + ' · ' + meta.title + ' — اختبار ' + M.toAr(idx + 1)),
            shortLabel: 'اختبار ' + M.toAr(idx + 1) + ' · ' + formatQuestionCount(qs.length),
            questions: qs,
          });
        }
      });
    }
    {
      const rem = Array.isArray(raw.remainderQuestions) ? raw.remainderQuestions : [];
      if (rem.length > 0) {
        const idx = tests.length + 1;
        const onlyChunk = tests.length === 0;
        const testId = 'u' + meta.num + '-test-extra';
        tests.push({
          testKey: 'unit-' + meta.num + '::' + testId,
          testId,
          title: 'الوحدة ' + meta.numAr + ' · ' + meta.title + ' — اختبار ' + M.toAr(idx) + (onlyChunk ? '' : ' (إضافي)'),
          shortLabel: 'اختبار ' + M.toAr(idx) + ' · ' + formatQuestionCount(rem.length),
          questions: rem,
        });
      }
    }
    if (tests.length === 0 && Array.isArray(raw.questions) && raw.questions.length > 0) {
      const chunkSize = Number(raw.testSize) || 50;
      for (let i = 0; i < raw.questions.length; i += chunkSize) {
        const chunk = raw.questions.slice(i, i + chunkSize);
        const idx = Math.floor(i / chunkSize) + 1;
        const testId = 'u' + meta.num + '-test-' + idx;
        tests.push({
          testKey: 'unit-' + meta.num + '::' + testId,
          testId,
          title: 'الوحدة ' + meta.numAr + ' · ' + meta.title + ' — اختبار ' + M.toAr(idx),
          shortLabel: 'اختبار ' + M.toAr(idx) + ' · ' + formatQuestionCount(chunk.length),
          questions: chunk,
        });
      }
    }

    const totalQuestions = tests.reduce((acc, t) => acc + t.questions.length, 0);
    if (totalQuestions === 0) return empty;

    return {
      status: 'ready',
      meta: { ...meta, title: raw.unitTitle || meta.title },
      totalQuestions,
      tests,
      stats: raw.stats || null,
    };
  }

  async function safeFetchJson(url) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  async function loadAllData() {
    const unitPromises = UNITS_META.map(async (meta) => {
      const raw = await safeFetchJson('./data/unit-' + meta.num + '.json');
      appState.unitsData[meta.num] = normalizeUnitPayload(meta, raw);
    });

    const channelsPromise = safeFetchJson('./data/channels.json?v=3').then((d) => {
      if (d && Array.isArray(d.verified)) appState.channels = d.verified;
    });

    const sourcesPromise = safeFetchJson('./data/sources-manifest.json?v=3').then((d) => {
      if (d && Array.isArray(d.sources)) {
        appState.sources = d.sources.filter((s) => !s.excluded);
      }
    });

    await Promise.all([...unitPromises, channelsPromise, sourcesPromise]);
    appState.dataLoaded = true;
    render();
  }

  /* ===================== Helpers ===================== */
  function getTestByKey(testKey) {
    for (const meta of UNITS_META) {
      const ud = appState.unitsData[meta.num];
      if (!ud) continue;
      const found = ud.tests.find((t) => t.testKey === testKey);
      if (found) return { unitData: ud, test: found };
    }
    return null;
  }

  function getTestStatus(testKey) {
    const session = STORE.getSession(testKey);
    if (session && Object.keys(session.answers || {}).length > 0) return 'partial';
    const done = STORE.state.history.some((h) => h.testKey === testKey);
    if (done) return 'done';
    return 'new';
  }

  function getUnitProgress(unitNum) {
    const ud = appState.unitsData[unitNum];
    if (!ud || ud.status !== 'ready') return { solved: 0, total: 0, pct: 0, hasPartial: false };
    let solved = 0;
    let hasPartial = false;
    ud.tests.forEach((t) => {
      const sess = STORE.getSession(t.testKey);
      const hist = STORE.state.history.find((h) => h.testKey === t.testKey);
      if (sess && Object.keys(sess.answers || {}).length > 0) {
        solved += Object.keys(sess.answers).length;
        hasPartial = true;
      } else if (hist) {
        solved += hist.total;
      }
    });
    const pct = ud.totalQuestions ? Math.min(100, Math.round((solved / ud.totalQuestions) * 100)) : 0;
    return { solved: Math.min(solved, ud.totalQuestions), total: ud.totalQuestions, pct, hasPartial };
  }

  function getGlobalStats() {
    let totalBank = 0;
    let totalTests = 0;
    let readyUnits = 0;
    UNITS_META.forEach((m) => {
      const ud = appState.unitsData[m.num];
      if (ud && ud.status === 'ready') {
        totalBank += ud.totalQuestions;
        totalTests += ud.tests.length;
        readyUnits++;
      }
    });

    const completedKeys = new Set(STORE.state.history.filter((h) => !h.isMistakeQuiz).map((h) => h.testKey));
    const solvedFromHistory = STORE.state.history.reduce((s, h) => s + (h.correct + h.wrong), 0);
    const solvedFromSessions = Object.values(STORE.state.sessions).reduce(
      (s, sess) => s + Object.keys(sess.answers || {}).length,
      0
    );
    const avgPct = STORE.state.history.length
      ? Math.round(STORE.state.history.reduce((s, h) => s + h.pct, 0) / STORE.state.history.length)
      : 0;

    return {
      totalBank,
      totalTests,
      readyUnits,
      completedTests: completedKeys.size,
      totalSolved: solvedFromHistory + solvedFromSessions,
      avgPct,
      savedCount: Object.keys(STORE.state.saved).length,
      foldersCount: STORE.state.folders.length,
      mistakesCount: Object.keys(STORE.state.mistakes).length,
      inProgressCount: Object.values(STORE.state.sessions).filter((s) => !s.isMistakeQuiz).length,
    };
  }

  function scoreRingSvg(pct, size = 56, stroke = 4.5, colorVar = 'var(--accent-primary)', animated = false) {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const targetOffset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    const initialOffset = animated ? c : targetOffset;
    return `
      <div style="position:relative;width:${size}px;height:${size}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg);">
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--progress-track)" stroke-width="${stroke}" />
          <circle class="score-ring-arc" data-target-offset="${targetOffset.toFixed(1)}" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${colorVar}" stroke-width="${stroke}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${initialOffset.toFixed(1)}" stroke-linecap="round" />
        </svg>
        <span style="position:absolute;font-size:${Math.round(size * 0.25)}px;font-weight:700;color:var(--text-primary);">${M.toAr(pct)}٪</span>
      </div>`;
  }

  function triggerScoreRingAnimations() {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.querySelectorAll('.score-ring-arc[data-target-offset]').forEach((el) => {
          el.setAttribute('stroke-dashoffset', el.getAttribute('data-target-offset'));
        });
      });
    });
  }

  function renderTopbar(activeTab) {
    const theme = STORE.getTheme();
    const tabs = [
      { id: 'home', label: 'الرئيسية', icon: ic.home(15) },
      { id: 'units', label: 'الاختبارات', icon: ic.layers(15) },
      { id: 'resources', label: 'المصادر والملفات', icon: ic.book(15) },
      { id: 'notebook', label: 'دفتري', icon: ic.bookmark(15) },
    ];
    const themeLabel = theme === 'light' ? 'الوضع الليلي' : 'الوضع النهاري';
    const themeIcon = theme === 'light' ? ic.moon(15) : ic.sun(15);

    return `
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand" data-nav="home" role="button" tabindex="0">
            <div class="brand-mark">ر</div>
            <div>
              <div class="brand-title">رياضيات التحصيلي</div>
              <div class="brand-sub">الثالث ثانوي · منهج ٣-١ و ٣-٢</div>
            </div>
          </div>
          <nav class="nav-tabs" aria-label="التنقل الرئيسي">
            ${tabs.map((t) => `
              <button type="button" class="nav-tab ${t.id === activeTab ? 'active' : ''}" data-nav="${t.id}">
                ${t.icon}<span>${t.label}</span>
              </button>`).join('')}
          </nav>
          <button type="button" class="theme-btn" data-action="toggle-theme" aria-label="${themeLabel}">
            ${themeIcon}<span>${themeLabel}</span>
          </button>
        </div>
      </header>`;
  }

  /* ===================== 01: HOME ===================== */
  function renderHome() {
    const stats = getGlobalStats();
    const latestSession = STORE.getLatestActiveSession();
    const firstReadyUnit = UNITS_META.map((m) => appState.unitsData[m.num]).find((u) => u && u.status === 'ready');
    const firstTestKey = firstReadyUnit && firstReadyUnit.tests[0] ? firstReadyUnit.tests[0].testKey : null;

    let continueBlock = '';
    if (latestSession) {
      const answeredCount = Object.keys(latestSession.answers || {}).length;
      const pct = Math.round((answeredCount / Math.max(1, latestSession.total)) * 100);
      continueBlock = `
        <section class="card" style="margin-bottom:24px;border-right:4px solid var(--accent-primary);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;">
            <div style="flex:1;min-width:240px;">
              <div style="font-size:12px;font-weight:600;color:var(--accent-secondary);margin-bottom:4px;">تابع من حيث توقفت</div>
              <h2 style="font-size:22px;margin-bottom:6px;">${M.escapeHtml(latestSession.testTitle)}</h2>
              <div style="font-size:13.5px;color:var(--text-secondary);margin-bottom:12px;">
                أجبت عن ${formatQuestionCount(answeredCount, 'obl')} من أصل ${M.toAr(latestSession.total)} · الزمن المنقضي ${M.formatDuration(latestSession.elapsedSec)} · تم حفظ تقدمك تلقائياً
              </div>
              <div style="display:flex;align-items:center;gap:12px;">
                <div class="progress-track" style="flex:1;max-width:360px;"><div class="progress-fill" style="width:${pct}%;"></div></div>
                <span style="font-size:12.5px;font-weight:600;color:var(--text-secondary);">${M.toAr(pct)}٪</span>
              </div>
            </div>
            <button type="button" class="btn btn-primary" data-resume-test="${M.escapeHtml(latestSession.testKey)}">${ic.play(15)}<span>استكمال الاختبار</span></button>
          </div>
        </section>`;
    } else if (firstReadyUnit && firstTestKey) {
      continueBlock = `
        <section class="card" style="margin-bottom:24px;border-right:4px solid var(--accent-primary);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;">
            <div style="flex:1;min-width:240px;">
              <div style="font-size:12px;font-weight:600;color:var(--accent-secondary);margin-bottom:4px;">جاهز للبدء</div>
              <h2 style="font-size:22px;margin-bottom:6px;">الوحدة ${firstReadyUnit.meta.numAr} · ${M.escapeHtml(firstReadyUnit.meta.title)}</h2>
              <div style="font-size:13.5px;color:var(--text-secondary);">
                ${formatQuestionCount(firstReadyUnit.totalQuestions)} مدققة علمياً مقسمة إلى اختبارات من ٥٠ سؤالاً بتصحيح فوري وسبورة حل.
              </div>
            </div>
            <button type="button" class="btn btn-primary" data-open-start="${M.escapeHtml(firstTestKey)}" data-unit-num="${firstReadyUnit.meta.num}">${ic.play(15)}<span>ابدأ الاختبار الأول</span></button>
          </div>
        </section>`;
    }

    const recentHistory = STORE.state.history.slice(0, 4);

    return `
      ${renderTopbar('home')}
      <main class="container animate-view">
        <div class="page-header">
          <div>
            <div class="page-kicker">منصة المذاكرة التفاعلية · التحصيلي المبكر</div>
            <h1 class="page-title">مكتب مذاكرة رياضيات الثالث ثانوي</h1>
            <p class="page-desc">تنظيم مباشر لوحدات رياضيات ٣-١ و ٣-٢، اختبارات من ٥٠ سؤالاً بتصحيح فوري، ومصادر التجميعات الموثوقة في مكان واحد هادئ.</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            ${latestSession
              ? `<button type="button" class="btn btn-primary" data-resume-test="${M.escapeHtml(latestSession.testKey)}">${ic.play(15)}<span>متابعة المذاكرة</span></button>`
              : (firstTestKey
                ? `<button type="button" class="btn btn-primary" data-open-start="${M.escapeHtml(firstTestKey)}" data-unit-num="${firstReadyUnit.meta.num}">${ic.play(15)}<span>ابدأ المذاكرة</span></button>`
                : '')}
            <button type="button" class="btn" data-nav="units">${ic.layers(15)}<span>تصفح الوحدات</span></button>
          </div>
        </div>

        <section class="grid-4 mobile-2col stagger-grid" style="margin-bottom:24px;">
          <div class="stat-card">
            <div class="stat-label">${ic.check(15)}<span>إجمالي الأسئلة المحلولة</span></div>
            <div class="stat-value">${M.toAr(stats.totalSolved)}</div>
            <div class="stat-note">من أصل ${formatQuestionCount(stats.totalBank, 'obl')} متاح حالياً</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${ic.award(15)}<span>نسبة الإتقان العامة</span></div>
            <div class="stat-value">${M.toAr(stats.avgPct)}٪</div>
            <div class="stat-note">${STORE.state.history.length ? 'متوسط اختباراتك المكتملة' : 'تظهر بعد أول اختبار'}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${ic.layers(15)}<span>الاختبارات المكتملة</span></div>
            <div class="stat-value">${M.toAr(stats.completedTests)} <span style="font-size:16px;color:var(--text-muted);font-family:'IBM Plex Sans Arabic',sans-serif;">/ ${M.toAr(stats.totalTests)}</span></div>
            <div class="stat-note">كل اختبار أساسي ٥٠ سؤالاً</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${ic.bookmark(15)}<span>الأسئلة المحفوظة</span></div>
            <div class="stat-value">${M.toAr(stats.savedCount)}</div>
            <div class="stat-note">موزعة على ${M.toAr(stats.foldersCount)} مجلدات مراجعة</div>
          </div>
        </section>

        ${continueBlock}

        <h2 style="font-size:21px;margin-bottom:14px;">أقسام المنصة</h2>
        <section class="grid-4 stagger-grid" style="margin-bottom:28px;">
          <article class="card card-interactive" data-nav="units" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <div style="width:38px;height:38px;border-radius:8px;background:var(--accent-soft-bg);color:var(--accent-primary);display:flex;align-items:center;justify-content:center;">${ic.layers(19)}</div>
              <span class="badge">٨ وحدات</span>
            </div>
            <h3 style="font-size:19px;">الاختبارات والوحدات</h3>
            <p style="font-size:13px;color:var(--text-secondary);flex:1;">وحدات رياضيات ٣-١ و ٣-٢ مقسمة لاختبارات من ٥٠ سؤالاً بتصحيح فوري.</p>
            <div style="font-size:13px;font-weight:600;color:var(--accent-primary);display:flex;align-items:center;gap:5px;"><span>فتح الوحدات</span>${ic.chevLeft(15)}</div>
          </article>

          <article class="card card-interactive" data-nav="resources" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <div style="width:38px;height:38px;border-radius:8px;background:var(--accent-soft-bg);color:var(--accent-primary);display:flex;align-items:center;justify-content:center;">${ic.book(19)}</div>
              <span class="badge">${M.toAr(appState.sources.length + appState.channels.length)} مصدر</span>
            </div>
            <h3 style="font-size:19px;">المصادر والملفات</h3>
            <p style="font-size:13px;color:var(--text-secondary);flex:1;">تجميعات PDF الموثوقة وقنوات التلجرام الرسمية لرياضيات التحصيلي.</p>
            <div style="font-size:13px;font-weight:600;color:var(--accent-primary);display:flex;align-items:center;gap:5px;"><span>تصفح المصادر</span>${ic.chevLeft(15)}</div>
          </article>

          <article class="card card-interactive" data-nav="notebook" data-nb-tab="mistakes" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <div style="width:38px;height:38px;border-radius:8px;background:var(--state-wrong-bg);color:var(--state-wrong-text);display:flex;align-items:center;justify-content:center;">${ic.alertCircle(19)}</div>
              <span class="badge ${stats.mistakesCount ? 'badge-wrong' : ''}">${M.toAr(stats.mistakesCount)} خطأ</span>
            </div>
            <h3 style="font-size:19px;">دفتري وبنك الأخطاء</h3>
            <p style="font-size:13px;color:var(--text-secondary);flex:1;">أسئلتك المحفوظة بالمجلدات والنجوم، وبنك أخطائك مع «اختبرني على أخطائي».</p>
            <div style="font-size:13px;font-weight:600;color:var(--accent-primary);display:flex;align-items:center;gap:5px;"><span>فتح دفتري</span>${ic.chevLeft(15)}</div>
          </article>

          <article class="card card-interactive" data-nav="notebook" data-nb-tab="history" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <div style="width:38px;height:38px;border-radius:8px;background:var(--accent-soft-bg);color:var(--accent-primary);display:flex;align-items:center;justify-content:center;">${ic.clock(19)}</div>
              <span class="badge">${M.toAr(STORE.state.history.length)} محاولة</span>
            </div>
            <h3 style="font-size:19px;">سجل الاختبارات</h3>
            <p style="font-size:13px;color:var(--text-secondary);flex:1;">نتائج اختباراتك السابقة مع الدرجات والزمن المستغرق وإمكانية الإعادة.</p>
            <div style="font-size:13px;font-weight:600;color:var(--accent-primary);display:flex;align-items:center;gap:5px;"><span>عرض السجل</span>${ic.chevLeft(15)}</div>
          </article>
        </section>

        <h2 style="font-size:21px;margin-bottom:14px;">أحدث النشاط</h2>
        <section class="card" style="padding:0;overflow:hidden;">
          ${recentHistory.length ? recentHistory.map((r, i) => {
            const cls = r.pct >= 80 ? 'badge-correct' : (r.pct >= 60 ? 'badge-warn' : 'badge-wrong');
            const label = r.pct >= 85 ? 'متقن' : (r.pct >= 65 ? 'مكتمل' : 'بحاجة لإعادة');
            const ringColor = r.pct >= 80 ? 'var(--tick-correct)' : (r.pct >= 60 ? 'var(--accent-secondary)' : 'var(--tick-wrong)');
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px 20px;${i > 0 ? 'border-top:1px solid var(--border-subtle);' : ''}flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:14px;">
                  ${scoreRingSvg(r.pct, 48, 4, ringColor, false)}
                  <div>
                    <div style="font-weight:600;font-size:14.5px;">${M.escapeHtml(r.testTitle)}</div>
                    <div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px;">
                      ${M.formatArabicDate(r.completedAt)} · ${M.formatDuration(r.elapsedSec)} · ${M.toAr(r.correct)} من ${M.toAr(r.total)} إجابة صحيحة
                    </div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <span class="badge ${cls}">${label}</span>
                  ${!r.isMistakeQuiz && !r.isPracticeQuiz ? `<button type="button" class="btn btn-sm" data-open-start="${M.escapeHtml(r.testKey)}" data-unit-num="${r.unitNumber}">إعادة</button>` : ''}
                </div>
              </div>`;
          }).join('') : `
            <div class="empty-state">
              <div class="empty-state-icon">${ic.layers(22)}</div>
              <div style="font-weight:600;color:var(--text-primary);margin-bottom:4px;">لا يوجد نشاط مسجل بعد</div>
              <div style="font-size:13px;">ابدأ أول اختبار من قسم الوحدات وسيظهر سجل إنجازك هنا تلقائياً.</div>
            </div>`}
        </section>
      </main>`;
  }

  /* ===================== 02: UNITS ===================== */
  function renderUnits() {
    const stats = getGlobalStats();
    const filter = appState.unitsFilter;
    const filteredUnits = UNITS_META.filter((m) => {
      const ud = appState.unitsData[m.num];
      const prog = getUnitProgress(m.num);
      if (filter === '3-1') return m.termKey === '3-1';
      if (filter === '3-2') return m.termKey === '3-2';
      if (filter === 'ready') return ud && ud.status === 'ready';
      if (filter === 'inprogress') return prog.hasPartial;
      return true;
    });

    return `
      ${renderTopbar('units')}
      <main class="container animate-view">
        <div class="page-header">
          <div>
            <div class="page-kicker">بنك الأسئلة التفاعلي · رياضيات ٣-١ و ٣-٢</div>
            <h1 class="page-title">وحدات رياضيات الثالث ثانوي</h1>
            <p class="page-desc">٨ وحدات دراسية مرتبة حسب المنهج، كل وحدة مقسمة إلى اختبارات من ٥٠ سؤالاً مع تصحيح فوري وحفظ تلقائي للتقدم.</p>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="badge badge-correct">${M.toAr(stats.readyUnits)} وحدات جاهزة</span>
            <span class="badge">${M.toAr(stats.completedTests)} اختبارات مكتملة</span>
            ${stats.inProgressCount ? `<span class="badge badge-warn">${M.toAr(stats.inProgressCount)} قيد التقدم</span>` : ''}
          </div>
        </div>

        <div class="filter-pills" style="margin-bottom:20px;">
          <button type="button" class="filter-pill ${filter === 'all' ? 'active' : ''}" data-units-filter="all">جميع الوحدات (٨)</button>
          <button type="button" class="filter-pill ${filter === '3-1' ? 'active' : ''}" data-units-filter="3-1">رياضيات ٣-١ (٤)</button>
          <button type="button" class="filter-pill ${filter === '3-2' ? 'active' : ''}" data-units-filter="3-2">رياضيات ٣-٢ (٤)</button>
          <button type="button" class="filter-pill ${filter === 'ready' ? 'active' : ''}" data-units-filter="ready">الجاهزة (${M.toAr(stats.readyUnits)})</button>
          <button type="button" class="filter-pill ${filter === 'inprogress' ? 'active' : ''}" data-units-filter="inprogress">قيد التقدم (${M.toAr(stats.inProgressCount)})</button>
        </div>

        <section class="grid-2 stagger-grid">
          ${filteredUnits.map((m) => {
            const ud = appState.unitsData[m.num];
            const isReady = ud && ud.status === 'ready';
            const prog = getUnitProgress(m.num);

            if (!isReady) {
              return `
                <article class="unit-card">
                  <div class="unit-top">
                    <div>
                      <div class="unit-num">الوحدة ${m.numAr} · ${m.term}</div>
                      <h2 class="unit-title">${M.escapeHtml(m.title)}</h2>
                      <div class="unit-meta">جارٍ تجهيز الأسئلة ومراجعتها علمياً</div>
                    </div>
                    <span class="badge badge-pending">قيد التدقيق العلمي</span>
                  </div>
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);margin-bottom:6px;">
                      <span>حالة الوحدة</span>
                      <span>ستتوفر قريباً</span>
                    </div>
                    <div class="progress-track"><div class="progress-fill" style="width:0%;"></div></div>
                  </div>
                  <div class="unit-chips">
                    <span class="unit-chip pending">${ic.clock(13)}<span>قيد التدقيق العلمي</span></span>
                  </div>
                </article>`;
            }

            return `
              <article class="unit-card">
                <div class="unit-top">
                  <div>
                    <div class="unit-num">الوحدة ${m.numAr} · ${m.term}</div>
                    <h2 class="unit-title">${M.escapeHtml(ud.meta.title)}</h2>
                    <div class="unit-meta">تم حل ${M.toAr(prog.solved)} من ${formatQuestionCount(prog.total, 'obl')}</div>
                  </div>
                  ${prog.solved > 0
                    ? `<button type="button" class="btn btn-sm" style="color:var(--text-secondary);" data-reset-unit="${m.num}">${ic.refresh(13)}<span>إعادة تعيين</span></button>`
                    : `<span class="badge badge-correct">مدققة علمياً</span>`}
                </div>
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);margin-bottom:6px;">
                    <span>نسبة الإنجاز</span>
                    <span>${M.toAr(prog.pct)}٪</span>
                  </div>
                  <div class="progress-track"><div class="progress-fill" style="width:${prog.pct}%;"></div></div>
                </div>
                <div class="unit-chips">
                  ${ud.tests.map((t) => {
                    const st = getTestStatus(t.testKey);
                    const icon = st === 'done' ? ic.check(13) : (st === 'partial' ? ic.play(12) : '');
                    const dot = `<span class="chip-dot ${st}"></span>`;
                    return `<button type="button" class="unit-chip ${st}" data-open-start="${M.escapeHtml(t.testKey)}" data-unit-num="${m.num}">${st === 'done' ? icon : dot}<span>${M.escapeHtml(t.shortLabel)}</span></button>`;
                  }).join('')}
                </div>
              </article>`;
          }).join('')}
        </section>
      </main>`;
  }

  /* ===================== 04: INTERACTIVE QUIZ ===================== */
  function startQuizFromTest(testKey, resumeExisting) {
    const found = getTestByKey(testKey);
    if (!found) return;
    const { unitData, test } = found;
    const savedSess = resumeExisting ? STORE.getSession(testKey) : null;
    if (!resumeExisting) STORE.deleteSession(testKey);

    appState.quiz = {
      testKey: test.testKey,
      unitNumber: unitData.meta.num,
      unitTitle: unitData.meta.title,
      testTitle: test.title,
      questions: test.questions,
      currentIndex: savedSess ? Math.min(savedSess.currentIndex || 0, test.questions.length - 1) : 0,
      answers: savedSess && savedSess.answers ? { ...savedSess.answers } : {},
      flags: savedSess && savedSess.flags ? { ...savedSess.flags } : {},
      eliminated: savedSess && savedSess.eliminated ? JSON.parse(JSON.stringify(savedSess.eliminated)) : {},
      elapsedSec: savedSess ? (savedSess.elapsedSec || 0) : 0,
      autoAdvance: STORE.state.prefs.autoAdvance !== false,
      isPaused: false,
      eliminateMode: false,
      isMistakeQuiz: false,
    };

    appState.modal = null;
    appState.view = 'quiz';
    persistActiveQuiz();
    startTimer();
    render();
    pushRoute();
  }

  function startMistakeQuiz(unitFilter) {
    const allMistakes = Object.values(STORE.state.mistakes).filter((m) =>
      unitFilter === 'all' || String(m.unitNumber) === String(unitFilter)
    );
    if (!allMistakes.length) {
      showToast('لا توجد أخطاء مسجلة للاختبار عليها');
      return;
    }
    const questions = allMistakes.map((m) => ({
      ...m.question,
      _mistakeUnitNumber: m.unitNumber,
      _mistakeUnitTitle: m.unitTitle,
    }));

    appState.quiz = {
      testKey: 'mistakes::' + Date.now(),
      unitNumber: unitFilter === 'all' ? 0 : Number(unitFilter),
      unitTitle: 'بنك أخطائي',
      testTitle: 'اختبار بنك الأخطاء (' + formatQuestionCount(questions.length) + ')',
      questions,
      currentIndex: 0,
      answers: {},
      flags: {},
      eliminated: {},
      elapsedSec: 0,
      autoAdvance: STORE.state.prefs.autoAdvance !== false,
      isPaused: false,
      eliminateMode: false,
      isMistakeQuiz: true,
    };

    appState.modal = null;
    appState.view = 'quiz';
    startTimer();
    savePracticeQuiz();
    render();
    pushRoute();
  }

  function getFolderQuizItems() {
    const allSaved = Object.values(STORE.state.saved).sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
    const folder = appState.savedFolder;
    const star = appState.savedStarFilter;
    return allSaved.filter((item) => {
      if (folder !== 'all' && item.folder !== folder) return false;
      if (star > 0 && item.stars !== star) return false;
      return Boolean(item.question && Array.isArray(item.question.options));
    });
  }

  function startFolderQuiz() {
    const items = getFolderQuizItems();
    if (!items.length) {
      showToast(appState.savedFolder === 'all' ? 'لا توجد أسئلة محفوظة لبدء اختبار عليها' : 'هذا المجلد لا يحتوي على أسئلة محفوظة');
      return;
    }
    const label = appState.savedFolder === 'all' ? 'جميع المحفوظات' : appState.savedFolder;
    const questions = items.map((s) => ({
      ...s.question,
      _mistakeUnitNumber: s.unitNumber,
      _mistakeUnitTitle: s.unitTitle,
    }));
    appState.quiz = {
      testKey: 'saved::' + Date.now(),
      unitNumber: 0,
      unitTitle: 'أسئلتي المحفوظة',
      testTitle: 'اختبار المجلد: ' + label + ' (' + formatQuestionCount(questions.length) + ')',
      questions,
      currentIndex: 0,
      answers: {},
      flags: {},
      eliminated: {},
      elapsedSec: 0,
      autoAdvance: STORE.state.prefs.autoAdvance !== false,
      isPaused: false,
      eliminateMode: false,
      isMistakeQuiz: false,
      isPracticeQuiz: true,
    };
    appState.modal = null;
    appState.view = 'quiz';
    startTimer();
    savePracticeQuiz();
    render();
    pushRoute();
  }

  function formatQuestionCount(n, grammaticalCase) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    const oblique = grammaticalCase === 'obl';
    if (n === 0) return '٠ أسئلة';
    if (n === 1) return 'سؤال واحد';
    if (n === 2) return oblique ? 'سؤالين' : 'سؤالان';
    const mod = n < 100 ? n : n % 100;
    if (n >= 100 && (mod === 0 || mod === 1 || mod === 2)) return M.toAr(n) + ' سؤال';
    if (mod >= 3 && mod <= 10) return M.toAr(n) + ' أسئلة';
    return M.toAr(n) + ' سؤالاً';
  }

  const PRACTICE_KEY = 'tahsili_math_practice_quiz';
  function savePracticeQuiz() {
    try {
      const q = appState.quiz;
      if (q && (q.isMistakeQuiz || q.isPracticeQuiz)) sessionStorage.setItem(PRACTICE_KEY, JSON.stringify(q));
    } catch (_) {}
  }
  function loadPracticeQuiz(kind) {
    try {
      const q = JSON.parse(sessionStorage.getItem(PRACTICE_KEY) || 'null');
      if (!q || !Array.isArray(q.questions) || !q.questions.length) return null;
      if (kind === 'mistakes' && !q.isMistakeQuiz) return null;
      if (kind === 'saved' && !q.isPracticeQuiz) return null;
      return q;
    } catch (_) { return null; }
  }
  function clearPracticeQuiz() {
    try { sessionStorage.removeItem(PRACTICE_KEY); } catch (_) {}
  }

  function persistActiveQuiz() {
    const q = appState.quiz;
    if (!q) return;
    if (q.isMistakeQuiz || q.isPracticeQuiz) { savePracticeQuiz(); return; }
    STORE.upsertSession({
      testKey: q.testKey,
      unitNumber: q.unitNumber,
      unitTitle: q.unitTitle,
      testTitle: q.testTitle,
      currentIndex: q.currentIndex,
      answers: q.answers,
      flags: q.flags,
      eliminated: q.eliminated,
      elapsedSec: q.elapsedSec,
      autoAdvance: q.autoAdvance,
      total: q.questions.length,
      isMistakeQuiz: false,
    });
  }

  function startTimer() {
    stopTimer();
    appState.timerId = setInterval(() => {
      if (appState.view !== 'quiz' || !appState.quiz || appState.quiz.isPaused) return;
      appState.quiz.elapsedSec++;
      const str = M.formatDuration(appState.quiz.elapsedSec);
      document.querySelectorAll('[data-timer-display]').forEach((el) => { el.textContent = str; });
      if (appState.quiz.elapsedSec % 10 === 0) persistActiveQuiz();
    }, 1000);
  }

  function stopTimer() {
    if (appState.timerId) {
      clearInterval(appState.timerId);
      appState.timerId = null;
    }
    if (appState.autoAdvanceTimeout) {
      clearTimeout(appState.autoAdvanceTimeout);
      appState.autoAdvanceTimeout = null;
    }
  }

  function finishQuiz() {
    const q = appState.quiz;
    if (!q) return;
    stopTimer();
    scratchpad.close();

    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const wrongDetails = [];

    q.questions.forEach((item, idx) => {
      const ans = q.answers[idx];
      if (ans === undefined) {
        unanswered++;
      } else if (ans === item.correctIndex) {
        correct++;
      } else {
        wrong++;
        wrongDetails.push({ idx, question: item, chosenIndex: ans });
      }
    });

    const total = q.questions.length;
    const pct = total ? Math.round((correct / total) * 100) : 0;

    if (!q.isMistakeQuiz && !q.isPracticeQuiz) {
      STORE.deleteSession(q.testKey);
    } else {
      clearPracticeQuiz();
    }

    const entry = STORE.addHistoryEntry({
      testKey: q.testKey,
      unitNumber: q.unitNumber,
      unitTitle: q.unitTitle,
      testTitle: q.testTitle,
      correct,
      wrong,
      unanswered,
      total,
      pct,
      elapsedSec: q.elapsedSec,
      isMistakeQuiz: q.isMistakeQuiz,
      isPracticeQuiz: Boolean(q.isPracticeQuiz),
    });

    appState.lastResult = {
      ...entry,
      wrongDetails,
    };
    appState.quiz = null;
    appState.modal = null;
    appState.view = 'results';
    saveLastResult();
    render();
    pushRoute();
    triggerScoreRingAnimations();
  }

  function handleAnswerChoice(choiceIdx) {
    const q = appState.quiz;
    if (!q || q.isPaused) return;
    const idx = q.currentIndex;
    const item = q.questions[idx];

    // If eliminate mode is active and question not yet answered: toggle strikethrough
    if (q.eliminateMode && q.answers[idx] === undefined) {
      if (!q.eliminated[idx]) q.eliminated[idx] = [];
      const arr = q.eliminated[idx];
      const pos = arr.indexOf(choiceIdx);
      if (pos >= 0) arr.splice(pos, 1);
      else arr.push(choiceIdx);
      persistActiveQuiz();
      render();
      return;
    }

    // Already answered -> locked
    if (q.answers[idx] !== undefined) return;

    // Record answer immediately (Yello style, NO explanation)
    q.answers[idx] = choiceIdx;
    const isCorrect = choiceIdx === item.correctIndex;
    const uNum = item._mistakeUnitNumber ?? q.unitNumber;
    const uTitle = item._mistakeUnitTitle ?? q.unitTitle;

    if (!isCorrect) {
      STORE.recordMistake(item, uNum, uTitle, choiceIdx);
    } else if (q.isMistakeQuiz) {
      STORE.removeMistake(item.id);
    }

    persistActiveQuiz();
    render();

    if (q.autoAdvance && idx < q.questions.length - 1) {
      if (appState.autoAdvanceTimeout) clearTimeout(appState.autoAdvanceTimeout);
      appState.autoAdvanceTimeout = setTimeout(() => {
        if (appState.view === 'quiz' && appState.quiz && appState.quiz.currentIndex === idx) {
          appState.quiz.currentIndex = idx + 1;
          appState.quiz.eliminateMode = false;
          persistActiveQuiz();
          render();
        }
      }, 650);
    }
  }

  function buildQuestionTiles(q, filter = 'all') {
    const html = [];
    for (let i = 0; i < q.questions.length; i++) {
      const item = q.questions[i];
      const ans = q.answers[i];
      const isAnswered = ans !== undefined;
      const isCorrect = isAnswered && ans === item.correctIndex;
      const isWrong = isAnswered && ans !== item.correctIndex;
      const isFlagged = Boolean(q.flags[i]);
      const isSaved = Boolean(STORE.state.saved[item.id]);

      if (filter === 'answered' && !isAnswered) continue;
      if (filter === 'unanswered' && isAnswered) continue;
      if (filter === 'flagged' && !isFlagged) continue;
      if (filter === 'saved' && !isSaved) continue;

      const cls = ['q-tile'];
      if (i === q.currentIndex) cls.push('current');
      else if (isCorrect) cls.push('correct');
      else if (isWrong) cls.push('wrong');
      if (isFlagged) cls.push('flagged');
      if (isSaved) cls.push('saved');

      html.push(`<button type="button" class="${cls.join(' ')}" data-jump-q="${i}">${M.toAr(i + 1)}</button>`);
    }
    return html.length ? html.join('') : '<div style="grid-column:1/-1;text-align:center;padding:18px;font-size:13px;color:var(--text-secondary);">لا توجد أسئلة مطابقة لهذا الفلتر</div>';
  }

  function renderQuiz() {
    const q = appState.quiz;
    if (!q) return renderUnits();

    const theme = STORE.getTheme();
    const themeIcon = theme === 'light' ? ic.moon(15) : ic.sun(15);
    const idx = q.currentIndex;
    const item = q.questions[idx];
    const total = q.questions.length;
    const userAns = q.answers[idx];
    const isAnswered = userAns !== undefined;
    const isFlagged = Boolean(q.flags[idx]);
    const isSaved = Boolean(STORE.state.saved[item.id]);
    const eliminatedSet = new Set(q.eliminated[idx] || []);

    const answeredCount = Object.keys(q.answers).length;
    const unansweredCount = total - answeredCount;
    const flaggedCount = Object.keys(q.flags).filter((k) => q.flags[k]).length;
    const timeStr = M.formatDuration(q.elapsedSec);

    const ticksHtml = q.questions.map((it, i) => {
      let cls = 'tick';
      if (i === idx) cls += ' current';
      else if (q.answers[i] !== undefined) {
        cls += q.answers[i] === it.correctIndex ? ' correct' : ' wrong';
      }
      return `<div class="${cls}"></div>`;
    }).join('');

    const choicesHtml = (item.options || []).map((optText, cIdx) => {
      const cls = ['choice'];
      if (isAnswered) {
        cls.push('answered-lock');
        if (cIdx === item.correctIndex) cls.push('correct');
        else if (cIdx === userAns) cls.push('wrong');
      } else if (eliminatedSet.has(cIdx)) {
        cls.push('eliminated');
      }
      return `
        <button type="button" class="${cls.join(' ')}" data-choice="${cIdx}">
          <span class="choice-badge">${CHOICE_LETTERS[cIdx] || M.toAr(cIdx + 1)}</span>
          <span class="choice-text">${M.renderMathText(optText)}</span>
        </button>`;
    }).join('');

    return `
      <div class="exam-shell">
        <header class="exam-bar">
          <div class="exam-bar-right">
            <button type="button" class="btn btn-sm" style="padding:0 10px;" data-quiz-action="back">${ic.chevRight(16)}<span>رجوع</span></button>
            <div class="exam-title-wrap">
              <div class="exam-title">${M.escapeHtml(q.testTitle)}</div>
              <div class="exam-sub">${formatQuestionCount(total)} · تصحيح فوري بدون شرح</div>
            </div>
          </div>
          <div class="exam-bar-left">
            <div class="timer-pill">${ic.clock(15)}<span data-timer-display>${timeStr}</span></div>
            <button type="button" class="toggle-pill ${q.isPaused ? 'on' : ''}" data-quiz-action="pause">${ic.pause(14)}<span>${q.isPaused ? 'استئناف' : 'إيقاف مؤقت'}</span></button>
            <button type="button" class="toggle-pill ${q.autoAdvance ? 'on' : ''}" data-quiz-action="toggle-auto">${ic.bolt(14)}<span>انتقال فوري</span></button>
            <button type="button" class="theme-btn" style="padding:0 10px;" data-action="toggle-theme" aria-label="تبديل المظهر">${themeIcon}</button>
            <button type="button" class="btn btn-sm btn-danger" data-quiz-action="finish">إنهاء الاختبار</button>
          </div>
        </header>

        <header class="mobile-exam-header mobile-only">
          <div class="mobile-exam-row1">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <button type="button" class="btn btn-sm" style="padding:0 7px;height:30px;" data-quiz-action="back">${ic.chevRight(16)}</button>
              <div style="font-family:'Amiri',serif;font-size:16px;font-weight:700;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${M.escapeHtml(q.testTitle)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <button type="button" class="theme-btn" style="height:30px;padding:0 8px;" data-action="toggle-theme" aria-label="تبديل المظهر">${themeIcon}</button>
              <button type="button" class="btn btn-sm btn-danger" style="height:30px;padding:0 10px;" data-quiz-action="finish">إنهاء</button>
            </div>
          </div>
          <div class="mobile-exam-row2">
            <div class="timer-pill" style="height:30px;padding:0 9px;font-size:12.5px;">${ic.clock(13)}<span data-timer-display>${timeStr}</span></div>
            <button type="button" class="toggle-pill ${q.isPaused ? 'on' : ''}" style="height:30px;padding:0 8px;" data-quiz-action="pause" aria-label="إيقاف مؤقت">${ic.pause(13)}</button>
            <button type="button" class="toggle-pill ${q.autoAdvance ? 'on' : ''}" style="height:30px;padding:0 9px;font-size:12px;" data-quiz-action="toggle-auto">${ic.bolt(13)}<span>فوري</span></button>
            <button type="button" class="toggle-pill" style="height:30px;padding:0 10px;font-size:12px;margin-right:auto;" data-quiz-action="drawer">${ic.grid(13)}<span>الأسئلة</span></button>
          </div>
        </header>

        <div class="tick-strip">${ticksHtml}</div>

        <div class="exam-body">
          <section class="question-card q-enter">
            <div>
              <div class="q-header">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <div class="q-num-badge">السؤال ${M.toAr(idx + 1)} من ${M.toAr(total)}</div>
                  ${item.lessonTitle ? `<span class="badge" style="font-size:11.5px;">${M.escapeHtml(item.lessonTitle)}</span>` : ''}
                </div>
                <div class="q-tools">
                  <button type="button" class="q-tool ${isFlagged ? 'flagged' : ''}" data-quiz-action="flag">${ic.flag(14)}<span>${isFlagged ? 'محدد' : 'تحديد'}</span></button>
                  <button type="button" class="q-tool ${isSaved ? 'saved' : ''}" data-quiz-action="save">${isSaved ? ic.bookmarkFill(14) : ic.bookmark(14)}<span>${isSaved ? 'محفوظ' : 'حفظ'}</span></button>
                  <button type="button" class="q-tool ${q.eliminateMode ? 'eliminate-on' : ''}" data-quiz-action="eliminate">${ic.eyeOff(14)}<span>استبعاد</span></button>
                  <button type="button" class="q-tool desktop-only" data-quiz-action="scratchpad">${ic.pen(14)}<span>سبورة الحل</span></button>
                </div>
              </div>

              <div class="q-stem">${M.renderMathText(item.text)}</div>
              <div class="choices-grid">${choicesHtml}</div>
              <div class="scratch-fab-row">
  <button type="button" class="scratch-fab" data-quiz-action="scratchpad" aria-label="سبورة الحل">
              ${ic.pen(15)}<span>سبورة الحل</span>
            </button>
              </div>
            </div>

            <div class="q-footer desktop-q-footer">
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn" ${idx === 0 ? 'disabled' : ''} data-quiz-action="prev">${ic.chevRight(16)}<span>السؤال السابق</span></button>
                <button type="button" class="btn" data-quiz-action="drawer">${ic.grid(15)}<span>درج الأسئلة</span></button>
              </div>
              ${idx < total - 1
                ? `<button type="button" class="btn btn-primary" data-quiz-action="next"><span>السؤال التالي</span>${ic.chevLeft(16)}</button>`
                : `<button type="button" class="btn btn-primary" data-quiz-action="finish"><span>إنهاء وعرض النتيجة</span>${ic.check(15)}</button>`}
            </div>
          </section>

          <aside class="nav-panel sidebar-desktop">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <h2 style="font-size:18px;">التنقل بين الأسئلة</h2>
              <button type="button" class="btn btn-sm" style="height:28px;padding:0 8px;font-size:11.5px;" data-quiz-action="drawer">تصفية</button>
            </div>
            <div class="nav-stats">
              <div class="nav-stat">
                <div class="nav-stat-num">${M.toAr(answeredCount)}</div>
                <div class="nav-stat-lbl">مجاب</div>
              </div>
              <div class="nav-stat">
                <div class="nav-stat-num">${M.toAr(unansweredCount)}</div>
                <div class="nav-stat-lbl">متبقي</div>
              </div>
              <div class="nav-stat">
                <div class="nav-stat-num" style="color:var(--flag-color);">${M.toAr(flaggedCount)}</div>
                <div class="nav-stat-lbl">محدد</div>
              </div>
            </div>
            <div class="q-grid">${buildQuestionTiles(q, 'all')}</div>
            <div class="nav-legend">
              <span class="legend-item"><span class="legend-swatch" style="background:var(--nav-current-bg);border-color:var(--nav-current-bg);"></span>الحالي</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--nav-correct-bg);border-color:var(--nav-correct-border);"></span>صحيح</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--nav-wrong-bg);border-color:var(--nav-wrong-border);"></span>خطأ</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--flag-color);border-color:var(--flag-color);border-radius:50%;"></span>محدد</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--saved-color);border-color:var(--saved-color);"></span>محفوظ</span>
            </div>
            <div class="autosave-note">${ic.check(14)}<span>تم حفظ جميع إجاباتك تلقائياً</span></div>
          </aside>
        </div>


        <footer class="mobile-exam-footer mobile-only">
          <button type="button" class="btn" style="padding:0 14px;" ${idx === 0 ? 'disabled' : ''} data-quiz-action="prev">${ic.chevRight(16)}<span>السابق</span></button>
          ${idx < total - 1
            ? `<button type="button" class="btn btn-primary" style="flex:1;" data-quiz-action="next"><span>السؤال التالي</span>${ic.chevLeft(16)}</button>`
            : `<button type="button" class="btn btn-primary" style="flex:1;" data-quiz-action="finish"><span>إنهاء الاختبار</span>${ic.check(15)}</button>`}
        </footer>

        ${q.isPaused ? `
          <div class="pause-overlay">
            <div class="modal-card" style="text-align:center;max-width:420px;">
              <div class="modal-icon" style="margin:0 auto 14px;">${ic.pause(22)}</div>
              <h2 style="font-size:24px;margin-bottom:8px;">الاختبار متوقف مؤقتاً</h2>
              <p style="font-size:13.5px;color:var(--text-secondary);margin-bottom:20px;">تم إيقاف المؤقت وحفظ جميع إجاباتك. يمكنك المتابعة في أي وقت.</p>
              <button type="button" class="btn btn-primary" style="width:100%;" data-quiz-action="pause">${ic.play(15)}<span>استئناف الاختبار</span></button>
            </div>
          </div>` : ''}
      </div>`;
  }

  /* ===================== 06: RESULTS ===================== */
  function renderResults() {
    const r = appState.lastResult;
    if (!r) return renderUnits();

    const ringColor = r.pct >= 80 ? 'var(--tick-correct)' : (r.pct >= 60 ? 'var(--accent-secondary)' : 'var(--tick-wrong)');
    const verdict = r.pct >= 85 ? 'أداء ممتاز ومتقن' : (r.pct >= 65 ? 'نتيجة جيدة جداً' : 'تحتاج لمراجعة إضافية');
    const mistakesTotal = Object.keys(STORE.state.mistakes).length;

    return `
      ${renderTopbar('units')}
      <main class="container animate-view">
        <div class="page-header">
          <div>
            <div class="page-kicker">ملخص النتيجة · تم الحفظ في سجل اختباراتي</div>
            <h1 class="page-title">${M.escapeHtml(r.testTitle)}</h1>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn" data-nav="units">${ic.layers(15)}<span>العودة للوحدات</span></button>
            ${!r.isMistakeQuiz && !r.isPracticeQuiz ? `<button type="button" class="btn btn-primary" data-open-start="${M.escapeHtml(r.testKey)}" data-unit-num="${r.unitNumber}">${ic.refresh(15)}<span>إعادة الاختبار</span></button>` : ''}
          </div>
        </div>

        <section class="card" style="margin-bottom:22px;display:flex;align-items:center;justify-content:space-between;gap:24px;flex-wrap:wrap;padding:24px 28px;">
          <div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap;">
            ${scoreRingSvg(r.pct, 108, 7, ringColor, true)}
            <div>
              <span class="badge ${r.pct >= 80 ? 'badge-correct' : (r.pct >= 60 ? 'badge-warn' : 'badge-wrong')}" style="margin-bottom:8px;">${verdict}</span>
              <h2 style="font-size:26px;margin-bottom:6px;">أجبت إجابة صحيحة عن ${M.toAr(r.correct)} من ${formatQuestionCount(r.total, 'obl')}</h2>
              <p style="font-size:13.5px;color:var(--text-secondary);">الزمن المستغرق: ${M.formatDuration(r.elapsedSec)} · تم حفظ جميع الأخطاء تلقائياً في بنك أخطائك.</p>
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            ${mistakesTotal > 0 ? `<button type="button" class="btn btn-soft" data-start-mistake-quiz="all">${ic.play(15)}<span>اختبرني على أخطائي (${M.toAr(mistakesTotal)})</span></button>` : ''}
            <button type="button" class="btn" data-nav="notebook" data-nb-tab="history">${ic.bookmark(15)}<span>سجل اختباراتي</span></button>
          </div>
        </section>

        <section class="grid-4 mobile-2col stagger-grid" style="margin-bottom:26px;">
          <div class="stat-card">
            <div class="stat-label" style="color:var(--state-correct-text);">${ic.check(15)}<span>إجابات صحيحة</span></div>
            <div class="stat-value" style="color:var(--state-correct-text);">${M.toAr(r.correct)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label" style="color:var(--state-wrong-text);">${ic.close(15)}<span>إجابات خاطئة</span></div>
            <div class="stat-value" style="color:var(--state-wrong-text);">${M.toAr(r.wrong)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${ic.alertCircle(15)}<span>غير مجاب</span></div>
            <div class="stat-value">${M.toAr(r.unanswered)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${ic.clock(15)}<span>الزمن المستغرق</span></div>
            <div class="stat-value">${M.formatDuration(r.elapsedSec)}</div>
          </div>
        </section>

        ${r.wrongDetails && r.wrongDetails.length ? `
          <h2 style="font-size:21px;margin-bottom:14px;">مراجعة الأخطاء في هذا الاختبار (${M.toAr(r.wrongDetails.length)})</h2>
          <section style="display:flex;flex-direction:column;gap:12px;">
            ${r.wrongDetails.map((w) => `
              <article class="card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
                  <span class="badge badge-wrong">السؤال ${M.toAr(w.idx + 1)}</span>
                  ${w.question.lessonTitle ? `<span class="badge">${M.escapeHtml(w.question.lessonTitle)}</span>` : ''}
                </div>
                <div style="font-size:15.5px;margin-bottom:12px;line-height:1.8;">${M.renderMathText(w.question.text)}</div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:13.5px;">
                  <div style="padding:7px 12px;border-radius:6px;background:var(--state-wrong-bg);border:1px solid var(--state-wrong-border);color:var(--state-wrong-text);">
                    إجابتك: <strong>${CHOICE_LETTERS[w.chosenIndex]}) ${M.renderMathText(w.question.options[w.chosenIndex])}</strong>
                  </div>
                  <div style="padding:7px 12px;border-radius:6px;background:var(--state-correct-bg);border:1px solid var(--state-correct-border);color:var(--state-correct-text);">
                    الإجابة الصحيحة: <strong>${CHOICE_LETTERS[w.question.correctIndex]}) ${M.renderMathText(w.question.options[w.question.correctIndex])}</strong>
                  </div>
                </div>
              </article>`).join('')}
          </section>` : ''}
      </main>`;
  }

  /* ===================== 07: RESOURCES ===================== */
  function renderResources() {
    const filter = appState.resourcesFilter;
    const providers = Array.from(new Set(appState.sources.map((s) => s.provider).filter(Boolean)));
    const filteredSources = filter === 'all'
      ? appState.sources
      : appState.sources.filter((s) => s.provider === filter);

    return `
      ${renderTopbar('resources')}
      <main class="container animate-view">
        <div class="page-header">
          <div>
            <div class="page-kicker">مكتبة المصادر الموثوقة · رياضيات التحصيلي</div>
            <h1 class="page-title">المصادر والملفات وقنوات التلجرام</h1>
            <p class="page-desc">أهم ملفات التجميعات المعتمدة في استخراج بنك الأسئلة وقنوات التلجرام الرسمية الموثوقة لرياضيات التحصيلي — ثالث ثانوي.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <span class="badge">${M.toAr(appState.sources.length)} ملفاً معتمداً</span>
            <span class="badge badge-correct">${M.toAr(appState.channels.length)} قناة موثقة</span>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
          <h2 style="font-size:22px;">ملفات وتجميعات رياضيات التحصيلي (PDF)</h2>
          <div class="filter-pills">
            <button type="button" class="filter-pill ${filter === 'all' ? 'active' : ''}" data-res-filter="all">الكل (${M.toAr(appState.sources.length)})</button>
            ${providers.map((p) => `<button type="button" class="filter-pill ${filter === p ? 'active' : ''}" data-res-filter="${M.escapeHtml(p)}">${M.escapeHtml(p)}</button>`).join('')}
          </div>
        </div>

        <section class="grid-2 stagger-grid" style="margin-bottom:32px;">
          ${filteredSources.map((f) => `
            <article class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
              <div style="display:flex;align-items:flex-start;gap:14px;">
                <div style="width:42px;height:42px;border-radius:8px;background:var(--accent-soft-bg);color:var(--accent-primary);display:flex;align-items:center;justify-content:center;flex-shrink:0;">${ic.file(20)}</div>
                <div style="flex:1;min-width:0;">
                  <h3 style="font-size:18px;margin-bottom:4px;">${M.escapeHtml(f.title)}</h3>
                  <div style="font-size:12.5px;color:var(--text-secondary);">
                    ${f.pages ? M.toAr(f.pages) + ' صفحة' : ''}${f.pages && f.sizeBytes ? ' · ' : ''}${f.sizeBytes ? M.formatBytes(f.sizeBytes) : ''}
                  </div>
                  ${f.notes ? `<p style="font-size:12.5px;color:var(--text-secondary);margin-top:6px;">${M.escapeHtml(f.notes)}</p>` : ''}
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:12px;border-top:1px solid var(--border-subtle);">
                <span class="badge">${M.escapeHtml(f.provider || 'تجميعات')}</span>
                ${f.sourceUrl && /^https:\/\//.test(f.sourceUrl)
                  ? `<a class="btn btn-sm btn-soft source-link" href="${M.escapeHtml(f.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;" title="${M.escapeHtml(f.sourceLabel || '')}">${ic.download(14)}<span>تحميل / فتح المصدر</span>${ic.ext(13)}</a>`
                  : `<span style="font-size:12px;color:var(--text-muted);">مصدر معتمد للبنك</span>`}
              </div>
            </article>`).join('')}
        </section>

        <h2 style="font-size:22px;margin-bottom:14px;">قنوات التلجرام الموثوقة</h2>
        <section class="grid-2 stagger-grid">
          ${appState.channels.map((c) => `
            <article class="card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
              <div style="display:flex;align-items:flex-start;gap:14px;flex:1;min-width:220px;">
                <div style="width:42px;height:42px;border-radius:8px;background:var(--bg-surface-subtle);border:1px solid var(--border-strong);color:var(--accent-primary);display:flex;align-items:center;justify-content:center;flex-shrink:0;">${ic.telegram(19)}</div>
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:2px;">
                    <h3 style="font-size:18px;">${M.escapeHtml(c.name)}</h3>
                    ${c.subscribers ? `<span class="badge" style="font-size:11px;">${M.escapeHtml(c.subscribers)}</span>` : ''}
                  </div>
                  <div style="font-size:12.5px;color:var(--accent-secondary);direction:ltr;text-align:right;font-family:'IBM Plex Sans',sans-serif;font-weight:600;margin-bottom:4px;">${M.escapeHtml(c.handle || '')}</div>
                  <p style="font-size:13px;color:var(--text-secondary);">${M.escapeHtml(c.content || '')}</p>
                </div>
              </div>
              <a class="btn btn-soft btn-sm" href="${M.escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
                ${ic.telegram(14)}<span>فتح القناة</span>${ic.ext(13)}
              </a>
            </article>`).join('')}
        </section>
      </main>`;
  }

  /* ===================== 08, 09, 10: NOTEBOOK ===================== */
  function renderNotebookHeader(activeTab) {
    const savedCount = Object.keys(STORE.state.saved).length;
    const mistakesCount = Object.keys(STORE.state.mistakes).length;
    const historyCount = STORE.state.history.length + Object.values(STORE.state.sessions).filter((s) => !s.isMistakeQuiz).length;

    return `
      <div class="page-header" style="margin-bottom:16px;">
        <div>
          <div class="page-kicker">دفتري الشخصي · محفوظ محلياً على جهازك</div>
          <h1 class="page-title">دفتري للمراجعة والأخطاء</h1>
        </div>
      </div>
      <div class="subtabs" role="tablist">
        <button type="button" class="subtab ${activeTab === 'saved' ? 'active' : ''}" data-nb-switch="saved">
          ${ic.bookmark(15)}<span>أسئلتي المحفوظة (${M.toAr(savedCount)})</span>
        </button>
        <button type="button" class="subtab ${activeTab === 'mistakes' ? 'active' : ''}" data-nb-switch="mistakes">
          ${ic.alertCircle(15)}<span>بنك أخطائي (${M.toAr(mistakesCount)})</span>
        </button>
        <button type="button" class="subtab ${activeTab === 'history' ? 'active' : ''}" data-nb-switch="history">
          ${ic.clock(15)}<span>سجل اختباراتي (${M.toAr(historyCount)})</span>
        </button>
      </div>`;
  }

  function renderNotebookSaved() {
    const allSaved = Object.values(STORE.state.saved).sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
    const folders = STORE.state.folders;
    const activeFolder = appState.savedFolder;
    const starFilter = appState.savedStarFilter;

    const filtered = allSaved.filter((item) => {
      if (activeFolder !== 'all' && item.folder !== activeFolder) return false;
      if (starFilter > 0 && item.stars !== starFilter) return false;
      return true;
    });

    return `
      <div class="notebook-split">
        <aside class="card" style="padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <h2 style="font-size:18px;">مجلداتي</h2>
            <button type="button" class="btn btn-sm" data-action="open-new-folder">${ic.plus(13)}<span>مجلد جديد</span></button>
          </div>
          <button type="button" class="folder-item ${activeFolder === 'all' ? 'active' : ''}" style="width:100%;" data-saved-folder="all">
            <span style="display:inline-flex;align-items:center;gap:8px;">${ic.folder(15)}<span>جميع المحفوظات</span></span>
            <span style="font-size:12px;">${M.toAr(allSaved.length)}</span>
          </button>
          ${folders.map((fname) => {
            const count = allSaved.filter((x) => x.folder === fname).length;
            return `
              <button type="button" class="folder-item ${activeFolder === fname ? 'active' : ''}" style="width:100%;" data-saved-folder="${M.escapeHtml(fname)}">
                <span style="display:inline-flex;align-items:center;gap:8px;">${ic.folder(15)}<span>${M.escapeHtml(fname)}</span></span>
                <span style="font-size:12px;">${M.toAr(count)}</span>
              </button>`;
          }).join('')}
        </aside>

        <section style="display:flex;flex-direction:column;gap:14px;">
          <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div>
              <h2 style="font-size:21px;">${activeFolder === 'all' ? 'جميع المحفوظات' : M.escapeHtml(activeFolder)} (${formatQuestionCount(filtered.length)})</h2>
              <div style="font-size:12.5px;color:var(--text-secondary);">رتّب أسئلتك المهمة بالنجوم والمجلدات، واكشف الإجابة الصحيحة مباشرة بدون شرح.</div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <div class="filter-pills">
                <button type="button" class="filter-pill ${starFilter === 0 ? 'active' : ''}" data-star-filter="0">الكل</button>
              <button type="button" class="filter-pill ${starFilter === 3 ? 'active' : ''}" data-star-filter="3">★★★</button>
              <button type="button" class="filter-pill ${starFilter === 2 ? 'active' : ''}" data-star-filter="2">★★</button>
                <button type="button" class="filter-pill ${starFilter === 1 ? 'active' : ''}" data-star-filter="1">★</button>
              </div>
              <button type="button" class="btn btn-primary" data-start-folder-quiz ${getFolderQuizItems().length === 0 ? 'data-empty="true" style="opacity:.6;"' : ''}>${ic.play(15)}<span>ابدأ اختبار المجلد</span></button>
            </div>
          </div>

          ${filtered.length ? filtered.map((item) => {
            const revealed = Boolean(appState.revealedSaved[item.id]);
            const correctOpt = item.question.options[item.question.correctIndex];
            return `
              <article class="card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="badge">الوحدة ${M.toAr(item.unitNumber)} · ${M.escapeHtml(item.unitTitle)}</span>
                    <span class="badge" style="background:var(--saved-bg);color:var(--saved-color);border-color:var(--saved-color);">${ic.folder(12)} ${M.escapeHtml(item.folder)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <div class="stars" aria-label="التقييم بالنجوم">
                      ${[1, 2, 3].map((s) => `
                        <button type="button" class="star-btn ${s <= item.stars ? 'filled' : ''}" data-set-star="${M.escapeHtml(item.id)}" data-star-val="${s}" aria-label="${s} نجوم">
                          ${s <= item.stars ? ic.starFilled(15) : ic.starOutline(15)}
                        </button>`).join('')}
                    </div>
                    <button type="button" class="btn btn-sm" data-unsave-q="${M.escapeHtml(item.id)}" title="إزالة من المحفوظات">${ic.trash(13)}</button>
                  </div>
                </div>

                <div style="font-size:15.5px;line-height:1.85;margin-bottom:14px;">${M.renderMathText(item.question.text)}</div>

                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--border-subtle);">
                  ${revealed
                    ? `<div style="padding:7px 12px;border-radius:6px;background:var(--state-correct-bg);border:1px solid var(--state-correct-border);color:var(--state-correct-text);font-size:13.5px;">
                        الإجابة الصحيحة: <strong>${CHOICE_LETTERS[item.question.correctIndex]}) ${M.renderMathText(correctOpt)}</strong>
                      </div>`
                    : `<span style="font-size:12.5px;color:var(--text-muted);">الإجابة مخفية للمراجعة الذاتية</span>`}
                  <div class="saved-card-actions">
                    <label class="move-folder" title="نقل إلى مجلد">
                      ${ic.folder(13)}<span class="move-folder-label">نقل إلى مجلد</span>
                      <select data-move-saved="${M.escapeHtml(item.id)}" aria-label="نقل إلى مجلد">
                        ${folders.map((f) => `<option value="${M.escapeHtml(f)}" ${f === item.folder ? 'selected' : ''}>${M.escapeHtml(f)}</option>`).join('')}
                      </select>
                    </label>
                  <button type="button" class="btn btn-sm ${revealed ? '' : 'btn-soft'}" data-toggle-reveal="${M.escapeHtml(item.id)}">
                    ${revealed ? ic.eyeOff(14) : ic.eye(14)}<span>${revealed ? 'إخفاء الإجابة' : 'إظهار الإجابة الصحيحة'}</span>
                  </button>
                  </div>
                </div>
              </article>`;
          }).join('') : `
            <div class="card empty-state">
              <div class="empty-state-icon">${ic.bookmark(22)}</div>
              <div style="font-weight:600;color:var(--text-primary);margin-bottom:4px;">لا توجد أسئلة محفوظة في هذا العرض</div>
              <div style="font-size:13px;">اضغط على زر «حفظ» أثناء حل أي اختبار لإضافة الأسئلة المهمة هنا مع المجلد والنجوم.</div>
            </div>`}
        </section>
      </div>`;
  }

  function renderNotebookMistakes() {
    const allMistakes = Object.values(STORE.state.mistakes).sort((a, b) => new Date(b.lastWrongAt) - new Date(a.lastWrongAt));
    const unitFilter = appState.mistakesUnitFilter;
    const unitsPresent = Array.from(new Set(allMistakes.map((m) => m.unitNumber))).sort((a, b) => a - b);
    const filtered = unitFilter === 'all'
      ? allMistakes
      : allMistakes.filter((m) => String(m.unitNumber) === String(unitFilter));

    return `
      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px;border-right:4px solid var(--state-wrong-text);">
        <div>
          <h2 style="font-size:21px;margin-bottom:4px;">بنك أخطائي (${formatQuestionCount(allMistakes.length)})</h2>
          <p style="font-size:13px;color:var(--text-secondary);">يُجمع هنا تلقائياً كل سؤال أخطأت فيه. عند إجابته بشكل صحيح داخل «اختبرني على أخطائي» يُزال تلقائياً من البنك.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" ${filtered.length === 0 ? 'disabled' : ''} data-start-mistake-quiz="${M.escapeHtml(unitFilter)}">
            ${ic.play(15)}<span>اختبرني على أخطائي (${M.toAr(filtered.length)})</span>
          </button>
          ${allMistakes.length ? `<button type="button" class="btn btn-sm" data-action="clear-mistakes">${ic.trash(13)}<span>مسح الكل</span></button>` : ''}
        </div>
      </div>

      ${unitsPresent.length > 1 ? `
        <div class="filter-pills" style="margin-bottom:16px;">
          <button type="button" class="filter-pill ${unitFilter === 'all' ? 'active' : ''}" data-mistakes-filter="all">جميع الوحدات (${M.toAr(allMistakes.length)})</button>
          ${unitsPresent.map((uNum) => {
            const meta = UNITS_META.find((m) => m.num === Number(uNum));
            const cnt = allMistakes.filter((x) => Number(x.unitNumber) === Number(uNum)).length;
            return `<button type="button" class="filter-pill ${String(unitFilter) === String(uNum) ? 'active' : ''}" data-mistakes-filter="${uNum}">الوحدة ${meta ? meta.numAr : M.toAr(uNum)} (${M.toAr(cnt)})</button>`;
          }).join('')}
        </div>` : ''}

      ${filtered.length ? `
        <section style="display:flex;flex-direction:column;gap:12px;">
          ${filtered.map((m) => {
            const isSaved = Boolean(STORE.state.saved[m.id]);
            return `
              <article class="card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="badge">الوحدة ${M.toAr(m.unitNumber)} · ${M.escapeHtml(m.unitTitle)}</span>
                    <span class="badge badge-wrong">أخطأت فيه ${M.toAr(m.wrongCount)} مرة</span>
                  </div>
                  <div style="display:flex;gap:8px;">
                    <button type="button" class="btn btn-sm" data-save-mistake="${M.escapeHtml(m.id)}">${isSaved ? ic.bookmarkFill(13) : ic.bookmark(13)}<span>${isSaved ? 'محفوظ' : 'حفظ'}</span></button>
                    <button type="button" class="btn btn-sm btn-soft" data-remove-mistake="${M.escapeHtml(m.id)}">${ic.check(13)}<span>تم الإتقان</span></button>
                  </div>
                </div>
                <div style="font-size:15.5px;line-height:1.85;margin-bottom:12px;">${M.renderMathText(m.question.text)}</div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:13.5px;">
                  ${m.wrongChoiceIndex !== undefined && m.question.options[m.wrongChoiceIndex] !== undefined ? `
                    <div style="padding:7px 12px;border-radius:6px;background:var(--state-wrong-bg);border:1px solid var(--state-wrong-border);color:var(--state-wrong-text);">
                      إجابتك السابقة: <strong>${CHOICE_LETTERS[m.wrongChoiceIndex]}) ${M.renderMathText(m.question.options[m.wrongChoiceIndex])}</strong>
                    </div>` : ''}
                  <div style="padding:7px 12px;border-radius:6px;background:var(--state-correct-bg);border:1px solid var(--state-correct-border);color:var(--state-correct-text);">
                    الإجابة الصحيحة: <strong>${CHOICE_LETTERS[m.question.correctIndex]}) ${M.renderMathText(m.question.options[m.question.correctIndex])}</strong>
                  </div>
                </div>
              </article>`;
          }).join('')}
        </section>` : `
        <div class="card empty-state">
          <div class="empty-state-icon">${ic.check(22)}</div>
          <div style="font-weight:600;color:var(--text-primary);margin-bottom:4px;">بنك الأخطاء نظيف تماماً!</div>
          <div style="font-size:13px;">أي سؤال تخطئ فيه أثناء الاختبارات سيظهر هنا تلقائياً لتتمكن من التدرب عليه.</div>
        </div>`}
    `;
  }

  function renderNotebookHistory() {
    const activeSessions = Object.values(STORE.state.sessions)
      .filter((s) => !s.isMistakeQuiz)
      .map((s) => {
        const ans = Object.keys(s.answers || {}).length;
        const pct = Math.round((ans / Math.max(1, s.total)) * 100);
        return {
          inProgress: true,
          testKey: s.testKey,
          unitNumber: s.unitNumber,
          title: s.testTitle,
          date: M.formatArabicDate(s.updatedAt),
          dur: M.formatDuration(s.elapsedSec),
          count: M.toAr(ans) + ' / ' + M.toAr(s.total),
          pct,
          status: 'قيد التقدم',
          cls: 'badge-warn',
          ringColor: 'var(--accent-secondary)',
          cat: 'inprogress',
        };
      });

    const completedRows = STORE.state.history.map((h) => {
      const needsRetry = h.pct < 65;
      return {
        inProgress: false,
        testKey: h.testKey,
        unitNumber: h.unitNumber,
        isMistakeQuiz: h.isMistakeQuiz,
        title: h.testTitle,
        date: M.formatArabicDate(h.completedAt),
        dur: M.formatDuration(h.elapsedSec),
        count: M.toAr(h.correct) + ' / ' + M.toAr(h.total),
        pct: h.pct,
        status: needsRetry ? 'بحاجة لإعادة' : 'مكتمل',
        cls: needsRetry ? 'badge-wrong' : 'badge-correct',
        ringColor: needsRetry ? 'var(--tick-wrong)' : 'var(--tick-correct)',
        cat: needsRetry ? 'retry' : 'done',
      };
    });

    const allRows = [...activeSessions, ...completedRows];
    const filter = appState.historyFilter;
    const filtered = allRows.filter((r) => filter === 'all' || r.cat === filter);
    const avgPct = STORE.state.history.length
      ? Math.round(STORE.state.history.reduce((s, h) => s + h.pct, 0) / STORE.state.history.length)
      : 0;

    return `
      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:16px;">
        <div class="filter-pills">
          <button type="button" class="filter-pill ${filter === 'all' ? 'active' : ''}" data-hist-filter="all">الكل (${M.toAr(allRows.length)})</button>
          <button type="button" class="filter-pill ${filter === 'done' ? 'active' : ''}" data-hist-filter="done">مكتمل (${M.toAr(completedRows.filter((r) => r.cat === 'done').length)})</button>
          <button type="button" class="filter-pill ${filter === 'inprogress' ? 'active' : ''}" data-hist-filter="inprogress">قيد التقدم (${M.toAr(activeSessions.length)})</button>
          <button type="button" class="filter-pill ${filter === 'retry' ? 'active' : ''}" data-hist-filter="retry">بحاجة لإعادة (${M.toAr(completedRows.filter((r) => r.cat === 'retry').length)})</button>
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div style="font-size:13px;color:var(--text-secondary);">المتوسط العام: <strong style="color:var(--text-primary);">${M.toAr(avgPct)}٪</strong></div>
          ${STORE.state.history.length ? `<button type="button" class="btn btn-sm" data-action="clear-history">${ic.trash(13)}<span>مسح السجل</span></button>` : ''}
        </div>
      </div>

      ${filtered.length ? `
        <section style="display:flex;flex-direction:column;gap:12px;">
          ${filtered.map((r) => `
            <article class="card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 20px;">
              <div style="display:flex;align-items:center;gap:16px;flex:1;min-width:240px;">
                ${scoreRingSvg(r.pct, 56, 4.5, r.ringColor, false)}
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                    <h3 style="font-size:18px;">${M.escapeHtml(r.title)}</h3>
                    <span class="badge ${r.cls}">${r.status}</span>
                  </div>
                  <div style="font-size:12.5px;color:var(--text-secondary);display:flex;gap:10px;flex-wrap:wrap;">
                    <span>${r.date}</span><span>·</span>
                    <span>المدة: ${r.dur}</span><span>·</span>
                    <span>النتيجة: <strong style="color:var(--text-primary);">${r.count}</strong></span>
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:8px;">
                ${r.inProgress
                  ? `<button type="button" class="btn btn-sm btn-primary" data-resume-test="${M.escapeHtml(r.testKey)}">${ic.play(13)}<span>متابعة</span></button>`
                  : (!r.isMistakeQuiz && !r.isPracticeQuiz ? `<button type="button" class="btn btn-sm btn-soft" data-open-start="${M.escapeHtml(r.testKey)}" data-unit-num="${r.unitNumber}">${ic.refresh(13)}<span>إعادة</span></button>` : '')}
              </div>
            </article>`).join('')}
        </section>` : `
        <div class="card empty-state">
          <div class="empty-state-icon">${ic.clock(22)}</div>
          <div style="font-weight:600;color:var(--text-primary);margin-bottom:4px;">لا توجد اختبارات في هذا السجل بعد</div>
          <div style="font-size:13px;">ستُحفظ نتائج كل اختبار تكمله تلقائياً هنا مع التاريخ والدرجة والزمن.</div>
        </div>`}
    `;
  }

  function renderNotebook() {
    const tab = appState.notebookTab;
    let body = '';
    if (tab === 'saved') body = renderNotebookSaved();
    else if (tab === 'mistakes') body = renderNotebookMistakes();
    else body = renderNotebookHistory();

    return `
      ${renderTopbar('notebook')}
      <main class="container animate-view">
        ${renderNotebookHeader(tab)}
        ${body}
      </main>`;
  }

  /* ===================== MODALS (03 Start, 05 Drawer, Save, New Folder, Finish) ===================== */
  function renderModals() {
    const m = appState.modal;
    if (!m) {
      modalRoot.innerHTML = '';
      return;
    }

    if (m.type === 'start') {
      const found = getTestByKey(m.testKey);
      if (!found) { modalRoot.innerHTML = ''; return; }
      const { unitData, test } = found;
      const existing = STORE.getSession(test.testKey);
      const answeredCount = existing ? Object.keys(existing.answers || {}).length : 0;
      const suggestedMins = Math.max(10, Math.round(test.questions.length * 1.2));
      const autoAdv = STORE.state.prefs.autoAdvance !== false;

      modalRoot.innerHTML = `
        <div class="overlay mobile-sheet-overlay" data-modal-backdrop>
          <div class="modal-card mobile-sheet" role="dialog" aria-modal="true" aria-label="بدء الاختبار">
            <div class="sheet-handle mobile-only"></div>
            <div class="modal-icon">${ic.play(22)}</div>
            <div style="font-size:12px;font-weight:600;color:var(--accent-secondary);margin-bottom:4px;">الوحدة ${unitData.meta.numAr} · ${M.escapeHtml(unitData.meta.title)}</div>
            <h2 style="font-size:24px;margin-bottom:8px;">${M.escapeHtml(test.title)}</h2>
            <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.65;">
              يبدأ المؤقت تلقائياً فور دخولك للاختبار، ويمكنك إيقافه مؤقتاً في أي لحظة. تُحفظ جميع إجاباتك وتحديداتك تلقائياً على جهازك.
            </p>

            <div class="modal-stats">
              <div class="modal-stat">
                <div style="font-size:12px;color:var(--text-secondary);margin-bottom:4px;">عدد الأسئلة</div>
                <div style="font-family:'Amiri',serif;font-size:26px;font-weight:700;">${formatQuestionCount(test.questions.length)}</div>
              </div>
              <div class="modal-stat">
                <div style="font-size:12px;color:var(--text-secondary);margin-bottom:4px;">المدة المقترحة</div>
                <div style="font-family:'Amiri',serif;font-size:26px;font-weight:700;">${M.toAr(suggestedMins)} دقيقة</div>
              </div>
            </div>

            <div class="switch-row">
              <div style="display:flex;align-items:center;gap:10px;">
                <div style="color:var(--accent-primary);">${ic.bolt(18)}</div>
                <div>
                  <div style="font-size:13.5px;font-weight:600;">إظهار الإجابة بعد الحل والانتقال الفوري</div>
                  <div style="font-size:12px;color:var(--text-secondary);">تظهر الإجابة الصحيحة مباشرة بدون شرح ثم ينتقل للسؤال التالي</div>
                </div>
              </div>
              <button type="button" class="pill-switch ${autoAdv ? 'on' : ''}" data-action="toggle-pref-auto" aria-label="تبديل الانتقال الفوري"></button>
            </div>

            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              ${answeredCount > 0 ? `
                <button type="button" class="btn btn-primary" style="flex:1;" data-start-go="${M.escapeHtml(test.testKey)}" data-resume="1">${ic.play(15)}<span>استكمال (${M.toAr(answeredCount)}/${M.toAr(test.questions.length)})</span></button>
                <button type="button" class="btn" data-start-go="${M.escapeHtml(test.testKey)}" data-resume="0">بدء من جديد</button>
              ` : `
                <button type="button" class="btn btn-primary" style="flex:1;" data-start-go="${M.escapeHtml(test.testKey)}" data-resume="0">${ic.play(15)}<span>ابدأ الاختبار</span></button>
              `}
              <button type="button" class="btn" style="min-width:90px;" data-close-modal>رجوع</button>
            </div>
          </div>
        </div>`;
      return;
    }

    if (m.type === 'drawer' && appState.quiz) {
      const q = appState.quiz;
      const total = q.questions.length;
      const ansCount = Object.keys(q.answers).length;
      const unansCount = total - ansCount;
      const flagCount = Object.keys(q.flags).filter((k) => q.flags[k]).length;
      const savedCount = q.questions.filter((it) => STORE.state.saved[it.id]).length;
      const df = appState.drawerFilter;

      modalRoot.innerHTML = `
        <div class="overlay mobile-sheet-overlay" style="z-index:60;" data-modal-backdrop>
          <div class="modal-card mobile-sheet drawer-card" role="dialog" aria-modal="true" aria-label="درج الأسئلة">
            <div class="sheet-handle mobile-only"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <h2 style="font-size:21px;">درج الأسئلة (١–${M.toAr(total)})</h2>
              <button type="button" class="btn btn-sm" data-close-modal>${ic.close(14)}<span>إغلاق</span></button>
            </div>

            <div class="filter-pills" style="margin-bottom:14px;">
              <button type="button" class="filter-pill ${df === 'all' ? 'active' : ''}" data-drawer-filter="all">الكل (${M.toAr(total)})</button>
              <button type="button" class="filter-pill ${df === 'answered' ? 'active' : ''}" data-drawer-filter="answered">مجاب (${M.toAr(ansCount)})</button>
              <button type="button" class="filter-pill ${df === 'unanswered' ? 'active' : ''}" data-drawer-filter="unanswered">غير مجاب (${M.toAr(unansCount)})</button>
              <button type="button" class="filter-pill ${df === 'flagged' ? 'active' : ''}" data-drawer-filter="flagged">محدد (${M.toAr(flagCount)})</button>
              <button type="button" class="filter-pill ${df === 'saved' ? 'active' : ''}" data-drawer-filter="saved">محفوظ (${M.toAr(savedCount)})</button>
            </div>

            <div class="drawer-grid">${buildQuestionTiles(q, df)}</div>

            <div class="nav-legend" style="margin-top:14px;">
              <span class="legend-item"><span class="legend-swatch" style="background:var(--nav-current-bg);border-color:var(--nav-current-bg);"></span>الحالي</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--nav-correct-bg);border-color:var(--nav-correct-border);"></span>مجاب صحيح</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--nav-wrong-bg);border-color:var(--nav-wrong-border);"></span>مجاب خطأ</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--flag-color);border-color:var(--flag-color);border-radius:50%;"></span>محدد</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--saved-color);border-color:var(--saved-color);"></span>محفوظ</span>
            </div>
            <div class="autosave-note" style="margin-top:12px;">${ic.check(14)}<span>تم حفظ جميع إجاباتك تلقائياً</span></div>
          </div>
        </div>`;
      return;
    }

    if (m.type === 'save') {
      const existing = STORE.state.saved[m.question.id];
      const chosenFolder = m.folder || (existing ? existing.folder : STORE.state.folders[0]);
      const chosenStars = m.stars || (existing ? existing.stars : 3);

      modalRoot.innerHTML = `
        <div class="overlay mobile-sheet-overlay" style="z-index:65;" data-modal-backdrop>
          <div class="modal-card mobile-sheet" style="max-width:440px;" role="dialog" aria-modal="true" aria-label="حفظ السؤال في دفتري">
            <div class="sheet-handle mobile-only"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <h2 style="font-size:20px;">حفظ السؤال في دفتري</h2>
              <button type="button" class="btn btn-sm" data-close-modal>${ic.close(14)}</button>
            </div>

            <div style="margin-bottom:14px;">
              <div style="font-size:12.5px;font-weight:600;color:var(--text-secondary);margin-bottom:8px;">اختر المجلد</div>
              <div class="filter-pills">
                ${STORE.state.folders.map((f) => `
                  <button type="button" class="filter-pill ${f === chosenFolder ? 'active' : ''}" data-pick-folder="${M.escapeHtml(f)}">${M.escapeHtml(f)}</button>`).join('')}
              </div>
            </div>

            <div style="margin-bottom:18px;">
              <div style="font-size:12.5px;font-weight:600;color:var(--text-secondary);margin-bottom:8px;">مستوى الأهمية (١–٣ نجوم)</div>
              <div class="stars" style="gap:6px;">
                ${[1, 2, 3].map((s) => `
                  <button type="button" class="star-btn ${s <= chosenStars ? 'filled' : ''}" data-pick-stars="${s}" style="padding:4px;">
                    ${s <= chosenStars ? ic.starFilled(22) : ic.starOutline(22)}
                  </button>`).join('')}
              </div>
            </div>

            <div style="display:flex;gap:10px;">
              <button type="button" class="btn btn-primary" style="flex:1;" data-confirm-save>${ic.bookmarkFill(14)}<span>حفظ السؤال</span></button>
              ${existing ? `<button type="button" class="btn btn-danger" data-confirm-unsave>إزالة</button>` : ''}
            </div>
          </div>
        </div>`;
      return;
    }

    if (m.type === 'newFolder') {
      modalRoot.innerHTML = `
        <div class="overlay mobile-sheet-overlay" style="z-index:65;" data-modal-backdrop>
          <div class="modal-card mobile-sheet" style="max-width:400px;" role="dialog" aria-modal="true" aria-label="إنشاء مجلد جديد">
            <div class="sheet-handle mobile-only"></div>
            <h2 style="font-size:20px;margin-bottom:12px;">إنشاء مجلد مراجعة جديد</h2>
            <input type="text" class="text-input" id="new-folder-input" placeholder="مثال: أسئلة القيمة المطلقة" style="margin-bottom:16px;" />
            <div style="display:flex;gap:10px;">
              <button type="button" class="btn btn-primary" style="flex:1;" data-confirm-new-folder>إنشاء</button>
              <button type="button" class="btn" data-close-modal>إلغاء</button>
            </div>
          </div>
        </div>`;
      setTimeout(() => {
        const inp = document.getElementById('new-folder-input');
        if (inp) inp.focus();
      }, 30);
      return;
    }

    if (m.type === 'confirmFinish' && appState.quiz) {
      const q = appState.quiz;
      const ansCount = Object.keys(q.answers).length;
      const rem = q.questions.length - ansCount;
      modalRoot.innerHTML = `
        <div class="overlay mobile-sheet-overlay" style="z-index:65;" data-modal-backdrop>
          <div class="modal-card mobile-sheet" style="max-width:420px;" role="dialog" aria-modal="true" aria-label="تأكيد إنهاء الاختبار">
            <div class="sheet-handle mobile-only"></div>
            <h2 style="font-size:22px;margin-bottom:8px;">إنهاء الاختبار وعرض النتيجة؟</h2>
            <p style="font-size:13.5px;color:var(--text-secondary);margin-bottom:18px;">
              ${rem > 0
                ? 'تبقى لديك ' + formatQuestionCount(rem) + ' لم تُجب عنه بعد. يمكنك الإنهاء الآن أو العودة لإكمالها.'
                : 'أجبت عن جميع الأسئلة! اضغط إنهاء لحساب درجتك وحفظها في سجلك.'}
            </p>
            <div style="display:flex;gap:10px;">
              <button type="button" class="btn btn-primary" style="flex:1;" data-confirm-finish>إنهاء وعرض النتيجة</button>
              <button type="button" class="btn" data-close-modal>متابعة الحل</button>
            </div>
          </div>
        </div>`;
      return;
    }
  }

  /* ===================== Main Render ===================== */
  function render() {
    let html = '';
    if (appState.view === 'home') html = renderHome();
    else if (appState.view === 'units') html = renderUnits();
    else if (appState.view === 'quiz') html = renderQuiz();
    else if (appState.view === 'results') html = renderResults();
    else if (appState.view === 'resources') html = renderResources();
    else if (appState.view === 'notebook') html = renderNotebook();

    appRoot.innerHTML = html;
    renderModals();
  }

  /* ===================== Global Event Delegation ===================== */
  document.addEventListener('click', (e) => {
    const target = e.target;

    // Close modal on backdrop click
    if (target.hasAttribute && target.hasAttribute('data-modal-backdrop')) {
      appState.modal = null;
      renderModals();
      return;
    }

    const btn = target.closest('[data-nav],[data-action],[data-units-filter],[data-open-start],[data-resume-test],[data-reset-unit],[data-choice],[data-quiz-action],[data-jump-q],[data-close-modal],[data-start-go],[data-drawer-filter],[data-res-filter],[data-nb-switch],[data-saved-folder],[data-star-filter],[data-set-star],[data-unsave-q],[data-toggle-reveal],[data-start-mistake-quiz],[data-start-folder-quiz],[data-mistakes-filter],[data-save-mistake],[data-remove-mistake],[data-hist-filter],[data-pick-folder],[data-pick-stars],[data-confirm-save],[data-confirm-unsave],[data-confirm-new-folder],[data-confirm-finish]');
    if (!btn) return;

    // Theme toggle
    if (btn.getAttribute('data-action') === 'toggle-theme') {
      const next = STORE.getTheme() === 'light' ? 'dark' : 'light';
      STORE.setTheme(next);
      scratchpad.onThemeChange();
      render();
      return;
    }

    // Navigation
    if (btn.hasAttribute('data-nav')) {
      const dest = btn.getAttribute('data-nav');
      const nbTab = btn.getAttribute('data-nb-tab');
      if (appState.view === 'quiz') {
        persistActiveQuiz();
        stopTimer();
        scratchpad.close();
      }
      if (nbTab) appState.notebookTab = nbTab;
      appState.view = dest;
      appState.modal = null;
      window.scrollTo({ top: 0, behavior: 'instant' });
      render();
      pushRoute();
      return;
    }

    // Units filter
    if (btn.hasAttribute('data-units-filter')) {
      appState.unitsFilter = btn.getAttribute('data-units-filter');
      render();
      return;
    }

    // Open start modal
    if (btn.hasAttribute('data-open-start')) {
      appState.modal = {
        type: 'start',
        testKey: btn.getAttribute('data-open-start'),
        unitNum: Number(btn.getAttribute('data-unit-num')),
      };
      renderModals();
      return;
    }

    // Resume directly
    if (btn.hasAttribute('data-resume-test')) {
      startQuizFromTest(btn.getAttribute('data-resume-test'), true);
      return;
    }

    // Start modal confirm
    if (btn.hasAttribute('data-start-go')) {
      const key = btn.getAttribute('data-start-go');
      const resume = btn.getAttribute('data-resume') === '1';
      startQuizFromTest(key, resume);
      return;
    }

    // Toggle auto-advance pref in modal
    if (btn.getAttribute('data-action') === 'toggle-pref-auto') {
      const cur = STORE.state.prefs.autoAdvance !== false;
      STORE.setPref('autoAdvance', !cur);
      renderModals();
      return;
    }

    // Reset unit
    if (btn.hasAttribute('data-reset-unit')) {
      const uNum = Number(btn.getAttribute('data-reset-unit'));
      STORE.resetUnitProgress(uNum);
      showToast('تم إعادة تعيين تقدم الوحدة');
      render();
      return;
    }

    // Choice click
    if (btn.hasAttribute('data-choice')) {
      handleAnswerChoice(Number(btn.getAttribute('data-choice')));
      return;
    }

    // Quiz actions
    if (btn.hasAttribute('data-quiz-action') && appState.quiz) {
      const act = btn.getAttribute('data-quiz-action');
      const q = appState.quiz;
      if (act === 'back') {
        if (history.state && history.state.tmRoute && history.length > 1) {
          history.back();
        } else {
          persistActiveQuiz();
          stopTimer();
          scratchpad.close();
          appState.view = 'units';
          render();
          replaceRoute();
        }
      } else if (act === 'pause') {
        q.isPaused = !q.isPaused;
        persistActiveQuiz();
        render();
      } else if (act === 'toggle-auto') {
        q.autoAdvance = !q.autoAdvance;
        STORE.setPref('autoAdvance', q.autoAdvance);
        persistActiveQuiz();
        render();
      } else if (act === 'prev' && q.currentIndex > 0) {
        q.currentIndex--;
        q.eliminateMode = false;
        persistActiveQuiz();
        render();
      } else if (act === 'next' && q.currentIndex < q.questions.length - 1) {
        q.currentIndex++;
        q.eliminateMode = false;
        persistActiveQuiz();
        render();
      } else if (act === 'flag') {
        q.flags[q.currentIndex] = !q.flags[q.currentIndex];
        persistActiveQuiz();
        render();
      } else if (act === 'eliminate') {
        q.eliminateMode = !q.eliminateMode;
        render();
      } else if (act === 'save') {
        const item = q.questions[q.currentIndex];
        appState.modal = {
          type: 'save',
          question: item,
          unitNumber: item._mistakeUnitNumber ?? q.unitNumber,
          unitTitle: item._mistakeUnitTitle ?? q.unitTitle,
        };
        renderModals();
      } else if (act === 'scratchpad') {
        scratchpad.toggle();
      } else if (act === 'drawer') {
        appState.drawerFilter = 'all';
        appState.modal = { type: 'drawer' };
        renderModals();
      } else if (act === 'finish') {
        appState.modal = { type: 'confirmFinish' };
        renderModals();
      }
      return;
    }

    // Jump to question from sidebar or drawer
    if (btn.hasAttribute('data-jump-q') && appState.quiz) {
      appState.quiz.currentIndex = Number(btn.getAttribute('data-jump-q'));
      appState.quiz.eliminateMode = false;
      appState.modal = null;
      persistActiveQuiz();
      render();
      return;
    }

    // Drawer filter
    if (btn.hasAttribute('data-drawer-filter')) {
      appState.drawerFilter = btn.getAttribute('data-drawer-filter');
      renderModals();
      return;
    }

    // Close modal
    if (btn.hasAttribute('data-close-modal')) {
      appState.modal = null;
      renderModals();
      return;
    }

    // Confirm finish quiz
    if (btn.hasAttribute('data-confirm-finish')) {
      finishQuiz();
      return;
    }

    // Save modal interactions
    if (btn.hasAttribute('data-pick-folder') && appState.modal && appState.modal.type === 'save') {
      appState.modal.folder = btn.getAttribute('data-pick-folder');
      renderModals();
      return;
    }
    if (btn.hasAttribute('data-pick-stars') && appState.modal && appState.modal.type === 'save') {
      appState.modal.stars = Number(btn.getAttribute('data-pick-stars'));
      renderModals();
      return;
    }
    if (btn.hasAttribute('data-confirm-save') && appState.modal && appState.modal.type === 'save') {
      const m = appState.modal;
      const existing = STORE.state.saved[m.question.id];
      const folder = m.folder || (existing ? existing.folder : STORE.state.folders[0]);
      const stars = m.stars || (existing ? existing.stars : 3);
      STORE.saveQuestion(m.question, m.unitNumber, m.unitTitle, folder, stars);
      appState.modal = null;
      showToast('تم حفظ السؤال في مجلد «' + folder + '»');
      render();
      return;
    }
    if (btn.hasAttribute('data-confirm-unsave') && appState.modal && appState.modal.type === 'save') {
      STORE.unsaveQuestion(appState.modal.question.id);
      appState.modal = null;
      showToast('تمت إزالة السؤال من المحفوظات');
      render();
      return;
    }

    // Resources filter
    if (btn.hasAttribute('data-res-filter')) {
      appState.resourcesFilter = btn.getAttribute('data-res-filter');
      render();
      return;
    }

    // Notebook tab switch
    if (btn.hasAttribute('data-nb-switch')) {
      appState.notebookTab = btn.getAttribute('data-nb-switch');
      render();
      pushRoute();
      return;
    }

    // Saved folder & stars
    if (btn.hasAttribute('data-saved-folder')) {
      appState.savedFolder = btn.getAttribute('data-saved-folder');
      render();
      return;
    }
    if (btn.hasAttribute('data-star-filter')) {
      appState.savedStarFilter = Number(btn.getAttribute('data-star-filter'));
      render();
      return;
    }
    if (btn.hasAttribute('data-set-star')) {
      const qid = btn.getAttribute('data-set-star');
      const val = Number(btn.getAttribute('data-star-val'));
      STORE.updateSavedQuestion(qid, { stars: val });
      render();
      return;
    }
    if (btn.hasAttribute('data-unsave-q')) {
      STORE.unsaveQuestion(btn.getAttribute('data-unsave-q'));
      showToast('تمت إزالة السؤال من المحفوظات');
      render();
      return;
    }
    if (btn.hasAttribute('data-toggle-reveal')) {
      const qid = btn.getAttribute('data-toggle-reveal');
      appState.revealedSaved[qid] = !appState.revealedSaved[qid];
      render();
      return;
    }

    // New folder
    if (btn.getAttribute('data-action') === 'open-new-folder') {
      appState.modal = { type: 'newFolder' };
      renderModals();
      return;
    }
    if (btn.hasAttribute('data-confirm-new-folder')) {
      const inp = document.getElementById('new-folder-input');
      if (inp && inp.value.trim()) {
        STORE.addFolder(inp.value.trim());
        appState.savedFolder = inp.value.trim();
        appState.modal = null;
        showToast('تم إنشاء المجلد بنجاح');
        render();
      }
      return;
    }

    // Mistakes actions
    if (btn.hasAttribute('data-start-folder-quiz')) {
      startFolderQuiz();
      return;
    }
    if (btn.hasAttribute('data-start-mistake-quiz')) {
      startMistakeQuiz(btn.getAttribute('data-start-mistake-quiz'));
      return;
    }
    if (btn.hasAttribute('data-mistakes-filter')) {
      appState.mistakesUnitFilter = btn.getAttribute('data-mistakes-filter');
      render();
      return;
    }
    if (btn.hasAttribute('data-save-mistake')) {
      const qid = btn.getAttribute('data-save-mistake');
      const item = STORE.state.mistakes[qid];
      if (item) {
        appState.modal = {
          type: 'save',
          question: item.question,
          unitNumber: item.unitNumber,
          unitTitle: item.unitTitle,
        };
        renderModals();
      }
      return;
    }
    if (btn.hasAttribute('data-remove-mistake')) {
      STORE.removeMistake(btn.getAttribute('data-remove-mistake'));
      showToast('تمت إزالة السؤال من بنك الأخطاء');
      render();
      return;
    }
    if (btn.getAttribute('data-action') === 'clear-mistakes') {
      STORE.clearAllMistakes();
      showToast('تم مسح بنك الأخطاء');
      render();
      return;
    }

    // History filter & clear
    if (btn.hasAttribute('data-hist-filter')) {
      appState.historyFilter = btn.getAttribute('data-hist-filter');
      render();
      return;
    }
    if (btn.getAttribute('data-action') === 'clear-history') {
      STORE.clearHistory();
      showToast('تم مسح سجل الاختبارات');
      render();
      return;
    }
  });

  // Keyboard shortcuts (Escape closes modal/scratchpad, arrows navigate quiz)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (appState.modal) {
        appState.modal = null;
        renderModals();
      } else if (scratchpad.isOpen) {
        scratchpad.close();
      }
      return;
    }
    if (e.key === 'Enter' && appState.modal && appState.modal.type === 'newFolder') {
      const btn = document.querySelector('[data-confirm-new-folder]');
      if (btn) btn.click();
    }
  });

document.addEventListener('change', (e) => {
  const sel = e.target && e.target.closest ? e.target.closest('select[data-move-saved]') : null;
  if (!sel) return;
  const qid = sel.getAttribute('data-move-saved');
  const folder = sel.value;
  if (!STORE.state.saved[qid] || !folder) return;
  STORE.updateSavedQuestion(qid, { folder });
  showToast('تم نقل السؤال إلى مجلد «' + folder + '»');
  render();
});


  /* ===================== Hash Router (browser Back/Forward) ===================== */
  const RESULT_KEY = 'tahsili_math_last_result';
  let applyingRoute = false;

  function currentRoute() {
    if (appState.view === 'notebook') return '#/notebook/' + (appState.notebookTab || 'saved');
    if (appState.view === 'quiz' && appState.quiz) {
      const q = appState.quiz;
      if (q.isMistakeQuiz) return '#/quiz/mistakes';
      if (q.isPracticeQuiz) return '#/quiz/saved';
      return '#/quiz/' + encodeURIComponent(q.testKey);
    }
    if (appState.view === 'results') return '#/result';
    return '#/' + appState.view;
  }

  function hashUrl(route) {
    return location.pathname + location.search + route;
  }

  function pushRoute() {
    if (applyingRoute) return;
    const route = currentRoute();
    try {
      if (location.hash !== route) history.pushState({ tmRoute: route }, '', hashUrl(route));
      else history.replaceState({ tmRoute: route }, '', hashUrl(route));
    } catch (_) {}
  }

  function replaceRoute() {
    const route = currentRoute();
    try { history.replaceState({ tmRoute: route }, '', hashUrl(route)); } catch (_) {}
  }

  function saveLastResult() {
    try { if (appState.lastResult) sessionStorage.setItem(RESULT_KEY, JSON.stringify(appState.lastResult)); } catch (_) {}
  }
  function loadLastResult() {
    try { return JSON.parse(sessionStorage.getItem(RESULT_KEY) || 'null'); } catch (_) { return null; }
  }

  function leaveQuizCleanup() {
    if (appState.quiz) persistActiveQuiz();
    stopTimer();
    scratchpad.close();
    appState.modal = null;
  }

  function restoreUnitQuiz(testKey) {
    const found = getTestByKey(testKey);
    if (!found) return false;
    const { unitData, test } = found;
    const s = STORE.getSession(testKey);
    if (!s) return false;
    appState.quiz = {
      testKey: test.testKey,
      unitNumber: unitData.meta.num,
      unitTitle: unitData.meta.title,
      testTitle: test.title,
      questions: test.questions,
      currentIndex: Math.min(s.currentIndex || 0, test.questions.length - 1),
      answers: s.answers ? { ...s.answers } : {},
      flags: s.flags ? { ...s.flags } : {},
      eliminated: s.eliminated ? JSON.parse(JSON.stringify(s.eliminated)) : {},
      elapsedSec: s.elapsedSec || 0,
      autoAdvance: STORE.state.prefs.autoAdvance !== false,
      isPaused: false,
      eliminateMode: false,
      isMistakeQuiz: false,
    };
    return true;
  }

  function applyRoute(rawHash) {
    const hash = rawHash || '';
    const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (_) { return p; } });
    const head = parts[0] || 'home';
    applyingRoute = true;
    try {
      appState.modal = null;
      if (head === 'quiz') {
        const sub = parts[1] || '';
        let ok = false;
        if (sub === 'mistakes' || sub === 'saved') {
          const kind = sub;
          if (appState.quiz && ((kind === 'mistakes' && appState.quiz.isMistakeQuiz) || (kind === 'saved' && appState.quiz.isPracticeQuiz))) ok = true;
          else {
            const pq = loadPracticeQuiz(kind);
            if (pq) { appState.quiz = { ...pq, isPaused: false, eliminateMode: false }; ok = true; }
          }
        } else if (sub) {
          if (appState.quiz && appState.quiz.testKey === sub && !appState.quiz.isMistakeQuiz && !appState.quiz.isPracticeQuiz) ok = true;
          else ok = restoreUnitQuiz(sub);
        }
        if (ok) {
          if (appState.view === 'quiz') stopTimer();
          appState.view = 'quiz';
          scratchpad.close();
          startTimer();
        } else {
          leaveQuizCleanup();
          appState.quiz = null;
          appState.view = 'units';
          replaceRoute();
        }
      } else {
        if (appState.view === 'quiz') leaveQuizCleanup();
        else { scratchpad.close(); }
        if (head === 'notebook') {
          const tab = parts[1];
          appState.notebookTab = ['saved', 'mistakes', 'history'].includes(tab) ? tab : 'saved';
          appState.view = 'notebook';
        } else if (head === 'result') {
          if (!appState.lastResult) appState.lastResult = loadLastResult();
          appState.view = appState.lastResult ? 'results' : 'units';
          if (appState.view !== 'results') replaceRoute();
        } else if (['home', 'units', 'resources'].includes(head)) {
          appState.view = head;
        } else {
          appState.view = 'home';
          replaceRoute();
        }
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      render();
      if (appState.view === 'results') triggerScoreRingAnimations();
    } finally {
      applyingRoute = false;
    }
  }

  window.addEventListener('popstate', () => {
    applyRoute(location.hash);
  });

  // Boot
  render();
  loadAllData().then(() => {
    if (location.hash && location.hash !== '#' && location.hash !== '#/') applyRoute(location.hash);
    replaceRoute();
  });
})();
