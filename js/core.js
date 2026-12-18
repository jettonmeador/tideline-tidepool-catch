/* ==========================================================================
   Tidepool Catch · core.js
   The game simulation: crab, shells, seagull, lives, combo, score, targets
   and the review log. No DOM, no drawing, no sound: those read the state
   and the events this file emits. Seeded, so a round can be replayed and
   tested in Node.
   World units are art pixels of the 320x180 background.
   ========================================================================== */
(function (root) {
  "use strict";
  var F = (typeof module !== "undefined" && module.exports) ? require("./fractions.js") : root.TPFractions;

  var H = 180;
  var SURFACE_Y = 74;      // just under the waves
  var SPAWN_Y = 80;        // shell centre when it appears: its tag clears the signs at the top
  var SAND_Y = 172;        // crab's feet
  var CRAB_H = 40;         // crab sprite height
  var REST_Y = 160;        // shell centre when resting on the sand
  var ROUND_SECONDS = 75;
  var START_LIVES = 3;
  var COUNTDOWN = 2.2;     // the level card, then GO
  var WARM_Y = 102;        // the first shells of a round start lower, so the first catch comes fast
  var STEP = 16;           // one quick arrow-key tap walks this far
  var BANNER_SECONDS = 1.6;
  var SINK_SECONDS = 0.7;  // a missed shell sinks into the sand over this time
  var MAX_SHELLS = 7;      // shells on screen at once
  var PHONE_L1_SHELLS = 4; // level 1 on a phone held upright
  var RAMP = 0.5;          // shells sink 50% faster by the end of the round

  var LEVELS = [
    { id: 1, name: "Equal shells", rules: ["equivalent"], sink: 13, interval: 1.7, perTarget: 5,
      blurb: "Catch shells that are equal to the target fraction. The first target is 1/2." },
    { id: 2, name: "Bigger shells", rules: ["greater"], sink: 13, interval: 1.7, perTarget: 5,
      blurb: "Catch shells that are greater than the target. A shell that is equal is not greater." },
    { id: 3, name: "Make the target", rules: ["sum"], sink: 11.5, interval: 1.8, perTarget: 2,
      blurb: "Catch two shells that add up to the target. They all share the same denominator." },
    { id: 4, name: "Seagull boss", rules: ["equivalent", "greater", "sum"], sink: 13, interval: 1.6, perTarget: 4, sumPerTarget: 2, gull: true,
      blurb: "The rule changes as you go, and a seagull swoops in to steal shells. Jump into the seagull to make it drop a shell." }
  ];

  var SHELL_SPRITES = ["shell_conch", "shell_scallop", "shell_spiral", "shell_clam", "shell_star"];

  /* How many shells may be on screen: level 1 on a phone in portrait gets
     fewer, so a young player on a small screen is not swamped. */
  function maxShellsFor(levelId, phonePortrait) { return levelId === 1 && phonePortrait ? PHONE_L1_SHELLS : MAX_SHELLS; }

  function levelById(id) { for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return LEVELS[i]; throw new Error("No level " + id); }

  function createRound(opts) {
    var level = levelById(opts.level);
    var W = opts.width || 320;
    var r = F.rng(opts.seed == null ? (Date.now() & 0xffffffff) : opts.seed);
    // Level 1 on a phone held upright: a narrow play area, so at most 4
    // shells at once (7 elsewhere).
    var s = {
      level: level, W: W, H: H, practice: !!opts.practice, r: r, maxShells: opts.maxShells || MAX_SHELLS,
      phase: "countdown", countdown: COUNTDOWN, time: 0, duration: opts.duration || ROUND_SECONDS,
      lives: START_LIVES, score: 0, combo: 0, bestCombo: 0,
      good: 0, wrong: 0, missed: 0, pairs: 0, steals: 0, bonks: 0,
      ruleIndex: 0, rule: level.rules[0], targetIndex: {}, target: null, progress: 0, basket: null,
      shells: [], nextShellId: 1, spawnTimer: 0, sinceMatch: 0,
      // A lively start: the first shells all fit the rule (easy points, a
      // quick combo) and start closer to the crab. Level 3 gets one, since
      // its second shell depends on the first one caught.
      warmup: level.rules[0] === "sum" ? 1 : 3,
      crab: { x: W / 2, lift: 0, vy: 0, facing: 1, moving: false, anim: 0, hurt: 0, joy: 0, goal: null },
      gull: null, gullTimer: 5,
      banner: null, events: [], review: [], over: false, endReason: null
    };
    level.rules.forEach(function (rule) { s.targetIndex[rule] = 0; });
    setTarget(s, level.rules[0], false);
    return s;
  }

  function emit(s, e) { s.events.push(e); }

  function setTarget(s, rule, announce) {
    var list = F.TARGETS[rule];
    s.rule = rule;
    s.target = list[s.targetIndex[rule] % list.length];
    s.targetIndex[rule]++;
    s.progress = 0;
    s.basket = null;
    s.sinceMatch = 0;
    if (announce) {
      // Shells already in the water were made for the old target: they pop.
      s.shells.forEach(function (sh) { if (!sh.done) { sh.done = true; emit(s, { t: "pop", x: sh.x, y: sh.y }); } });
      s.banner = { time: BANNER_SECONDS };
      s.spawnTimer = BANNER_SECONDS;
    }
    emit(s, { t: "target", rule: rule, target: s.target, announce: !!announce });
  }

  function perTarget(s) { return s.rule === "sum" && s.level.sumPerTarget ? s.level.sumPerTarget : s.level.perTarget; }

  function advanceTarget(s) {
    var rules = s.level.rules;
    s.ruleIndex = (s.ruleIndex + 1) % rules.length;
    setTarget(s, rules[s.ruleIndex], true);
  }

  /* How far through the round we are, 0..1: drives the gentle speed ramp. */
  function rampFactor(s) { return 1 + RAMP * Math.min(1, s.time / s.duration); }
  function sinkSpeed(s) { return s.level.sink * rampFactor(s) * (s.practice ? 0.6 : 1); }
  function spawnInterval(s) {
    var base = s.level.interval / (1 + 0.5 * Math.min(1, s.time / s.duration));
    return base * (s.practice ? 1.5 : 1) * Math.sqrt(320 / s.W);
  }

  function liveShells(s) { return s.shells.filter(function (sh) { return !sh.done; }); }

  function spawnShell(s) {
    var r = s.r, live = liveShells(s);
    if (live.length >= s.maxShells) return null;
    var wantMatch, warm = s.warmup > 0;
    if (warm) {
      wantMatch = true;
    } else if (s.rule === "sum" && s.basket) {
      var c = F.complement(s.target, s.basket);
      var visible = live.some(function (sh) { return sh.frac.n === c.n && sh.frac.d === c.d; });
      wantMatch = !visible || r() < 0.35;
    } else if (s.rule === "sum") {
      wantMatch = r() < 0.6;
    } else {
      wantMatch = s.sinceMatch >= 2 || r() < 0.45;
    }
    var f = F.makeShellFraction(s.rule, s.target, s.basket, wantMatch, r);
    var match = F.isMatch(s.rule, s.target, f, s.basket);
    s.sinceMatch = match ? 0 : s.sinceMatch + 1;
    // Find a lane away from shells that are still near the top.
    var y0 = warm ? WARM_Y : SPAWN_Y;
    var x = 0, ok = false;
    for (var tries = 0; tries < 10 && !ok; tries++) {
      // Warm-up shells land within a short walk of the crab.
      x = warm ? r.int(Math.max(24, s.crab.x - 80), Math.min(s.W - 24, s.crab.x + 80)) : r.int(20, s.W - 20);
      ok = live.every(function (sh) { return sh.y > y0 + 40 || Math.abs(sh.x - x) > 32; });
    }
    if (!ok) return null;
    if (warm) s.warmup--;
    var sh = {
      id: s.nextShellId++, x: x, y: y0, frac: f, sprite: r.pick(SHELL_SPRITES),
      speedJitter: 0.85 + r() * 0.3, sway: r() * Math.PI * 2, rest: 0, done: false, stolen: false, carried: false
    };
    s.shells.push(sh);
    return sh;
  }

  function crabTop(s) { return SAND_Y - CRAB_H - s.crab.lift; }

  function canCatch(s, sh) {
    if (sh.done || sh.carried || sh.rest > 0) return false;
    var top = crabTop(s);
    return sh.y + 8 >= top && sh.y <= top + 20 && Math.abs(sh.x - s.crab.x) <= 21;
  }

  function multiplier(combo) { return Math.min(4, 1 + Math.floor(combo / 3)); }

  function catchShell(s, sh) {
    sh.done = true;
    var basketBefore = s.basket;
    var good = F.isMatch(s.rule, s.target, sh.frac, s.basket);
    var ev = { t: "catch", good: good, x: sh.x, y: sh.y, frac: sh.frac, rule: s.rule, target: s.target, basket: basketBefore, points: 0 };
    if (good) {
      s.combo++;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      s.good++;
      var mult = multiplier(s.combo);
      if (s.rule === "sum" && !s.basket) {
        s.basket = sh.frac;
        ev.points = 50 * mult;
        ev.piece = true;
      } else {
        ev.points = (s.rule === "sum" ? 150 : 100) * mult;
        if (s.rule === "sum") { s.pairs++; s.basket = null; ev.pair = true; }
        s.progress++;
      }
      ev.mult = mult;
      s.crab.joy = 0.45;
      s.score += ev.points;
      emit(s, ev);
      if (s.combo > 0 && s.combo % 3 === 0) emit(s, { t: "combo", combo: s.combo, mult: multiplier(s.combo) });
      if (s.progress >= perTarget(s)) advanceTarget(s);
    } else {
      s.combo = 0;
      s.wrong++;
      s.lives--;
      s.crab.hurt = 0.8;
      s.basket = null;
      logReview(s, F.reviewEntry("wrong", s.rule, s.target, sh.frac, basketBefore));
      emit(s, ev);
      emit(s, { t: "lifeLost", lives: s.lives });
      if (s.lives <= 0) endRound(s, "lives");
    }
  }

  function logReview(s, entry) { if (s.review.length < 40) s.review.push(entry); }

  function endRound(s, reason) {
    if (s.over) return;
    s.over = true;
    s.phase = "over";
    s.endReason = reason;
    emit(s, { t: "over", reason: reason });
  }

  /* ---------- Seagull (level 4) ------------------------------------------ */
  function updateGull(s, dt) {
    var g = s.gull;
    if (!g) {
      s.gullTimer -= dt;
      if (s.gullTimer <= 0 && !s.banner) {
        var fromLeft = s.r() < 0.5;
        s.gull = { x: fromLeft ? -30 : s.W + 30, y: 34, dir: fromLeft ? 1 : -1, state: "hunt", prey: null, t: 0 };
        s.gullTimer = (s.practice ? 10 : 7) + s.r() * 3;
        emit(s, { t: "gullIn" });
      }
      return;
    }
    g.t += dt;
    var speed = s.practice ? 48 : 66;
    if (g.state === "hunt") {
      if (!g.prey || g.prey.done || g.prey.carried) {
        // Pick a shell the crab could still defend: prefer ones that fit the rule.
        var options = liveShells(s).filter(function (sh) { return !sh.carried && sh.rest === 0 && sh.y < 112; });
        options.sort(function (a, b) {
          var ma = F.isMatch(s.rule, s.target, a.frac, s.basket) ? 0 : 1, mb = F.isMatch(s.rule, s.target, b.frac, s.basket) ? 0 : 1;
          return ma - mb || Math.abs(a.x - g.x) - Math.abs(b.x - g.x);
        });
        g.prey = options[0] || null;
      }
      if (!g.prey) {
        // Nothing to steal: glide across and leave.
        g.x += g.dir * speed * dt;
        if (g.x < -40 || g.x > s.W + 40) s.gull = null;
        return;
      }
      var tx = g.prey.x, ty = g.prey.y - 8;
      var dx = tx - g.x, dy = ty - g.y, dist = Math.sqrt(dx * dx + dy * dy);
      g.dir = dx >= 0 ? 1 : -1;
      if (dist < 5) {
        g.state = "leave";
        g.prey.carried = true;
        emit(s, { t: "steal", x: g.prey.x, y: g.prey.y });
      } else {
        var step = Math.min(dist, speed * 1.2 * dt);
        g.x += dx / dist * step;
        g.y += dy / dist * step;
      }
    } else if (g.state === "leave" || g.state === "flee") {
      g.x += g.dir * speed * dt;
      g.y -= speed * 0.7 * dt;
      if (g.prey && g.prey.carried) { g.prey.x = g.x + g.dir * 4; g.prey.y = g.y + 20; }
      if (g.y < -30 || g.x < -40 || g.x > s.W + 40) {
        if (g.prey && g.prey.carried) { g.prey.done = true; g.prey.stolen = true; s.steals++; }
        s.gull = null;
        return;
      }
    }
    // Bonk: the crab jumps into the gull and it lets go.
    if (s.gull && s.crab.lift > 4 && g.state !== "flee") {
      var top = crabTop(s);
      if (Math.abs(g.x - s.crab.x) < 26 && g.y + 12 >= top && g.y - 12 <= top + 16) {
        if (g.prey && g.prey.carried) { g.prey.carried = false; g.prey.y = Math.max(g.prey.y, SURFACE_Y); }
        g.prey = null;
        g.state = "flee";
        g.dir = g.x < s.W / 2 ? -1 : 1;
        s.bonks++;
        s.score += 50;
        emit(s, { t: "bonk", x: g.x, y: g.y, points: 50 });
      }
    }
  }

  /* ---------- Step --------------------------------------------------------
     input: { left, right, targetX (number or null), jump (true on the frame
     the jump was pressed) }. dt in seconds (clamped by the caller).       */
  function step(s, dt, input) {
    input = input || {};
    if (s.over) return;
    var crab = s.crab;

    // Crab movement works in the countdown too, so players can get ready.
    // Three ways to move:
    //  - targetX: a tap, click or drag on the play area. The crab walks to
    //    that spot and keeps going after the finger lifts.
    //  - tap: -1 or +1 on the frame an arrow key goes down. The crab takes
    //    one clear step (STEP art pixels), however short the key press.
    //  - left / right held: a smooth walk for as long as the key is down.
    var minX = 22, maxX = s.W - 22;
    if (input.targetX != null) crab.goal = input.targetX;
    if (input.tap) {
      var from = (crab.goal != null && (crab.goal - crab.x) * input.tap > 0) ? crab.goal : crab.x;
      crab.goal = from + input.tap * STEP;
    }
    if (crab.goal != null) crab.goal = Math.max(minX, Math.min(maxX, crab.goal));
    var held = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    var vx = 0;
    if (held) {
      vx = held * 115;
      // A held key overrides a step that is behind the crab or the other way.
      if (crab.goal != null && (crab.goal - crab.x) * held <= 0) crab.goal = null;
    } else if (crab.goal != null) {
      var d = crab.goal - crab.x;
      if (Math.abs(d) <= 0.5) { crab.x = crab.goal; crab.goal = null; }
      else vx = Math.max(-170, Math.min(170, d * 12 + (d > 0 ? 25 : -25)));
      if (vx && Math.abs(vx * dt) >= Math.abs(d)) { vx = d / dt; }
    }
    crab.x = Math.max(minX, Math.min(maxX, crab.x + vx * dt));
    if (crab.goal != null && Math.abs(crab.goal - crab.x) <= 0.5) { crab.x = crab.goal; crab.goal = null; }
    crab.moving = Math.abs(vx) > 5;
    if (vx > 5) crab.facing = 1; else if (vx < -5) crab.facing = -1;
    if (crab.moving) crab.anim += dt;
    if (input.jump && crab.lift === 0) { crab.vy = 175; emit(s, { t: "jump" }); }
    if (crab.lift > 0 || crab.vy > 0) {
      crab.lift += crab.vy * dt;
      crab.vy -= 620 * dt;
      if (crab.lift <= 0) { crab.lift = 0; crab.vy = 0; }
    }
    if (crab.hurt > 0) crab.hurt = Math.max(0, crab.hurt - dt);
    if (crab.joy > 0) crab.joy = Math.max(0, crab.joy - dt);

    if (s.phase === "countdown") {
      s.countdown -= dt;
      if (s.countdown <= 0) { s.phase = "play"; s.spawnTimer = 0; emit(s, { t: "go" }); }
      return;
    }

    s.time += dt;
    if (s.banner) { s.banner.time -= dt; if (s.banner.time <= 0) s.banner = null; }

    // Spawning.
    s.spawnTimer -= dt;
    if (s.spawnTimer <= 0 && !s.banner) {
      spawnShell(s);
      s.spawnTimer = s.warmup > 0 ? 0.75 : spawnInterval(s) * (0.8 + s.r() * 0.4);
    }

    // Shells sink, sway a little, get caught or come to rest.
    var v = sinkSpeed(s);
    for (var i = 0; i < s.shells.length; i++) {
      var sh = s.shells[i];
      if (sh.done || sh.carried) continue;
      if (sh.rest > 0) {
        sh.rest += dt;
        // A shell that reached the sand sinks into it and is gone: it has
        // no tag and can never be caught.
        if (sh.rest > SINK_SECONDS) sh.done = true;
        continue;
      }
      sh.y += v * sh.speedJitter * dt;
      sh.sway += dt * 1.6;
      if (canCatch(s, sh)) { catchShell(s, sh); if (s.over) return; continue; }
      if (sh.y >= REST_Y) {
        sh.y = REST_Y;
        sh.rest = 0.0001;
        var wasMatch = F.isMatch(s.rule, s.target, sh.frac, s.basket);
        // In level 3 with an empty basket many shells could start a pair,
        // so letting one go is not a miss.
        var counts = wasMatch && !(s.rule === "sum" && !s.basket);
        if (counts) {
          s.missed++;
          s.combo = 0;
          logReview(s, F.reviewEntry("missed", s.rule, s.target, sh.frac, s.basket));
        }
        emit(s, { t: "land", x: sh.x, y: sh.y, frac: sh.frac, missed: counts });
      }
    }
    // Forget finished shells.
    if (s.shells.length > 24) s.shells = s.shells.filter(function (sh) { return !sh.done; });

    if (s.level.gull) updateGull(s, dt);

    if (s.time >= s.duration) endRound(s, "time");
  }

  function drainEvents(s) { var e = s.events; s.events = []; return e; }

  function summary(s) {
    var attempts = s.good + s.wrong;
    return {
      level: s.level.id, levelName: s.level.name, score: s.score, good: s.good, wrong: s.wrong, missed: s.missed,
      pairs: s.pairs, bestCombo: s.bestCombo, steals: s.steals, bonks: s.bonks, practice: s.practice,
      accuracy: attempts ? Math.round((s.good / attempts) * 100) : null,
      endReason: s.endReason, livesLeft: s.lives, review: s.review.slice()
    };
  }

  var api = {
    H: H, MAX_SHELLS: MAX_SHELLS, PHONE_L1_SHELLS: PHONE_L1_SHELLS, maxShellsFor: maxShellsFor, COUNTDOWN: COUNTDOWN, WARM_Y: WARM_Y, STEP: STEP, SINK_SECONDS: SINK_SECONDS, SURFACE_Y: SURFACE_Y, SPAWN_Y: SPAWN_Y, RAMP: RAMP, SAND_Y: SAND_Y, CRAB_H: CRAB_H, REST_Y: REST_Y, ROUND_SECONDS: ROUND_SECONDS,
    START_LIVES: START_LIVES, LEVELS: LEVELS, levelById: levelById,
    createRound: createRound, step: step, drainEvents: drainEvents, summary: summary,
    crabTop: crabTop, canCatch: canCatch, multiplier: multiplier, sinkSpeed: sinkSpeed, spawnInterval: spawnInterval,
    liveShells: liveShells, spawnShell: spawnShell, endRound: endRound
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TPCore = api;
})(this);
