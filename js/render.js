/* ==========================================================================
   Tidepool Catch · render.js
   Draws the play area. The world is W x 180 art pixels; the canvas backing
   store is W*k x 180*k device pixels for a whole number k, and every sprite,
   tag and glyph is pre-scaled by k with smoothing off. Pixels stay square
   and sharp, and each frame is a handful of drawImage calls (60 fps on a
   school Chromebook).
   ========================================================================== */
(function (root) {
  "use strict";
  var PF = root.TPPixelFont, C = root.TPCore, F = root.TPFractions, SPR = root.TP_SPRITES, L = root.TPLayout;

  var RULE_LABEL = L.RULE_LABEL;

  function token(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function create(canvas, sheet, bg) {
    var ctx = canvas.getContext("2d", { alpha: false });
    var COL = {
      tagBg: token("--game-tag-bg"), ink: token("--game-tag-ink"),
      good: token("--game-good"), goodBg: token("--game-good-bg"),
      bad: token("--game-bad"), badBg: token("--game-bad-bg"),
      hudBg: token("--game-hud-bg"), hudText: token("--game-hud-text"), accent: token("--game-hud-accent")
    };
    var W = 320, k = 1, cache = {}, textCache = new Map(), bgCanvas = null, bgOffset = 0;
    var fx = { popups: [], sparkles: [], pops: [], puffs: [], bursts: [], shake: 0, basketShake: 0, bubbles: [], bubblePops: [], lastCatch: null };
    // Last frame's layout: tag offsets (so tags do not jitter), and the rects
    // the tests read to check nothing covers a tag.
    var tagPrev = {}, frameInfo = { tags: [], labels: [], hud: [] };
    var reduced = false;

    function makeCanvas(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); var x = c.getContext("2d"); x.imageSmoothingEnabled = false; return c; }

    function buildCaches() {
      cache = {}; textCache.clear();
      Object.keys(SPR).forEach(function (name) {
        var s = SPR[name];
        var c = makeCanvas(s.w * k, s.h * k), x = c.getContext("2d");
        x.drawImage(sheet, s.x, s.y, s.w, s.h, 0, 0, s.w * k, s.h * k);
        var m = makeCanvas(s.w * k, s.h * k), mx = m.getContext("2d");
        mx.translate(s.w * k, 0); mx.scale(-1, 1); mx.drawImage(c, 0, 0);
        cache[name] = { c: c, m: m, s: s };
      });
      // A 12x12 bubble for the lives display, sampled from the bubble sprite.
      var b = SPR.bubble, small = makeCanvas(12, 12);
      small.getContext("2d").drawImage(sheet, b.x, b.y, b.w, b.h, 0, 0, 12, 12);
      var sb = makeCanvas(12 * k, 12 * k); sb.getContext("2d").drawImage(small, 0, 0, 12 * k, 12 * k);
      cache.lifeBubble = { c: sb, s: { w: 12, h: 12, ax: 6, ay: 6 } };
      // Background, cropped to the world width around the centre.
      bgOffset = Math.round((320 - W) / 2);
      bgCanvas = makeCanvas(W * k, 180 * k);
      bgCanvas.getContext("2d").drawImage(bg, bgOffset, 0, W, 180, 0, 0, W * k, 180 * k);
    }

    function resize(worldW, scale) {
      W = worldW; k = scale;
      canvas.width = W * k; canvas.height = 180 * k;
      ctx.imageSmoothingEnabled = false;
      buildCaches();
    }

    /* ---------- Cached pixel text and tags --------------------------------- */
    function textCanvas(text, color, scale) {
      var key = text + "|" + color + "|" + scale;
      var c = textCache.get(key);
      if (c) return c;
      if (textCache.size > 400) textCache.clear();
      var w = PF.measure(text, scale), h = PF.GH * scale;
      c = makeCanvas(w * k, h * k);
      var x = c.getContext("2d");
      x.scale(k, k);
      PF.draw(x, text, 0, 0, scale, color);
      c.aw = w; c.ah = h;
      textCache.set(key, c);
      return c;
    }

    /* A paper plate with a 1px ink border and clipped corners. */
    function plate(x, px, py, w, h, fill, line) {
      x.fillStyle = line;
      x.fillRect(px + 1, py, w - 2, h); x.fillRect(px, py + 1, w, h - 2);
      x.fillStyle = fill;
      x.fillRect(px + 1, py + 1, w - 2, h - 2);
    }

    /* Stacked fraction: numerator, bar, denominator. Returns {w, h}. */
    function drawStacked(x, f, px, py, color) {
      var nt = String(f.n), dt = String(f.d);
      var w = Math.max(PF.measure(nt), PF.measure(dt));
      x.fillStyle = color;
      PF.draw(x, nt, px + Math.round((w - PF.measure(nt)) / 2), py, 1);
      x.fillRect(px - 1, py + PF.GH + 1, w + 2, 1);
      PF.draw(x, dt, px + Math.round((w - PF.measure(dt)) / 2), py + PF.GH + 3, 1);
      return { w: w, h: PF.GH * 2 + 3 };
    }

    function tagCanvas(f) {
      var key = "tag|" + f.n + "/" + f.d;
      var c = textCache.get(key);
      if (c) return c;
      var inner = Math.max(PF.measure(String(f.n)), PF.measure(String(f.d)));
      var w = inner + 6, h = PF.GH * 2 + 3 + 6;
      c = makeCanvas(w * k, h * k);
      var x = c.getContext("2d"); x.scale(k, k);
      plate(x, 0, 0, w, h, COL.tagBg, COL.ink);
      drawStacked(x, f, 3, 3, COL.ink);
      c.aw = w; c.ah = h;
      textCache.set(key, c);
      return c;
    }

    /* ---------- Drawing helpers ------------------------------------------- */
    function px(v) { return Math.round(v * k); }
    function blit(c, ax, ay) { ctx.drawImage(c, px(ax), px(ay)); }
    function sprite(name, x, y, flip, alpha) {
      var e = cache[name]; if (!e) return;
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.drawImage(flip ? e.m : e.c, px(x - (flip ? e.s.w - e.s.ax : e.s.ax)), px(y - e.s.ay));
      if (alpha != null) ctx.globalAlpha = 1;
    }
    function text(t, x, y, color, scale) { var c = textCanvas(t, color, scale || 1); blit(c, x, y); return c.aw; }
    function textCentered(t, cx, y, color, scale) { var c = textCanvas(t, color, scale || 1); blit(c, cx - c.aw / 2, y); return c.aw; }
    function rect(x, y, w, h, color, alpha) {
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.fillStyle = color; ctx.fillRect(px(x), px(y), px(w), px(h));
      if (alpha != null) ctx.globalAlpha = 1;
    }
    function platePx(x, y, w, h, fill, line, alpha) {
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.fillStyle = line; ctx.fillRect(px(x + 1), px(y), px(w - 2), px(h)); ctx.fillRect(px(x), px(y + 1), px(w), px(h - 2));
      ctx.fillStyle = fill; ctx.fillRect(px(x + 1), px(y + 1), px(w - 2), px(h - 2));
      if (alpha != null) ctx.globalAlpha = 1;
    }

    /* ---------- Effects, driven by core events ----------------------------- */
    function onEvent(e) {
      switch (e.t) {
        case "catch":
          fx.lastCatch = { x: e.x, y: e.y };
          if (e.good) {
            fx.popups.push({ text: "\u2713 +" + e.points, good: true, x: e.x, y: e.y - 18, t: 0, life: 0.9 });
            fx.sparkles.push({ x: e.x, y: e.y, t: 0 });
          } else {
            // Say why, right away: "3/4 > 1/3" or "1/5+2/5=3/5".
            fx.popups.push({ text: "\u2717 NOT QUITE", sub: whyShort(e), good: false, x: e.x, y: e.y - 18, t: 0, life: 1.8 });
            // A small shake of the crab and its basket, never under reduced motion.
            if (!reduced) { fx.shake = 0.3; if (e.rule === "sum") fx.basketShake = 0.3; }
          }
          break;
        case "combo":
          if (e.mult >= 3 && e.combo % 3 === 0) {
            var at = fx.lastCatch || { x: W / 2, y: 120 };
            fx.bursts.push({ text: "COMBO x" + e.mult, mult: e.mult, x: at.x, y: at.y - 34, t: 0, life: 1.2 });
          }
          break;
        case "lifeLost": fx.bubblePops.push({ i: e.lives, t: 0 }); break;
        case "pop": fx.pops.push({ x: e.x, y: e.y, t: 0 }); break;
        case "bonk":
          fx.popups.push({ text: "\u2713 BONK +" + e.points, good: true, x: e.x, y: e.y + 6, t: 0, life: 1 });
          fx.sparkles.push({ x: e.x, y: e.y, t: 0 });
          break;
        case "steal": fx.popups.push({ text: "STOLEN", good: null, x: e.x, y: e.y - 18, t: 0, life: 1 }); break;
        case "land":
          if (!reduced) for (var i = 0; i < 6; i++) fx.puffs.push({ x: e.x + (i - 2.5) * 3, y: e.y + 8, vx: (i - 2.5) * 9, vy: -12 - (i % 2) * 6, t: 0 });
          if (e.missed) fx.popups.push({ text: "MISSED", good: null, x: e.x, y: e.y - 20, t: 0, life: 1 });
          break;
      }
    }

    function updateFx(dt) {
      var keep = function (list, life) { return list.filter(function (p) { p.t += dt; return p.t < (p.life || life); }); };
      fx.popups = keep(fx.popups, 1);
      fx.sparkles = keep(fx.sparkles, 0.36);
      fx.pops = keep(fx.pops, 0.3);
      fx.bubblePops = keep(fx.bubblePops, 0.4);
      fx.bursts = keep(fx.bursts, 1.2);
      fx.puffs = keep(fx.puffs, 0.45);
      fx.puffs.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 50 * dt; });
      fx.shake = Math.max(0, fx.shake - dt);
      fx.basketShake = Math.max(0, fx.basketShake - dt);
      if (!reduced) {
        if (fx.bubbles.length < 7 && Math.random() < dt * 1.5) fx.bubbles.push({ x: 10 + Math.random() * (W - 20), y: 150, v: 8 + Math.random() * 8, s: Math.random() < 0.5 ? 1 : 2 });
        fx.bubbles = fx.bubbles.filter(function (b) { b.y -= b.v * dt; b.x += Math.sin(b.y / 9) * 0.1; return b.y > C.SURFACE_Y - 6; });
      } else fx.bubbles = [];
    }

    function whyShort(e) {
      if (e.rule === "sum" && e.basket) {
        var t = F.addLike(e.basket, e.frac);
        return F.str(e.basket) + "+" + F.str(e.frac) + "=" + F.str(t);
      }
      var c = F.compare(e.frac, e.target);
      return F.str(e.frac) + (c > 0 ? " > " : c < 0 ? " < " : " = ") + F.str(e.target);
    }

    function clearFx() { fx.popups = []; fx.sparkles = []; fx.pops = []; fx.puffs = []; fx.bursts = []; fx.shake = 0; fx.basketShake = 0; fx.bubblePops = []; tagPrev = {}; }

    /* ---------- Scene ------------------------------------------------------ */
    /* The shell sprite only: tags are drawn in their own layer on top. */
    function drawShell(sh) {
      var sway = reduced ? 0 : Math.sin(sh.sway) * 1.5;
      var x = sh.x + sway, y = sh.y;
      if (sh.rest > 0) {
        // Missed: it sinks into the sand and fades, with no tag, so it never
        // looks catchable. Under reduced motion it only fades.
        var k01 = Math.min(1, sh.rest / C.SINK_SECONDS);
        var e = cache[sh.sprite], bottom = Math.round(sh.y + e.s.h / 2);
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, px(W), px(bottom)); ctx.clip();
        sprite(sh.sprite, x, y + (reduced ? 0 : Math.round(k01 * e.s.h * 0.85)), false, Math.max(0, 1 - k01 * (reduced ? 1 : 0.6)));
        ctx.restore();
        return;
      }
      sprite(sh.sprite, x, y);
    }

    /* A 1px string from the shell to the nearest point of its tag. */
    function drawString(ax, ay, r) {
      var tx = Math.max(r.x, Math.min(r.x + r.w - 1, ax)), ty = r.y + r.h;
      if (ay <= ty) return;
      var dx = tx - ax, dy = ty - ay, n = Math.max(Math.abs(dx), Math.abs(dy));
      ctx.fillStyle = COL.ink;
      for (var i = 0; i <= n; i++) ctx.fillRect(px(Math.round(ax + dx * i / n)), px(Math.round(ay + dy * i / n)), k, k);
    }

    function drawTags(s, hud) {
      var res = L.sceneTags(s, W, PF, SPR, tagPrev, hud);
      var next = {}, rects = [];
      res.items.forEach(function (it) {
        var r = res.placed[it.id];
        next[it.id] = { dx: r.dx, dy: r.dy };
        drawString(it.ax, it.ay - 1, r);
        ctx.drawImage(tagCanvas(it.shell.frac), px(r.x), px(r.y));
        rects.push({ id: it.id, x: r.x, y: r.y, w: r.w, h: r.h });
      });
      tagPrev = next;
      return rects;
    }

    function drawCrab(crab, t) {
      var name, hop = 0;
      if (crab.lift > 0) name = "crab_jump";
      else if (crab.joy > 0) {
        // Happy: claws up, and a little hop when motion is on.
        name = "crab_jump";
        if (!reduced) hop = Math.round(Math.sin(Math.PI * (1 - crab.joy / 0.45)) * 4);
      }
      else if (crab.moving && !reduced) name = ["crab_walk1", "crab_walk2", "crab_walk3", "crab_walk2"][Math.floor(crab.anim * 10) % 4];
      else if (crab.moving) name = ["crab_walk1", "crab_walk3"][Math.floor(crab.anim * 6) % 2];
      else name = "crab_walk1";
      // Wrong catch: a short side-to-side shake (about 6 swings a second).
      var jiggle = (!reduced && fx.shake > 0) ? Math.round(Math.sin(fx.shake * 40) * 2) : 0;
      sprite(name, crab.x + jiggle, C.SAND_Y - crab.lift - hop, crab.facing < 0);
    }

    function drawGull(g, t) {
      // Flap at 5 frames a second; hold one frame under reduced motion.
      var name = reduced ? "gull_glide" : (Math.floor(g.t * 5) % 2 === 0 ? "gull_flap" : "gull_glide");
      // The sprites face right.
      sprite(name, g.x, g.y, g.dir < 0);
    }

    function drawFx() {
      fx.puffs.forEach(function (p) { rect(Math.round(p.x), Math.round(p.y), 2, 2, COL.tagBg, Math.max(0, 0.8 - p.t / 0.45 * 0.8)); });
      fx.bursts.forEach(function (b) {
        // A ring of sparkles flies out from the crab (motion on only).
        if (reduced || b.t > 0.6) return;
        var r = 8 + b.t / 0.6 * 30, n = b.mult >= 4 ? 10 : 8;
        for (var i = 0; i < n; i++) {
          var a = i / n * Math.PI * 2;
          sprite(i % 2 ? "sparkle_small" : "sparkle_big", b.x + Math.cos(a) * r, b.y + 30 + Math.sin(a) * r * 0.7, false, 1 - b.t / 0.6);
        }
      });
      fx.pops.forEach(function (p) { sprite("sparkle_small", p.x, p.y, false, 1 - p.t / 0.3); });
      fx.sparkles.forEach(function (s) {
        if (reduced) { sprite("sparkle_small", s.x, s.y - 4, false, 1 - s.t / 0.36); return; }
        var f = Math.min(2, Math.floor(s.t / 0.12));
        sprite(["sparkle_small", "sparkle_big", "sparkle_burst"][f], s.x, s.y - 4);
      });
    }

    /* Labels (feedback popups and combo bursts) never cover a tag, the signs
       at the top or each other: each one finds the nearest clear spot, and
       keeps it while it stays clear. */
    function drawLabels(avoid) {
      var placed = [];
      var bounds = { minX: 1, minY: 1, maxX: W - 1, maxY: 178 };
      function place(p, w, h, wantX, wantY) {
        var all = avoid.concat(placed), r = null;
        if (p.pos) {
          var keep = { x: p.pos.x, y: Math.round(wantY + p.pos.oy), w: w, h: h };
          if (L.inBounds(keep, bounds) && all.every(function (q) { return !L.overlaps(keep, q, 1); })) r = keep;
        }
        if (!r) {
          r = L.placeLabel({ x: wantX, y: wantY, w: w, h: h }, all, bounds);
          p.pos = { x: r.x, oy: r.y - wantY };
        }
        placed.push(r);
        return r;
      }
      fx.popups.forEach(function (p) {
        var rise = reduced ? 0 : Math.min(1, p.t / 0.5) * 10;
        var a = p.t > p.life - 0.3 ? Math.max(0, (p.life - p.t) / 0.3) : 1;
        var color = p.good === true ? COL.good : p.good === false ? COL.bad : COL.ink;
        var fill = p.good === true ? COL.goodBg : p.good === false ? COL.badBg : COL.tagBg;
        var tc = textCanvas(p.text, color, 1);
        var sc = p.sub ? textCanvas(p.sub, COL.ink, 1) : null;
        var w = Math.max(tc.aw, sc ? sc.aw : 0) + 6, h = PF.GH + 6 + (sc ? PF.GH + 3 : 0);
        var r = place(p, w, h, Math.round(p.x - w / 2), Math.round(p.y - rise));
        platePx(r.x, r.y, w, h, fill, color, a);
        ctx.globalAlpha = a; blit(tc, r.x + 3, r.y + 3);
        if (sc) blit(sc, r.x + Math.round((w - sc.aw) / 2), r.y + 3 + PF.GH + 3);
        ctx.globalAlpha = 1;
      });
      fx.bursts.forEach(function (b) {
        // Ink plate, gold words: the arcade combo call-out.
        var scale = PF.measure(b.text, 2) + 10 <= W - 4 ? 2 : 1;
        var tc = textCanvas(b.text, COL.accent, scale);
        var w = tc.aw + 10, h = PF.GH * scale + 8;
        var a = b.t > b.life - 0.3 ? Math.max(0, (b.life - b.t) / 0.3) : 1;
        var rise = reduced ? 0 : Math.round(Math.min(1, b.t / 0.3) * 6);
        var r = place(b, w, h, Math.round(b.x - w / 2), Math.round(b.y - rise));
        platePx(r.x, r.y, w, h, COL.hudBg, COL.accent, a);
        ctx.globalAlpha = a; blit(tc, r.x + 5, r.y + 4); ctx.globalAlpha = 1;
      });
      return placed;
    }

    /* ---------- HUD (inside the pixel play area) --------------------------- */
    function drawHud(s, hud) {
      // Lives and time, top left.
      var timeText = hud.timeText, lw = hud.left.w;
      platePx(3, 3, lw, 29, COL.hudBg, COL.hudBg, 0.88);
      for (var i = 0; i < C.START_LIVES; i++) {
        var bx = 6 + i * 14, alive = i < s.lives;
        if (alive) blit(cache.lifeBubble.c, bx, 6);
        else {
          // An empty ring for a lost bubble, so the count reads by shape too.
          var pop = fx.bubblePops.find(function (p) { return p.i === i; });
          if (pop && !reduced) sprite("sparkle_small", bx + 6, 12, false, 1 - pop.t / 0.4);
          rect(bx + 3, 6, 6, 1, COL.hudText, 0.5); rect(bx + 3, 17, 6, 1, COL.hudText, 0.5);
          rect(bx, 9, 1, 6, COL.hudText, 0.5); rect(bx + 11, 9, 1, 6, COL.hudText, 0.5);
          rect(bx + 1, 7, 2, 2, COL.hudText, 0.5); rect(bx + 9, 7, 2, 2, COL.hudText, 0.5);
          rect(bx + 1, 15, 2, 2, COL.hudText, 0.5); rect(bx + 9, 15, 2, 2, COL.hudText, 0.5);
        }
      }
      text(timeText, 6, 21, COL.hudText);

      // Score and combo, top right.
      var scoreText = hud.scoreText, comboText = hud.comboText;
      var rw = hud.right.w, rx = hud.right.x;
      platePx(rx, 3, rw, hud.right.h, COL.hudBg, COL.hudBg, 0.88);
      text("SCORE", rx + 3, 6, COL.accent);
      text(scoreText, rx + 3, 15, COL.hudText);
      if (comboText) text(comboText, rx + 3, 24, COL.accent);

      // Target sign, top centre.
      // On narrow play areas the label wraps to two lines so the sign clears
      // the lives and score plates (worked out in layout.js).
      var label = RULE_LABEL[s.rule], lines = hud.lines, lwid = hud.lwid;
      var sx = hud.sign.x, sw = hud.sign.w, sh = hud.sign.h;
      platePx(sx, 3, sw, sh, COL.tagBg, COL.ink);
      if (lines.length === 1) text(label, sx + 4, 11, COL.ink);
      else { text(lines[0], sx + 4, 6, COL.ink); text(lines[1], sx + 4, 15, COL.ink); }
      ctx.save(); ctx.scale(k, k); drawStacked(ctx, s.target, sx + lwid + 8, 6, COL.ink); ctx.restore();
      if (hud.basket) {
        var b = hud.basket;
        var bs = (!reduced && fx.basketShake > 0) ? Math.round(Math.sin(fx.basketShake * 40) * 2) : 0;
        platePx(b.x + bs, b.y, b.w, b.h, COL.tagBg, COL.ink);
        text(hud.basketText, b.x + bs + 4, b.y + 3, COL.ink);
      }
    }

    function drawCenterPlate(lines, dy) {
      var w = 0, h = 6;
      lines.forEach(function (l) {
        // Shrink a line that would not fit a narrow play area.
        while (l.s > 1 && PF.measure(l.t, l.s) + 12 > W - 8) l.s--;
        w = Math.max(w, PF.measure(l.t, l.s)); h += PF.GH * l.s + 4;
      });
      w += 12;
      var x = Math.round((W - w) / 2), y = Math.round(96 - h / 2 + (dy || 0));
      platePx(x, y, w, h, COL.tagBg, COL.ink);
      var cy = y + 5;
      lines.forEach(function (l) { textCentered(l.t, W / 2, cy, l.c || COL.ink, l.s); cy += PF.GH * l.s + 4; });
    }

    function draw(s, dt, opts) {
      opts = opts || {};
      updateFx(dt);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bgCanvas, 0, 0);
      fx.bubbles.forEach(function (b) { rect(Math.round(b.x), Math.round(b.y), b.s, b.s, COL.tagBg, 0.55); });
      for (var i = 0; i < s.shells.length; i++) if (!s.shells[i].done && !s.shells[i].carried) drawShell(s.shells[i]);
      drawCrab(s.crab);
      if (s.gull) {
        drawGull(s.gull);
        // A stolen shell hangs from the gull's feet, in front of it.
        for (var j = 0; j < s.shells.length; j++) if (s.shells[j].carried && !s.shells[j].done) drawShell(s.shells[j]);
      }
      drawFx();
      // Tags sit on top of every sprite, clear of the signs and each other,
      // so none is ever covered. Labels then find spots clear of the tags.
      var showHud = opts.hud !== false && s.target;
      var hud = showHud ? L.hudLayout(s, W, PF) : null;
      var tags = drawTags(s, hud);
      var labels = drawLabels(tags.concat(hud ? hud.rects : []));
      frameInfo = { tags: tags, labels: labels, hud: hud ? hud.rects : [] };
      if (hud) drawHud(s, hud);
      if (s.phase === "countdown" && opts.hud !== false) {
        // The level card: what to catch, then GO.
        var lvl0 = s.level;
        var since = C.COUNTDOWN - s.countdown;
        var drop = reduced ? 0 : -Math.round(Math.max(0, 1 - since / 0.25) * 24);
        if (s.countdown > 0.45) {
          drawCenterPlate([
            { t: "LEVEL " + lvl0.id, s: 1 },
            { t: lvl0.name.toUpperCase(), s: 2 },
            { t: RULE_LABEL[s.rule] + " " + F.str(s.target), s: 1 }
          ], drop);
        } else {
          drawCenterPlate([{ t: "GO", s: 3 }]);
        }
      } else if (s.banner) {
        var lvl = s.level;
        var title = lvl.rules.length > 1 ? "NEW RULE" : "NEW TARGET";
        drawCenterPlate([{ t: title, s: 2 }, { t: RULE_LABEL[s.rule] + " " + F.str(s.target), s: 1 }]);
      }
    }

    return {
      resize: resize, draw: draw, onEvent: onEvent, clearFx: clearFx,
      setReduced: function (r) { reduced = !!r; if (reduced) fx.bubbles = []; },
      get W() { return W; }, get k() { return k; }, get shake() { return Math.max(fx.shake, fx.basketShake); },
      get fxCount() { return fx.popups.length + fx.sparkles.length + fx.bursts.length; }, get frame() { return frameInfo; },
      get bursts() { return fx.bursts.map(function (b) { return b.text; }); }
    };
  }

  root.TPRender = { create: create };
})(this);
