#!/usr/bin/env node
/*
 * Tidepool Catch end-to-end checks in Chromium (Playwright).
 *   - Keyboard-only: reach a level, play, jump, pause on Escape, resume.
 *   - Pause when the window loses focus or the tab is hidden.
 *   - Keys: one quick arrow tap is a clear step; holding walks smoothly.
 *   - Mouse and touch: a click or tap walks the crab there, drag moves it,
 *     a tap on the crab jumps (phone size, touch enabled).
 *   - Missed shells sink out of play; tags never overlap and labels never
 *     cover a tag; combo bursts; level card; score count-up.
 *   - Choose a level fits the screen at Chromebook size.
 *   - Teacher guide: linked from the footer, axe-clean, no sideways scroll.
 *   - Reduced motion (from the OS setting): no screen shake.
 *   - Practice speed: slower shells.
 *   - Sound and Music toggles: music is off by default.
 *   - Review: every miss shows fraction bars and the reason from the answer key.
 *   - High scores: 3-letter names, validation, table.
 *   - axe-core WCAG A/AA on every screen at Chromebook, desktop and phone
 *     sizes, and no horizontal scrolling at 390px and 320px.
 *   - Frame rate with the CPU slowed 4x (a school Chromebook stand-in).
 * Saves screenshots to docs/screenshots/.
 *
 * Usage: npm run e2e   (needs Playwright with Chromium, and axe-core)
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const http = require("http");
const ROOT = path.resolve(__dirname, "..");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp" };
/* A tiny static server, so the test runs the page the way a school web host would. */
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
let URL = "";
const SHOTS = path.join(ROOT, "docs", "screenshots");
fs.mkdirSync(SHOTS, { recursive: true });
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const F = require(path.join(ROOT, "js", "fractions.js"));

let failures = 0, passes = 0;
function check(ok, label, detail) {
  if (ok) { passes++; console.log(`  pass  ${label}`); }
  else { failures++; console.log(`  FAIL  ${label}${detail ? "  " + detail : ""}`); }
}

const SIZES = {
  chromebook: { viewport: { width: 1366, height: 657 }, deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1920, height: 969 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 750 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  phoneLandscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  narrow: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
};

async function open(browser, size, extra = {}) {
  const ctx = await browser.newContext({ ...SIZES[size], ...extra });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__tidepool && window.__tidepool.renderer);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

async function axe(page, label) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
  const v = res.violations;
  check(v.length === 0, `axe: ${label}`, v.map((x) => `${x.id} (${x.nodes.length}) ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join("; ")}`).join(", "));
}
async function noHScroll(page, label) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(over <= 0, `no horizontal scroll: ${label}`, `${over}px`);
}
const state = (page) => page.evaluate(() => {
  const t = window.__tidepool, r = t.round;
  return { mode: t.mode, screen: t.screen, dialog: document.querySelector("#pause-dialog").open,
    focus: document.activeElement && (document.activeElement.id || document.activeElement.textContent.trim().slice(0, 40)),
    crabX: r && r.crab.x, lift: r && r.crab.lift, practice: r && r.practice, phase: r && r.phase, time: r && r.time, W: t.renderer.W, k: t.renderer.k };
});

/* In-page helper bot: stands under shells that do NOT fit, so the review has
   "Not quite" entries, and lets the ones that fit sink, so it has misses. */
