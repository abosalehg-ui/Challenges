// ============================================================
// GAME LOGIC — main game flow, modes, achievements
// ============================================================

const audio = new AudioEngine();

// Game configuration
const DIFFICULTY = {
  easy:   { time: 20, count: 10, mult: 0.8, label: 'سهل', icon: '🟢' },
  medium: { time: 15, count: 15, mult: 1.0, label: 'متوسط', icon: '🟡' },
  hard:   { time: 10, count: 20, mult: 1.5, label: 'صعب', icon: '🔴' }
};

const MODE = {
  classic:    { label: 'كلاسيكي', icon: '🎯' },
  daily:      { label: 'تحدي اليوم', icon: '📅' },
  category:   { label: 'حسب الفئة', icon: '🗂️' },
  survival:   { label: 'البقاء', icon: '🛡️', time: 12 },
  timeattack: { label: 'ضد الساعة', icon: '⏱️', total: 120 }
};

// Arcade modes: endless question queue, no fixed round length
const isArcadeMode = (mode) => mode === 'survival' || mode === 'timeattack';

// Where a mode serves mixed difficulties, points scale with the question's
// own difficulty so a lucky run of easy questions is not worth more than a
// hard one. Survival always did this; time-attack now does too.
const DIFF_BONUS = { 1: 1.0, 2: 1.25, 3: 1.5 };

// Time-attack draws from the easy/medium bands only. Pulling from the whole
// bank left the score mostly to the luck of the shuffle: a d3 question costs
// several seconds of reading out of 120, so two runs of the same skill could
// differ by more than the skill ever would.
const TA_DIFFS = [1, 2];

// A wrong answer in time-attack costs seconds. Without it the mode had no
// downside to guessing at all, and blind tapping outscored careful play:
// measured at 15,090 points for tapping through 442 questions against 5,400
// for answering 28 in a row correctly. The clock is the only currency the
// mode has, so that is what a mistake spends. Three seconds stopped tapping
// from beating good play but still let it beat a weak player who reads.
const TA_WRONG_PENALTY_S = 4;

// Rounds that mix difficulties see at most this many easy questions per
// category — see limitBand in utils.js.
const EASY_PER_CATEGORY = 14;

// Time-attack pacing. Every millisecond here is taken straight out of the
// player's 120 seconds, so the reveal is only long enough to read the result:
// the old 600ms reveal plus a 100ms advance gap burned ~24% of a round.
const TA_REVEAL_MS = 250;
const ROUND_INTRO_MS = 300;

// PHASE and the flow that owns it live in js/round.js, so the transition
// rules can be unit-tested without a browser. Read the phase with
// `Round.phase`; move it with `Round.set` / `Round.begin`, never by assignment.
const Round = createRoundFlow();

const ACHIEVEMENTS = [
  { id: 'first_game',     label: 'أول جولة',           desc: 'أكمل أول جولة في اللعبة',                icon: '🎮' },
  { id: 'streak_5',       label: 'سلسلة الخمسة',       desc: '5 إجابات صحيحة متتالية',                icon: '🔥' },
  { id: 'streak_10',      label: 'سلسلة العشرة',       desc: '10 إجابات صحيحة متتالية',              icon: '💥' },
  { id: 'perfect_round',  label: 'الكمال',              desc: 'أكمل جولة بدون أي خطأ',                  icon: '💎' },
  { id: 'speedster',      label: 'سريع البديهة',       desc: 'أجب على 5 أسئلة في أقل من 3 ثوانٍ',    icon: '⚡' },
  { id: 'score_1000',     label: 'الألف',               desc: 'احصل على 1000 نقطة في جولة واحدة',     icon: '🏆' },
  { id: 'score_2000',     label: 'الألفان',             desc: 'احصل على 2000 نقطة في جولة واحدة',     icon: '👑' },
  { id: 'daily_player',   label: 'لاعب يومي',           desc: 'العب التحدي اليومي 3 أيام متتالية',    icon: '📅' },
  { id: 'hard_master',    label: 'محترف الصعب',         desc: 'أكمل جولة على مستوى صعب',                icon: '🎖️' },
  { id: 'no_help',        label: 'بدون مساعدة',         desc: 'أكمل جولة دون استخدام 50:50',           icon: '🧠' },
  { id: 'category_explorer', label: 'مستكشف الفئات',    desc: 'العب جولة في كل فئة من الفئات الست',    icon: '🗂️' },
  { id: 'category_perfect',  label: 'خبير متخصص',       desc: 'جولة كاملة بلا أخطاء في وضع الفئة',     icon: '🎓' },
  { id: 'survivor_10',    label: 'صامد',                desc: '10 إجابات صحيحة في وضع البقاء',         icon: '🛡️' },
  { id: 'survivor_25',    label: 'لا يُقهر',            desc: '25 إجابة صحيحة في وضع البقاء',          icon: '⚔️' },
  { id: 'time_racer',     label: 'سباق الزمن',          desc: '12 إجابة صحيحة في وضع ضد الساعة',       icon: '⏱️' }
];

// Rebindable actions. Answer selection stays on 1-4 (and the numpad) because
// those are positional and map onto the on-screen answer numbers.
const DEFAULT_KEYS = {
  next:  'Enter',
  fifty: 'KeyH',
  mute:  'KeyM',
  theme: 'KeyT',
  pause: 'KeyP',
  exit:  'Escape'
};
const KEY_ACTIONS = [
  { id: 'next',  label: 'الانتقال للسؤال التالي' },
  { id: 'fifty', label: 'استخدام 50:50' },
  { id: 'mute',  label: 'كتم/تشغيل الصوت' },
  { id: 'theme', label: 'تبديل السمة' },
  { id: 'pause', label: 'إيقاف مؤقت' },
  { id: 'exit',  label: 'العودة للقائمة' }
];
let keybinds = { ...DEFAULT_KEYS };
let listeningFor = null; // action id currently capturing a new key

let gameState = {
  screen: 'startScreen',
  currentQ: 0,
  score: 0,
  streak: 0,
  maxStreak: 0,
  correctCount: 0,
  totalTime: 0,
  fastAnswers: 0,
  questions: [],
  bestScore: 0,
  difficulty: 'medium',
  mode: 'classic',
  category: 'all',
  fiftyUsed: false,
  questionsCount: 15,
  timePerQuestion: 15,
  mistakes: [],
  answeredCount: 0,
  eliminated: false,
  qStartRemaining: 0,
  resumeLeft: 0,         // seconds left on a resumed daily question
  dailyPractice: false,
  dailyKey: '',          // the day a daily round was started on
  unlocked: [],          // achievements earned by the round just finished
  exitArmed: false,
  exitTimer: null
};

let allQuestions = [];
let categoriesMeta = {};
// Set once the service worker is registered; lets endGame hand control to a
// pending update at a moment when swapping the cache is safe.
let releasePendingWorker = null;

