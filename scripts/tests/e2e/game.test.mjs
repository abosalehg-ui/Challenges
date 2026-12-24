// ============================================================
// Browser tests — the failures unit tests cannot see: wiring order, the
// service worker, layout, keyboard and history. Needs Playwright (see README).
// ============================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2'
};

// `delay` holds back the question bank; `patch` rewrites a file as it is
// served, which is how a new release is simulated.
async function serve({ delay = 0, patch = {}, maxAge = 0 } = {}) {
  const site = { delay, patch };
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(req.url.split('?')[0]);
    if (path.endsWith('/')) path += 'index.html';
    try {
      let body = await readFile(join(root, normalize(path)));
      if (site.patch[path]) body = site.patch[path](body.toString());
      if (path === '/data/questions.json' && site.delay) await new Promise(r => setTimeout(r, site.delay));
      res.writeHead(200, {
        'content-type': TYPES[extname(path)] || 'text/plain',
        'cache-control': maxAge ? `max-age=${maxAge}` : 'no-store'
      });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, r));
  site.url = `http://localhost:${server.address().port}/`;
  site.close = () => { server.closeAllConnections(); server.close(); };
  return site;
}

let browser, site;
before(async () => { [browser, site] = await Promise.all([chromium.launch(), serve()]); });
after(async () => { await browser.close(); site.close(); });

async function open(t, { url = site.url, workers = false, size = [390, 844], ready = true } = {}) {
  const context = await browser.newContext({
    viewport: { width: size[0], height: size[1] },
    serviceWorkers: workers ? 'allow' : 'block',
    reducedMotion: 'reduce'
  });
  t.after(() => context.close());
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.goto(url);
  if (ready) await page.waitForFunction(() => allQuestions.length > 0);
  return page;
}
const awaiting = (page) => page.waitForFunction(() => Round.phase === 'awaiting');
const answer = (page, right = true) => page.evaluate((right) => {
  const c = gameState.questions[gameState.currentQ].c;
  selectAnswer(right ? c : (c + 1) % 4);
}, right);
const start = async (page, mode) => {
  await page.click(`[data-action=chooseMode][data-arg=${mode}]`);
  await awaiting(page);
};
const playOut = async (page, rounds) => {
  for (let i = 0; i < rounds; i++) {
    await awaiting(page);
    await answer(page);
    await page.evaluate(() => advanceQuestion(1));
  }
  await page.waitForFunction(() => gameState.screen === 'resultsScreen');
};

test('the service worker registers even when questions arrive after load, and the game then runs offline', async (t) => {
  const slow = await serve({ delay: 800 });
  t.after(slow.close);
  const page = await open(t, { url: slow.url, workers: true });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  slow.close();
  await page.reload();
  await page.waitForFunction(() => allQuestions.length > 0);
  await start(page, 'survival');
});

test('a release is precached from the server, not from stale HTTP cache', async (t) => {
  const host = await serve({ maxAge: 600 });
  t.after(host.close);
  const page = await open(t, { url: host.url, workers: true });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  host.patch['/sw.js'] = s => s.replace(/mind-challenge-v\d+/, 'mind-challenge-next');
  host.patch['/js/game.js'] = s => s + '\nwindow.NEW_RELEASE = true;';
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true));
  // Polled inside the page: waitForFunction would take the promise as truthy.
  await page.evaluate(async () => {
    const swapped = async () => (await caches.keys()).join() === 'mind-challenge-next';
    while (!(await swapped())) await new Promise(r => setTimeout(r, 50));
  });
  await page.reload();
  assert.equal(await page.evaluate(() => window.NEW_RELEASE), true);
});

test('a tap made while the questions are still loading starts the round', async (t) => {
  const slow = await serve({ delay: 700 });
  t.after(slow.close);
  const page = await open(t, { url: slow.url, ready: false });
  await start(page, 'survival');
});

test('a perfect hard round finishes and lists every achievement it unlocked', async (t) => {
  const page = await open(t);
  await page.click('#btnClassic');
  await page.click('[data-arg=hard]');
  await playOut(page, 20);
  assert.ok(await page.locator('#newAchievements li').count() >= 8);
  assert.deepEqual(page.errors, []);
});

