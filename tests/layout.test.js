/* Tag and label layout tests: play whole rounds headless and check, on every
   frame, that no fraction tag overlaps another tag or the signs at the top,
   that every tag stays inside the play area and near its shell, and that
   feedback labels find spots clear of the tags. Run with: npm test */
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../js/fractions.js");
const C = require("../js/core.js");
const L = require("../js/layout.js");
const PF = require("../js/pixelfont.js");
const SPR = require("../js/sprites-data.js");

function hit(a, b, gap) { return L.overlaps(a, b, gap); }

function run(level, seed, width, practice) {
  const s = C.createRound({ level, seed, width, practice });
  const r = F.rng(seed * 13 + width);
  let prev = {}, wander = s.W / 2, frames = 0, checked = 0, maxShift = 0, crowded = 0;
  while (!s.over && frames < 60 * 80) {
    if (r() < 0.03) wander = 25 + r() * (s.W - 50);
    C.step(s, 1 / 60, { targetX: wander, jump: r() < 0.01 });
    C.drainEvents(s);
    frames++;
    if (s.phase === "countdown") continue;
    const hud = L.hudLayout(s, s.W, PF);
    const res = L.sceneTags(s, s.W, PF, SPR, prev, hud);
    const rects = res.items.map((it) => ({ it, r: res.placed[it.id] }));
    if (rects.length >= 4) crowded++;
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i].r;
      assert.ok(a.x >= 1 && a.y >= 1 && a.x + a.w <= s.W - 1, `tag in bounds (level ${level}, seed ${seed}, W ${width})`);
      for (const h of hud.rects) assert.ok(!hit(a, h, 0), `tag clear of the signs (level ${level}, seed ${seed}, W ${width}, frame ${frames})`);
      for (let j = i + 1; j < rects.length; j++) {
        assert.ok(!hit(a, rects[j].r, 1), `tags ${rects[i].it.id} and ${rects[j].it.id} do not touch (level ${level}, seed ${seed}, W ${width}, frame ${frames})`);
      }
      maxShift = Math.max(maxShift, Math.abs(a.dx) + Math.abs(a.dy));
      checked++;
    }
    prev = {};
    rects.forEach(({ it, r: p }) => { prev[it.id] = { dx: p.dx, dy: p.dy }; });
  }
  return { checked, maxShift, crowded };
}

test("tags never overlap each other or the signs, on every frame of many rounds", () => {
  let total = 0, maxShift = 0;
  for (const level of [1, 2, 3, 4]) for (const width of [184, 240, 320]) for (const seed of [1, 2, 3, 4, 5]) {
    const out = run(level, seed, width, false);
    total += out.checked; maxShift = Math.max(maxShift, out.maxShift);
  }
  assert.ok(total > 20000, `checked ${total} tag placements`);
  // A tag moves aside only a little, so its string stays short.
  assert.ok(maxShift <= 70, `largest tag shift ${maxShift} art px`);
});

test("a crowd of shells at one spot still gets clear tags", () => {
  const s = C.createRound({ level: 1, seed: 1, width: 184 });
  s.phase = "play";
  ["1/2", "2/4", "3/6", "4/8", "5/10", "6/12", "2/3"].forEach((f, i) => {
    s.shells.push({ id: 100 + i, x: 90 + i * 2, y: 90 + i * 5, frac: F.parse(f), sprite: "shell_clam", sway: 0, rest: 0, done: false });
  });
  const hud = L.hudLayout(s, s.W, PF);
  const res = L.sceneTags(s, s.W, PF, SPR, {}, hud);
  const rects = res.items.map((it) => res.placed[it.id]);
  assert.equal(rects.length, 7);
  for (let i = 0; i < rects.length; i++) {
    for (const h of hud.rects) assert.ok(!hit(rects[i], h, 0), "clear of the signs");
    for (let j = i + 1; j < rects.length; j++) assert.ok(!hit(rects[i], rects[j], 1), `tags ${i} and ${j} clear`);
  }
});

test("tags keep their spot from frame to frame (no jitter)", () => {
  const items = [{ id: 1, ax: 100, ay: 100, w: 11, h: 23 }, { id: 2, ax: 104, ay: 102, w: 11, h: 23 }];
  const a = L.placeTags(items, { bounds: { minX: 1, minY: 1, maxX: 319, maxY: 176 } });
  const prev = { 1: { dx: a[1].dx, dy: a[1].dy }, 2: { dx: a[2].dx, dy: a[2].dy } };
  const moved = items.map((it) => ({ ...it, ay: it.ay + 1 }));
  const b = L.placeTags(moved, { bounds: { minX: 1, minY: 1, maxX: 319, maxY: 176 }, prev });
  assert.deepEqual([b[1].dx, b[1].dy, b[2].dx, b[2].dy], [a[1].dx, a[1].dy, a[2].dx, a[2].dy]);
});

test("missed shells lose their tag", () => {
  const s = C.createRound({ level: 1, seed: 2, width: 320 });
  s.phase = "play";
  s.shells.push({ id: 1, x: 60, y: C.REST_Y, frac: F.parse("2/4"), sprite: "shell_clam", sway: 0, rest: 0.2, done: false });
  s.shells.push({ id: 2, x: 200, y: 100, frac: F.parse("3/6"), sprite: "shell_clam", sway: 0, rest: 0, done: false });
  const res = L.sceneTags(s, s.W, PF, SPR, {}, L.hudLayout(s, s.W, PF));
  assert.deepEqual(res.items.map((i) => i.id), [2]);
});

test("feedback labels find a spot clear of tags and signs", () => {
  const r = F.rng(4);
  for (let n = 0; n < 500; n++) {
    const avoid = [];
    for (let i = 0; i < 6; i++) avoid.push({ x: r.int(0, 280), y: r.int(30, 150), w: 17, h: 23 });
    const want = { x: r.int(0, 280), y: r.int(40, 150), w: 40, h: 13 };
    const got = L.placeLabel(want, avoid, { minX: 1, minY: 1, maxX: 319, maxY: 178 });
    assert.ok(avoid.every((a) => !hit(got, a, 1)), "label clear of every tag");
    assert.ok(Math.abs(got.x - want.x) <= 60 && Math.abs(got.y - want.y) <= 36, "label stays near its shell");
  }
});