// ============================================================
// CLOCK — one rAF-driven countdown, used for both the per-question
// timer and the time-attack round timer.
// ============================================================
// setInterval(50ms) meant ~20 style writes a second whether or not anything
// changed, and it could not be paused. rAF ties updates to actual frames and
// gives pause/resume for free.
function createClock() {
  let raf = 0, endsAt = 0, total = 0, left = 0, running = false;
  let onTick = null, onDone = null;

  function frame() {
    raf = 0;
    if (!running) return;
    left = Math.max(0, (endsAt - performance.now()) / 1000);
    if (onTick) onTick(left, total);
    if (left <= 0) {
      running = false;
      const done = onDone;
      onDone = null;
      if (done) done();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  return {
    start(seconds, tick, done) {
      this.stop();
      total = seconds; left = seconds; onTick = tick; onDone = done;
      endsAt = performance.now() + seconds * 1000;
      running = true;
      if (onTick) onTick(left, total);
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!running) return;
      left = Math.max(0, (endsAt - performance.now()) / 1000);
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    resume() {
      if (running || left <= 0 || !total) return;
      endsAt = performance.now() + left * 1000;
      running = true;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0; total = 0; left = 0; onTick = null; onDone = null;
    },
    // Take `seconds` off the clock, never below zero. Returns what was
    // actually taken, so the UI can report the real cost near the end of a
    // round. If this empties the clock, the next frame ends the round the
    // same way running out normally would.
    penalize(seconds) {
      if (!total || !(seconds > 0)) return 0;
      const remaining = running ? Math.max(0, (endsAt - performance.now()) / 1000) : left;
      const cost = Math.min(seconds, remaining);
      if (running) {
        endsAt -= cost * 1000;
        left = Math.max(0, (endsAt - performance.now()) / 1000);
      } else {
        left = remaining - cost;
      }
      return cost;
    },
    get left() { return left; },
    get running() { return running; }
  };
}

const questionClock = createClock();
const roundClock = createClock();

// ============================================================
// LOAD QUESTIONS
// ============================================================
// One load at a time: a tap that arrives while the bank is still downloading
// joins the download in flight instead of starting a second one.
let questionsLoading = null;
function loadQuestions() {
  if (allQuestions.length) return Promise.resolve(true);
  if (!questionsLoading) {
    questionsLoading = fetchQuestions().finally(() => { questionsLoading = null; });
  }
  return questionsLoading;
}

async function fetchQuestions(attempt = 0) {
  try {
    const res = await fetch('data/questions.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !Array.isArray(data.questions) || !data.questions.length) {
      throw new Error('empty question bank');
    }
    allQuestions = data.questions;
    categoriesMeta = data.categories || {};
    allQuestions.forEach(q => { q._id = questionId(q); });
    return true;
  } catch (e) {
    console.error('Failed to load questions:', e);
    if (attempt < 3) {
      await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
      return fetchQuestions(attempt + 1);
    }
    showToast('❌ تعذّر تحميل الأسئلة — تحقق من الاتصال', 'wrong');
    return false;
  }
}

// seedRandom / shuffleArrayWith / prepareQuestions / pickQuestions / scoreAnswer
// / boardKey live in js/utils.js
const shuffleArray = (arr) => shuffleArrayWith(arr, Math.random);

// ============================================================
// QUESTION SELECTION
// ============================================================
// Difficulty pools, from strict to widest — used to top up when the
// strict pool can't fill a full round
const DIFF_POOLS = {
  easy:   [[1], [1, 2], [1, 2, 3]],
  medium: [[1, 2], [1, 2, 3]],
  hard:   [[2, 3], [1, 2, 3]]
};

// Easy/medium only — see TA_DIFFS. Falls back to the whole bank if a future
// edit ever leaves those bands empty, so the mode can never fail to start.
function timeAttackPool() {
  const pool = limitBand(allQuestions.filter(q => TA_DIFFS.includes(q.d)), 1, EASY_PER_CATEGORY);
  return pool.length ? pool : allQuestions;
}

function selectQuestions() {
  // Arcade queues: survival ramps difficulty by position,
  // time-attack shuffles its own easy/medium pool
  if (gameState.mode === 'survival') {
    return prepareQuestions(buildSurvivalQueue(allQuestions, Math.random), Math.random);
  }
  if (gameState.mode === 'timeattack') {
    return prepareQuestions(shuffleArray(timeAttackPool()), Math.random);
  }

  if (gameState.mode === 'daily') {
    const seeded = seedRandom(gameState.dailyKey);
    const picked = pickQuestions(limitBand(allQuestions, 1, EASY_PER_CATEGORY, seeded), 10, {}, seeded);
    // A practice replay draws the same ten questions but reshuffles them, so
    // it re-tests the player instead of replaying a memorised order.
    return gameState.dailyPractice
      ? prepareQuestions(shuffleArray(picked), Math.random)
      : prepareQuestions(picked, seeded);
  }

  // Classic / category: deprioritise recently played questions, then record
  // what was drawn so the next round pulls fresh material.
  const opts = {
    category: gameState.category,
    diffPools: DIFF_POOLS[gameState.difficulty],
    exclude: new Set(Storage.getRecent())
  };
  // Easy rounds draw on the whole easy band; the others keep it in proportion.
  const pool = gameState.difficulty === 'easy'
    ? allQuestions
    : limitBand(allQuestions, 1, EASY_PER_CATEGORY, Math.random, opts.exclude);
  const picked = prepareQuestions(pickQuestions(pool, gameState.questionsCount, opts), Math.random);
  Storage.pushRecent(picked.map(q => q._id));
  return picked;
}

// Arcade rounds never run out: extend the queue with fresh, correctly-paced
// material (survival keeps ramping; time-attack reshuffles the bank)
function ensureQueue() {
  if (!isArcadeMode(gameState.mode)) return;
  if (gameState.currentQ >= gameState.questions.length) {
    const extra = gameState.mode === 'survival'
      ? buildSurvivalQueue(allQuestions, Math.random)
      : shuffleArray(timeAttackPool());
    gameState.questions = gameState.questions.concat(prepareQuestions(extra, Math.random));
    gameState.questionsCount = gameState.questions.length;
  }
}

function isRoundOver() {
  if (gameState.mode === 'survival') return gameState.eliminated;
  if (gameState.mode === 'timeattack') return roundClock.left <= 0 && !roundClock.running;
  return gameState.currentQ >= gameState.questionsCount;
}

// ============================================================
// UI HELPERS
// ============================================================
function $(id) { return document.getElementById(id); }

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = $(id);
  el.classList.add('active');
  gameState.screen = id;
  // Leaving settings mid-rebind used to keep the capture armed, so the next
  // round's keypresses were swallowed as shortcuts instead of answers.
  if (id !== 'settingsScreen') listeningFor = null;
  if (id !== 'startScreen') armBackGuard();
  // Drives the pause button's visibility and lets the scene drop to an idle
  // frame rate while the player is sitting in a menu.
  document.body.dataset.screen = id;
  if (typeof Scene !== 'undefined' && Scene.setActive) Scene.setActive(id === 'gameScreen');
  applyScene(gameState.mode === 'daily' && SUNSET_SCREENS.has(id));
  // Without this the focus ring stays on the button that just disappeared,
  // stranding keyboard users and telling a screen reader nothing changed.
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

// ============================================================
// SYSTEM BACK BUTTON
// ============================================================
// The game is one page, so Android's back button (or gesture) left it
// outright, mid-round included. One history entry sits above the menu while the
// player is anywhere else; popping it is treated as "back" inside the game.
function armBackGuard() {
  if (!history.state?.inGame) history.pushState({ inGame: true }, '');
}

function onPopState() {
  if (history.state?.inGame) return;
  if (Round.phase === PHASE.PAUSED) resumeGame();
  // Pausing rather than asking for a second press: nothing is lost, and the
  // dialog already offers both ways on.
  else if (inRound()) pauseGame();
  else if (gameState.screen === 'reviewScreen') backToResults();
  else if (gameState.screen !== 'startScreen') backToStart();
  if (gameState.screen !== 'startScreen') armBackGuard();
}

// ============================================================
// GAME ICONS — painted icons (assets/icons, generated with Higgsfield) that
// replace emoji in the prominent places. Each <img> carries its emoji in
// data-fallback; if the file can't load, the capture-phase listener in init()
// swaps the emoji back in, so nothing ever renders as a broken image.
// ============================================================
const ICON_DIR = 'assets/icons/';
const OWL_DIR = 'assets/owl/';
const UI_DIR = 'assets/ui/';
const FX_DIR = 'assets/fx/';
function gameIcon(key, fallback, cls = '', dir = ICON_DIR) {
  const img = document.createElement('img');
  img.className = 'gi' + (cls ? ' ' + cls : '');
  img.src = `${dir}${key}.webp`;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.decoding = 'async';
  img.dataset.fallback = fallback;
  return img;
}
function restoreIconFallback(e) {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('gi')) return;
  const span = document.createElement('span');
  span.className = 'gi-fallback';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = img.dataset.fallback || '';
  img.replaceWith(span);
}

// ---- The owl sage (assets/owl) ----
// Reactions shown in the explanation card. Preloaded once a round starts so
// the first reaction doesn't pop in late.
const OWL_MOODS = ['happy', 'excited', 'sad', 'surprised'];
const OWL_FALLBACK = { happy: '😊', excited: '🤩', sad: '😔', surprised: '😮' };
function preloadOwl() {
  if (preloadOwl.done) return;
  preloadOwl.done = true;
  OWL_MOODS.forEach((m) => { const i = new Image(); i.src = `${OWL_DIR}owl-${m}.webp`; });
}
function setOwlMood(mood) {
  const slot = $('explanationOwl');
  if (!slot) return;
  slot.replaceChildren(gameIcon(`owl-${mood}`, OWL_FALLBACK[mood] || '💡', 'owl-react', OWL_DIR));
}

function showToast(text, type = 'success') {
  const toast = $('shareToast');
  toast.textContent = text;
  toast.dataset.type = type;
  toast.classList.add('visible');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove('visible'), 2500);
}

// The OS preference OR the in-app toggle — the setting exists so a player can
// quiet the motion without changing a system-wide preference.
function motionReduced() {
  const os = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return Storage.isReducedMotion() || !!os;
}

// ============================================================
// THEME / MOTION / AUDIO SETTINGS
// ============================================================
function applyTheme(theme) {
  document.body.dataset.theme = theme;
  Storage.setTheme(theme);
  if (typeof Scene !== 'undefined' && Scene.setTheme && document.body.dataset.scene !== 'sunset') Scene.setTheme(theme);

  const night = theme === 'night';
  const btn = $('btnTheme');
  if (btn) {
    // Shows the theme you are in, like the mute button does — the label says
    // what pressing it will do.
    btn.replaceChildren(gameIcon(night ? 'moon' : 'sun', night ? '🌙' : '☀️', 'gi-bar', UI_DIR));
    const to = night ? 'النهارية' : 'الليلية';
    btn.setAttribute('aria-label', `السمة ${night ? 'الليلية' : 'النهارية'} — التبديل إلى السمة ${to}`);
    btn.title = `التبديل إلى السمة ${to}`;
  }
  // Keeps the mobile browser's own chrome in step with the theme instead of
  // leaving a dark address bar sitting above a light page.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', night ? '#1a0a2e' : '#FFF8E7');
}