test('leaving the daily challenge resumes it with the clock where it was', async (t) => {
  const page = await open(t);
  await start(page, 'daily');
  await answer(page);
  await page.click('[data-action=advanceQuestion]');
  await awaiting(page);
  const before = await page.evaluate(() => ({ q: gameState.questions[1]._id, score: gameState.score }));
  await page.waitForTimeout(1200);
  await page.click('#btnPause');
  await page.click('[data-action=quitFromPause]');
  await page.reload();
  await page.waitForFunction(() => allQuestions.length > 0);
  await start(page, 'daily');
  const now = await page.evaluate(() => ({
    q: gameState.questions[gameState.currentQ]._id, score: gameState.score,
    left: questionClock.left, practice: gameState.dailyPractice
  }));
  assert.equal(now.q, before.q);
  assert.equal(now.score, before.score);
  assert.equal(now.practice, false);
  assert.ok(now.left < 14.2, `clock was refilled: ${now.left}`);
  await playOut(page, 9);
  assert.equal(await page.evaluate(() => Storage.isDailyDone()), true);
  await page.click('#btnRetry');
  await awaiting(page);
  assert.equal(await page.evaluate(() => gameState.dailyPractice), true);
});

test('a daily round that crosses midnight counts for the day it began', async (t) => {
  const page = await open(t);
  const result = await page.evaluate(() => {
    localStorage.setItem('quiz_daily_last', '2027-01-09');
    localStorage.setItem('quiz_daily_streak', '5');
    Object.assign(gameState, { mode: 'daily', dailyPractice: false, dailyKey: '2027-01-10' });
    startGameNow();
    endGame();
    return [Storage.get('quiz_daily_last'), Storage.get('quiz_daily_streak')];
  });
  assert.deepEqual(result, ['2027-01-10', 6]);
});

test('an abandoned key rebind does not swallow answers, nor do browser shortcuts give them', async (t) => {
  const page = await open(t);
  await page.click('[data-action=showSettings]');
  await page.click('#keybind-fifty');
  await page.click('#settingsScreen [data-action=backToStart]');
  await start(page, 'survival');
  await page.keyboard.press('Control+1');
  assert.equal(await page.evaluate(() => Round.phase), 'awaiting');
  await page.keyboard.press('1');
  assert.equal(await page.evaluate(() => Round.phase), 'revealing');
});

test('settings switches work from the keyboard and answers are announced', async (t) => {
  const page = await open(t);
  await page.click('[data-action=showSettings]');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'settingMute');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => Storage.isMuted()), true);
  await page.click('#settingsScreen [data-action=backToStart]');
  await start(page, 'survival');
  await answer(page, false);
  assert.match(await page.textContent('#answerStatus'), /^إجابة خاطئة\. الصحيح: /);
});

test('the back button pauses a round, resumes a paused one, and leaves menus one level', async (t) => {
  const page = await open(t);
  await start(page, 'survival');
  await page.goBack();
  assert.equal(await page.evaluate(() => Round.phase), 'paused');
  await page.goBack();
  assert.equal(await page.evaluate(() => Round.phase), 'awaiting');
  await page.click('#btnPause');
  await page.click('[data-action=quitFromPause]');
  await page.click('[data-action=showHistory]');
  await page.goBack();
  assert.equal(await page.evaluate(() => gameState.screen), 'startScreen');
});

test('damaged saves do not strand a finished round', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    for (const k of ['quiz_history', 'quiz_achievements', 'quiz_recent_questions']) localStorage.setItem(k, '{"a":1}');
    localStorage.setItem('quiz_best_modes', '"x"');
  });
  await start(page, 'survival');
  await answer(page, false);
  await page.click('[data-action=advanceQuestion]');
  await page.waitForFunction(() => gameState.screen === 'resultsScreen');
  assert.deepEqual(page.errors, []);
});

for (const size of [[320, 568], [360, 640], [360, 740], [375, 667], [390, 844]]) {
  test(`every question fits ${size.join('x')}: score clear of the top bar, "next" reachable`, async (t) => {
    const page = await open(t, { size });
    await start(page, 'survival');
    const bad = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const out = { score: 0, next: 0, wide: 0 };
      for (const q of allQuestions) {
        Object.assign(gameState, { questions: [q], currentQ: 0, eliminated: false });
        showQuestion();
        for (const answered of [false, true]) {
          if (answered) selectAnswer(q.c);
          const bar = box('.top-bar'), score = box('.score-display');
          // Clipped by the scroll area above it is fine; under the buttons is not.
          const top = Math.max(score.top, box('.game-container').top);
          if (score.bottom > top && top < bar.bottom) out.score++;
        }
        if (box('.explanation-next').bottom > innerHeight) out.next++;
        if (document.documentElement.scrollWidth > innerWidth) out.wide++;
      }
      return out;
    });
    assert.deepEqual(bad, { score: 0, next: 0, wide: 0 });
  });
}
