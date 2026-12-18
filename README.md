# Tidepool Catch

A pixel art arcade game for reviewing grade 4 and 5 fractions, made by Tideline Learning Studio.

A hermit crab walks along the sand of a tide pool. Shells sink through the water, and each one carries a fraction. Students catch only the shells that fit the rule on the sign. Each round lasts 75 seconds, which suits a station rotation. At the end, every miss is shown as fraction bars with a one-sentence reason and a next step.

- Play it: <https://jettonmeador.github.io/tideline-tidepool-catch/>
- Teacher guide: [`teacher.html`](teacher.html) covers what each level practices, the standards it supports, a station plan, and how to read the review.

![Level 1 on a Chromebook](docs/screenshots/chromebook-play.png)

## Levels

| Level | Rule | What it practices |
|---|---|---|
| 1 Equal shells | Catch shells **equal to** the target | Equivalent fractions (4.NF.A.1). Starts at 1/2, then 1/3, 3/4, 2/3, and more. |
| 2 Bigger shells | Catch shells **greater than** the target | Comparing fractions (4.NF.A.2). Equal shells are the main distractor. |
| 3 Make the target | Catch **two shells with the same denominator that add up to** the target | Adding and decomposing like fractions (4.NF.B.3a, 4.NF.B.3b). The basket sign shows the first shell. |
| 4 Seagull boss | The rule **rotates** through all three, and a seagull steals shells | Mixed review. Jump into the seagull to make it drop a shell. |

Denominators are 2, 3, 4, 5, 6, 8, 10, and 12. Every answer goes through one answer key (`isMatch()` in `js/fractions.js`), which the tests check against an independent calculation.

## How to play

1. Choose a level, read the example, and press **Start round**.
2. A short level card shows the rule and the target. Then shells start to sink.
3. Walk under the shells that fit the rule. They drop into the basket.
4. You have 3 bubbles. Catching a shell that does not fit pops one, and a note says why (for example "3/4 > 1/2"). The round ends early if all 3 pop.
5. Right catches in a row build a combo: every 3 in a row adds to the multiplier, up to x4.
6. A shell that fits and sinks to the sand does not pop a bubble, but it ends your combo.
7. At the end, read your misses, then add your initials if you made the top 5.

## Controls

| Action | Keyboard | Mouse or touch |
|---|---|---|
| Move | Tap **←** or **→** (or **A**, **D**) for one step; hold to walk | Click or tap where the crab should go, or drag |
| Jump | **↑**, **W**, or **Space** | Tap the **Jump** button (phones held upright) or tap the crab |
| Pause | **Esc** or **P** | The **Pause** button in the header |

The game also pauses on its own when the tab or window loses focus.

## Accessibility

- Built to WCAG 2.2 AA with the Tideline brand components. Checked with axe-core on every screen at Chromebook, desktop, and phone sizes.
- Everything works with a keyboard alone, with a visible focus ring. Menus, pause, review, and high scores are real buttons, forms, and tables.
- Screen readers hear the round start, new rules, every wrong catch with its reason, lost bubbles, and the seagull. The review score is read as the final number.
- Color is never the only signal: feedback has a check or a cross plus words, lost bubbles show as empty rings, and review bars have labels and hatching.
- **Reduce motion** (follows the device setting) turns off shaking, hops, sinking, sparkle animation, drifting bubbles, wing flaps, and the score count-up. Nothing ever flashes more than 3 times a second.
- **Practice speed** makes shells sink 40% slower and come less often. Scores are marked as practice.
- **Sound effects** (on) and **Music** (off) are separate switches. Every sound also shows on screen.
- Level 1 on a phone held upright shows at most 4 shells at once.
- Works at 320px wide and at 200% zoom with no sideways scrolling. Touch targets are at least 44px.
- No accounts and no tracking. High scores and settings stay in this browser. Pages carry `noindex`.

## Run it locally

There is no build step. Any static web server works:

```bash
npm run serve
```

Then open <http://localhost:8080>. You can also open `index.html` directly from disk. The fonts load from Google Fonts; everything else is local.

## Checks

```bash
npm install
```

```bash
npm i --no-save playwright && npx playwright install chromium
```

```bash
npm test
```

```bash
npm run check
```

```bash
npm run e2e
```

- `npm test`: the answer key, simulated rounds, input, tag layout, and high scores (Node's built-in test runner).
- `npm run check`: brand contrast pairings, plus axe on both pages at 1280px and 390px (the brand kit check).
- `npm run e2e`: plays the game in Chromium at Chromebook, desktop, and phone sizes, runs axe on every screen, checks frame rate with a slowed CPU, and saves screenshots to `docs/screenshots/`.

See [TEST-PLAN.md](TEST-PLAN.md) for what each run covers and what to check by hand.

## Code

| Path | What it is |
|---|---|
| `index.html` | The game page |
| `teacher.html` | Teacher guide |
| `js/fractions.js` | Fraction math, **the answer key**, shell generators, and review sentences |
| `js/core.js` | The game simulation (no DOM): crab, shells, seagull, lives, combo, targets, review log |
| `js/layout.js` | Tag and label placement (no overlaps) and sign geometry, shared with the tests |
| `js/render.js` | Canvas drawing at whole-number pixel scales |
| `js/pixelfont.js` | 5x7 bitmap font for tags and signs |
| `js/audio.js` | Browser-made sound effects and the looping tune (Web Audio API) |
| `js/scores.js` | Local high scores and settings |
| `js/app.js` | Screens, input, game loop, pause, and review |
| `js/sprites-data.js` | Generated sprite rectangles |
| `css/tokens.css`, `css/components.css` | Copied from the brand kit (game tokens added at the end of tokens.css) |
| `css/game.css` | The studio frame around the play area, and the teacher guide |
| `assets/og-image.png` | The 1200x630 share image, made by `tools/make-og-image.cjs` |
| `assets/source/` | The two original images |
| `tools/cut_sprites.py` | Rebuilds `assets/sprites.png`, `assets/tidepool-bg.png`, and `js/sprites-data.js` from the source images |
| `tests/`, `scripts/` | Unit tests, the brand check, and the browser checks |

The source art is pixel art upscaled with soft edges (the background is 320x180 art pixels at 6.25x, the sheet 256x192 at 7.8125x). The cut script samples each art-pixel cell, removes the magenta, and the game scales the result by whole numbers with smoothing off.