// The daily challenge plays at sunset, whatever the chosen theme: the round,
// its results and its review get their own sky and painted layers, and the
// menus go back to the player's theme. The UI colours keep following the theme.
const SUNSET_SCREENS = new Set(['gameScreen', 'resultsScreen', 'reviewScreen']);
function applyScene(sunset) {
  const on = document.body.dataset.scene === 'sunset';
  if (on === sunset) return;
  if (sunset) document.body.dataset.scene = 'sunset';
  else delete document.body.dataset.scene;
  if (typeof Scene !== 'undefined' && Scene.setTheme) Scene.setTheme(sunset ? 'sunset' : Storage.getTheme());
}

function toggleTheme() {
  audio.play('click');
  applyTheme(Storage.getTheme() === 'night' ? 'day' : 'night');
}

function applyReducedMotion(on) {
  Storage.setReducedMotion(on);
  if (on) document.body.dataset.reducedMotion = '1';
  else delete document.body.dataset.reducedMotion;
  if (typeof Scene !== 'undefined' && Scene.setReducedMotion) Scene.setReducedMotion(on);
  const box = $('settingMotion');
  if (box) box.checked = !!on;
}

function applyVolume(vol) {
  Storage.setVolume(vol);
  audio.setVolume(vol / 100);
  const slider = $('settingVolume');
  if (slider && Number(slider.value) !== vol) slider.value = vol;
  const label = $('volumeValue');
  if (label) label.textContent = `${vol}%`;
}

