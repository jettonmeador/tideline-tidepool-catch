# Tidepool Catch

A pixel art arcade review game for grade 4 and 5 fractions, made by Tideline Learning Studio.
A hermit crab walks along the sand of a tide pool and catches the shells that fit the rule.
Rounds last 75 seconds, which suits 3 to 5 minute station rotations.

Open `index.html` in a browser (or serve the folder from any static host). No build step and no network needed after the fonts load.

![Level 1 on a Chromebook](docs/screenshots/chromebook-play.png)

## Levels

| Level | Rule | Notes |
|---|---|---|
| 1 Equal shells | Catch shells **equal to** the target | Starts at 1/2, then 1/3, 3/4, 2/3, ... |
| 2 Bigger shells | Catch shells **greater than** the target | Equal shells are the key distractor |
| 3 Make the target | Catch **two shells with like denominators that add up to** the target | The sign shows what is in the basket |
| 4 Seagull boss | The rule **rotates** through all three, and a seagull steals shells | Jump into the gull to make it drop a shell |

Denominators are 2, 3, 4, 5, 6, 8, 10 and 12. In levels 1 and 2, shells only pair with targets whose common denominator is 24 or less, so every explanation uses parts a learner can picture.

## Play

- **Keyboard:** arrow keys or A and D to move, Up, W or Space to jump, Esc or P to pause.
- **Touch:** drag anywhere to move (in portrait, drag below the play area so your finger does not hide the shells). Tap to jump.
- 3 lives shown as bubbles. A wrong catch pops one. A shell that fits and sinks ends your combo but costs no bubble.
- Combos: every 3 right catches in a row adds to the multiplier, up to x4. Shells sink 50% faster by the end of a round.
- The game pauses on Esc, on the Pause button, and whenever the tab or window loses focus.
- The end-of-round review shows every miss as fraction bars with a one-sentence reason.
- High scores: top 5 per level with 3-letter names, saved in this browser only. Practice-speed scores are marked.

## Settings

Sound effects (on) and Music (off) are separate switches; all audio is made in the browser with the Web Audio API.
Reduce motion (follows the OS setting) removes screen shake, sparkle animation, drifting bubbles and wing flaps.
Practice speed makes shells sink 40% slower.

## Code

| Path | What it is |
|---|---|
| `js/fractions.js` | Fraction math, **the answer key**, shell generators, review sentences |
| `js/core.js` | The game simulation (no DOM): crab, shells, seagull, lives, combo, targets, review log |
| `js/render.js` | Canvas drawing at whole-number pixel scales |
| `js/pixelfont.js` | 5x7 bitmap font for tags and signs |
| `js/audio.js` | Browser-made sound effects and the looping tune |
| `js/scores.js` | Local high scores and settings |
| `js/app.js` | Screens, input, game loop, pause, review |
| `js/sprites-data.js` | Generated sprite rectangles |
| `css/tokens.css`, `css/components.css` | Copied from the brand kit (game tokens added at the end of tokens.css) |
| `css/game.css` | The studio frame around the play area |
| `assets/source/` | The two original images |
| `tools/cut_sprites.py` | Rebuilds `assets/sprites.png`, `assets/tidepool-bg.png` and `js/sprites-data.js` from the source images |

The source art is pixel art upscaled with soft edges (the background is 320x180 art pixels at 6.25x, the sheet 256x192 at 7.8125x). The cut script samples each art-pixel cell, removes the magenta, and the game scales the result by whole numbers with smoothing off.

## Checks

```bash
npm install
```

```bash
npm test          # answer key, simulated rounds, high scores (node:test)
```

```bash
npm run check     # brand contrast pairings + axe on the page (brand kit check)
```

```bash
npm run e2e       # keyboard, touch, pause, reduced motion, review, scores, axe on every screen, frame rate
```

`npm run check` and `npm run e2e` need Playwright with Chromium (`npm i --no-save playwright && npx playwright install chromium`). The e2e run saves screenshots to `docs/screenshots/`.
