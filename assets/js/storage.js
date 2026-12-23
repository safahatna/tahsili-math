(function () {
  const KEYS = {
    THEME: 'tahsili_math_theme',
    STATE: 'tahsili_math_state_v1',
  };

  const DEFAULT_FOLDERS = [
    'المراجعة السريعة',
    'تحليل الدوال',
    'المتطابقات والقطوع',
    'النهايات والاشتقاق',
  ];

  function createEmptyState() {
    return {
      sessions: {},      // testKey -> { testKey, unitNumber, unitTitle, testTitle, currentIndex, answers:{}, flags:{}, eliminated:{}, elapsedSec, autoAdvance, total, isMistakeQuiz, updatedAt }
      saved: {},         // questionId -> { id, question, unitNumber, unitTitle, folder, stars, savedAt }
      folders: [...DEFAULT_FOLDERS],
      mistakes: {},      // questionId -> { id, question, unitNumber, unitTitle, wrongChoiceIndex, wrongCount, lastWrongAt }
      history: [],       // [{ id, testKey, unitNumber, unitTitle, testTitle, correct, wrong, unanswered, total, pct, elapsedSec, completedAt, isMistakeQuiz }]
      prefs: {
        autoAdvance: true,
      },
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(KEYS.STATE);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      return {
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        saved: parsed.saved && typeof parsed.saved === 'object' ? parsed.saved : {},
        folders: Array.isArray(parsed.folders) && parsed.folders.length ? parsed.folders : [...DEFAULT_FOLDERS],
        mistakes: parsed.mistakes && typeof parsed.mistakes === 'object' ? parsed.mistakes : {},
        history: Array.isArray(parsed.history) ? parsed.history : [],
        prefs: parsed.prefs && typeof parsed.prefs === 'object' ? parsed.prefs : { autoAdvance: true },
      };
    } catch (_) {
      return createEmptyState();
    }
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(KEYS.STATE, JSON.stringify(state));
    } catch (_) {}
  }

  function getTheme() {
    try {
      const t = localStorage.getItem(KEYS.THEME);
      if (t === 'dark' || t === 'light') return t;
    } catch (_) {}
    return document.documentElement.getAttribute('data-theme') || 'light';
  }

  function setTheme(theme) {
    const valid = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', valid);
    try {
      localStorage.setItem(KEYS.THEME, valid);
    } catch (_) {}
    return valid;
  }

  function getSession(testKey) {
    return state.sessions[testKey] || null;
  }

  function upsertSession(session) {
    state.sessions[session.testKey] = { ...session, updatedAt: new Date().toISOString() };
    saveState();
  }

  function deleteSession(testKey) {
    delete state.sessions[testKey];
    saveState();
  }

  function resetUnitProgress(unitNumber) {
    const prefix = 'unit-' + unitNumber + '::';
    Object.keys(state.sessions).forEach((k) => {
      if (k.startsWith(prefix)) delete state.sessions[k];
    });
    state.history = state.history.filter((h) => Number(h.unitNumber) !== Number(unitNumber));
    saveState();
  }

  function getLatestActiveSession() {
    const list = Object.values(state.sessions).filter((s) => s && !s.isMistakeQuiz && s.total > 0);
    if (!list.length) return null;
    list.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    return list[0];
  }

  function addHistoryEntry(entry) {
    state.history.unshift({
      id: 'h_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      ...entry,
      completedAt: new Date().toISOString(),
    });
    if (state.history.length > 100) state.history = state.history.slice(0, 100);
    saveState();
    return state.history[0];
  }

  function clearHistory() {
    state.history = [];
    saveState();
  }

  function saveQuestion(question, unitNumber, unitTitle, folder, stars) {
    const targetFolder = folder || state.folders[0] || 'المراجعة السريعة';
    if (!state.folders.includes(targetFolder)) {
      state.folders.push(targetFolder);
    }
    state.saved[question.id] = {
      id: question.id,
      question,
      unitNumber,
      unitTitle,
      folder: targetFolder,
      stars: Math.min(3, Math.max(1, Number(stars) || 3)),
      savedAt: new Date().toISOString(),
    };
    saveState();
  }

  function unsaveQuestion(questionId) {
    delete state.saved[questionId];
    saveState();
  }

  function updateSavedQuestion(questionId, patch) {
    if (!state.saved[questionId]) return;
    state.saved[questionId] = { ...state.saved[questionId], ...patch };
    saveState();
  }

  function addFolder(name) {
    const clean = String(name || '').trim();
    if (!clean) return false;
    if (!state.folders.includes(clean)) {
      state.folders.push(clean);
      saveState();
      return true;
    }
    return false;
  }

  function recordMistake(question, unitNumber, unitTitle, wrongChoiceIndex) {
    const prev = state.mistakes[question.id];
    state.mistakes[question.id] = {
      id: question.id,
      question,
      unitNumber,
      unitTitle,
      wrongChoiceIndex,
      wrongCount: (prev ? prev.wrongCount : 0) + 1,
      lastWrongAt: new Date().toISOString(),
    };
    saveState();
  }

  function removeMistake(questionId) {
    if (state.mistakes[questionId]) {
      delete state.mistakes[questionId];
      saveState();
    }
  }

  function clearAllMistakes() {
    state.mistakes = {};
    saveState();
  }

  function setPref(key, val) {
    state.prefs[key] = val;
    saveState();
  }

  window.STORE = {
    get state() { return state; },
    getTheme,
    setTheme,
    getSession,
    upsertSession,
    deleteSession,
    resetUnitProgress,
    getLatestActiveSession,
    addHistoryEntry,
    clearHistory,
    saveQuestion,
    unsaveQuestion,
    updateSavedQuestion,
    addFolder,
    recordMistake,
    removeMistake,
    clearAllMistakes,
    setPref,
  };
})();