function applyMute(muted) {
  audio.setMuted(muted);
  Storage.setMuted(muted);
  const btn = $('btnMute');
  if (btn) {
    btn.replaceChildren(gameIcon(muted ? 'sound-off' : 'sound-on', muted ? '🔇' : '🔊', 'gi-bar', UI_DIR));
    btn.setAttribute('aria-label', muted ? 'تشغيل الصوت' : 'كتم الصوت');
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
  // The settings toggle is a second view of the same state; without this it
  // keeps showing the old value after the M shortcut is used.
  const box = $('settingMute');
  if (box) box.checked = !!muted;
}

function toggleMute() {
  audio.play('click');
  applyMute(!Storage.isMuted());
}

// ============================================================
// MODE/DIFFICULTY SELECTION
// ============================================================
let modeRequest = 0;
async function chooseMode(mode) {
  audio.play('click');
  // Still downloading, or the first load failed: wait for it before
  // committing to a round.
  const request = ++modeRequest;
  if (!allQuestions.length) {
    showToast('⏳ جارٍ تحميل الأسئلة...', 'info');
    if (!(await loadQuestions())) return;
    // The player tapped another mode or opened another screen meanwhile.
    if (request !== modeRequest || gameState.screen !== 'startScreen') return;
    $('shareToast').classList.remove('visible');
  }
  gameState.mode = mode;
  gameState.category = 'all';
  gameState.dailyPractice = false;

  if (mode === 'daily') {
    // Today's scored attempt is one-shot by design (the streak depends on it):
    // leaving it early resumes it, see saveDailyProgress. Being locked out
    // entirely turns a bad round into a dead end, though, so replays are
    // allowed as practice and simply do not record anything.
    gameState.dailyKey = Storage.getDailyKey();
    if (Storage.isDailyDone()) {
      gameState.dailyPractice = true;
      showToast(`🎯 جولة تدريب — نتيجة اليوم المسجّلة: ${Storage.getDailyScore()}`, 'success');
    }
    gameState.difficulty = 'medium';
    startGameNow();
  } else if (mode === 'category') {
    renderCategoryScreen();
    showScreen('categoryScreen');
  } else if (mode === 'survival') {
    gameState.difficulty = 'medium';
    gameState.timePerQuestion = MODE.survival.time;
    startGameNow();
  } else if (mode === 'timeattack') {
    gameState.difficulty = 'medium';
    startGameNow();
  } else {
    renderDifficultyScreen();
    showScreen('difficultyScreen');
  }
}

function renderCategoryScreen() {
  const grid = $('categoryGrid');
  if (!grid) return;
  grid.innerHTML = '';
  const entries = Object.entries(categoriesMeta).concat([['all', { icon: '🌐', label: 'كل الفئات' }]]);
  entries.forEach(([key, meta]) => {
    const btn = document.createElement('button');
    btn.className = 'difficulty-btn';
    const icon = document.createElement('div');
    icon.className = 'difficulty-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.appendChild(gameIcon(`cat-${key}`, meta.icon));
    const info = document.createElement('div');
    info.className = 'difficulty-info';
    const label = document.createElement('div');
    label.className = 'difficulty-label';
    label.textContent = meta.label;
    info.appendChild(label);
    btn.append(icon, info);
    btn.onclick = () => chooseCategory(key);
    grid.appendChild(btn);
  });
}

// Each level now keeps its own record, so surface it where the level is picked
// — that is the target an easy or medium player is actually playing against.
function renderDifficultyScreen() {
  ['easy', 'medium', 'hard'].forEach(diff => {
    const el = $(`record-${diff}`);
    if (!el) return;
    const best = Storage.getBoardBest(boardKey(gameState.mode, diff, gameState.category));
    el.textContent = best ? `🏅 أفضل نتيجة لك: ${best}` : '';
  });
}

function chooseCategory(cat) {
  audio.play('click');
  gameState.category = cat;
  renderDifficultyScreen();
  showScreen('difficultyScreen');
}

function chooseDifficulty(diff) {
  audio.play('click');
  gameState.difficulty = diff;
  gameState.questionsCount = DIFFICULTY[diff].count;
  gameState.timePerQuestion = DIFFICULTY[diff].time;
  startGameNow();
}

// ============================================================
// GAME FLOW
// ============================================================
// ---- the daily attempt survives being left ----
// Leaving used to discard the round, and coming back dealt the same ten
// questions in the same order as a brand-new scored attempt.
const DAILY_FIELDS = ['currentQ', 'score', 'streak', 'maxStreak', 'correctCount', 'totalTime',
  'fastAnswers', 'fiftyUsed', 'mistakes', 'answeredCount'];
const isScoredDaily = () => gameState.mode === 'daily' && !gameState.dailyPractice;
const questionsSignature = () => gameState.questions.map(q => q._id).join();

// `next` is the question to come back to, `left` the seconds it still has.
function saveDailyProgress(next, left) {
  if (!isScoredDaily()) return;
  const saved = { key: gameState.dailyKey, sig: questionsSignature(), left };
  DAILY_FIELDS.forEach(f => { saved[f] = gameState[f]; });
  saved.currentQ = next;
  Storage.setDailyProgress(saved);
}

// The question on screen is unanswered: remember how much time it had left, so
// leaving and returning does not refill the clock.
function saveOpenDailyQuestion() {
  if (!inRound()) return;
  const phase = Round.phase === PHASE.PAUSED ? Round.phaseBeforePause : Round.phase;
  if (phase === PHASE.AWAITING) saveDailyProgress(gameState.currentQ, questionClock.left);
}

function restoreDailyProgress() {
  gameState.resumeLeft = 0;
  if (!isScoredDaily()) return;
  const saved = Storage.getDailyProgress();
  // A different signature means the question bank changed under the attempt.
  if (!saved || saved.sig !== questionsSignature() || !Array.isArray(saved.mistakes)) return;
  DAILY_FIELDS.forEach(f => { gameState[f] = saved[f]; });
  gameState.resumeLeft = Number(saved.left) || 0;
  showToast('↩️ نكمل تحدي اليوم من حيث توقفت', 'info');
}

function startGameNow() {
  audio.init();
  applyMute(Storage.isMuted());
  audio.play('start');

  questionClock.stop();
  roundClock.stop();

  gameState.currentQ = 0;
  Round.set(PHASE.PRESENTING);
  gameState.score = 0;
  gameState.streak = 0;
  gameState.maxStreak = 0;
  gameState.correctCount = 0;
  gameState.totalTime = 0;
  gameState.fastAnswers = 0;
  gameState.fiftyUsed = false;
  gameState.mistakes = [];
  gameState.answeredCount = 0;
  gameState.eliminated = false;
  gameState.exitArmed = false;
  gameState.unlocked = [];
  if (gameState.mode === 'daily' && !gameState.dailyKey) gameState.dailyKey = Storage.getDailyKey();
  gameState.questions = selectQuestions();

  // Clamp to what was actually selected — the pool may not fill the round
  gameState.questionsCount = gameState.questions.length;
  if (gameState.mode === 'daily') gameState.timePerQuestion = 15;
  if (gameState.mode === 'survival') gameState.timePerQuestion = MODE.survival.time;

  if (!gameState.questionsCount) {
    showToast('❌ لا توجد أسئلة متاحة', 'wrong');
    Round.set(PHASE.IDLE);
    showScreen('startScreen');
    return;
  }

  restoreDailyProgress();
  $('scoreValue').textContent = gameState.score;
  announce('');
  $('streakDisplay').classList.remove('visible');
  hidePause();

  const fiftyBtn = $('btnFifty');
  fiftyBtn.style.display = 'flex';
  fiftyBtn.classList.toggle('used', gameState.fiftyUsed);
  if (gameState.fiftyUsed) fiftyBtn.setAttribute('aria-disabled', 'true');
  else fiftyBtn.removeAttribute('aria-disabled');

  // Mode indicator
  const modeInd = $('modeIndicator');
  if (modeInd) {
    const m = MODE[gameState.mode];
    const d = DIFFICULTY[gameState.difficulty];
    const cc = categoriesMeta[gameState.category];
    if (gameState.mode === 'daily') {
      modeInd.textContent = gameState.dailyPractice ? `${m.icon} ${m.label} • تدريب` : `${m.icon} ${m.label}`;
    } else if (isArcadeMode(gameState.mode)) {
      // Both arcade modes have scoring rules the player cannot see anywhere
      // else: the difficulty bonus, and what a mistake costs.
      modeInd.textContent = gameState.mode === 'survival'
        ? `${m.icon} ${m.label} • الأصعب ×1.5`
        : `${m.icon} ${m.label} • الخطأ −${TA_WRONG_PENALTY_S}ث`;
    } else if (gameState.mode === 'category' && cc) {
      modeInd.textContent = `${cc.icon} ${cc.label} • ${d.icon}`;
    } else {
      modeInd.textContent = `${d.icon} ${d.label}`;
    }
  }

  // Show the timer full before the first question so the bar doesn't pop
  const total = gameState.mode === 'timeattack' ? MODE.timeattack.total : gameState.timePerQuestion;
  lastTimerPhase = ''; lastTimerSecond = -1;
  $('timerBar').classList.remove('warning', 'danger');
  $('timerContainer').dataset.phase = '';
  $('timerBar').style.setProperty('transition', 'none', 'important');
  $('timerBar').style.width = '100%';
  $('timerText').textContent = total;

  preloadOwl();
  showScreen('gameScreen');
  Round.begin(PHASE.PRESENTING, ROUND_INTRO_MS, beginRound);
}

// The time-attack clock starts here rather than alongside the screen
// transition — it used to run during the intro, handing the player a round
// that was already half a second old before the first question appeared.
// Round.begin owns the phase guard, so a round abandoned during the intro
// never reaches this.
function beginRound() {
  if (gameState.mode === 'timeattack') startRoundClock();
  showQuestion();
}

function showQuestion() {
  ensureQueue();
  if (isRoundOver() || !gameState.questions[gameState.currentQ]) {
    endGame();
    return;
  }

  Round.set(PHASE.PRESENTING);
  const q = gameState.questions[gameState.currentQ];

  $('questionCounter').textContent = isArcadeMode(gameState.mode)
    ? `سؤال ${gameState.currentQ + 1}`
    : `${gameState.currentQ + 1} / ${gameState.questionsCount}`;
  $('questionText').textContent = q.q;

  // Category badge
  const badge = $('categoryBadge');
  const cc = categoriesMeta[q.cat] || { icon: '❓', label: q.cat };
  badge.className = `category-badge cat-${q.cat}`;
  badge.textContent = cc.label;
  if (categoriesMeta[q.cat]) badge.prepend(gameIcon(`cat-${q.cat}`, cc.icon, 'gi-badge'));

  // Answers
  const grid = $('answersGrid');
  grid.innerHTML = '';
  q.a.forEach((ans, i) => {
    const btn = document.createElement('button');
    btn.className = 'answer-btn';
    btn.dataset.index = i;
    btn.setAttribute('aria-label', `الإجابة ${i + 1}: ${ans}`);
    const num = document.createElement('span');
    num.className = 'answer-num';
    num.setAttribute('aria-hidden', 'true');
    num.textContent = i + 1;
    const txt = document.createElement('span');
    txt.className = 'answer-text';
    txt.textContent = ans;
    btn.append(num, txt);
    btn.onclick = () => selectAnswer(i);
    grid.appendChild(btn);
  });

  // Hide explanation
  const exp = $('explanationCard');
  if (exp) exp.classList.remove('visible');

  $('questionText').closest('.game-container').scrollTop = 0;

  gameState.qStartRemaining = roundClock.left;
  Round.set(PHASE.AWAITING);

  // The element that had focus (the explanation's "next" button) is gone by
  // now, so focus fell back to <body>: keyboard users lost their place and a
  // screen reader announced nothing. Focus the question text rather than the
  // first answer — landing focus on a button would turn the Space that
  // advanced the last question into an accidental answer on this one.
  $('questionText').focus({ preventScroll: true });

  // Time-attack keeps its single round countdown; every other mode gets a
  // per-question timer.
  if (gameState.mode !== 'timeattack') {
    const left = gameState.resumeLeft || gameState.timePerQuestion;
    gameState.resumeLeft = 0;
    startQuestionClock(Math.min(left, gameState.timePerQuestion));
    saveOpenDailyQuestion();
  }
}

// ============================================================
// TIMERS
// ============================================================
let lastTimerPhase = '';
let lastTimerSecond = -1;

// The bar is animated by the compositor rather than by JavaScript: one width
// transition covering the whole countdown, instead of a style write per tick.
// The old interval rewrote width, text and className ~20 times a second
// whether or not anything had changed.
// setProperty(..., 'important') is deliberate — it has to outrank the
// reduced-motion rule that zeroes transition-duration globally. A countdown is
// information, not decoration, so it keeps moving when motion is reduced.
function armTimerBar(remaining, total) {
  const bar = $('timerBar');
  bar.style.setProperty('transition', 'none', 'important');
  bar.style.width = (remaining / total) * 100 + '%';
  void bar.offsetWidth; // flush, so the next change animates from here
  bar.style.setProperty('transition', `width ${remaining}s linear`, 'important');
  bar.style.width = '0%';
}

function freezeTimerBar() {
  const bar = $('timerBar');
  const width = getComputedStyle(bar).width;
  bar.style.setProperty('transition', 'none', 'important');
  bar.style.width = width;
}

// Runs per frame but only touches the DOM when a displayed value changes.
function paintTimer(remaining, total) {
  const secCeil = Math.ceil(remaining);
  if (secCeil !== lastTimerSecond) {
    $('timerText').textContent = secCeil;
    lastTimerSecond = secCeil;
  }

  const danger = Math.max(3, Math.floor(total * 0.2));
  const warn = Math.max(7, Math.floor(total * 0.5));
  const phase = remaining <= danger ? 'danger' : remaining <= warn ? 'warning' : '';
  if (phase !== lastTimerPhase) {
    // Rewriting className would drop the inline width/transition, so only the
    // state classes are touched.
    const bar = $('timerBar');
    bar.classList.remove('warning', 'danger');
    if (phase) bar.classList.add(phase);
    // The lantern beside the clock follows the same phase: it flickers
    // amber, then pulses red in the last seconds.
    const box = $('timerContainer');
    if (box) box.dataset.phase = phase;
    lastTimerPhase = phase;
  }
  return { phase, secCeil };
}

function startQuestionClock(from = gameState.timePerQuestion) {
  const total = gameState.timePerQuestion;
  lastTimerPhase = ''; lastTimerSecond = -1;
  $('timerBar').classList.remove('warning', 'danger');
  $('timerContainer').dataset.phase = '';
  armTimerBar(from, total);
  let lastTick = 0;
  questionClock.start(from, (remaining) => {
    const { phase, secCeil } = paintTimer(remaining, total);
    if (phase === 'danger' && secCeil !== lastTick && secCeil > 0) {
      audio.play('tick');
      lastTick = secCeil;
    }
  }, () => {
    if (Round.phase === PHASE.AWAITING) timeUp();
  });
}

function startRoundClock() {
  const total = MODE.timeattack.total;
  lastTimerPhase = ''; lastTimerSecond = -1;
  $('timerBar').classList.remove('warning', 'danger');
  $('timerContainer').dataset.phase = '';
  armTimerBar(total, total);
  roundClock.start(total, (remaining) => paintTimer(remaining, total), () => {
    audio.play('timeup');
    document.querySelectorAll('.answer-btn').forEach(b => b.classList.add('disabled'));
    endGame();
  });
}

function elapsedOnQuestion() {
  return gameState.mode === 'timeattack'
    ? gameState.qStartRemaining - roundClock.left
    : gameState.timePerQuestion - questionClock.left;
}

// ============================================================
// ANSWERING
// ============================================================
function selectAnswer(idx) {
  if (Round.phase !== PHASE.AWAITING) return;
  Round.set(PHASE.REVEALING);

  // Read the elapsed time before stopping the clock: stop() zeroes its
  // remaining time, which would make every answer look like it used the full
  // question — no speed bonus, ever.
  const timeTaken = Math.max(0, elapsedOnQuestion());
  questionClock.stop();
  if (gameState.mode !== 'timeattack') freezeTimerBar();

  const q = gameState.questions[gameState.currentQ];
  const btns = document.querySelectorAll('.answer-btn');
  gameState.totalTime += timeTaken;
  gameState.answeredCount++;

  btns.forEach(b => b.classList.add('disabled'));

  const diffMult = isArcadeMode(gameState.mode)
    ? (DIFF_BONUS[q.d] || 1.0)
    : (DIFFICULTY[gameState.difficulty]?.mult || 1.0);

  if (idx === q.c) {
    btns[idx].classList.add('correct');
    audio.play('correct');

    // Speedster counts only *correct* fast answers
    if (timeTaken < 3) gameState.fastAnswers++;

    gameState.streak++;
    if (gameState.streak > gameState.maxStreak) gameState.maxStreak = gameState.streak;

    const { points, streakBonus } = scoreAnswer(timeTaken, gameState.streak, diffMult);
    if (streakBonus > 0) {
      audio.play('streak');
      $('streakCount').textContent = gameState.streak;
      setStreakFlame(gameState.streak);
      $('streakDisplay').classList.add('visible');
      spawnParticles(6, '#FFD700');
    }

    gameState.score += points;
    gameState.correctCount++;
    $('scoreValue').textContent = gameState.score;
    showBonusPopup(`+${points}`);
    spawnSparkles(btns[idx], 10);
  } else {
    btns[idx].classList.add('wrong');
    btns[q.c].classList.add('reveal-correct');
    audio.play('wrong');
    spawnSand(btns[idx], 18);
    gameState.streak = 0;
    $('streakDisplay').classList.remove('visible');
    gameState.mistakes.push({ q: q.q, cat: q.cat, correct: q.a[q.c], chosen: q.a[idx], e: q.e });
    if (gameState.mode === 'survival') gameState.eliminated = true;
    if (gameState.mode === 'timeattack') {
      const lost = roundClock.penalize(TA_WRONG_PENALTY_S);
      // The bar is a CSS transition armed for the old end time, so it has to
      // be re-armed against the shortened clock or it lies about the round.
      armTimerBar(roundClock.left, MODE.timeattack.total);
      if (lost > 0) showBonusPopup(`−${lost.toFixed(0)}ث`, 'penalty');
    }
  }

  saveDailyProgress(gameState.currentQ + 1, 0);
  announceAnswer(q, idx === q.c ? 'إجابة صحيحة' : 'إجابة خاطئة');

  // Time-attack skips the explanation card and auto-advances;
  // mistakes stay available in the post-round review
  if (gameState.mode === 'timeattack') {
    Round.begin(PHASE.REVEALING, TA_REVEAL_MS, () => advanceQuestion(0));
    return;
  }

  // The owl cheers harder once a streak is going.
  const mood = idx !== q.c ? 'sad' : (gameState.streak >= 3 ? 'excited' : 'happy');
  showExplanation(q, mood);
}

// Colour, sound and the owl told everyone but a screen-reader user whether the
// answer was right. The status region is separate from the card because a live
// region has to exist before its text changes to be announced reliably.
function announce(text) { $('answerStatus').textContent = text; }
function announceAnswer(q, verdict) {
  const parts = [verdict];
  if (verdict !== 'إجابة صحيحة') parts.push(`الصحيح: ${q.a[q.c]}`);
  if (gameState.mode !== 'timeattack' && q.e) parts.push(q.e);
  announce(parts.join('. '));
}

function showExplanation(q, mood = 'happy') {
  const card = $('explanationCard');
  if (!card) return advanceQuestion();
  setOwlMood(mood);
  $('explanationText').textContent = q.e || 'لا يوجد شرح إضافي.';
  card.classList.add('visible');
  // On a short screen the card opens below the fold.
  card.scrollIntoView({ block: 'nearest', behavior: motionReduced() ? 'auto' : 'smooth' });
}

// The ADVANCING phase is what stops a held Enter or a double tap from skipping
// a question during the gap before the next one renders. Handing the delay to
// Round.begin is what keeps the next question coming when the player pauses —
// or is pulled away by a notification — inside that gap.
function advanceQuestion(delayMs = 100) {
  if (Round.phase !== PHASE.REVEALING) return;
  $('explanationCard')?.classList.remove('visible');
  gameState.currentQ++;
  Round.begin(PHASE.ADVANCING, delayMs, showQuestion);
}

function timeUp() {
  Round.set(PHASE.REVEALING);
  audio.play('timeup');

  const q = gameState.questions[gameState.currentQ];
  const btns = document.querySelectorAll('.answer-btn');
  btns.forEach(b => b.classList.add('disabled'));
  btns[q.c].classList.add('reveal-correct');

  gameState.streak = 0;
  gameState.totalTime += gameState.timePerQuestion;
  gameState.answeredCount++;
  $('streakDisplay').classList.remove('visible');
  gameState.mistakes.push({ q: q.q, cat: q.cat, correct: q.a[q.c], chosen: null, e: q.e });
  if (gameState.mode === 'survival') gameState.eliminated = true;

  saveDailyProgress(gameState.currentQ + 1, 0);
  announceAnswer(q, 'انتهى الوقت');
  showExplanation(q, 'surprised');
}

// ============================================================
// PAUSE
// ============================================================
const inRound = () => gameState.screen === 'gameScreen' &&
  Round.phase !== PHASE.ENDED && Round.phase !== PHASE.IDLE;

function pauseGame() {
  if (!inRound()) return;
  // Round.pause keeps any queued transition alive; resumeGame re-arms it.
  if (!Round.pause()) return;
  questionClock.pause();
  roundClock.pause();
  freezeTimerBar();
  saveOpenDailyQuestion();
  if (typeof Scene !== 'undefined' && Scene.setPaused) Scene.setPaused(true);
  $('pauseOverlay').classList.add('visible');
  setBackgroundInert(true);
  $('btnResume')?.focus({ preventScroll: true });
}

function resumeGame() {
  if (Round.phase !== PHASE.PAUSED) return;
  audio.play('click');
  hidePause();
  // Restores the phase and re-arms a transition that was still queued, so a
  // round paused between questions carries on instead of dying there.
  const back = Round.resume();
  // A round that was paused mid-reveal resumes without restarting its clock;
  // only a live question has a countdown to give back. Time-attack has no
  // per-question clock at all, so its bar is re-armed from the round clock.
  if (back === PHASE.AWAITING && gameState.mode !== 'timeattack') {
    questionClock.resume();
    armTimerBar(questionClock.left, gameState.timePerQuestion);
  }
  if (gameState.mode === 'timeattack') {
    roundClock.resume();
    armTimerBar(roundClock.left, MODE.timeattack.total);
  }
}

function hidePause() {
  if (typeof Scene !== 'undefined' && Scene.setPaused) Scene.setPaused(false);
  $('pauseOverlay')?.classList.remove('visible');
  setBackgroundInert(false);
}

// aria-modal="true" tells a screen reader the rest of the page is unavailable;
// without this it was a promise the markup did not keep — Tab walked straight
// out of the dialog into the answer buttons behind it.
function setBackgroundInert(on) {
  document.querySelectorAll('.game-container, .top-bar').forEach(el => {
    if (on) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  });
}

function togglePause() {
  if (Round.phase === PHASE.PAUSED) resumeGame();
  else if (inRound()) { audio.play('click'); pauseGame(); }
}

function quitFromPause() {
  audio.play('click');
  hidePause();
  backToStart();
}

// ============================================================
// 50:50 LIFELINE
// ============================================================
function useFifty() {
  if (gameState.fiftyUsed || Round.phase !== PHASE.AWAITING) return;
  audio.play('click');
  gameState.fiftyUsed = true;

  const q = gameState.questions[gameState.currentQ];
  const btns = document.querySelectorAll('.answer-btn');
  const wrongIndexes = [];
  q.a.forEach((_, i) => { if (i !== q.c) wrongIndexes.push(i); });
  shuffleArray(wrongIndexes).slice(0, 2).forEach(i => {
    btns[i].classList.add('faded');
    btns[i].disabled = true;
  });

  const btn = $('btnFifty');
  btn.classList.add('used');
  btn.setAttribute('aria-disabled', 'true');
}

// ============================================================
// END GAME
// ============================================================
function endGame() {
  if (Round.phase === PHASE.ENDED) return;
  Round.set(PHASE.ENDED);
  questionClock.stop();
  roundClock.stop();
  hidePause();
  $('streakDisplay').classList.remove('visible');

  const isArcade = isArcadeMode(gameState.mode);
  // Arcade rounds have no fixed length — stats are out of questions attempted
  const totalAsked = isArcade ? gameState.answeredCount : gameState.questionsCount;
  const score = gameState.score;
  // A daily practice replay is not a scored attempt: no record, no history,
  // no achievements, no effect on the streak.
  const scored = !gameState.dailyPractice;

  const board = boardKey(gameState.mode, gameState.difficulty, gameState.category);
  const prevBest = Storage.getBoardBest(board);
  const isNewRecord = scored ? Storage.setBoardBest(board, score) : false;
  gameState.bestScore = Storage.getBest();

  if (scored) {
    Storage.addHistory({
      score,
      correct: gameState.correctCount,
      total: totalAsked,
      maxStreak: gameState.maxStreak,
      mode: gameState.mode,
      difficulty: gameState.difficulty,
      category: gameState.category
    });

    if (gameState.mode === 'daily') {
      const streak = Storage.setDailyDone(score, gameState.dailyKey);
      if (streak >= 3) tryUnlock('daily_player');
    }

    // Achievements
    tryUnlock('first_game');
    if (gameState.maxStreak >= 5) tryUnlock('streak_5');
    if (gameState.maxStreak >= 10) tryUnlock('streak_10');
    if (!isArcade && gameState.correctCount === gameState.questionsCount) tryUnlock('perfect_round');
    if (gameState.fastAnswers >= 5) tryUnlock('speedster');
    if (score >= 1000) tryUnlock('score_1000');
    if (score >= 2000) tryUnlock('score_2000');
    if (!isArcade && gameState.difficulty === 'hard') tryUnlock('hard_master');
    // "no help" rewards finishing a full standard round without 50:50 —
    // not bailing out of an arcade round on the first question
    if (!isArcade && !gameState.fiftyUsed) tryUnlock('no_help');
    if (gameState.mode === 'category' && gameState.category !== 'all') {
      const played = Storage.addPlayedCategory(gameState.category);
      if (played.length >= Object.keys(categoriesMeta).length) tryUnlock('category_explorer');
      if (gameState.correctCount === gameState.questionsCount) tryUnlock('category_perfect');
    }
    if (gameState.mode === 'survival') {
      if (gameState.correctCount >= 10) tryUnlock('survivor_10');
      if (gameState.correctCount >= 25) tryUnlock('survivor_25');
    }
    if (gameState.mode === 'timeattack' && gameState.correctCount >= 12) tryUnlock('time_racer');
  }

  renderUnlocked();

  // Result UI
  // `tier` picks the owl illustration: legendary / great / good / retry.
  let emoji, title, tier;
  const n = gameState.correctCount;
  if (gameState.mode === 'survival') {
    emoji = '🛡️';
    title = n > 0 ? `صمدت لـ ${n} إجابة صحيحة!` : 'حاول الصمود أكثر!';
    tier = n >= 25 ? 'legendary' : n >= 10 ? 'great' : n >= 1 ? 'good' : 'retry';
  } else if (gameState.mode === 'timeattack') {
    emoji = '⏱️';
    title = `${n} إجابة صحيحة في دقيقتين!`;
    tier = n >= 20 ? 'legendary' : n >= 12 ? 'great' : n >= 6 ? 'good' : 'retry';
  } else {
    const ratio = n / (totalAsked || 1);
    if (ratio >= 0.9) { emoji = '🏆'; title = 'أداء أسطوري!'; tier = 'legendary'; }
    else if (ratio >= 0.7) { emoji = '⭐'; title = 'أحسنت!'; tier = 'great'; }
    else if (ratio >= 0.5) { emoji = '👍'; title = 'جيد!'; tier = 'good'; }
    else { emoji = '💪'; title = 'حاول مجدداً!'; tier = 'retry'; }
  }

  $('resultEmoji').replaceChildren(gameIcon(`result-${tier}`, emoji, 'owl-result', OWL_DIR));
  $('resultTitle').textContent = title;
  $('resultScore').textContent = score;
  $('statCorrect').textContent = `${gameState.correctCount}/${totalAsked}`;
  $('statStreak').textContent = gameState.maxStreak;
  $('statAvgTime').textContent = (gameState.totalTime / (totalAsked || 1)).toFixed(1) + 'ث';

  // Label the retry button with the round it will actually replay
  const retryBtn = $('btnRetry');
  if (retryBtn) retryBtn.textContent = `🔄 ${replayLabel()}`;

  const reviewBtn = $('btnReview');
  if (reviewBtn) {
    const n = gameState.mistakes.length;
    reviewBtn.style.display = n ? 'flex' : 'none';
    reviewBtn.textContent = `📝 مراجعة الأخطاء (${n})`;
  }

  const newRecordEl = $('newRecord');
  if (isNewRecord && score > 0) {
    newRecordEl.classList.add('visible');
    if (!gameState.unlocked.length) audio.play('record');
    spawnParticles(20, '#FFD700');
    spawnParticles(15, '#FF6B35');
  } else {
    newRecordEl.classList.remove('visible');
  }

  // Every mode has its own board now, so every mode can show a target to beat
  const modeBestEl = $('modeBest');
  if (modeBestEl) {
    if (!scored) {
      modeBestEl.textContent = '🎯 جولة تدريب — لم تُسجَّل';
      modeBestEl.classList.add('visible');
    } else if (!isNewRecord && prevBest > 0) {
      modeBestEl.textContent = `🏅 أفضل نتيجة لك: ${prevBest}`;
      modeBestEl.classList.add('visible');
    } else {
      modeBestEl.classList.remove('visible');
    }
  }

  showScreen('resultsScreen');
  if (releasePendingWorker) releasePendingWorker();
}

function replayLabel() {
  if (isArcadeMode(gameState.mode)) return `${MODE[gameState.mode].label} مرة أخرى`;
  if (gameState.mode === 'daily') return 'جولة تدريب';
  const d = DIFFICULTY[gameState.difficulty];
  return `العب مرة أخرى (${d.label})`;
}

// Replays the round the player just finished, in place. This used to drop them
// on the main menu, which broke the die-and-retry loop that survival and
// time-attack are built around.
function replayRound() {
  audio.play('click');
  if (gameState.mode === 'daily') {
    gameState.dailyPractice = true;
    gameState.dailyKey = Storage.getDailyKey();
  }
  startGameNow();
}

// ============================================================
// MISTAKE REVIEW
// ============================================================
function renderReview() {
  const list = $('reviewList');
  if (!list) return;
  list.innerHTML = '';
  gameState.mistakes.forEach(m => {
    const cc = categoriesMeta[m.cat] || { icon: '❓', label: m.cat };
    const item = document.createElement('div');
    item.className = 'review-item';
    const chosen = m.chosen === null ? '⏱️ انتهى الوقت' : m.chosen;
    const addLine = (cls, text) => {
      const div = document.createElement('div');
      div.className = cls;
      div.textContent = text;
      item.appendChild(div);
    };
    addLine('review-question', `${cc.icon} ${m.q}`);
    addLine('review-wrong', `إجابتك: ${chosen}`);
    addLine('review-correct', `الصحيح: ${m.correct}`);
    if (m.e) addLine('review-explanation', `💡 ${m.e}`);
    list.appendChild(item);
  });
}

function showReview() {
  audio.play('click');
  renderReview();
  showScreen('reviewScreen');
}

function backToResults() {
  audio.play('click');
  showScreen('resultsScreen');
}

function backToStart() {
  audio.play('click');
  saveOpenDailyQuestion();
  gameState.exitArmed = false;
  clearTimeout(gameState.exitTimer);
  questionClock.stop();
  roundClock.stop();
  hidePause();
  Round.set(PHASE.IDLE);
  refreshStartScreen();
  showScreen('startScreen');
}

// Leaving mid-round discards all progress, so require a confirming second
// press within 2s instead of quitting on a single stray Esc / home tap.
function requestExit() {
  if (Round.phase === PHASE.PAUSED) return quitFromPause();
  if (inRound() && !gameState.exitArmed) {
    audio.play('click');
    gameState.exitArmed = true;
    showToast('اضغط مجدداً للخروج من الجولة', 'wrong');
    clearTimeout(gameState.exitTimer);
    gameState.exitTimer = setTimeout(() => { gameState.exitArmed = false; }, 2000);
    return;
  }
  backToStart();
}

// ============================================================
// ACHIEVEMENTS
// ============================================================
function tryUnlock(id) {
  if (Storage.unlockAchievement(id)) {
    const ach = ACHIEVEMENTS.find(a => a.id === id);
    if (ach) gameState.unlocked.push(ach);
  }
}

// One round can unlock several at once. They used to be toasts, each replacing
// the last, so the player only ever saw the final one.
function renderUnlocked() {
  const box = $('newAchievements');
  const list = gameState.unlocked;
  box.replaceChildren();
  box.classList.toggle('visible', list.length > 0);
  if (!list.length) return;
  audio.play('achieve');
  const title = document.createElement('div');
  title.className = 'new-achievements-title';
  title.textContent = list.length === 1 ? 'إنجاز جديد' : `إنجازات جديدة (${list.length})`;
  const items = document.createElement('ul');
  list.forEach(a => {
    const li = document.createElement('li');
    li.append(gameIcon(`ach-${a.id}`, a.icon), a.label);
    items.appendChild(li);
  });
  box.append(title, items);
}

function renderAchievements() {
  const list = $('achievementsList');
  if (!list) return;
  const unlocked = Storage.getAchievements();
  list.innerHTML = '';
  ACHIEVEMENTS.forEach(a => {
    const isUnlocked = unlocked.includes(a.id);
    const item = document.createElement('div');
    item.className = 'achievement-item' + (isUnlocked ? ' unlocked' : '');
    const icon = document.createElement('div');
    icon.className = 'achievement-icon';
    icon.setAttribute('aria-hidden', 'true');
    // Locked badges show the art greyed out under a padlock, so a player can
    // see what they are working towards.
    icon.appendChild(gameIcon(`ach-${a.id}`, isUnlocked ? a.icon : '🔒'));
    if (!isUnlocked) {
      const lock = document.createElement('span');
      lock.className = 'achievement-lock';
      lock.textContent = '🔒';
      icon.appendChild(lock);
    }
    const info = document.createElement('div');
    info.className = 'achievement-info';
    const label = document.createElement('div');
    label.className = 'achievement-label';
    label.textContent = a.label;
    const desc = document.createElement('div');
    desc.className = 'achievement-desc';
    desc.textContent = a.desc;
    info.append(label, desc);
    item.append(icon, info);
    list.appendChild(item);
  });

  $('achievementsCount').textContent = `${unlocked.length} / ${ACHIEVEMENTS.length}`;
}

function showAchievements() {
  audio.play('click');
  renderAchievements();
  showScreen('achievementsScreen');
}

// ============================================================
// HISTORY
// ============================================================
function renderHistory() {
  const list = $('historyList');
  if (!list) return;
  const history = Storage.getHistory();
  list.innerHTML = '';
  if (!history.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'لم تلعب أي جولة بعد';
    list.appendChild(empty);
    return;
  }
  history.forEach(h => {
    const d = new Date(h.date);
    const dateStr = `${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    let modeLabel;
    if (h.mode === 'daily') {
      modeLabel = '📅 يومي';
    } else if (isArcadeMode(h.mode)) {
      modeLabel = `${MODE[h.mode].icon} ${MODE[h.mode].label}`;
    } else {
      const diff = DIFFICULTY[h.difficulty];
      modeLabel = diff ? `${diff.icon} ${diff.label}` : (MODE[h.mode]?.label || '');
      const cc = h.category && h.category !== 'all' ? categoriesMeta[h.category] : null;
      if (cc) modeLabel = `${cc.icon} ${cc.label} • ${modeLabel}`;
    }
    const item = document.createElement('div');
    item.className = 'history-item';
    const score = document.createElement('div');
    score.className = 'history-score';
    score.textContent = h.score;
    const info = document.createElement('div');
    info.className = 'history-info';
    const mode = document.createElement('div');
    mode.className = 'history-mode';
    mode.textContent = modeLabel;
    const meta = document.createElement('div');
    meta.className = 'history-meta';
    meta.textContent = `${h.correct}/${h.total} • سلسلة ${h.maxStreak} • ${dateStr}`;
    info.append(mode, meta);
    item.append(score, info);
    list.appendChild(item);
  });
}

function showHistory() {
  audio.play('click');
  renderHistory();
  showScreen('historyScreen');
}

// ============================================================
// SETTINGS
// ============================================================
function showSettings() {
  audio.play('click');
  $('settingMute').checked = Storage.isMuted();
  $('settingMotion').checked = Storage.isReducedMotion();
  applyVolume(Storage.getVolume());
  renderKeybinds();
  showScreen('settingsScreen');
}

function resetAllData() {
  if (!confirm('سيتم حذف كل بياناتك (النتائج والإنجازات والإعدادات). هل أنت متأكد؟')) return;
  Storage.resetAll();
  keybinds = { ...DEFAULT_KEYS };
  refreshStartScreen();
  applyTheme('night');
  applyMute(false);
  applyVolume(70);
  applyReducedMotion(false);
  renderKeybinds();
  showToast('✅ تم حذف البيانات', 'success');
}

// ---- key rebinding ----
function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  const named = { Escape: 'Esc', Enter: 'Enter', Space: 'Space', Tab: 'Tab', Backspace: '⌫' };
  return named[code] || code;
}

function renderKeybinds() {
  const list = $('keybindList');
  if (!list) return;
  list.innerHTML = '';
  KEY_ACTIONS.forEach(action => {
    const row = document.createElement('div');
    row.className = 'keybind-row';
    const label = document.createElement('span');
    label.textContent = action.label;
    const btn = document.createElement('button');
    btn.className = 'keybind-btn' + (listeningFor === action.id ? ' listening' : '');
    btn.id = `keybind-${action.id}`;
    btn.textContent = listeningFor === action.id ? 'اضغط مفتاحاً…' : keyLabel(keybinds[action.id]);
    btn.setAttribute('aria-label', `${action.label}: ${keyLabel(keybinds[action.id])} — اضغط للتغيير`);
    btn.onclick = () => startListening(action.id);
    row.append(label, btn);
    list.appendChild(row);
  });
}

function startListening(actionId) {
  audio.play('click');
  listeningFor = listeningFor === actionId ? null : actionId;
  renderKeybinds();
  if (listeningFor) $(`keybind-${listeningFor}`)?.focus({ preventScroll: true });
}

// Returns true when the keypress was consumed by the rebinding UI.
function captureKeybind(e) {
  if (!listeningFor) return false;
  e.preventDefault();
  const code = e.code;
  if (code === 'Escape') { listeningFor = null; renderKeybinds(); return true; }
  // 1-4 stay reserved for answer selection, which is positional.
  if (/^(Digit|Numpad)[1-4]$/.test(code)) {
    showToast('المفاتيح 1-4 محجوزة لاختيار الإجابة', 'wrong');
    return true;
  }
  const clash = Object.keys(keybinds).find(k => k !== listeningFor && keybinds[k] === code);
  if (clash) {
    showToast(`المفتاح ${keyLabel(code)} مستخدم بالفعل`, 'wrong');
    const btn = $(`keybind-${listeningFor}`);
    btn?.classList.add('conflict');
    setTimeout(() => btn?.classList.remove('conflict'), 800);
    return true;
  }
  keybinds[listeningFor] = code;
  Storage.setKeybinds(keybinds);
  listeningFor = null;
  renderKeybinds();
  audio.play('click');
  return true;
}

function resetKeybinds() {
  audio.play('click');
  keybinds = { ...DEFAULT_KEYS };
  listeningFor = null;
  Storage.setKeybinds(keybinds);
  renderKeybinds();
  showToast('✅ استُعيدت الاختصارات الافتراضية', 'success');
}

function loadKeybinds() {
  const saved = Storage.getKeybinds();
  keybinds = { ...DEFAULT_KEYS };
  Object.keys(DEFAULT_KEYS).forEach(k => {
    if (typeof saved[k] === 'string' && saved[k]) keybinds[k] = saved[k];
  });
}

// ============================================================
// SHARE
// ============================================================
function shareResult() {
  audio.play('click');
  const modeLbl = gameState.mode === 'daily' || isArcadeMode(gameState.mode)
    ? MODE[gameState.mode].label
    : DIFFICULTY[gameState.difficulty].label;
  const cc = gameState.mode === 'category' && gameState.category !== 'all'
    ? categoriesMeta[gameState.category] : null;
  const totalAsked = isArcadeMode(gameState.mode) ? gameState.answeredCount : gameState.questionsCount;
  const text = `🏜️ تحدي العقول - مسابقة ثقافية\n` +
    `الوضع: ${modeLbl}\n` +
    (cc ? `الفئة: ${cc.label}\n` : '') +
    `⭐ النتيجة: ${gameState.score} نقطة\n` +
    `✅ الإجابات الصحيحة: ${gameState.correctCount}/${totalAsked}\n` +
    `🔥 أطول سلسلة: ${gameState.maxStreak}\n` +
    `⏱️ متوسط الوقت: ${(gameState.totalTime / (totalAsked || 1)).toFixed(1)} ثانية\n` +
    `هل تستطيع تحطيم رقمي؟ 💪`;

  if (navigator.share) {
    navigator.share({ title: 'تحدي العقول', text }).catch(() => copyToClipboard(text));
  } else {
    copyToClipboard(text);
  }
}

function copyToClipboard(text) {
  const onSuccess = () => showToast('✅ تم نسخ النتيجة!', 'success');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(onSuccess).catch(() => fallbackCopy(text, onSuccess));
  } else {
    fallbackCopy(text, onSuccess);
  }
}

// execCommand('copy') returns false far more often than it throws — Safari
// and iOS refuse it routinely. Ignoring the return value meant the player got
// "copied!" over an empty clipboard and pasted nothing.
function fallbackCopy(text, cb) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length); // iOS ignores select() on its own
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { copied = false; }
  document.body.removeChild(ta);
  if (copied) cb && cb();
  else showToast('⚠️ تعذّر النسخ — انسخ النتيجة يدوياً', 'wrong');
}

// ============================================================
// VISUAL EFFECTS
// ============================================================
function showBonusPopup(text, type = '') {
  const popup = $('bonusPopup');
  const base = 'bonus-popup' + (type ? ' ' + type : '');
  popup.textContent = text;
  popup.className = base + ' visible';
  clearTimeout(showBonusPopup._hide);
  clearTimeout(showBonusPopup._clear);
  showBonusPopup._hide = setTimeout(() => popup.className = base + ' hide', 600);
  showBonusPopup._clear = setTimeout(() => popup.className = base, 1000);
}

function spawnParticles(count, color) {
  if (motionReduced()) return;
  const container = $('particles');
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.background = color;
    p.style.left = (40 + Math.random() * 20) + '%';
    p.style.top = (40 + Math.random() * 20) + '%';
    p.style.boxShadow = `0 0 6px ${color}`;
    const dx = (Math.random() - 0.5) * 300;
    const dy = (Math.random() - 0.5) * 300;
    const duration = 600 + Math.random() * 600;
    p.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(0)`, opacity: 0 }
    ], { duration, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' });
    container.appendChild(p);
    setTimeout(() => p.remove(), duration);
  }
}

// The streak pill's flame grows at 3, 5 and 10 in a row.
function setStreakFlame(streak) {
  const tier = streak >= 10 ? 3 : streak >= 5 ? 2 : 1;
  const pill = $('streakDisplay');
  if (pill) pill.dataset.tier = tier;
  const img = $('streakFlame');
  // After a failed load the fallback emoji has replaced the image.
  if (img instanceof HTMLImageElement) {
    const src = `${FX_DIR}flame-${tier}.webp`;
    if (!img.src.endsWith(src)) img.src = src;
  }
}

// Centre of an element in viewport pixels, or the screen centre.
function originOf(el) {
  if (!el) return { x: innerWidth / 2, y: innerHeight / 2 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Gold stars burst out of the right answer.
function spawnSparkles(el, count) {
  if (motionReduced()) return;
  const container = $('particles');
  const { x, y } = originOf(el);
  for (let i = 0; i < count; i++) {
    const p = document.createElement('img');
    p.className = 'fx-sprite';
    p.src = `${FX_DIR}${i % 3 ? 'star' : 'sparkle'}.webp`;
    p.alt = '';
    p.setAttribute('aria-hidden', 'true');
    const size = 14 + Math.random() * 18;
    p.style.width = p.style.height = size + 'px';
    p.style.left = (x - size / 2) + 'px';
    p.style.top = (y - size / 2) + 'px';
    const a = Math.random() * Math.PI * 2;
    const d = 60 + Math.random() * 110;
    const rot = (Math.random() - 0.5) * 360;
    const duration = 700 + Math.random() * 500;
    p.animate([
      { transform: 'translate(0,0) scale(0.3) rotate(0deg)', opacity: 0 },
      { transform: `translate(${Math.cos(a) * d * 0.6}px, ${Math.sin(a) * d * 0.6}px) scale(1.1) rotate(${rot / 2}deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 30}px) scale(0.4) rotate(${rot}deg)`, opacity: 0 }
    ], { duration, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' });
    container.appendChild(p);
    setTimeout(() => p.remove(), duration);
  }
}

// Sand trickles off a wrong answer and falls away.
function spawnSand(el, count) {
  if (motionReduced()) return;
  const container = $('particles');
  const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 50, width: 100, bottom: innerHeight / 2 };
  const tones = ['#C9A36B', '#D9B98A', '#A9824E', '#E6CFA3'];
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle sand';
    const size = 3 + Math.random() * 4;
    p.style.width = p.style.height = size + 'px';
    p.style.background = tones[i % tones.length];
    p.style.left = (r.left + Math.random() * r.width) + 'px';
    p.style.top = (r.bottom - 6) + 'px';
    const dx = (Math.random() - 0.5) * 60;
    const dy = 80 + Math.random() * 120;
    const duration = 700 + Math.random() * 600;
    p.animate([
      { transform: 'translate(0,0)', opacity: 0.95 },
      { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 }
    ], { duration, easing: 'cubic-bezier(0.55, 0.06, 0.68, 0.19)', delay: Math.random() * 150, fill: 'backwards' });
    container.appendChild(p);
    setTimeout(() => p.remove(), duration + 200);
  }
}

// ============================================================
// KEYBOARD SUPPORT
// ============================================================
function onKeyDown(e) {
  // Ignore key auto-repeat: a held Enter must not skip questions, nor a
  // held answer key retrigger. Using e.code keeps shortcuts layout-agnostic
  // (works on Arabic and other non-QWERTY keyboards).
  if (e.repeat) return;
  // Ctrl+1, Cmd+T and friends belong to the browser, not to the round.
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (captureKeybind(e)) return;

  const code = e.code;
  const screen = gameState.screen;

  if (code === keybinds.mute) { toggleMute(); return; }
  if (code === keybinds.theme) { toggleTheme(); return; }

  if (code === keybinds.pause && (inRound() || Round.phase === PHASE.PAUSED)) {
    e.preventDefault();
    togglePause();
    return;
  }

  if (Round.phase === PHASE.PAUSED) {
    if (code === 'Enter' || code === 'Space') { e.preventDefault(); resumeGame(); }
    else if (code === keybinds.exit) quitFromPause();
    return;
  }

  if (screen === 'gameScreen') {
    if (Round.phase === PHASE.AWAITING) {
      let num = NaN;
      if (code.startsWith('Digit')) num = parseInt(code.slice(5));
      else if (code.startsWith('Numpad')) num = parseInt(code.slice(6));
      if (num >= 1 && num <= 4) {
        const btns = document.querySelectorAll('.answer-btn');
        if (btns[num - 1] && !btns[num - 1].disabled) selectAnswer(num - 1);
        return;
      }
      if (code === keybinds.fifty) { useFifty(); return; }
    } else if (Round.phase === PHASE.REVEALING) {
      // Time-attack auto-advances; a manual advance would skip a question
      if ((code === keybinds.next || code === 'Space') && gameState.mode !== 'timeattack') {
        e.preventDefault();
        advanceQuestion();
        return;
      }
    }
  }

  if (code === keybinds.exit && screen !== 'startScreen') {
    if (screen === 'reviewScreen') backToResults();
    else if (screen === 'gameScreen') requestExit();
    else backToStart();
  }
}

// ============================================================
// ACTION DISPATCH
// ============================================================
// Buttons used to carry inline onclick handlers. That forced every interactive
// function onto `window` and, more importantly, made a strict CSP impossible —
// script-src 'self' rejects inline handlers outright. One delegated listener
// over data-action keeps the markup declarative and lets index.html ship the
// CSP it now has.
const ACTIONS = {
  toggleMute, toggleTheme, togglePause, requestExit,
  resumeGame, quitFromPause,
  chooseMode, chooseDifficulty,
  useFifty, advanceQuestion,
  replayRound, shareResult, showReview, backToResults,
  showAchievements, showHistory, showSettings, backToStart,
  resetKeybinds, resetAllData
};

function bindActions() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = ACTIONS[el.dataset.action];
    if (!fn) return;
    // Only the actions that take one — advanceQuestion's delay is deliberately
    // left undefined here so it keeps its default.
    fn(el.dataset.arg);
  });
}

