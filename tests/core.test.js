/* Simulation tests: play whole rounds headless with bots and check that
   every catch was scored by the answer key, lives, score and the review log
   add up, and the levels behave as designed. Run with: npm test */
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../js/fractions.js");
const C = require("../js/core.js");

const BASE = 27720;
const units = (f) => (f.n * BASE) / f.d;
const oracle = (rule, t, s, b) => {
  if (rule === "equivalent") return units(s) === units(t);
  if (rule === "greater") return units(s) > units(t);
  if (s.d !== t.d) return false;
  if (!b) return units(s) < units(t);
  return units(b) + units(s) === units(t);
};

/* Bots: "good" chases the lowest shell that fits the rule (by the oracle),
   "random" wanders and catches whatever falls on it. */
function play(level, seed, bot, opts = {}) {
  const s = C.createRound({ level, seed, width: opts.width || 320, practice: !!opts.practice, duration: opts.duration });
  const r = F.rng(seed * 7 + 3);
  const log = { catches: [], events: [], targets: [], maxDt: 0 };
  let wander = s.W / 2, frames = 0;
  while (!s.over && frames < 60 * 200) {
    let targetX = null, jump = false;
    const live = C.liveShells(s).filter((sh) => !sh.carried && sh.rest === 0);
    if (bot === "good") {
      const top = C.crabTop(s);
      const fits = live.filter((sh) => oracle(s.rule, s.target, sh.frac, s.basket)).sort((a, b) => b.y - a.y);
      const danger = live.filter((sh) => !oracle(s.rule, s.target, sh.frac, s.basket) && sh.y > top - 30);
      const safe = (x) => danger.every((sh) => Math.abs(sh.x - x) > 28);
      const goal = fits.find((sh) => safe(sh.x));
      targetX = goal ? goal.x : s.crab.x;
      if (!safe(s.crab.x) || !safe(targetX)) {
        // Step to the nearest safe spot.
        let best = null;
        for (let x = 22; x <= s.W - 22; x += 4) if (safe(x) && (best === null || Math.abs(x - s.crab.x) < Math.abs(best - s.crab.x))) best = x;
        if (best !== null) targetX = best;
      }
      if (s.gull && s.gull.state === "leave" && Math.abs(s.gull.x - s.crab.x) < 30 && s.gull.y > 95) jump = true;
    } else {
      if (r() < 0.02) wander = 25 + r() * (s.W - 50);
      targetX = wander;
      jump = r() < 0.01;
    }
    C.step(s, 1 / 60, { targetX, jump });
    frames++;
    for (const e of C.drainEvents(s)) {
      log.events.push(e);
      if (e.t === "catch") log.catches.push(e);
      if (e.t === "target") log.targets.push(`${e.rule}:${F.str(e.target)}`);
    }
  }
  return { s, log, frames };
}

for (const level of [1, 2, 3, 4]) {
  test(`level ${level}: every catch is scored by the answer key`, () => {
    let catches = 0, wrongs = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const bot of ["good", "random"]) {
        const { s, log } = play(level, seed, bot);
        assert.ok(s.over, "round ends");
        for (const e of log.catches) {
          assert.equal(e.good, oracle(e.rule, e.target, e.frac, e.basket),
            `level ${level} seed ${seed} ${e.rule} ${F.str(e.target)} basket ${e.basket && F.str(e.basket)} shell ${F.str(e.frac)}`);
          catches++;
          if (!e.good) wrongs++;
        }
        const sum = C.summary(s);
        assert.equal(sum.wrong, log.catches.filter((e) => !e.good).length);
        assert.equal(s.lives, C.START_LIVES - sum.wrong, "one bubble per wrong catch");
        const points = log.catches.reduce((a, e) => a + e.points, 0) + s.bonks * 50;
        assert.equal(s.score, points, "score adds up");
        const reviewWrong = sum.review.filter((e) => e.kind === "wrong").length;
        const reviewMissed = sum.review.filter((e) => e.kind === "missed").length;
        assert.equal(reviewWrong, sum.wrong, "every wrong catch is in the review");
        assert.equal(reviewMissed, Math.min(sum.missed, 40 - reviewWrong), "every miss is in the review");
        for (const e of sum.review) {
          const fit = oracle(e.rule, e.target, e.shell, e.basket);
          assert.equal(fit, e.kind === "missed", `review entry ${e.kind} ${F.str(e.shell)} for ${F.str(e.target)}`);
        }
        if (s.endReason === "time") assert.ok(s.time >= s.duration && s.time < s.duration + 0.05);
        else assert.equal(s.lives, 0);
        if (bot === "good") assert.ok(sum.wrong <= 2 && s.endReason === "time", `a careful player can last the round (seed ${seed}, ${sum.wrong} wrong)`);
      }
    }
    assert.ok(catches > 200, `checked ${catches} catches`);
    assert.ok(wrongs > 10, `including ${wrongs} wrong catches`);
  });
}

