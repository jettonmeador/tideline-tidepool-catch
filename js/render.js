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
  var PF = root.TPPixelFont, C = root.TPCore, F = root.TPFractions, SPR = root.TP_SPRITES;

  var RULE_LABEL = { equivalent: "EQUAL TO", greater: "GREATER THAN", sum: "ADD UP TO" };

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
    var fx = { popups: [], sparkles: [], pops: [], shake: 0, bubbles: [], bubblePops: [] };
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
          if (e.good) {
            fx.popups.push({ text: "\u2713 +" + e.points, good: true, x: e.x, y: e.y - 18, t: 0, life: 0.9 });
            fx.sparkles.push({ x: e.x, y: e.y, t: 0 });
          } else {
            fx.popups.push({ text: "\u2717 NOT QUITE", good: false, x: e.x, y: e.y - 18, t: 0, life: 1.3 });
            if (!reduced) fx.shake = 0.25;
          }
          break;
        case "lifeLost": fx.bubblePops.push({ i: e.lives, t: 0 }); break;
        case "pop": fx.pops.push({ x: e.x, y: e.y, t: 0 }); break;
        case "bonk":
          fx.popups.push({ text: "\u2713 BONK +" + e.points, good: true, x: e.x, y: e.y + 6, t: 0, life: 1 });
          fx.sparkles.push({ x: e.x, y: e.y, t: 0 });
          break;
        case "steal": fx.popups.push({ text: "STOLEN", good: null, x: e.x, y: e.y - 18, t: 0, life: 1 }); break;
        case "land": if (e.missed) fx.popups.push({ text: "MISSED", good: null, x: e.x, y: e.y - 24, t: 0, life: 1 }); break;
      }
    }

    function updateFx(dt) {
      var keep = function (list, life) { return list.filter(function (p) { p.t += dt; return p.t < (p.life || life); }); };
      fx.popups = keep(fx.popups, 1);
      fx.sparkles = keep(fx.sparkles, 0.36);
      fx.pops = keep(fx.pops, 0.3);
      fx.bubblePops = keep(fx.bubblePops, 0.4);
      fx.shake = Math.max(0, fx.shake - dt);
      if (!reduced) {
        if (fx.bubbles.length < 7 && Math.random() < dt * 1.5) fx.bubbles.push({ x: 10 + Math.random() * (W - 20), y: 150, v: 8 + Math.random() * 8, s: Math.random() < 0.5 ? 1 : 2 });
        fx.bubbles = fx.bubbles.filter(function (b) { b.y -= b.v * dt; b.x += Math.sin(b.y / 9) * 0.1; return b.y > C.SURFACE_Y - 6; });
      } else fx.bubbles = [];
    }

    function clearFx() { fx.popups = []; fx.sparkles = []; fx.pops = []; fx.shake = 0; fx.bubblePops = []; }

    /* ---------- Scene ------------------------------------------------------ */
    function drawShell(sh, t) {
      var sway = reduced ? 0 : Math.sin(sh.sway) * 1.5;
      var x = sh.x + sway, y = sh.y;
      var alpha = sh.rest > 0 ? Math.max(0, 1 - sh.rest / 0.9) : 1;
      var tag = tagCanvas(sh.frac);
      var e = cache[sh.sprite];
      var top = y - e.s.h / 2;
      if (alpha < 1) ctx.globalAlpha = alpha;
      // String from tag to shell, then the tag.
      rect(Math.round(x), top - 3, 1, 3, COL.ink);
      ctx.drawImage(tag, px(Math.round(x - tag.aw / 2)), px(top - 3 - tag.ah));
      ctx.globalAlpha = 1;
      sprite(sh.sprite, x, y, false, alpha < 1 ? alpha : null);
    }

    function drawCrab(crab, t) {
      var name;
      if (crab.lift > 0) name = "crab_jump";
      else if (crab.moving && !reduced) name = ["crab_walk1", "crab_walk2", "crab_walk3", "crab_walk2"][Math.floor(crab.anim * 10) % 4];
      else if (crab.moving) name = ["crab_walk1", "crab_walk3"][Math.floor(crab.anim * 6) % 2];
      else name = "crab_walk1";
      var jiggle = (!reduced && crab.hurt > 0) ? Math.round(Math.sin(crab.hurt * 50)) : 0;
      sprite(name, crab.x + jiggle, C.SAND_Y - crab.lift, crab.facing < 0);
    }

    function drawGull(g, t) {
      // Flap at 5 frames a second; hold one frame under reduced motion.
      var name = reduced ? "gull_glide" : (Math.floor(g.t * 5) % 2 === 0 ? "gull_flap" : "gull_glide");
      // The sprites face right.
      sprite(name, g.x, g.y, g.dir < 0);
    }

    function drawFx() {
      fx.bubbles.forEach(function (b) { rect(Math.round(b.x), Math.round(b.y), b.s, b.s, COL.tagBg, 0.55); });
      fx.pops.forEach(function (p) { sprite("sparkle_small", p.x, p.y, false, 1 - p.t / 0.3); });
      fx.sparkles.forEach(function (s) {
        if (reduced) { sprite("sparkle_small", s.x, s.y - 4, false, 1 - s.t / 0.36); return; }
        var f = Math.min(2, Math.floor(s.t / 0.12));
        sprite(["sparkle_small", "sparkle_big", "sparkle_burst"][f], s.x, s.y - 4);
      });
      fx.popups.forEach(function (p) {
        var rise = reduced ? 0 : Math.min(1, p.t / 0.5) * 10;
        var a = p.t > p.life - 0.3 ? Math.max(0, (p.life - p.t) / 0.3) : 1;
        var color = p.good === true ? COL.good : p.good === false ? COL.bad : COL.ink;
        var fill = p.good === true ? COL.goodBg : p.good === false ? COL.badBg : COL.tagBg;
        var tc = textCanvas(p.text, color, 1);
        var w = tc.aw + 6, h = PF.GH + 6;
        var x = Math.max(2, Math.min(W - w - 2, Math.round(p.x - w / 2))), y = Math.round(p.y - rise);
        platePx(x, y, w, h, fill, color, a);
        ctx.globalAlpha = a; blit(tc, x + 3, y + 3); ctx.globalAlpha = 1;
      });
    }

    /* ---------- HUD (inside the pixel play area) --------------------------- */
    function drawHud(s) {
      // Lives and time, top left.
      var secs = Math.max(0, Math.ceil(s.duration - s.time));
      var timeText = "TIME " + secs;
      var lw = Math.max(3 * 14 - 2, PF.measure(timeText)) + 6;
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
      var scoreText = String(s.score);
      var mult = C.multiplier(s.combo);
      var comboText = mult > 1 ? "x" + mult : "";
      var rw = Math.max(PF.measure("SCORE"), PF.measure(scoreText), PF.measure(comboText)) + 6;
      var rx = W - 3 - rw;
      platePx(rx, 3, rw, comboText ? 34 : 25, COL.hudBg, COL.hudBg, 0.88);
      text("SCORE", rx + 3, 6, COL.accent);
      text(scoreText, rx + 3, 15, COL.hudText);
      if (comboText) text(comboText, rx + 3, 24, COL.accent);

      // Target sign, top centre.
      var label = RULE_LABEL[s.rule];
      var lines = [label];
      var fw = Math.max(PF.measure(String(s.target.n)), PF.measure(String(s.target.d)));
      // On narrow play areas the label wraps to two lines so the sign clears
      // the lives and score plates.
      var room = W - 2 * Math.max(lw + 6, rw + 6) - 4;
      if (PF.measure(label) + fw + 12 > room) {
        var words = label.split(" ");
        lines = [words.slice(0, -1).join(" "), words[words.length - 1]];
      }
      var lwid = Math.max.apply(null, lines.map(function (l) { return PF.measure(l); }));
      var sw = lwid + fw + 12, sh = 23;
      var sx = Math.round((W - sw) / 2);
      platePx(sx, 3, sw, sh, COL.tagBg, COL.ink);
      if (lines.length === 1) text(label, sx + 4, 11, COL.ink);
      else { text(lines[0], sx + 4, 6, COL.ink); text(lines[1], sx + 4, 15, COL.ink); }
      ctx.save(); ctx.scale(k, k); drawStacked(ctx, s.target, sx + lwid + 8, 6, COL.ink); ctx.restore();
      if (s.rule === "sum") {
        var bt = s.basket ? "BASKET " + F.str(s.basket) + " + ?" : "BASKET EMPTY";
        var bw = PF.measure(bt) + 8;
        platePx(Math.round((W - bw) / 2), 28, bw, PF.GH + 6, COL.tagBg, COL.ink);
        text(bt, Math.round((W - bw) / 2) + 4, 31, COL.ink);
      }
    }

    function drawCenterPlate(lines) {
      var w = 0, h = 6;
      lines.forEach(function (l) { w = Math.max(w, PF.measure(l.t, l.s)); h += PF.GH * l.s + 4; });
      w += 12;
      var x = Math.round((W - w) / 2), y = Math.round(92 - h / 2);
      platePx(x, y, w, h, COL.tagBg, COL.ink);
      var cy = y + 5;
      lines.forEach(function (l) { textCentered(l.t, W / 2, cy, l.c || COL.ink, l.s); cy += PF.GH * l.s + 4; });
    }

    function draw(s, dt, opts) {
      opts = opts || {};
      updateFx(dt);
      var sx = 0, sy = 0;
      if (fx.shake > 0 && !reduced) { sx = Math.round((Math.random() - 0.5) * 4); sy = Math.round((Math.random() - 0.5) * 3); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bgCanvas, px(sx), px(sy));
      if (sx || sy) ctx.translate(px(sx), px(sy));
      for (var i = 0; i < s.shells.length; i++) if (!s.shells[i].done && !s.shells[i].carried) drawShell(s.shells[i]);
      drawCrab(s.crab);
      if (s.gull) {
        drawGull(s.gull);
        // A stolen shell hangs from the gull's feet, in front of it.
        for (var j = 0; j < s.shells.length; j++) if (s.shells[j].carried && !s.shells[j].done) drawShell(s.shells[j]);
      }
      drawFx();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (opts.hud !== false && s.target) drawHud(s);
      if (s.phase === "countdown" && opts.hud !== false) {
        var n = Math.ceil(s.countdown);
        drawCenterPlate([{ t: "GET READY", s: 1 }, { t: n > 0 ? String(n) : "GO", s: 3 }]);
      } else if (s.banner) {
        var lvl = s.level;
        var title = lvl.rules.length > 1 ? "NEW RULE" : "NEW TARGET";
        drawCenterPlate([{ t: title, s: 2 }, { t: RULE_LABEL[s.rule] + " " + F.str(s.target), s: 1 }]);
      }
    }

    return {
      resize: resize, draw: draw, onEvent: onEvent, clearFx: clearFx,
      setReduced: function (r) { reduced = !!r; if (reduced) fx.bubbles = []; },
      get W() { return W; }, get k() { return k; }, get shake() { return fx.shake; }, get fxCount() { return fx.popups.length + fx.sparkles.length; }
    };
  }

  root.TPRender = { create: create };
})(this);