// ============================================================
// START SCREEN
// ============================================================
function setModeLabel(id, text) {
  const btn = $(id);
  const label = btn?.querySelector('.mode-label');
  if (label) label.textContent = text;
}

function refreshStartScreen() {
  $('bestRecordValue').textContent = Storage.getBest();
  const dailyDone = Storage.isDailyDone();
  const dailyBtn = $('btnDaily');
  if (dailyBtn) {
    dailyBtn.classList.toggle('completed', dailyDone);
    setModeLabel('btnDaily', dailyDone ? `✅ تحدي اليوم (${Storage.getDailyScore()})` : 'تحدي اليوم');
  }
  const streak = Storage.getDailyStreak();
  const ds = $('dailyStreak');
  if (ds) {
    if (streak > 0) {
      ds.textContent = `🔥 ${streak} يوم متتالٍ`;
      ds.style.display = 'inline-block';
    } else {
      ds.style.display = 'none';
    }
  }

  // Surface arcade-mode personal bests on their buttons as a target to beat
  const survivalBest = Storage.getBoardBest('survival');
  setModeLabel('btnSurvival', survivalBest ? `البقاء (${survivalBest})` : 'البقاء');
  const timeBest = Storage.getBoardBest('timeattack');
  setModeLabel('btnTimeattack', timeBest ? `ضد الساعة (${timeBest})` : 'ضد الساعة');
}