test("level 1 starts at 1/2 and moves on after 5 right answers", () => {
  const { log } = play(1, 5, "good");
  assert.equal(log.targets[0], "equivalent:1/2");
  assert.ok(log.targets.length >= 3, `targets: ${log.targets.join(", ")}`);
  const firstChange = log.events.findIndex((e, i) => i > 0 && e.t === "target");
  const goodBefore = log.events.slice(0, firstChange).filter((e) => e.t === "catch" && e.good).length;
  assert.equal(goodBefore, 5);
});

test("level 3 pairs: a first piece, then its complement", () => {
  const { log, s } = play(3, 9, "good");
  assert.ok(s.pairs >= 3, `pairs ${s.pairs}`);
  for (const e of log.catches.filter((c) => c.good)) {
    if (e.piece) { assert.equal(e.basket, null); assert.ok(e.frac.n < e.target.n); }
    if (e.pair) { assert.equal(e.basket.n + e.frac.n, e.target.n); assert.equal(e.frac.d, e.target.d); }
  }
});

test("level 4 mixes all three rules and the seagull steals and gets bonked", () => {
  const rules = new Set(); let steals = 0, bonks = 0, gulls = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const { log, s } = play(4, seed, "good");
    log.targets.forEach((t) => rules.add(t.split(":")[0]));
    steals += s.steals; bonks += s.bonks;
    gulls += log.events.filter((e) => e.t === "gullIn").length;
  }
  assert.deepEqual([...rules].sort(), ["equivalent", "greater", "sum"]);
  assert.ok(gulls >= 30, `gulls ${gulls}`);
  assert.ok(steals > 0, `steals ${steals}`);
  assert.ok(bonks > 0, `bonks ${bonks}`);
});

test("speed ramps up gently and practice speed is slower", () => {
  const s = C.createRound({ level: 1, seed: 1 });
  const v0 = C.sinkSpeed(s), i0 = C.spawnInterval(s);
  s.time = s.duration;
  const v1 = C.sinkSpeed(s), i1 = C.spawnInterval(s);
  assert.ok(Math.abs(v1 / v0 - (1 + C.RAMP)) < 1e-9 && C.RAMP <= 0.6, "a gentle ramp: at most 60% faster by the end");
  assert.ok(i1 < i0, "shells come more often");
  const p = C.createRound({ level: 1, seed: 1, practice: true });
  assert.ok(C.sinkSpeed(p) < v0 * 0.7, "practice sinks slower");
  assert.ok(C.spawnInterval(p) > i0, "practice spawns slower");
});

test("combo multiplier grows every 3 right catches, up to x4", () => {
  assert.deepEqual([1, 2, 3, 5, 6, 9, 12, 30].map(C.multiplier), [1, 1, 2, 2, 3, 4, 4, 4]);
});

test("narrow play areas work and shells stay inside", () => {
  for (const width of [184, 200, 240]) {
    const { s, log } = play(2, 4, "good", { width });
    assert.ok(log.catches.length > 5);
    for (const sh of s.shells) assert.ok(sh.x >= 20 && sh.x <= width - 20);
    assert.ok(s.crab.x >= 22 && s.crab.x <= width - 22);
  }
});

test("rounds are reproducible from the seed", () => {
  const a = play(4, 77, "random"), b = play(4, 77, "random");
  assert.equal(a.s.score, b.s.score);
  assert.deepEqual(a.log.targets, b.log.targets);
});
