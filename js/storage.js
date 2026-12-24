// ============================================================
// STORAGE — localStorage helpers for game persistence
// ============================================================
const Storage = (() => {
  const KEYS = {
    BEST: 'quiz_best_score',
    MUTED: 'quiz_muted',
    THEME: 'quiz_theme',
    HISTORY: 'quiz_history',
    ACHIEVEMENTS: 'quiz_achievements',
    DAILY: 'quiz_daily_last',
    DAILY_SCORE: 'quiz_daily_score',
    DAILY_STREAK: 'quiz_daily_streak',
    DAILY_PROGRESS: 'quiz_daily_progress',
    CATS_PLAYED: 'quiz_cats_played',
    BEST_MODES: 'quiz_best_modes',
    RECENT: 'quiz_recent_questions',
    VOLUME: 'quiz_volume',
    MOTION: 'quiz_reduced_motion',
    KEYBINDS: 'quiz_keybinds'
  };

  const get = (key, fallback = null) => {
    try {
      const v = localStorage.getItem(key);
      if (v === null) return fallback;
      try { return JSON.parse(v); } catch { return v; }
    } catch { return fallback; }
  };

  // A damaged or foreign value must read as "nothing saved": handing a caller
  // an object where it expects a list used to throw inside endGame and leave
  // the player on a finished round with no results screen.
  const getList = (key) => {
    const v = get(key, []);
    return Array.isArray(v) ? v : [];
  };
  const getMap = (key) => {
    const v = get(key, null);
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  };

  const set = (key, value) => {
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      return true;
    } catch { return false; }
  };

  const remove = (key) => {
    try { localStorage.removeItem(key); return true; } catch { return false; }
  };

  // ---- High-score boards ----
  // One board per mode+difficulty (see boardKey in utils.js). BEST_MODES holds
  // them all; KEYS.BEST is the pre-boards global record, kept read-only so an
  // existing player's number is never silently erased.
  const getBoards = () => getMap(KEYS.BEST_MODES);
  const getBoardBest = (key) => getBoards()[key] || 0;
  const setBoardBest = (key, score) => {
    const all = getBoards();
    if (score > (all[key] || 0)) { all[key] = score; set(KEYS.BEST_MODES, all); return true; }
    return false;
  };

  const getLegacyBest = () => parseInt(get(KEYS.BEST, '0')) || 0;
  // Headline figure for the start screen: the best across every board, plus
  // the legacy record so upgrading players keep their number.
  const getBest = () => {
    const boards = getBoards();
    return Object.values(boards).reduce((m, v) => Math.max(m, Number(v) || 0), getLegacyBest());
  };

  // Mute
  const isMuted = () => get(KEYS.MUTED, false) === true || get(KEYS.MUTED) === 'true';
  const setMuted = (val) => set(KEYS.MUTED, val);

  // Theme
  const getTheme = () => get(KEYS.THEME, 'night') || 'night';
  const setTheme = (theme) => set(KEYS.THEME, theme);

  // History (last 10 games)
  const getHistory = () => getList(KEYS.HISTORY);
  const addHistory = (entry) => {
    const history = getHistory();
    history.unshift({ ...entry, date: new Date().toISOString() });
    set(KEYS.HISTORY, history.slice(0, 10));
  };

  // Recently played question ids — keeps consecutive rounds from repeating
  const getRecent = () => getList(KEYS.RECENT);
  const pushRecent = (ids, cap = 120) => {
    if (!ids || !ids.length) return;
    set(KEYS.RECENT, ids.concat(getRecent()).slice(0, cap));
  };

  // Achievements
  const getAchievements = () => getList(KEYS.ACHIEVEMENTS);
  const unlockAchievement = (id) => {
    const list = getAchievements();
    if (!list.includes(id)) { list.push(id); set(KEYS.ACHIEVEMENTS, list); return true; }
    return false;
  };

  // Daily challenge (streak math lives in utils.js so it can be unit tested)
  const getDailyKey = () => dailyKeyFor(new Date());
  const isDailyDone = () => get(KEYS.DAILY) === getDailyKey();
  // `key` is the day the round was *started*: a round that runs past midnight
  // still belongs to the day whose questions it asked.
  const setDailyDone = (score, key = getDailyKey()) => {
    const streak = nextDailyStreak(get(KEYS.DAILY), get(KEYS.DAILY_STREAK, 0) || 0, key);
    set(KEYS.DAILY, key);
    remove(KEYS.DAILY_PROGRESS);
    set(KEYS.DAILY_SCORE, score);
    set(KEYS.DAILY_STREAK, streak);
    return streak;
  };
  // Reflect a broken streak (a gap of more than one day) when reading it back.
  const getDailyStreak = () =>
    displayedDailyStreak(get(KEYS.DAILY), get(KEYS.DAILY_STREAK, 0) || 0, getDailyKey());
  // An unfinished scored attempt. Only today's is ever returned, so leaving
  // the daily challenge resumes it instead of handing out a fresh try.
  const getDailyProgress = () => {
    const p = getMap(KEYS.DAILY_PROGRESS);
    return p.key === getDailyKey() ? p : null;
  };
  const setDailyProgress = (p) => set(KEYS.DAILY_PROGRESS, p);
  const getDailyScore = () => get(KEYS.DAILY_SCORE, 0) || 0;

  // ---- Accessibility / audio settings ----
  const getVolume = () => {
    const v = parseInt(get(KEYS.VOLUME, '70'));
    return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 70;
  };
  const setVolume = (v) => set(KEYS.VOLUME, String(Math.min(100, Math.max(0, v | 0))));

  const isReducedMotion = () => get(KEYS.MOTION, false) === true || get(KEYS.MOTION) === 'true';
  const setReducedMotion = (v) => set(KEYS.MOTION, !!v);

  const getKeybinds = () => getMap(KEYS.KEYBINDS);
  const setKeybinds = (map) => set(KEYS.KEYBINDS, map || {});

  // Categories played (for the category-explorer achievement)
  const getPlayedCategories = () => getList(KEYS.CATS_PLAYED);
  const addPlayedCategory = (cat) => {
    const list = getPlayedCategories();
    if (!list.includes(cat)) { list.push(cat); set(KEYS.CATS_PLAYED, list); }
    return list;
  };

  // Reset all
  const resetAll = () => {
    Object.values(KEYS).forEach(k => remove(k));
  };

  return {
    KEYS, get, set, remove,
    getBest,
    isMuted, setMuted,
    getTheme, setTheme,
    getHistory, addHistory,
    getRecent, pushRecent,
    getAchievements, unlockAchievement,
    isDailyDone, setDailyDone, getDailyStreak, getDailyScore, getDailyKey,
    getDailyProgress, setDailyProgress,
    getBoardBest, setBoardBest,
    getVolume, setVolume,
    isReducedMotion, setReducedMotion,
    getKeybinds, setKeybinds,
    getPlayedCategories, addPlayedCategory,
    resetAll
  };
})();