// ============================================================
// INIT
// ============================================================
async function init() {
  // Apply persisted settings
  applyTheme(Storage.getTheme());
  applyReducedMotion(Storage.isReducedMotion());
  audio.setMuted(Storage.isMuted());
  audio.setVolume(Storage.getVolume() / 100);
  loadKeybinds();

  // The audio context can only be created inside a user gesture, and it used
  // to be created inside startGameNow — so every click in the menus before the
  // first round of a session was silent, which reads as a broken game.
  const unlockAudio = () => {
    audio.init();
    audio.setVolume(Storage.getVolume() / 100);
    audio.setMuted(Storage.isMuted());
    audio.resume();
  };
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });

  // Everything interactive is wired before the question bank is awaited. It used
  // to come after, which left every button dead on a slow connection and, worse,
  // registered the service worker from a 'load' listener added after 'load'.
  registerServiceWorker();
  bindActions();
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('popstate', onPopState);
  window.addEventListener('pagehide', saveOpenDailyQuestion);

  // A round should never keep burning the clock while the player is in another
  // app or tab; rAF stops there anyway, so without this the countdown would
  // simply jump on return.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (inRound()) pauseGame(); }
    else audio.resume();
  });

  // Image 'error' events don't bubble, so listen in the capture phase. Icons
  // in the static HTML may have failed before this ran: sweep those too.
  document.addEventListener('error', restoreIconFallback, true);
  document.querySelectorAll('img.gi').forEach((img) => {
    if (img.complete && img.naturalWidth === 0) restoreIconFallback({ target: img });
  });

  if (typeof Scene !== 'undefined' && Scene.init) Scene.init();

  refreshStartScreen();
  applyMute(Storage.isMuted());
  applyVolume(Storage.getVolume());

  // Settings inputs
  $('settingMute')?.addEventListener('change', (e) => applyMute(e.target.checked));
  $('settingMotion')?.addEventListener('change', (e) => applyReducedMotion(e.target.checked));
  $('settingVolume')?.addEventListener('input', (e) => applyVolume(Number(e.target.value)));

  await loadQuestions();
}

// A waiting worker is only allowed to take over between rounds — activating
// mid-round would delete the cache the running page is still served from.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      const release = () => {
        if (reg.waiting && !inRound()) reg.waiting.postMessage('skip-waiting');
      };
      reg.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', release);
      });
      releasePendingWorker = release;
      release();
    } catch { /* the game still plays online without a worker */ }
  };
  // Waits for 'load' so precaching does not compete with the first paint, but
  // never assumes 'load' is still to come.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

window.addEventListener('DOMContentLoaded', init);
