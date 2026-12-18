#!/usr/bin/env node
/* Builds assets/og-image.png (1200x630), the link-share image.
   Left: the title in the brand type on paper. Right: a real frame of the
   game, captured from index.html. Colors and fonts come from tokens.css.
   Usage: node tools/make-og-image.cjs   (needs Playwright with Chromium) */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 760 }, deviceScaleFactor: 1 });
  await page.goto("file://" + path.join(ROOT, "index.html"));
  await page.waitForFunction(() => window.__tidepool && window.__tidepool.renderer);
  await page.evaluate(() => { window.__tidepool.settings.sound = false; window.__tidepool.start(1, 21); });
  // A calm moment a few seconds in: the crab under a shell that fits.
  await page.waitForTimeout(4200);
  await page.evaluate(() => { const r = window.__tidepool.round; const s = r.shells.filter((x) => !x.done).sort((a, b) => b.y - a.y)[0]; r.crab.x = s && Math.abs(s.x - r.W * 0.42) < 24 ? r.W * 0.58 : r.W * 0.42; });
  await page.waitForTimeout(400);
  const frame = await page.locator("#game").screenshot();
  const css = fs.readFileSync(path.join(ROOT, "css", "tokens.css"), "utf8") + fs.readFileSync(path.join(ROOT, "css", "components.css"), "utf8");
  const mark = fs.readFileSync(path.join(ROOT, "assets", "logo", "tideline-wordmark.svg"), "base64");
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<!DOCTYPE html><html lang="en"><head><style>${css}
    body { margin: 0; width: 1200px; height: 630px; display: grid; grid-template-columns: 470px 1fr; background: var(--color-bg); }
    .copy { padding: 56px 40px 48px 56px; display: flex; flex-direction: column; border-right: var(--border-hairline); }
    .copy img { width: 220px; height: auto; }
    .copy .tl-overline { margin-top: auto; }
    .copy h1 { font: var(--weight-medium) 76px/1.02 var(--font-heading); letter-spacing: -0.02em; color: var(--color-heading); margin: 12px 0 20px; }
    .copy h1 em { color: var(--color-accent); }
    .copy p.lede { font: 400 24px/1.4 var(--font-body); color: var(--color-text-muted); margin: 0; }
    .art { background: var(--game-stage-bg); display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .art img { height: 630px; width: auto; image-rendering: pixelated; }
  </style></head><body class="tl-base">
    <div class="copy">
      <img src="data:image/svg+xml;base64,${mark}" alt="">
      <p class="tl-overline">Fractions review · Grades 4 and 5</p>
      <h1>Tidepool <em>Catch</em></h1>
      <p class="lede">Catch the shells that fit the rule, then review every miss with fraction bars.</p>
    </div>
    <div class="art"><img src="data:image/png;base64,${frame.toString("base64")}" alt=""></div>
  </body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(ROOT, "assets", "og-image.png") });
  await browser.close();
  console.log("Wrote assets/og-image.png");
})().catch((e) => { console.error(e); process.exit(1); });