async function runMistakeBot(page, seconds) {
  await page.evaluate((secs) => new Promise((res) => {
    const T = window.__tidepool, Fr = window.TPFractions, end = performance.now() + secs * 1000;
    (function tick() {
      const r = T.round;
      if (!r || r.over || performance.now() > end) return res();
      const live = r.shells.filter((s) => !s.done && !s.carried && s.rest === 0);
      // Alternate: 2 seconds catching shells that fit, 2 seconds catching ones that do not.
      const wantBad = Math.floor(r.time / 2) % 2 === 1 && r.lives > 1;
      const pick = live.filter((s) => Fr.isMatch(r.rule, r.target, s.frac, r.basket) !== wantBad).sort((a, b) => b.y - a.y)[0];
      r.crab.x = pick ? Math.max(22, Math.min(r.W - 22, pick.x)) : 22;
      requestAnimationFrame(tick);
    })();
  }), seconds);
}
async function finishRound(page) {
  await page.evaluate(() => { const r = window.__tidepool.round; r.duration = r.time + 0.2; });
  await page.waitForFunction(() => window.__tidepool.mode === "over", null, { timeout: 5000 });
  await page.waitForTimeout(200);
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  URL = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch();

  /* ---------- 1. Keyboard only, Chromebook size ---------------------------- */
  console.log("Keyboard only (Chromebook 1366x657)");
  {
    const { ctx, page } = await open(browser, "chromebook");
    await page.screenshot({ path: path.join(SHOTS, "chromebook-title.png") });
    await axe(page, "title @1366");
    // Tab from the top: skip link, logo link, sound, music, then the first menu button.
    let reached = false;
    for (let i = 0; i < 8 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await page.evaluate(() => document.activeElement.textContent.trim().startsWith("Choose a level"));
    }
    check(reached, "Tab reaches Choose a level");
    await page.keyboard.press("Enter");
    check((await state(page)).screen === "levels", "Enter opens the level list");
    check((await state(page)).focus === "Choose a level", "focus moves to the level heading");
    await axe(page, "levels @1366");
    const fit = await page.evaluate(() => {
      const q = (sel) => document.querySelector(sel).getBoundingClientRect();
      return { panel: q("#screen-levels .tp-panel"), practice: q('#screen-levels [data-setting="practice"]').bottom, vh: innerHeight };
    });
    check(fit.panel.top >= 0 && fit.panel.bottom <= fit.vh && fit.practice <= fit.vh,
      `the whole Choose a level card fits at 1366x657 (bottom ${fit.panel.bottom.toFixed(0)} of ${fit.vh}px, Practice speed at ${fit.practice.toFixed(0)}px)`);
    await page.screenshot({ path: path.join(SHOTS, "chromebook-levels.png") });
    // Tab to "Play level 1".
    reached = false;
    for (let i = 0; i < 6 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await page.evaluate(() => document.activeElement.textContent.trim() === "Play level 1");
    }
    check(reached, "Tab reaches Play level 1");
    await page.keyboard.press("Enter");
    check((await state(page)).screen === "intro", "the round intro opens");
    await axe(page, "intro @1366");
    await page.keyboard.press("Tab");
    check(await page.evaluate(() => document.activeElement.id === "btn-start"), "Start round is the next stop");
    await page.keyboard.press("Enter");
    let s = await state(page);
    check(s.mode === "play" && s.phase === "countdown", "Enter starts the round with a countdown");
    check(s.W === 320 && s.k === 3, `whole-number pixel scale (W ${s.W}, k ${s.k})`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, "chromebook-level-card.png") });
    let x0 = s.crabX;
    // Six quick taps, as fast as a keyboard repeat.
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(1000);
    s = await state(page);
    const step = await page.evaluate(() => window.TPCore.STEP);
    check(Math.abs(s.crabX - x0 - 6 * step) < 1, `six quick ArrowRight taps take six clear steps (${x0.toFixed(0)} -> ${s.crabX.toFixed(0)}, ${6 * step} expected)`);
    await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(300);
    check(Math.abs((await state(page)).crabX - (s.crabX - step)) < 1, "one ArrowLeft tap takes one step back");
    x0 = (await state(page)).crabX;
    const held = await page.evaluate(() => new Promise((res) => {
      const r = window.__tidepool.round, xs = [];
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
      (function t() { xs.push(r.crab.x); if (xs.length < 25) requestAnimationFrame(t); else { window.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" })); res(xs); } })();
    }));
    const d = held.slice(2).map((x, i) => held[i + 1] - x);
    check(x0 - held[held.length - 1] > 30 && d.every((v) => v > 0), `holding ArrowLeft walks smoothly (${(x0 - held[held.length - 1]).toFixed(0)} art px in 25 frames, every frame moving)`);
    s = await state(page);
    await page.keyboard.down("a"); await page.waitForTimeout(400); await page.keyboard.up("a");
    const s2 = await state(page);
    check(s2.crabX < s.crabX - 20, "A moves the crab left");
    await page.keyboard.press("Space"); await page.waitForTimeout(120);
    check((await state(page)).lift > 3, "Space jumps");
    await page.waitForTimeout(3600);
    s = await state(page);
    check(s.phase === "play", "countdown hands over to play");
    // A single click on the play area walks the crab to that spot.
    const gbox = await page.locator("#game").boundingBox();
    await page.mouse.click(gbox.x + gbox.width * 0.8, gbox.y + gbox.height * 0.5);
    await page.waitForTimeout(1200);
    s = await state(page);
    check(Math.abs(s.crabX - s.W * 0.8) < 3, `one click walks the crab to the spot (${s.crabX.toFixed(0)}, wanted ${(s.W * 0.8).toFixed(0)})`);
    await page.mouse.click(gbox.x + gbox.width * 0.25, gbox.y + gbox.height * 0.3);
    await page.waitForTimeout(1300);
    s = await state(page);
    check(Math.abs(s.crabX - s.W * 0.25) < 3, `a second click walks it back (${s.crabX.toFixed(0)})`);
    await page.screenshot({ path: path.join(SHOTS, "chromebook-play.png") });
    // A missed shell sinks into the sand: no tag, never catchable, then gone.
    const missed = await page.evaluate(() => new Promise((res) => {
      const r = window.__tidepool.round, C = window.TPCore, R = window.__tidepool.renderer;
      const sh = { id: 777, x: r.crab.x > r.W / 2 ? 40 : r.W - 40, y: C.REST_Y - 3, frac: window.TPFractions.parse("1/2"), sprite: "shell_conch",
        speedJitter: 1, sway: 0, rest: 0, done: false, stolen: false, carried: false };
      r.shells.push(sh);
      const t0 = performance.now(); let tagGoneAtRest = null, catchable = false;
      (function t() {
        if (sh.rest > 0) {
          if (tagGoneAtRest == null) tagGoneAtRest = !R.frame.tags.some((g) => g.id === 777);
          if (C.canCatch(r, sh)) catchable = true;
        }
        if (sh.done || performance.now() - t0 > 3000) res({ done: sh.done, rested: sh.rest > 0 || sh.done, tagGoneAtRest, catchable, ms: performance.now() - t0 });
        else requestAnimationFrame(t);
      })();
    }));
    check(missed.rested && missed.tagGoneAtRest && !missed.catchable && missed.done && missed.ms < 1500,
      `a missed shell loses its tag, cannot be caught and sinks away (${missed.ms.toFixed(0)} ms)`);
    const scrollY = await page.evaluate(() => window.scrollY);
    await page.keyboard.press("ArrowDown"); await page.keyboard.press("Space");
    check((await page.evaluate(() => window.scrollY)) === scrollY, "game keys do not scroll the page");
    await page.keyboard.press("Escape");
    s = await state(page);
    check(s.mode === "paused" && s.dialog, "Escape pauses and opens the pause dialog");
    check(s.focus === "pause-title", "focus moves into the pause dialog");
    const tPaused = s.time; await page.waitForTimeout(500);
    check((await state(page)).time === tPaused, "time stands still while paused");
    await axe(page, "pause dialog @1366");
    await page.screenshot({ path: path.join(SHOTS, "chromebook-pause.png") });
    await page.keyboard.press("Escape");
    s = await state(page);
    check(s.mode === "play" && !s.dialog, "Escape again resumes");
    await page.keyboard.press("p");
    check((await state(page)).mode === "paused", "P also pauses");
    // Tab through the dialog to Resume: focus stays inside the dialog.
    let onResume = false;
    for (let i = 0; i < 6 && !onResume; i++) {
      await page.keyboard.press("Tab");
      onResume = await page.evaluate(() => document.activeElement.id === "btn-resume");
    }
    check(onResume, "Tab reaches Resume inside the dialog");
    await page.keyboard.press("Enter");
    check((await state(page)).mode === "play", "the Resume button resumes");

    // Window blur and hidden tab.
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    check((await state(page)).mode === "paused", "losing window focus pauses");
    await page.evaluate(() => document.querySelector("#btn-resume").click());
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
    check((await state(page)).mode === "paused", "hiding the tab pauses");
    check(await page.evaluate(() => /left the window/.test(document.querySelector("#pause-status").textContent)), "pause dialog says why it paused");
    await page.evaluate(() => { delete document.hidden; document.querySelector("#btn-resume").click(); });

    // Make some mistakes while watching every frame: tags never overlap and
    // labels never cover a tag.
    const watch = page.evaluate(() => new Promise((res) => {
      const R = window.__tidepool.renderer, L = window.TPLayout;
      let frames = 0, tagHits = 0, labelHits = 0, hudHits = 0, maxTags = 0, maxLabels = 0;
      const end = performance.now() + 8500;
      (function t() {
        const f = R.frame;
        maxTags = Math.max(maxTags, f.tags.length); maxLabels = Math.max(maxLabels, f.labels.length);
        f.tags.forEach((a, i) => {
          f.tags.slice(i + 1).forEach((b) => { if (L.overlaps(a, b, 1)) tagHits++; });
          f.labels.forEach((l) => { if (L.overlaps(a, l, 0)) labelHits++; });
          f.hud.forEach((h) => { if (L.overlaps(a, h, 0)) hudHits++; });
        });
        frames++;
        if (performance.now() < end && window.__tidepool.mode === "play") requestAnimationFrame(t);
        else res({ frames, tagHits, labelHits, hudHits, maxTags, maxLabels });
      })();
    }));
    await runMistakeBot(page, 9);
    const w = await watch;
    check(w.frames > 200 && w.tagHits === 0 && w.labelHits === 0 && w.hudHits === 0,
      `over ${w.frames} frames no tag overlaps a tag, a label or a sign (up to ${w.maxTags} tags and ${w.maxLabels} labels at once)`);
    // Combo burst at x3: five right catches in a row, then one more.
    const burst = await page.evaluate(() => new Promise((res) => {
      const r = window.__tidepool.round, C = window.TPCore, Fr = window.TPFractions;
      r.combo = 5; r.lives = 3;
      const f = r.rule === "equivalent" ? Fr.frac(r.target.n * 2, r.target.d * 2) : Fr.frac(r.target.d - 1 > r.target.n ? r.target.n + 1 : r.target.n, r.target.d);
      r.shells.push({ id: 778, x: r.crab.x, y: C.crabTop(r) - 4, frac: f, sprite: "shell_star", speedJitter: 1, sway: 0, rest: 0, done: false, stolen: false, carried: false });
      setTimeout(() => res({ bursts: window.__tidepool.renderer.bursts, joy: r.crab.joy > 0 || r.combo >= 6 }), 120);
    }));
    check(burst.bursts.some((b) => b === "COMBO x3"), `a combo burst shows at x3 (${burst.bursts.join(", ") || "none"})`);
    await page.screenshot({ path: path.join(SHOTS, "chromebook-combo.png") });
    await runMistakeBot(page, 1);
    await finishRound(page);
    const cu = await page.evaluate(() => { const el = document.querySelector(".tp-countup"); return el ? { start: +el.textContent, to: +el.getAttribute("data-to"), sr: el.nextElementSibling.textContent } : null; });
    await page.waitForTimeout(1700);
    const cuEnd = await page.evaluate(() => { const el = document.querySelector(".tp-countup"); return el ? +el.textContent : null; });
    check(cu && cu.start < cu.to && cuEnd === cu.to && +cu.sr === cu.to, `the score counts up to ${cu && cu.to}, and screen readers get the final number at once`);
    s = await state(page);
    check(s.screen === "review" && s.focus === "review-title", "the review opens and its heading has focus");
    const next = await page.evaluate(() => document.querySelector("#review-next-body").textContent.trim());
    check(next.length > 30 && /[.]$/.test(next), `the review gives one next step ("${next}")`);
    const review = await page.evaluate(() => {
      const items = [...document.querySelectorAll(".tp-miss")];
      return {
        count: items.length,
        items: items.map((li) => ({
          status: li.querySelector(".tp-miss__status").textContent.trim(),
          why: li.querySelector(".tp-miss__why").textContent.trim(),
          bars: [...li.querySelectorAll(".tp-bar svg")].map((svg) => ({ label: svg.getAttribute("aria-label"), parts: svg.querySelectorAll("rect").length }))
        })),
        log: window.__tidepool.round.review.map((e) => ({ kind: e.kind, rule: e.rule, t: e.target, s: e.shell, b: e.basket, sentence: e.sentence }))
      };
    });
    check(review.count > 0, `the review lists misses (${review.count})`);
    let agree = review.count === Math.min(12, review.log.length);
    review.items.forEach((it, i) => {
      const e = review.log[i];
      const expected = F.reviewEntry(e.kind, e.rule, e.t, e.s, e.b).sentence;
      if (it.why !== expected) agree = false;
      if (!it.bars.length || it.bars.some((b) => !b.label || b.parts < 2)) agree = false;
      if (!/^(Not quite|Missed)/.test(it.status)) agree = false;
    });
    check(agree, "each review item shows the answer-key reason, fraction bars with labels, and an icon plus words");
    await axe(page, "review with high score entry @1366");
    await page.screenshot({ path: path.join(SHOTS, "chromebook-review.png"), fullPage: true });

    // High score entry: validation, then save.
    const hasForm = await page.evaluate(() => !document.querySelector("#entry-form").hidden);
    check(hasForm, "a first score offers the high score form");
    if (hasForm) {
      await page.fill("#entry-name", "a1");
      await page.press("#entry-name", "Enter");
      check(await page.evaluate(() => !document.querySelector("#entry-error").hidden && document.querySelector("#entry-name").getAttribute("aria-invalid") === "true"),
        "a short name shows an error linked to the field");
      await page.fill("#entry-name", "");
      await page.type("#entry-name", "j7mx");
      check((await page.inputValue("#entry-name")) === "JMX", "the name field keeps 3 capital letters");
      await page.press("#entry-name", "Enter");
      check(await page.evaluate(() => /JMX is number 1/.test(document.querySelector("#entry-saved").textContent)), "the score is saved with its rank");
      await page.evaluate(() => [...document.querySelectorAll('#screen-review [data-go="scores"]')][0].click());
      check(await page.evaluate(() => [...document.querySelectorAll(".tp-board .tp-name")].some((n) => n.textContent === "JMX")), "the high score table shows the name");
      await axe(page, "high scores @1366");
      await page.screenshot({ path: path.join(SHOTS, "chromebook-scores.png") });
      await page.reload();
      await page.waitForFunction(() => window.__tidepool && window.__tidepool.renderer);
      check(await page.evaluate(() => window.__tidepool.scores.best(1) > 0), "scores survive a reload");
    }
    // Settings and how-to screens.
    await page.evaluate(() => document.querySelector('#screen-title [data-go="howto"]').click());
    await axe(page, "how to play @1366");
    await page.evaluate(() => document.querySelector('#screen-howto [data-go="title"]').click());
    await page.evaluate(() => document.querySelector('#screen-title [data-go="settings"]').click());
    await axe(page, "settings @1366");
    check(page.errors.length === 0, "no script errors", page.errors.join(" | "));
    await ctx.close();
  }

  /* ---------- 2. Sound and music ------------------------------------------- */
  console.log("\nSound and music");
  {
    const { ctx, page } = await open(browser, "desktop");
    const a = await page.evaluate(() => ({ sound: window.__tidepool.audio.soundOn, music: window.__tidepool.audio.musicOn,
      pressed: [document.querySelector("#btn-sound").getAttribute("aria-pressed"), document.querySelector("#btn-music").getAttribute("aria-pressed")] }));
    check(a.sound && !a.music && a.pressed[0] === "true" && a.pressed[1] === "false", "sound on, music off by default");
    await page.click("#btn-music");
    check(await page.evaluate(() => window.__tidepool.audio.musicPlaying), "Music toggle starts the browser-made tune");
    check(await page.evaluate(() => document.querySelector("#btn-music .tp-toggle__state").textContent === "On"), "the toggle shows On in words, not just color");
    await page.click("#btn-sound");
    check(await page.evaluate(() => !window.__tidepool.audio.soundOn && window.__tidepool.audio.musicPlaying), "Sound and Music switch separately");
    await page.evaluate(() => window.__tidepool.start(2));
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    check(await page.evaluate(() => !window.__tidepool.audio.musicPlaying), "music stops while paused");
    await page.keyboard.press("Escape");
    check(await page.evaluate(() => window.__tidepool.audio.musicPlaying), "music comes back on resume");
    await page.reload(); await page.waitForFunction(() => window.__tidepool && window.__tidepool.renderer);
    check(await page.evaluate(() => window.__tidepool.audio.musicOn && !window.__tidepool.audio.soundOn), "sound settings are remembered");
    // Desktop screenshots of a level 3 round.
    await page.evaluate(() => { window.__tidepool.settings.music = false; });
    await page.evaluate(() => window.__tidepool.start(3, 11));
    await page.waitForTimeout(9000);
    await page.screenshot({ path: path.join(SHOTS, "desktop-level3.png") });
    await runMistakeBot(page, 6);
    await finishRound(page);
    await page.screenshot({ path: path.join(SHOTS, "desktop-review-level3.png"), fullPage: true });
    await axe(page, "level 3 review @1920");
    check(page.errors.length === 0, "no script errors", page.errors.join(" | "));
    await ctx.close();
  }

  /* ---------- 3. Touch, phone size ---------------------------------------- */
  console.log("\nTouch (phone 390x750)");
  {
    const { ctx, page } = await open(browser, "phone");
    await page.screenshot({ path: path.join(SHOTS, "phone-title.png") });
    await axe(page, "title @390");
    await noHScroll(page, "title @390");
    await page.tap('#screen-title [data-go="levels"]');
    await noHScroll(page, "levels @390");
    await axe(page, "levels @390");
    await page.tap('[data-level="4"]');
    await page.tap("#btn-start");
    let s = await state(page);
    check(s.mode === "play", "tap starts a round");
    check(await page.evaluate(() => !document.querySelector("#touch-hint").hidden), "the touch hint shows in portrait");
    const box = await page.locator("#game").boundingBox();
    // Drag from left to right across the play area.
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const y = box.y + box.height + 60; // drag below the canvas, where the finger does not hide the shells
    await touch("touchStart", box.x + 30, y);
    for (let i = 1; i <= 10; i++) { await touch("touchMove", box.x + 30 + (box.width - 60) * i / 10, y); await page.waitForTimeout(30); }
    await page.waitForTimeout(400);
    const dragged = await state(page);
    await touch("touchEnd", 0, 0);
    check(dragged.crabX > s.W * 0.75, `dragging moves the crab across (x ${dragged.crabX.toFixed(0)} of ${s.W})`);
    await page.waitForTimeout(100);
    // A quick tap on the play area walks the crab there.
    await touch("touchStart", box.x + box.width * 0.3, box.y + box.height * 0.45);
    await touch("touchEnd", 0, 0);
    await page.waitForTimeout(1300);
    s = await state(page);
    check(Math.abs(s.crabX - s.W * 0.3) < 3 && s.lift === 0, `a tap walks the crab to that spot (${s.crabX.toFixed(0)}, wanted ${(s.W * 0.3).toFixed(0)})`);
    // A tap on the crab jumps.
    await touch("touchStart", box.x + s.crabX / s.W * box.width, box.y + 150 / 180 * box.height);
    await touch("touchEnd", 0, 0);
    await page.waitForTimeout(100);
    check((await state(page)).lift > 3, "a tap on the crab makes it jump");
    await page.waitForTimeout(700);
    await page.tap("#btn-jump");
    await page.waitForTimeout(80);
    check((await state(page)).lift > 3, "the big Jump button under the play area jumps");
    // A wrong catch says why, on screen and to screen readers.
    const why = await page.evaluate(() => new Promise((res) => {
      const r = window.__tidepool.round, C = window.TPCore, Fr = window.TPFractions;
      const bad = Fr.properFractions([2, 3, 4, 5, 6, 8]).find((f) => !Fr.isMatch(r.rule, r.target, f, r.basket) && !(r.rule === "sum" && !r.basket));
      r.lives = 3;
      r.shells.push({ id: 991, x: r.crab.x, y: C.crabTop(r) - 4, frac: bad || Fr.parse("1/3"), sprite: "shell_clam", speedJitter: 1, sway: 0, rest: 0, done: false, stolen: false, carried: false });
      setTimeout(() => res(document.querySelector("#announcer").textContent), 300);
    }));
    check(/^Not quite\. .+ is (more|less) than .+|plus .+ is .+, not .+/.test(why), `a wrong catch explains itself ("${why}")`);
    await page.waitForTimeout(6000);
    await page.screenshot({ path: path.join(SHOTS, "phone-play-level4.png") });
    await page.tap("#btn-pause");
    check((await state(page)).mode === "paused", "the Pause button pauses");
    await axe(page, "pause @390");
    await page.screenshot({ path: path.join(SHOTS, "phone-pause.png") });
    await page.tap("#btn-resume");
    await runMistakeBot(page, 6);
    await finishRound(page);
    await noHScroll(page, "review @390");
    await axe(page, "review @390");
    await page.screenshot({ path: path.join(SHOTS, "phone-review.png"), fullPage: true });
    check(page.errors.length === 0, "no script errors", page.errors.join(" | "));
    await ctx.close();
  }
  {
    // Level 1 on a phone held upright: at most 4 shells at once.
    const { ctx, page } = await open(browser, "phone");
    await page.evaluate(() => window.__tidepool.start(1, 5));
    const most = await page.evaluate(() => new Promise((res) => {
      let most = 0; const end = performance.now() + 14000;
      (function t() { const r = window.__tidepool.round; most = Math.max(most, r.shells.filter((s) => !s.done).length);
        if (performance.now() < end) requestAnimationFrame(t); else res({ most, cap: r.maxShells }); })();
    }));
    check(most.cap === 4 && most.most <= 4 && most.most >= 3, `level 1 on a phone in portrait shows at most 4 shells (most at once: ${most.most})`);
    await page.screenshot({ path: path.join(SHOTS, "phone-play-level1.png") });
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "phoneLandscape");
    await page.evaluate(() => window.__tidepool.start(1));
    await page.waitForTimeout(5000);
    const s = await state(page);
    const h = await page.evaluate(() => document.querySelector("#game").getBoundingClientRect().height);
    check(h >= 260, `landscape phone play area is ${h.toFixed(0)}px tall`);
    await page.screenshot({ path: path.join(SHOTS, "phone-landscape-play.png") });
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, "narrow");
    for (const screen of ["title", "levels", "howto", "settings", "scores"]) {
      await page.evaluate((sc) => { const b = document.querySelector(`[data-go="${sc}"]`); if (b) b.click(); }, screen);
      await noHScroll(page, `${screen} @320`);
    }
    await page.evaluate(() => window.__tidepool.start(2));
    await page.waitForTimeout(300);
    const s = await state(page);
    const cw = await page.evaluate(() => document.querySelector("#game").getBoundingClientRect().width);
    check(s.W >= 184 && s.W < 320 && cw <= 320, `narrow screens get a narrower world that fits (W ${s.W}, ${cw.toFixed(0)}px wide)`);
    await noHScroll(page, "play @320");
    await ctx.close();
  }

  /* ---------- 4. Reduced motion and practice speed ------------------------ */
  console.log("\nReduced motion and practice speed");
  {
    const { ctx, page } = await open(browser, "chromebook", { reducedMotion: "reduce" });
    check(await page.evaluate(() => window.__tidepool.settings.reducedMotion), "the OS reduced-motion setting turns on Reduce motion");
    await page.evaluate(() => window.__tidepool.start(1));
    await page.waitForTimeout(3300);
    // Force a wrong catch: drop a shell that does not fit right onto the crab.
    const shake = await page.evaluate(() => new Promise((res) => {
      const r = window.__tidepool.round, C = window.TPCore;
      r.shells.push({ id: 999, x: r.crab.x, y: C.crabTop(r) - 4, frac: window.TPFractions.parse("1/3"), sprite: "shell_clam",
        speedJitter: 1, sway: 0, rest: 0, done: false, stolen: false, carried: false });
      let max = 0, n = 0;
      (function t() { max = Math.max(max, window.__tidepool.renderer.shake); if (++n < 30) requestAnimationFrame(t); else res(max); })();
    }));
    const wrong = await page.evaluate(() => window.__tidepool.round.wrong);
    check(wrong > 0 && shake === 0, `no shake on a wrong catch (${wrong} wrong catches)`);
    await page.evaluate(() => { const r = window.__tidepool.round; r.duration = r.time + 0.2; });
    await page.waitForFunction(() => window.__tidepool.mode === "over");
    check(await page.evaluate(() => !document.querySelector(".tp-countup")), "under reduced motion the score shows at once, with no count-up");
    await page.evaluate(() => document.querySelector('#screen-review [data-go="levels"]').click());
    await page.check('#screen-levels [data-setting="practice"]');
    const speeds = await page.evaluate(() => {
      const C = window.TPCore;
      const fast = C.sinkSpeed(C.createRound({ level: 1, seed: 1 }));
      window.__tidepool.start(1);
      return { fast, slow: C.sinkSpeed(window.__tidepool.round), practice: window.__tidepool.round.practice };
    });
    check(speeds.practice && speeds.slow < speeds.fast * 0.7, `practice speed sinks slower (${speeds.slow.toFixed(1)} vs ${speeds.fast.toFixed(1)} art px/s)`);
    await ctx.close();
  }

  /* ---------- 5. Teacher guide ------------------------------------------- */
  console.log("\nTeacher guide");
  for (const size of ["chromebook", "phone", "narrow"]) {
    const { ctx, page } = await open(browser, size);
    const href = await page.evaluate(() => { const a = document.querySelector("#site-footer a[href='teacher.html']"); return a && a.textContent.trim(); });
    if (size === "chromebook") check(href === "Teacher guide", "the footer links to the teacher guide");
    const metaOf = (pg) => pg.evaluate(() => {
      const m = (sel) => { const el = document.querySelector(sel); return el && el.getAttribute("content"); };
      const foot = document.querySelector("footer");
      return { robots: m('meta[name="robots"]'), title: m('meta[property="og:title"]'), desc: m('meta[property="og:description"]'), image: m('meta[property="og:image"]'),
        card: m('meta[name="twitter:card"]'), studio: !!foot && /Tideline Learning Studio/.test(foot.textContent), teacher: !!(foot && foot.querySelector('a[href="teacher.html"]')) };
    });
    if (size === "chromebook") {
      const gm = await metaOf(page);
      check(gm.robots === "noindex" && gm.title && gm.desc && /og-image\.png$/.test(gm.image) && gm.card === "summary_large_image" && gm.studio && gm.teacher,
        "the game page has noindex, Open Graph title, description, and image, and a footer with the studio name and teacher link");
    }
    await page.goto(URL.replace("index.html", "teacher.html"));
    await page.evaluate(() => document.fonts.ready);
    if (size === "chromebook") {
      const tm = await metaOf(page);
      check(tm.robots === "noindex" && tm.title && tm.desc && /og-image\.png$/.test(tm.image) && tm.studio && tm.teacher,
        "the teacher guide has noindex, Open Graph tags, and the same footer");
      const img = await page.evaluate(() => new Promise((res) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res(null); i.src = "assets/og-image.png"; }));
      check(img && img[0] === 1200 && img[1] === 630, `the share image is 1200x630 (${img})`);
    }
    const heads = await page.evaluate(() => [...document.querySelectorAll("main h2")].map((h) => h.textContent.trim()));
    if (size === "chromebook") check(heads.length >= 5 && /level/i.test(heads[1] || heads[0]), `the guide has its sections (${heads.slice(1).join("; ")})`);
    await axe(page, `teacher guide @${size}`);
    await noHScroll(page, `teacher guide @${size}`);
    await page.screenshot({ path: path.join(SHOTS, `${size}-teacher.png`), fullPage: size !== "chromebook" ? false : true });
    await ctx.close();
  }

  /* ---------- 6. Frame rate with a slowed CPU ----------------------------- */
  console.log("\nFrame rate (CPU slowed 4x, Chromebook size)");
  {
    const { ctx, page } = await open(browser, "chromebook");
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.evaluate(() => window.__tidepool.start(4, 3));
    await page.waitForTimeout(4000);
    const perf = await page.evaluate(() => new Promise((res) => {
      const times = []; let last = 0; let work = 0;
      const end = performance.now() + 4000;
      (function t(now) { if (last) times.push(now - last); last = now; if (now < end) requestAnimationFrame(t); else res(times); })(performance.now());
    }));
    perf.sort((a, b) => a - b);
    const avg = perf.reduce((a, b) => a + b, 0) / perf.length;
    const p95 = perf[Math.floor(perf.length * 0.95)];
    console.log(`        ${perf.length} frames, average ${avg.toFixed(1)} ms (${(1000 / avg).toFixed(0)} fps), 95th percentile ${p95.toFixed(1)} ms`);
    check(1000 / avg >= 55, "about 60 fps with the CPU slowed 4x");
    // Time spent in our own update and draw per frame.
    const cost = await page.evaluate(() => {
      const T = window.__tidepool, C = window.TPCore, r = T.round, R = T.renderer;
      const t0 = performance.now();
      for (let i = 0; i < 120; i++) { C.step(r, 1 / 60, {}); C.drainEvents(r); R.draw(r, 1 / 60); }
      return (performance.now() - t0) / 120;
    });
    console.log(`        update + draw: ${cost.toFixed(2)} ms per frame (budget 16.7 ms)`);
    check(cost < 8, "update and draw take under half the frame budget");
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(`\n${passes} passed, ${failures} failed.`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
