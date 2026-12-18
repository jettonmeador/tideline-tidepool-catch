# Tidepool Catch test plan

This plan covers what the automated checks test, what a person should check by hand, and how to run everything. Run all three automated checks before saving any change to `main`.

## How to run the checks

One-time setup:

```bash
npm install
```

```bash
npm i --no-save playwright && npx playwright install chromium
```

Each time:

```bash
npm test
```

```bash
npm run check
```

```bash
npm run e2e
```

`npm run e2e` starts its own local server, so nothing else needs to be running. It saves screenshots to `docs/screenshots/`. Open them and look at the Chromebook, desktop, and phone sizes before calling the work done.

To play the game by hand on your own computer:

```bash
npm run serve
```

Then open <http://localhost:8080>. To try it on a phone, use the live site.

## What is tested automatically

### `npm test`: unit and simulation tests (Node, no browser)

| Area | What it checks |
|---|---|
| Answer key | Every target, every shell, and every basket is scored by `isMatch()` exactly as an independent oracle says (whole-number units of 1/27720). |
| Shell generator | Asked for a right shell, it gives a right one; asked for a wrong one, a wrong one. Level 3 shells share the target's denominator and are never the whole target. Common denominators stay at 24 or less. |
| Review reasons | Each sentence is one sentence, states only true facts, and names the right relation. The bars show the same numbers as the sentence. |
| Whole rounds | Bots play levels 1 to 4 with many seeds. Every catch matches the oracle; lives, score, combo, and the review log add up; targets and rules change as designed; the seagull steals and gets bonked. |
| Input | One arrow tap is one 16 px step, even inside one frame; six taps make six steps; holding walks smoothly and stops; a single click walks the crab to the spot. |
| Missed shells | A shell that reaches the sand is never catchable and is gone after it sinks. |
| Lively start | The first shells fit the rule and reach the crab within 2.5 seconds; no extra speed. |
| Phone level 1 | At most 4 shells at once on a phone held upright (7 elsewhere). |
| Tag layout | On every frame of 60 simulated rounds at 3 widths, no tag overlaps another tag or a sign, and every tag stays in view near its shell. Labels always find a clear spot. |
| High scores | Top 5 per level, 3-letter names, saved settings, safe defaults. |

### `npm run check`: brand and accessibility check

- Every approved color pairing in `css/tokens.css` meets its contrast minimum, including the game colors.
- axe-core (WCAG 2.0, 2.1, and 2.2 A and AA) on `index.html` and `teacher.html` at 1280px and 390px, plus a no-sideways-scroll check.

### `npm run e2e`: the game in Chromium

| Size | What it checks |
|---|---|
| Chromebook 1366x657, keyboard only | Tab order to a level; the Choose a level card fits; the level card; arrow taps and holds; a mouse click walks the crab; Space jumps; game keys do not scroll; Esc, lost focus, and a hidden tab all pause; missed shells lose their tag; no tag ever overlaps a tag, label, or sign; combo burst at x3; score count-up; review reasons match the answer key; next step; high score form validation and saving; axe on every screen. |
| Desktop 1920x969 | Sound on and music off by default; the two switches work separately; music stops on pause; settings are remembered; a level 3 round and review. |
| Phone 390x750 (touch) | Drag, tap to walk, tap the crab and the Jump button to jump; a wrong catch explains itself to screen readers; Pause button; review; no sideways scroll; level 1 shows at most 4 shells. |
| Phone landscape 844x390 and 320px wide | The play area is big enough; narrow screens get a narrower world that fits. |
| Reduced motion | The device setting turns on Reduce motion; no shake on a wrong catch; no score count-up. Practice speed sinks slower. |
| Teacher guide | Footer link from the game; sections present; noindex, Open Graph tags, and share image on both pages; axe and no sideways scroll at 3 sizes. |
| Frame rate | About 60 fps with the CPU slowed 4x; update plus draw well under the frame budget. |

## What a person should check by hand

Automated checks cannot judge feel, sound, real devices, or real screen readers. Before a class uses a new version, spend 10 minutes on these.

### On a school Chromebook

- [ ] The page loads in under 3 seconds on the school network, and the fonts look like the style guide (serif headings, clean body text).
- [ ] Choose a level fits on screen with Practice speed visible, without scrolling.
- [ ] Play one round of each level. The crab feels quick to answer: one arrow tap is a clear step, and holding walks smoothly.
- [ ] Fraction tags are easy to read from a normal seat, and never cover each other.
- [ ] A wrong catch shows "Not quite" with a short reason like "3/4 > 1/2", and the crab shakes a little.
- [ ] A missed shell sinks into the sand and its tag disappears.
- [ ] Sound effects play through headphones; Music stays off until turned on.
- [ ] The game pauses when you switch tabs, and Resume picks up where you left off.
- [ ] The review scores count up, and each miss has bars, a reason, and a next step.
- [ ] Settings, Clear high scores asks first and then clears the tables.
- [ ] If the Chromebook has a touch screen, tapping the play area also walks the crab.

### On a phone (held upright, then sideways)

- [ ] Upright: the play area sits at the top, with a Jump button below. Tapping below the picture walks the crab, so your finger does not hide the shells.
- [ ] Level 1 never has more than 4 shells on screen at once.
- [ ] The header shows icon buttons (Pause, Sound, Music); each says what it does to a screen reader.
- [ ] Sideways: the play area fills the height and the header stays on one row.
- [ ] Turning the phone mid-round keeps the game going without losing shells.
- [ ] Nothing scrolls sideways on any screen, including the teacher guide.
- [ ] A shared link to the game shows the share image, title, and description (paste it into a chat app).

### Keyboard only (no mouse or touch)

- [ ] Tab from the top reaches the skip link, the logo, Sound, Music, and then the menu buttons, in that order, each with a visible focus ring.
- [ ] Enter and Space press every button; checkboxes toggle with Space.
- [ ] After starting a round, the arrows, W, A, D, Space, and Up control the crab, and the page does not scroll.
- [ ] Esc opens the pause dialog with focus inside it; Tab stays inside the dialog; Esc again resumes.
- [ ] At the end of a round, focus lands on the review heading. The high score field shows an error, linked to the field, for fewer than 3 letters.
- [ ] With a screen reader (ChromeVox on a Chromebook, VoiceOver on a Mac or iPhone): the round start, new rules, wrong catches with reasons, and lost bubbles are read aloud; the review and high score tables read in order.
- [ ] At 200% browser zoom, every menu and the teacher guide still fit without sideways scrolling.

### Comfort settings

- [ ] With Reduce motion on (or the device setting on): no shaking, no hops, no drifting bubbles, and no count-up. Nothing blinks.
- [ ] With Practice speed on, shells sink clearly slower, and saved scores say "Practice speed".

## When something fails

- A failing `npm test` answer-key or reason test is a math bug: fix `js/fractions.js`, never the test's oracle.
- A failing axe or contrast check is an accessibility bug: fix it before saving to `main`.
- If a hand check fails, write down the device, browser version, level, and what happened, and add an automated check for it when you can.
