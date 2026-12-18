/* ==========================================================================
   Tidepool Catch · app.js
   Screens, settings, input, the game loop, pause, review and high scores.
   ========================================================================== */
(function (root) {
  "use strict";
  var F = root.TPFractions, C = root.TPCore, S = root.TPScores, A = root.TPAudio;
  var doc = root.document;
  var $ = function (sel, el) { return (el || doc).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); };

  var stage = $("#stage"), canvas = $("#game"), wrap = $("#canvas-wrap"), header = $("#site-header"), footer = $("#site-footer");
  var announcer = $("#announcer"), pauseDialog = $("#pause-dialog"), btnPause = $("#btn-pause");
  var scores = S.create();
  var prefersReduced = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var settings = scores.loadSettings({ sound: true, music: false, reducedMotion: !!prefersReduced, practice: false });

  var app = {
    screen: "title", prevScreen: "title", mode: "menu", // menu | play | paused | over
    level: 1, round: null, renderer: null, attract: null,
    lastSummary: null, lastRank: -1, raf: 0, lastTime: 0
  };

  /* ---------- Settings ------------------------------------------------------ */
  function applySettings() {
    A.setSound(settings.sound);
    A.setMusic(settings.music && app.mode !== "paused");
    doc.documentElement.classList.toggle("tp-reduced", settings.reducedMotion);
    if (app.renderer) app.renderer.setReduced(settings.reducedMotion);
    $$("[data-setting]").forEach(function (el) { el.checked = !!settings[el.getAttribute("data-setting")]; });
    setToggle($("#btn-sound"), settings.sound);
    setToggle($("#btn-music"), settings.music);
    scores.saveSettings(settings);
  }
  function setToggle(btn, on) {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    $(".tp-toggle__state", btn).textContent = on ? "On" : "Off";
  }
  function setSetting(name, value) {
    settings[name] = value;
    if (name === "sound" || name === "music") A.unlock();
    applySettings();
    if (name === "practice") renderLevels();
  }
  $$("[data-setting]").forEach(function (el) {
    el.addEventListener("change", function () { setSetting(el.getAttribute("data-setting"), el.checked); });
  });
  $("#btn-sound").addEventListener("click", function () { setSetting("sound", !settings.sound); if (settings.sound) A.play("click"); });
  $("#btn-music").addEventListener("click", function () { setSetting("music", !settings.music); });

  /* ---------- Screens ------------------------------------------------------ */
  function showScreen(name, opts) {
    opts = opts || {};
    if (name === "back") name = app.prevScreen && app.prevScreen !== "settings" ? app.prevScreen : "title";
    if (name !== "settings") app.prevScreen = name;
    else app.prevScreen = app.screen;
    app.screen = name;
    $$("[data-screen]").forEach(function (el) { el.hidden = el.id !== "screen-" + name; });
    if (name === "levels") renderLevels();
    if (name === "scores") renderBoards();
    if (!opts.noFocus) {
      var h = $("#screen-" + name + " h1, #screen-" + name + " h2");
      if (h) h.focus({ preventScroll: false });
    }
  }
  $$("[data-go]").forEach(function (b) {
    b.addEventListener("click", function () { A.unlock(); A.play("click"); showScreen(b.getAttribute("data-go")); });
  });

  function renderLevels() {
    var list = $("#level-list");
    list.innerHTML = "";
    C.LEVELS.forEach(function (lvl) {
      var best = scores.best(lvl.id);
      var li = doc.createElement("li");
      li.innerHTML =
        '<article class="tl-card">' +
          '<p class="tl-overline">Level ' + lvl.id + '</p>' +
          '<h3 class="tl-card__title">' + lvl.name + '</h3>' +
          '<p class="tl-card__body">' + lvl.blurb + '</p>' +
          '<p class="tp-best">' + (best ? 'Best score: <strong>' + best + '</strong>' : 'No score yet') + '</p>' +
          '<button type="button" class="tl-btn tl-btn--primary tl-btn--sm" data-level="' + lvl.id + '">Play level ' + lvl.id + '</button>' +
        '</article>';
      list.appendChild(li);
    });
    $$("[data-level]", list).forEach(function (b) {
      b.addEventListener("click", function () { A.unlock(); A.play("click"); openIntro(+b.getAttribute("data-level")); });
    });
  }

  var EXAMPLES = {
    1: "The target is 1/2. A shell with 2/4 fits, because 2/4 is the same amount as 1/2. A shell with 2/3 does not.",
    2: "The target is 1/2. A shell with 5/8 fits, because 5/8 is more than 4/8. A shell with 2/4 does not: it is equal, not greater.",
    3: "The target is 4/5. Catch 1/5 first, then 3/5, because 1/5 + 3/5 = 4/5. The sign shows what is in your basket.",
    4: "If the sign says GREATER THAN 1/2, catch 3/4 and let 2/4 sink. If the seagull grabs a shell, jump into the seagull to get it back."
  };
  function openIntro(levelId) {
    app.level = levelId;
    var lvl = C.levelById(levelId);
    $("#intro-overline").textContent = "Level " + lvl.id + (settings.practice ? " · Practice speed" : "");
    $("#intro-title").textContent = lvl.name;
    $("#intro-blurb").textContent = lvl.blurb;
    $("#intro-example").textContent = EXAMPLES[lvl.id];
    var touchText = "Tap where you want the crab to go, or drag. Tap Jump or the crab to jump. Press Pause to stop.";
    var keyText = "Tap an arrow key to take a step, or hold it to walk. You can also click where you want the crab to go. Jump with Up, W, or Space. Press Esc to pause.";
    // Touch-only devices get the touch line; devices with a keyboard or mouse
    // get the key line, and touch laptops get both.
    $("#intro-controls").textContent = isTouch() ? (hasFinePointer() ? keyText + " On the touch screen: " + touchText.charAt(0).toLowerCase() + touchText.slice(1) : touchText) : keyText;
    showScreen("intro");
  }
  $("#btn-start").addEventListener("click", function () { A.unlock(); startRound(); });

  /* ---------- Layout: fit a whole-number pixel scale into the stage -------- */
  var MIN_W = 184; // narrowest play area in art pixels (phones held upright)
  function isTouch() {
    return !!((root.matchMedia && root.matchMedia("(any-pointer: coarse)").matches) || (root.navigator && root.navigator.maxTouchPoints > 0));
  }
  function hasFinePointer() { return !!(root.matchMedia && root.matchMedia("(any-pointer: fine)").matches); }
  /* A phone held upright: the play area is narrow. */
  function phonePortrait() { return app.portrait && root.innerWidth <= 600; }

  function layout() {
    var vh = root.innerHeight;
    var avail = Math.max(288, vh - header.offsetHeight - (app.mode === "menu" ? footer.offsetHeight : 0));
    stage.style.setProperty("--tp-stage-h", avail + "px");
    var aw = stage.clientWidth, ah = avail - 16;
    var portrait = aw < ah * 0.95;
    app.portrait = portrait;
    var hint = $("#touch-hint");
    var canvasH = portrait ? ah * 0.66 : ah;
    var dpr = root.devicePixelRatio || 1;
    // Pick the largest whole number of device pixels per art pixel that fits
    // 180 rows and at least MIN_W columns, then let the world fill the width.
    var k = 1, W = MIN_W;
    for (var cand = Math.ceil(canvasH * dpr / 180); cand >= 1; cand--) {
      var css = cand / dpr;
      if (180 * css <= canvasH && MIN_W * css <= aw - 8) { k = cand; W = Math.min(320, Math.floor((aw - 8) / css)); break; }
    }
    if (!app.renderer) return;
    if (app.renderer.W !== W || app.renderer.k !== k) {
      app.renderer.resize(W, k);
      if (app.round && app.round.W !== W) {
        // Keep the game in the new width: clamp the crab and the shells.
        app.round.W = W;
        app.round.crab.x = Math.min(app.round.crab.x, W - 22);
        app.round.shells.forEach(function (sh) { sh.x = Math.max(20, Math.min(W - 20, sh.x)); });
      }
      if (app.attract) app.attract.W = W;
    }
    canvas.style.width = (W * k / dpr) + "px";
    canvas.style.height = (180 * k / dpr) + "px";
    wrap.classList.toggle("is-portrait", portrait);
    hint.hidden = !(portrait && isTouch() && (app.mode === "play" || app.mode === "paused"));
    if (app.round) app.round.maxShells = C.maxShellsFor(app.round.level.id, phonePortrait());
    if (app.mode !== "play") drawOnce();
  }

  /* ---------- Attract scene behind the menus ------------------------------- */
  function makeAttract() {
    var W = app.renderer ? app.renderer.W : 320;
    var r = F.rng(7);
    var shells = [F.parse("1/2"), F.parse("3/4"), F.parse("2/3")].map(function (f, i) {
      return { id: i + 1, x: 60 + i * 100, y: 90 + i * 14, frac: f, sprite: ["shell_scallop", "shell_conch", "shell_spiral"][i], sway: i, rest: 0, done: false };
    });
    return { W: W, shells: shells, crab: { x: W / 2, lift: 0, facing: 1, moving: false, anim: 0, hurt: 0 }, gull: null, t: 0, r: r, dir: 1 };
  }
  function stepAttract(a, dt) {
    if (settings.reducedMotion) { a.crab.moving = false; return; }
    a.t += dt;
    var c = a.crab;
    c.x += a.dir * 22 * dt; c.moving = true; c.anim += dt; c.facing = a.dir;
    if (c.x > a.W - 40) a.dir = -1; if (c.x < 40) a.dir = 1;
    a.shells.forEach(function (sh, i) {
      sh.y += 6 * dt; sh.sway += dt * 1.6;
      if (sh.y > 150) { sh.y = 80; sh.x = 30 + ((sh.x + 97) % (a.W - 60)); }
    });
  }

  /* ---------- Rounds ------------------------------------------------------- */
  function startRound() {
    var W = app.renderer.W;
    app.round = C.createRound({ level: app.level, width: W, practice: settings.practice, maxShells: C.maxShellsFor(app.level, phonePortrait()) });
    app.renderer.clearFx();
    app.lastCount = 4;
    app.mode = "play";
    $$("[data-screen]").forEach(function (el) { el.hidden = true; });
    stage.classList.add("is-playing");
    btnPause.hidden = false;
    footer.hidden = false;
    input.left = input.right = false; input.targetX = null; input.tapX = null; input.tap = 0; input.jump = false;
    layout();
    stage.focus({ preventScroll: true });
    root.scrollTo(0, 0);
    var lvl = app.round.level;
    say("Level " + lvl.id + ", " + lvl.name + ". " + F.RULES[app.round.rule].verb + " " + F.str(app.round.target) + ". Get ready.");
    A.resume();
    A.play("count");
    app.lastTime = 0;
    loop();
  }

  function endRound() {
    var sum = C.summary(app.round);
    app.lastSummary = sum;
    app.mode = "over";
    stage.classList.remove("is-playing");
    btnPause.hidden = true;
    A.play("end");
    renderReview(sum);
    showScreen("review");
    layout();
  }

  /* ---------- Pause -------------------------------------------------------- */
  function pause(reason) {
    if (app.mode !== "play") return;
    app.mode = "paused";
    cancelAnimationFrame(app.raf);
    A.suspend();
    var r = app.round;
    $("#pause-overline").textContent = "Level " + r.level.id + " · " + r.level.name;
    $("#pause-status").textContent = (reason === "hidden" ? "The game paused because you left the window. " : "") +
      "Score " + r.score + ". " + r.lives + (r.lives === 1 ? " bubble" : " bubbles") + " left. " +
      Math.max(0, Math.ceil(r.duration - r.time)) + " seconds to go.";
    if (!pauseDialog.open) pauseDialog.showModal();
    $("#pause-title").focus();
    drawOnce();
  }
  function resume() {
    if (app.mode !== "paused") return;
    if (pauseDialog.open) pauseDialog.close();
    app.mode = "play";
    input.left = input.right = false; input.targetX = null; input.tapX = null; input.tap = 0;
    A.resume();
    stage.focus({ preventScroll: true });
    app.lastTime = 0;
    loop();
  }
  pauseDialog.addEventListener("cancel", function (e) { e.preventDefault(); resume(); });
  $("#btn-resume").addEventListener("click", resume);
  $("#btn-restart").addEventListener("click", function () { pauseDialog.close(); app.mode = "menu"; startRound(); });
  $("#btn-quit").addEventListener("click", function () {
    pauseDialog.close();
    app.mode = "menu"; app.round = null;
    stage.classList.remove("is-playing"); btnPause.hidden = true;
    A.resume();
    showScreen("levels");
    layout();
    loop();
  });
  btnPause.addEventListener("click", function () { pause("button"); });
  doc.addEventListener("visibilitychange", function () { if (doc.hidden) pause("hidden"); });
  root.addEventListener("blur", function () { pause("hidden"); });
  root.addEventListener("pagehide", function () { pause("hidden"); });

  /* ---------- Input -------------------------------------------------------- */
  /* left / right: arrow keys held. tap: -1 or +1 when an arrow key goes down,
     so even the quickest tap takes one clear step. tapX: a click or tap on the
     play area (the crab walks there). targetX: a drag in progress. */
  var input = { left: false, right: false, targetX: null, tapX: null, tap: 0, jump: false };
  var KEYS = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "jump", w: "jump", W: "jump", " ": "jump", Spacebar: "jump" };
  root.addEventListener("keydown", function (e) {
    if (app.mode === "play") {
      if (e.key === "Escape" || e.key === "p" || e.key === "P") { e.preventDefault(); pause("key"); return; }
      var k = KEYS[e.key];
      if (k) {
        e.preventDefault();
        input.targetX = null;
        if (k === "jump") { if (!e.repeat) input.jump = true; }
        else {
          if (!e.repeat) input.tap += k === "left" ? -1 : 1; // taps inside one frame add up
          input[k] = true;
        }
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") e.preventDefault();
    }
  });
  root.addEventListener("keyup", function (e) {
    var k = KEYS[e.key];
    if (k === "left" || k === "right") input[k] = false;
  });

  var drag = null;
  function worldX(clientX) {
    var rect = canvas.getBoundingClientRect();
    return Math.max(0, Math.min(app.renderer.W, (clientX - rect.left) / rect.width * app.renderer.W));
  }
  function worldY(clientY) {
    var rect = canvas.getBoundingClientRect();
    return (clientY - rect.top) / rect.height * C.H;
  }
  /* Is this point on the crab (with a little room for a finger)? */
  function onCrab(wx, wy) {
    var r = app.round, top = C.crabTop(r);
    return Math.abs(wx - r.crab.x) <= 24 && wy >= top - 10 && wy <= C.SAND_Y - r.crab.lift + 6;
  }
  stage.addEventListener("pointerdown", function (e) {
    if (app.mode !== "play" || e.button > 0) return;
    if (e.target.closest("button, a, input, dialog")) return;
    var wx = worldX(e.clientX), wy = worldY(e.clientY);
    // A tap on the crab jumps; a tap anywhere else walks the crab there.
    var jump = onCrab(wx, wy);
    if (jump) input.jump = true; else input.tapX = wx;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, jump: jump };
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  });
  stage.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id || app.mode !== "play") return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
    if (drag.moved) input.targetX = worldX(e.clientX);
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    // The crab keeps walking to the last spot after the finger lifts.
    input.targetX = null;
  }
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  var btnJump = $("#btn-jump");
  btnJump.addEventListener("pointerdown", function (e) { if (app.mode === "play") { input.jump = true; e.preventDefault(); } });
  btnJump.addEventListener("click", function (e) { if (e.detail === 0 && app.mode === "play") input.jump = true; });
  stage.addEventListener("contextmenu", function (e) { if (app.mode === "play") e.preventDefault(); });

  /* ---------- Events: sound, effects and screen reader updates ------------ */
  function say(text) {
    announcer.textContent = "";
    setTimeout(function () { announcer.textContent = text; }, 30);
  }
  function handleEvent(e) {
    app.renderer.onEvent(e);
    switch (e.t) {
      case "catch":
        if (e.good) A.play(e.pair ? "pair" : e.piece ? "piece" : "catch", { mult: e.mult });
        else { A.play("wrong"); app.lastWhy = whyWords(e); }
        break;
      case "lifeLost":
        say("Not quite. " + (app.lastWhy || "") + " " + (e.lives > 0 ? e.lives + (e.lives === 1 ? " bubble" : " bubbles") + " left." : "No bubbles left."));
        break;
      case "combo": A.play("combo"); break;
      case "land": if (e.missed) A.play("land"); break;
      case "jump": A.play("jump"); break;
      case "gullIn": A.play("gull"); say("A seagull is coming."); break;
      case "steal": A.play("steal"); break;
      case "bonk": A.play("bonk"); break;
      case "go": A.play("go"); break;
      case "target":
        if (e.announce) {
          A.play("rule");
          say((app.round.level.rules.length > 1 ? "New rule: " : "New target: ") + F.RULES[e.rule].verb.replace("Catch ", "catch ") + " " + F.str(e.target) + ".");
        }
        break;
    }
  }

  /* The short reason a wrong catch shows on screen, in words. */
  function whyWords(e) {
    if (e.rule === "sum" && e.basket) {
      var t = F.addLike(e.basket, e.frac);
      return F.str(e.basket) + " plus " + F.str(e.frac) + " is " + F.str(t) + ", not " + F.str(e.target) + ".";
    }
    var c = F.compare(e.frac, e.target);
    return F.str(e.frac) + (c > 0 ? " is more than " : c < 0 ? " is less than " : " is equal to ") + F.str(e.target) + ".";
  }

  /* ---------- Loop --------------------------------------------------------- */
  function drawOnce() {
    if (!app.renderer) return;
    if (app.round && (app.mode === "play" || app.mode === "paused")) app.renderer.draw(app.round, 0);
    else { if (!app.attract) app.attract = makeAttract(); app.renderer.draw(app.attract, 0, { hud: false }); }
  }

  function loop() {
    cancelAnimationFrame(app.raf);
    app.raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    var dt = app.lastTime ? Math.min(0.05, (now - app.lastTime) / 1000) : 1 / 60;
    app.lastTime = now;
    if (app.mode === "play") {
      var r = app.round;
      var stepInput = { left: input.left, right: input.right, targetX: input.targetX != null ? input.targetX : input.tapX, tap: input.tap, jump: input.jump };
      input.jump = false; input.tap = 0; input.tapX = null;
      C.step(r, dt, stepInput);
      C.drainEvents(r).forEach(handleEvent);
      app.renderer.draw(r, dt);
      if (r.over) { endRound(); return; }
      app.raf = requestAnimationFrame(frame);
    } else if (app.mode === "menu" || app.mode === "over") {
      if (!app.attract) app.attract = makeAttract();
      stepAttract(app.attract, dt);
      app.renderer.draw(app.attract, dt, { hud: false });
      // Menus do not need 60 fps of a still scene under reduced motion.
      if (!settings.reducedMotion && !doc.hidden) app.raf = requestAnimationFrame(frame);
    }
  }

  /* ---------- Review ------------------------------------------------------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* A fraction bar as SVG: d equal parts, the first n filled. In level 3 the
     second shell's parts are hatched and named in the label, so the bar never
     relies on color alone. */
  function barSvg(bar) {
    var w = 240, h = 24, part = w / bar.d, out = "";
    var filled = bar.n + (bar.add || 0);
    for (var i = 0; i < bar.d; i++) {
      var cls = "tp-bar__part";
      if (i < bar.n) cls += bar.role === "target" ? " tp-bar__part--target" : " tp-bar__part--shell";
      else if (i < filled) cls += " tp-bar__part--add";
      out += '<rect class="' + cls + '" x="' + (i * part).toFixed(2) + '" y="0" width="' + part.toFixed(2) + '" height="' + h + '"/>';
    }
    var desc = bar.add
      ? bar.label + ": " + bar.n + " plus " + bar.add + " of " + bar.d + " equal parts filled" + (filled > bar.d ? ", more than a whole" : "")
      : bar.label + ": " + bar.n + " of " + bar.d + " equal parts filled";
    // A sum past one whole spills into a second bar.
    var extra = "";
    if (filled > bar.d) {
      extra = '<rect class="tp-bar__part tp-bar__part--add" x="0" y="' + (h + 4) + '" width="' + ((filled - bar.d) * part).toFixed(2) + '" height="' + h + '"/>';
      for (var j = filled - bar.d; j < bar.d; j++) extra += '<rect class="tp-bar__part" x="' + (j * part).toFixed(2) + '" y="' + (h + 4) + '" width="' + part.toFixed(2) + '" height="' + h + '"/>';
    }
    out += '<rect class="tp-bar__frame" x="0" y="0" width="' + w + '" height="' + h + '"/>';
    var vbH = extra ? h * 2 + 4 : h;
    return '<div class="tp-bar"><span class="tp-bar__label" aria-hidden="true">' + esc(bar.label) + '</span>' +
      '<svg viewBox="-1 -1 ' + (w + 2) + ' ' + (vbH + 2) + '" preserveAspectRatio="none" role="img" aria-label="' + esc(desc) + '"' + (extra ? ' class="tp-bar__svg--double"' : '') + '>' + out + extra + '</svg></div>';
  }

  var REASON_TEXT = { time: "Time is up.", lives: "All 3 bubbles popped, so the round ended early." };

  function renderReview(sum) {
    var lvl = C.levelById(sum.level);
    $("#review-overline").textContent = "Level " + lvl.id + " · " + lvl.name + (sum.practice ? " · Practice speed" : "");
    $("#review-title").textContent = sum.score > 0 ? "You scored " + sum.score : "Round over";
    var right = sum.good, total = sum.good + sum.wrong;
    $("#review-reason").textContent = REASON_TEXT[sum.endReason] + " " +
      (total ? "You caught " + right + " shell" + (right === 1 ? "" : "s") + " that fit the rule." : "You did not catch any shells this time.");
    var stats = [
      ["Score", sum.score],
      ["Right catches", sum.good],
      ["Not quite", sum.wrong],
      ["Missed", sum.missed],
      ["Best combo", sum.bestCombo],
      ["Accuracy", sum.accuracy == null ? "No catches" : sum.accuracy + "%"]
    ];
    if (lvl.id === 3 || lvl.id === 4) stats.splice(2, 0, ["Pairs made", sum.pairs]);
    if (lvl.gull) stats.push(["Seagull bonks", sum.bonks]);
    $("#review-stats").classList.toggle("tp-stats--many", stats.length > 6);
    $("#review-next-body").textContent = nextStep(sum);
    $("#review-stats").innerHTML = stats.map(function (s, i) {
      // The score counts up like an arcade cabinet. Screen readers get the
      // final number straight away; under reduced motion it is shown at once.
      var dd = i === 0 && typeof s[1] === "number" && s[1] > 0 && !settings.reducedMotion
        ? '<span class="tp-countup" aria-hidden="true" data-to="' + s[1] + '">0</span><span class="tl-visually-hidden">' + s[1] + '</span>'
        : s[1];
      return "<div><dt>" + s[0] + "</dt><dd>" + dd + "</dd></div>";
    }).join("");
    countUp($(".tp-countup"));

    var list = sum.review, box = $("#review-misses");
    if (!list.length) {
      box.innerHTML = '<aside class="tl-callout tl-callout--note"><svg aria-hidden="true"><use href="#i-check"/></svg>' +
        '<p class="tl-callout__title">No misses</p><p class="tl-callout__body">' +
        (sum.good ? "Every shell you caught fit the rule, and none that fit sank past you." : "Nothing to review yet. Catch shells that fit the rule to score.") + '</p></aside>';
    } else {
      var shown = list.slice(0, 12);
      box.innerHTML = '<ol class="tp-misses">' + shown.map(function (e) {
        var wrong = e.kind === "wrong";
        var status = wrong
          ? '<p class="tp-miss__status tp-miss__status--wrong"><svg aria-hidden="true"><use href="#i-x"/></svg> Not quite: you caught ' + F.str(e.shell) + '</p>'
          : '<p class="tp-miss__status tp-miss__status--missed"><svg aria-hidden="true"><use href="#i-info"/></svg> Missed: ' + F.str(e.shell) + ' sank to the sand</p>';
        var ruleLine = F.RULES[e.rule].verb + " " + F.str(e.target) + (e.basket ? ", with " + F.str(e.basket) + " in the basket" : "") + ".";
        return '<li class="tp-miss">' + status +
          '<p class="tl-caption">Rule: ' + esc(ruleLine) + '</p>' +
          '<div class="tp-bars">' + e.bars.map(barSvg).join("") + '</div>' +
          '<p class="tp-miss__why">' + esc(e.sentence) + '</p></li>';
      }).join("") + '</ol>' +
      (list.length > shown.length ? '<p class="tp-more">And ' + (list.length - shown.length) + ' more like these.</p>' : "");
    }
    $("#review-misses-title").textContent = list.length ? "Your misses (" + list.length + ")" : "Your misses";

    // High score entry.
    var form = $("#entry-form"), saved = $("#entry-saved");
    saved.hidden = true;
    app.lastRank = -1;
    if (scores.qualifies(sum.level, sum.score)) {
      form.hidden = false;
      $("#entry-title").textContent = "You made the top " + S.MAX + " for level " + sum.level + ". Add your initials to the table.";
      $("#entry-name").value = "";
      hideEntryError();
    } else form.hidden = true;
  }

  /* One plain next step, from the kind of miss that happened most. */
  function nextStep(sum) {
    var wrong = sum.review.filter(function (e) { return e.kind === "wrong"; });
    var missed = sum.review.filter(function (e) { return e.kind === "missed"; });
    if (!sum.review.length) {
      if (!sum.good) return "Walk under a shell that fits the rule on the sign. It drops into the basket.";
      return sum.level < 4 ? "Every catch fit the rule. Try level " + (sum.level + 1) + " next, or play again to build a longer combo."
        : "Every catch fit the rule. Play again and try to bonk the seagull for bonus points.";
    }
    if (missed.length > wrong.length) {
      return "Shells that fit sank past you. Walk under them sooner" + (sum.practice ? "." : ", or turn on Practice speed so they sink slower.");
    }
    var counts = {};
    wrong.forEach(function (e) { counts[e.rule] = (counts[e.rule] || 0) + 1; });
    var rule = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    if (rule === "equivalent") return "Before you catch, ask: is this shell the same amount as the target? Compare the bars below, part by part.";
    if (rule === "greater") {
      var equalOnes = wrong.filter(function (e) { return e.rule === "greater" && F.equal(e.shell, e.target); }).length;
      if (equalOnes) return "Equal is not greater. Let shells that are the same amount as the target sink, and catch only bigger ones.";
      return "Compare each shell to 1/2 first, then to the target. More parts in the whole means smaller parts.";
    }
    return "Read the basket sign first. Then catch the shell that makes the rest of the target, like 1/5 + 3/5 = 4/5.";
  }

  function countUp(el) {
    if (!el) return;
    var to = +el.getAttribute("data-to"), start = 0, dur = Math.min(1400, 500 + to * 0.6);
    function tick(now) {
      if (!el.isConnected) return;
      if (!start) start = now;
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(to * eased));
      if (p < 1) requestAnimationFrame(tick);
      else { el.classList.add("is-done"); A.play("piece"); }
    }
    requestAnimationFrame(tick);
  }

  function hideEntryError() { $("#entry-error").hidden = true; var i = $("#entry-name"); i.removeAttribute("aria-invalid"); i.setAttribute("aria-describedby", "entry-hint"); }
  $("#entry-name").addEventListener("input", function (e) {
    var clean = S.cleanName(e.target.value);
    if (clean !== e.target.value) e.target.value = clean;
    if (clean.length === 3) hideEntryError();
  });
  $("#entry-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("#entry-name"), name = S.cleanName(input.value);
    if (!S.isValidName(name)) {
      $("#entry-error").hidden = false;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", "entry-hint entry-error");
      input.focus();
      return;
    }
    var sum = app.lastSummary;
    var rank = scores.add(sum.level, name, sum.score, sum.practice);
    app.lastRank = rank;
    $("#entry-form").hidden = true;
    var saved = $("#entry-saved");
    saved.hidden = false;
    saved.textContent = rank >= 0 ? "Saved. " + name + " is number " + (rank + 1) + " on the level " + sum.level + " table." : "That score did not make the table this time.";
    A.play("pair");
    $("#btn-again").focus();
  });
  $("#btn-again").addEventListener("click", function () { A.unlock(); openIntro(app.level); });

  /* ---------- High score tables ------------------------------------------- */
  function renderBoards() {
    var all = scores.all();
    var newest = app.lastSummary && app.lastRank >= 0 ? { level: app.lastSummary.level, rank: app.lastRank } : null;
    $("#boards").innerHTML = C.LEVELS.map(function (lvl) {
      var rows = all[lvl.id];
      var body = rows.length ? rows.map(function (e, i) {
        var isNew = newest && newest.level === lvl.id && newest.rank === i;
        return '<tr' + (isNew ? ' class="is-new"' : '') + '><td class="tp-num">' + (i + 1) + '</td><td><span class="tp-name">' + esc(e.name) + '</span>' +
          (e.practice ? '<span class="tp-note">Practice speed</span>' : '') + (isNew ? '<span class="tp-note">New</span>' : '') +
          '</td><td class="tp-num">' + e.score + '</td></tr>';
      }).join("") : '<tr><td colspan="3">No scores yet.</td></tr>';
      return '<table class="tp-board"><caption>Level ' + lvl.id + ': ' + lvl.name + '</caption>' +
        '<thead><tr><th scope="col" class="tp-num">Rank</th><th scope="col">Name</th><th scope="col" class="tp-num">Score</th></tr></thead><tbody>' + body + '</tbody></table>';
    }).join("");
  }
  $("#btn-clear-scores").addEventListener("click", function () {
    if (root.confirm("Clear all high scores on this device?")) {
      scores.clear();
      $("#clear-status").textContent = "High scores cleared.";
    }
  });

  /* ---------- Start-up ----------------------------------------------------- */
  function loadImage(src) {
    return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = src; });
  }
  applySettings();
  showScreen("title", { noFocus: true });
  Promise.all([loadImage("assets/sprites.png"), loadImage("assets/tidepool-bg.png")]).then(function (imgs) {
    app.renderer = root.TPRender.create(canvas, imgs[0], imgs[1]);
    app.renderer.setReduced(settings.reducedMotion);
    layout();
    app.attract = makeAttract();
    loop();
  });
  var resizeTimer = 0;
  root.addEventListener("resize", function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 60); });
  root.addEventListener("orientationchange", function () { setTimeout(layout, 200); });
  if (root.matchMedia) {
    var mq = root.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.addEventListener) mq.addEventListener("change", function (e) { setSetting("reducedMotion", e.matches); });
  }

  // A small hook for the automated tests (read-only state plus a seeded start).
  root.__tidepool = {
    get mode() { return app.mode; }, get round() { return app.round; }, get screen() { return app.screen; },
    get renderer() { return app.renderer; }, settings: settings, scores: scores, audio: A,
    start: function (level, seed) { app.level = level; startRound(); if (seed != null) { app.round = C.createRound({ level: level, width: app.renderer.W, practice: settings.practice, seed: seed, maxShells: C.maxShellsFor(level, phonePortrait()) }); } }
  };
})(this);
