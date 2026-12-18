/* ==========================================================================
   Tidepool Catch · layout.js
   Places fraction tags so none covers another, none hides under the signs
   at the top, and each stays tied to its shell by a short string. Also
   places feedback labels ("MISSED", "+100") where they do not cover tags.
   Pure functions, no DOM: tested in Node (tests/layout.test.js).
   Units are art pixels.
   ========================================================================== */
(function (root) {
  "use strict";

  var GAP = 2; // at least two clear pixels between tags, so each reads on its own

  function overlaps(a, b, gap) {
    gap = gap == null ? GAP : gap;
    return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
  }
  function overlapArea(a, b) {
    var w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    var h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function inBounds(r, b) { return r.x >= b.minX && r.y >= b.minY && r.x + r.w <= b.maxX && r.y + r.h <= b.maxY; }

  /* Candidate offsets, cheapest first: sideways is cheap, up costs a little
     more, down (over the tag's own shell) costs most. */
  var candCache = {};
  function candidates(maxDx, maxUp, maxDown) {
    var key = maxDx + "|" + maxUp + "|" + maxDown;
    if (candCache[key]) return candCache[key];
    var list = [];
    for (var dy = -maxUp; dy <= maxDown; dy += 2) {
      for (var dx = -maxDx; dx <= maxDx; dx += 2) {
        list.push({ dx: dx, dy: dy, cost: Math.abs(dx) + (dy < 0 ? -dy * 1.4 : dy * 3) });
      }
    }
    list.sort(function (a, b) { return a.cost - b.cost || Math.abs(a.dx) - Math.abs(b.dx) || a.dx - b.dx; });
    return (candCache[key] = list);
  }

  /* placeTags(items, opts)
       items: [{ id, ax, ay, w, h }]  ax, ay: where the string meets the shell
              (top centre of the shell). The tag's home is centred above it.
       opts:  { bounds: {minX, minY, maxX, maxY}, obstacles: [rects],
                prev: { id: {dx, dy} } offsets from the last frame,
                string: gap between tag and shell (default 3),
                maxDx, maxUp, maxDown }
     Returns { id: {x, y, w, h, dx, dy, homeX, homeY} }.
     Lower shells (closer to the crab) are placed first, so they stay put. */
  function placeTags(items, opts) {
    opts = opts || {};
    var b = opts.bounds || { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
    var obstacles = opts.obstacles || [];
    var prev = opts.prev || {};
    var string = opts.string == null ? 3 : opts.string;
    var cands = candidates(opts.maxDx || 56, opts.maxUp || 30, opts.maxDown || 14);
    var order = items.slice().sort(function (p, q) { return q.ay - p.ay || p.id - q.id; });
    var placed = [], out = {};

    function rectFor(it, dx, dy) {
      var hx = Math.round(it.ax - it.w / 2), hy = Math.round(it.ay - string - it.h);
      // Keep the home inside the bounds first (a shell near the edge).
      hx = Math.max(b.minX, Math.min(b.maxX - it.w, hx));
      hy = Math.max(b.minY, Math.min(b.maxY - it.h, hy));
      return { x: hx + dx, y: hy + dy, w: it.w, h: it.h, dx: dx, dy: dy, homeX: hx, homeY: hy };
    }
    function free(r) {
      if (!inBounds(r, b)) return false;
      for (var i = 0; i < placed.length; i++) if (overlaps(r, placed[i])) return false;
      for (var j = 0; j < obstacles.length; j++) if (overlaps(r, obstacles[j], 0)) return false;
      return true;
    }

    order.forEach(function (it) {
      var choice = null;
      var home = rectFor(it, 0, 0);
      if (free(home)) choice = home;
      // Stay where it was last frame if that still works: no jitter.
      if (!choice && prev[it.id]) { var p = rectFor(it, prev[it.id].dx, prev[it.id].dy); if (free(p)) choice = p; }
      if (!choice) {
        for (var c = 0; c < cands.length; c++) {
          var r = rectFor(it, cands[c].dx, cands[c].dy);
          if (free(r)) { choice = r; break; }
        }
      }
      if (!choice) {
        // Nowhere fully free (should not happen at game densities): take the
        // spot with the least overlap.
        var best = null, bestA = Infinity;
        for (var k = 0; k < cands.length; k++) {
          var rr = rectFor(it, cands[k].dx, cands[k].dy);
          if (!inBounds(rr, b)) continue;
          var a = 0;
          placed.forEach(function (q) { a += overlapArea(rr, q); });
          obstacles.forEach(function (q) { a += overlapArea(rr, q); });
          if (a < bestA) { bestA = a; best = rr; }
        }
        choice = best || home;
      }
      placed.push(choice);
      out[it.id] = choice;
    });
    return out;
  }

  /* placeLabel(label, avoid, bounds): a label {x, y, w, h} wants to sit at
     (x, y). Returns the nearest spot that covers none of the avoid rects. */
  var labelCands = (function () {
    var l = [];
    for (var dy = -36; dy <= 36; dy += 2) for (var dx = -60; dx <= 60; dx += 3) l.push({ dx: dx, dy: dy, cost: Math.abs(dx) + Math.abs(dy) * 1.2 });
    l.sort(function (a, b) { return a.cost - b.cost; });
    return l;
  })();
  function placeLabel(label, avoid, bounds) {
    var b = bounds || { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
    for (var i = 0; i < labelCands.length; i++) {
      var r = { x: Math.round(label.x + labelCands[i].dx), y: Math.round(label.y + labelCands[i].dy), w: label.w, h: label.h };
      if (!inBounds(r, b)) continue;
      var ok = true;
      for (var j = 0; j < avoid.length && ok; j++) if (overlaps(r, avoid[j], 1)) ok = false;
      if (ok) return r;
    }
    return { x: Math.max(b.minX, Math.min(b.maxX - label.w, Math.round(label.x))), y: Math.max(b.minY, Math.min(b.maxY - label.h, Math.round(label.y))), w: label.w, h: label.h };
  }

  /* ---------- Scene geometry shared by the renderer and the tests -------- */
  var RULE_LABEL = { equivalent: "EQUAL TO", greater: "GREATER THAN", sum: "ADD UP TO" };
  var TAG_H = 23;            // 7 + 3 + 7 rows of digits and bar, 3px margin each side
  var STRING = 3;            // the string from tag to shell

  function tagSize(PF, f) {
    return { w: Math.max(PF.measure(String(f.n)), PF.measure(String(f.d))) + 6, h: TAG_H };
  }

  /* The plates at the top of the play area: lives and time (left), score and
     combo (right), the rule sign (centre) and, in level 3, the basket. */
  function hudLayout(s, W, PF) {
    var secs = Math.max(0, Math.ceil(s.duration - s.time));
    var timeText = "TIME " + secs;
    var lw = Math.max(3 * 14 - 2, PF.measure(timeText)) + 6;
    var scoreText = String(s.score);
    var mult = Math.min(4, 1 + Math.floor(s.combo / 3));
    var comboText = mult > 1 ? "x" + mult : "";
    var rw = Math.max(PF.measure("SCORE"), PF.measure(scoreText), PF.measure(comboText)) + 6;
    var label = RULE_LABEL[s.rule], lines = [label];
    var fw = Math.max(PF.measure(String(s.target.n)), PF.measure(String(s.target.d)));
    var room = W - 2 * Math.max(lw + 6, rw + 6) - 4;
    if (PF.measure(label) + fw + 12 > room) {
      var words = label.split(" ");
      lines = [words.slice(0, -1).join(" "), words[words.length - 1]];
    }
    var lwid = Math.max.apply(null, lines.map(function (l) { return PF.measure(l); }));
    var sw = lwid + fw + 12;
    var out = {
      timeText: timeText, scoreText: scoreText, comboText: comboText, lines: lines, lwid: lwid,
      left: { x: 3, y: 3, w: lw, h: 29 },
      right: { x: W - 3 - rw, y: 3, w: rw, h: comboText ? 34 : 25 },
      sign: { x: Math.round((W - sw) / 2), y: 3, w: sw, h: 23 },
      basket: null, basketText: null
    };
    if (s.rule === "sum") {
      var bt = s.basket ? "BASKET " + s.basket.n + "/" + s.basket.d + " + ?" : "BASKET EMPTY";
      var bw = PF.measure(bt) + 8;
      out.basketText = bt;
      out.basket = { x: Math.round((W - bw) / 2), y: 28, w: bw, h: PF.GH + 6 };
    }
    out.rects = [out.left, out.right, out.sign].concat(out.basket ? [out.basket] : []);
    return out;
  }

  /* Where every visible tag goes this frame. Shells that reached the sand
     have no tag: they are not catchable. A shell in the seagull's beak has
     no tag either: it is flying off the top, where the signs are. */
  function sceneTags(s, W, PF, SPR, prev, hud) {
    var items = [];
    for (var i = 0; i < s.shells.length; i++) {
      var sh = s.shells[i];
      if (sh.done || sh.rest > 0 || sh.carried) continue;
      var size = tagSize(PF, sh.frac);
      items.push({ id: sh.id, ax: Math.round(sh.x), ay: Math.round(sh.y - SPR[sh.sprite].h / 2), w: size.w, h: size.h, shell: sh });
    }
    var placed = placeTags(items, {
      bounds: { minX: 1, minY: 1, maxX: W - 1, maxY: 176 },
      obstacles: hud ? hud.rects : [], prev: prev, string: STRING
    });
    return { items: items, placed: placed };
  }

  var api = { RULE_LABEL: RULE_LABEL, TAG_H: TAG_H, STRING: STRING, tagSize: tagSize, hudLayout: hudLayout, sceneTags: sceneTags,
    placeTags: placeTags, placeLabel: placeLabel, overlaps: overlaps, overlapArea: overlapArea, inBounds: inBounds };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TPLayout = api;
})(this);
