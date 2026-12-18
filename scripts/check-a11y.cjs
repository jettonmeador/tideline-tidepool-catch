#!/usr/bin/env node
/*
 * Tideline accessibility check (copied from the brand kit, adapted for
 * Tidepool Catch: tokens live in css/, the page is index.html, and the game's
 * own pairings are listed below). Every other screen of the game (levels,
 * intro, pause, review, high scores, settings) is checked with axe-core by
 * scripts/e2e.cjs, which has to drive the game to reach them.
 *   1. Reads tokens.css and verifies every approved color pairing meets its
 *      WCAG 2.2 AA threshold (4.5:1 text, 3:1 large text / UI parts).
 *   2. Opens each page in Chromium at desktop (1280px) and phone (390px) widths,
 *      runs axe-core (WCAG 2.0/2.1/2.2 A + AA rules) and checks that the
 *      phone layout has no horizontal scrolling.
 *
 * Usage:   npm install && npm run check
 * Needs:   axe-core (devDependency) and Playwright with Chromium
 *          (npm i --no-save playwright && npx playwright install chromium)
 * Exit code is 1 if anything fails.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PAGES = [
  "index.html",
  "teacher.html",
];
const WIDTHS = [1280, 390];

// fg, bg, minimum ratio, purpose
const PAIRS = [
  ["--tl-ink", "--tl-paper", 4.5, "body text"],
  ["--tl-stone", "--tl-paper", 4.5, "secondary text"],
  ["--tl-teal", "--tl-paper", 4.5, "links"],
  ["--tl-ink", "--tl-white", 4.5, "text on cards"],
  ["--tl-stone", "--tl-white", 4.5, "muted text on cards"],
  ["--tl-teal", "--tl-white", 4.5, "links on cards"],
  ["--tl-white", "--tl-teal", 4.5, "primary button label"],
  ["--tl-paper", "--tl-ink", 4.5, "inverse text"],
  ["--tl-gold", "--tl-ink", 4.5, "gold on dark"],
  ["--tl-ink", "--tl-gold", 4.5, "text on gold"],
  ["--tl-ink", "--tl-sand", 4.5, "text on sand"],
  ["--tl-stone", "--tl-sand", 4.5, "muted text on sand"],
  ["--tl-teal", "--tl-sand", 4.5, "links on sand"],
  ["--tl-teal", "--tl-teal-tint", 4.5, "note callout"],
  ["--tl-ink", "--tl-teal-tint", 4.5, "text in note callout"],
  ["--tl-ink", "--tl-gold-tint", 4.5, "tip callout"],
  ["--tl-error", "--tl-white", 4.5, "error text"],
  ["--tl-error", "--tl-paper", 4.5, "error text on page"],
  ["--tl-error", "--tl-error-tint", 4.5, "warning callout"],
  ["--tl-rule", "--tl-white", 3, "control borders (UI)"],
  ["--tl-rule", "--tl-paper", 3, "control borders on page (UI)"],
  ["--tl-teal", "--tl-paper", 3, "chart main line (graphic)"],
  ["--tl-ink", "--tl-paper", 3, "chart highlighted line (graphic)"],
  ["--tl-rule", "--tl-white", 3, "chart comparison lines on cards (graphic)"],
  ["--tl-stone", "--tl-paper", 4.5, "chart axis text and comparison labels"],
  ["--tl-stone", "--tl-white", 4.5, "chart labels on cards"],
  ["--tl-gold", "--tl-ink", 3, "chart marker against its ink outline (graphic)"],
  // Tidepool Catch: tags, signs and feedback in the play area, review bars.
  ["--tl-ink", "--tl-paper", 4.5, "game: fraction tags and the target sign"],
  ["--tl-teal", "--tl-teal-tint", 4.5, "game: '+100' feedback with a check"],
  ["--tl-error", "--tl-error-tint", 4.5, "game: 'Not quite' feedback with a cross"],
  ["--tl-paper", "--tl-ink", 4.5, "game: time and score on the HUD plates"],
  ["--tl-gold", "--tl-ink", 4.5, "game: SCORE label and combo on the HUD plates"],
  ["--tl-ink", "--tl-white", 3, "game: review bar outlines and target parts (graphic)"],
  ["--tl-teal", "--tl-white", 3, "game: review bar shell parts (graphic)"],
  ["--tl-ink", "--tl-gold", 3, "game: hatched second-shell parts in level 3 (graphic)"],
];

function lum(hex) {
  const h = hex.replace("#", "");
  return [0, 2, 4]
    .map((i) => parseInt(h.substr(i, 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

let failures = 0;

// ---- 1. Token pairings ----------------------------------------------------
const css = fs.readFileSync(path.join(ROOT, "css", "tokens.css"), "utf8");
const tokens = {};
for (const m of css.matchAll(/(--tl-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)) tokens[m[1]] = m[2];

console.log("Token contrast pairings");
for (const [fg, bg, min, use] of PAIRS) {
  if (!tokens[fg] || !tokens[bg]) { console.log(`  MISSING ${fg} or ${bg}`); failures++; continue; }
  const r = ratio(tokens[fg], tokens[bg]);
  const ok = r >= min;
  if (!ok) failures++;
  console.log(`  ${ok ? "pass" : "FAIL"}  ${r.toFixed(2).padStart(5)}:1 (min ${min})  ${fg} on ${bg}  ${use}`);
}

// ---- 2. Pages ---------------------------------------------------------------
(async () => {
  let chromium;
  try { ({ chromium } = require("playwright")); }
  catch { console.error("\nPlaywright not found. Run: npm i --no-save playwright && npx playwright install chromium"); process.exit(1); }
  const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  const browser = await chromium.launch();

  console.log("\nPage checks (axe-core WCAG A/AA + phone overflow)");
  for (const page of PAGES) {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      const p = await ctx.newPage();
      await p.goto("file://" + path.join(ROOT, page), { waitUntil: "networkidle" });
      await p.evaluate(() => document.fonts.ready);
      await p.addScriptTag({ content: axeSource });
      const res = await p.evaluate(() =>
        axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })
      );
      const overflow = width < 500 ? await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) : 0;
      const bad = res.violations;
      const ok = bad.length === 0 && overflow <= 0;
      if (!ok) failures++;
      console.log(`  ${ok ? "pass" : "FAIL"}  ${page} @ ${width}px` +
        (bad.length ? `  violations: ${bad.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}` : "") +
        (overflow > 0 ? `  horizontal overflow: ${overflow}px` : ""));
      for (const v of bad) for (const n of v.nodes.slice(0, 3)) console.log(`        ${v.id}: ${n.target.join(" ")} ${n.failureSummary.split("\n")[1] || ""}`);
      await ctx.close();
    }
  }
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
})();
