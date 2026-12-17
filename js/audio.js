/* ==========================================================================
   Tidepool Catch · audio.js
   Every sound is made in the browser with the Web Audio API: no files.
   Sound effects and music have separate switches. Nothing plays until the
   player presses a button (browsers require a gesture first). Every sound
   has a visual twin in the game, so playing with the sound off loses nothing.
   ========================================================================== */
(function (root) {
  "use strict";
  var ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  var soundOn = true, musicOn = false, musicTimer = null, musicStep = 0, nextNoteTime = 0, suspendedByGame = false;

  var NOTE = {};
  (function () {
    var names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    for (var o = 2; o <= 6; o++) for (var i = 0; i < 12; i++) NOTE[names[i] + o] = 440 * Math.pow(2, ((o - 4) * 12 + i - 9) / 12);
  })();

  function ensure() {
    if (ctx) { if (ctx.state === "suspended" && !suspendedByGame) ctx.resume(); return true; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = soundOn ? 0.5 : 0; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.16; musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  /* One enveloped oscillator note. */
  function tone(bus, type, freq, t, dur, vol, slideTo) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(bus, t, dur, vol, freq, q) {
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    f.type = "bandpass"; f.frequency.value = freq || 1200; f.Q.value = q || 1;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(t); src.stop(t + dur + 0.02);
  }

  var SFX = {
    catch: function (t, o) {
      var lift = Math.min(4, (o && o.mult) || 1) - 1;
      tone(sfxBus, "square", NOTE.E5 * Math.pow(2, lift / 12 * 2), t, 0.08, 0.18);
      tone(sfxBus, "square", NOTE.B5 * Math.pow(2, lift / 12 * 2), t + 0.07, 0.12, 0.16);
    },
    piece: function (t) { tone(sfxBus, "triangle", NOTE.G5, t, 0.12, 0.3); },
    pair: function (t) { [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach(function (f, i) { tone(sfxBus, "square", f, t + i * 0.06, 0.12, 0.14); }); },
    combo: function (t) { [NOTE.G5, NOTE.B5, NOTE.D6].forEach(function (f, i) { tone(sfxBus, "triangle", f, t + i * 0.05, 0.1, 0.25); }); },
    wrong: function (t) { tone(sfxBus, "square", NOTE.E3, t, 0.22, 0.16, NOTE.C3 * 0.8); noise(sfxBus, t, 0.12, 0.12, 400, 0.8); },
    land: function (t) { noise(sfxBus, t, 0.1, 0.06, 700, 1.5); },
    jump: function (t) { tone(sfxBus, "square", NOTE.C5, t, 0.12, 0.1, NOTE.C6); },
    gull: function (t) {
      [0, 0.16].forEach(function (d) {
        tone(sfxBus, "sawtooth", 1500, t + d, 0.14, 0.06, 900);
        noise(sfxBus, t + d, 0.12, 0.05, 2400, 3);
      });
    },
    steal: function (t) { tone(sfxBus, "triangle", NOTE.A4, t, 0.2, 0.2, NOTE.D4); },
    bonk: function (t) { tone(sfxBus, "square", NOTE.G3, t, 0.08, 0.2, NOTE.C3); tone(sfxBus, "square", NOTE.C6, t + 0.06, 0.1, 0.12); },
    rule: function (t) { tone(sfxBus, "triangle", NOTE.E5, t, 0.16, 0.3); tone(sfxBus, "triangle", NOTE.A5, t + 0.14, 0.24, 0.3); },
    count: function (t) { tone(sfxBus, "square", NOTE.A4, t, 0.1, 0.12); },
    go: function (t) { tone(sfxBus, "square", NOTE.A5, t, 0.22, 0.14); },
    end: function (t) { [NOTE.C5, NOTE.G4, NOTE.E4, NOTE.C4].forEach(function (f, i) { tone(sfxBus, "triangle", f, t + i * 0.12, 0.2, 0.3); }); },
    click: function (t) { tone(sfxBus, "square", NOTE.C6, t, 0.03, 0.06); }
  };

  function play(name, opts) {
    if (!soundOn || !SFX[name] || !ensure() || suspendedByGame) return;
    SFX[name](ctx.currentTime + 0.005, opts);
  }

  /* ---------- Music: a calm 8-bar loop at 100 bpm ------------------------ */
  var BPM = 100, STEP = 60 / BPM / 2; // eighth notes
  // Lead melody (C major pentatonic), one entry per eighth note, "-" is a rest.
  var LEAD = ("E5 - G5 A5 G5 - E5 - D5 - E5 G5 E5 - - - " +
              "C5 - D5 E5 G5 - A5 G5 E5 - D5 - C5 - - - " +
              "E5 - G5 A5 C6 - A5 G5 A5 - G5 E5 D5 - - - " +
              "C5 - E5 D5 C5 - A4 - C5 - D5 - C5 - - - ").trim().split(/\s+/);
  var BASS = ["C3", "A2", "F2", "G2", "C3", "A2", "F2", "G2"]; // one per bar
  function scheduleMusic() {
    while (nextNoteTime < ctx.currentTime + 0.15) {
      var i = musicStep % LEAD.length, bar = Math.floor(i / 8);
      var n = LEAD[i];
      if (n !== "-") tone(musicBus, "square", NOTE[n], nextNoteTime, STEP * 0.9, 0.12);
      if (i % 8 === 0) tone(musicBus, "triangle", NOTE[BASS[bar % BASS.length]], nextNoteTime, STEP * 7.5, 0.5);
      if (i % 8 === 4) tone(musicBus, "triangle", NOTE[BASS[bar % BASS.length]] * 1.5, nextNoteTime, STEP * 3.5, 0.3);
      if (i % 2 === 0) noise(musicBus, nextNoteTime, 0.03, 0.04, 6000, 1);
      nextNoteTime += STEP;
      musicStep++;
    }
  }
  function startMusic() {
    if (!musicOn || musicTimer || !ensure()) return;
    nextNoteTime = ctx.currentTime + 0.08;
    musicTimer = setInterval(scheduleMusic, 40);
    scheduleMusic();
  }
  function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }

  var api = {
    /* Call from a click or key handler to unlock audio. */
    unlock: function () { ensure(); },
    play: play,
    setSound: function (on) { soundOn = !!on; if (sfxBus) sfxBus.gain.value = soundOn ? 0.5 : 0; },
    setMusic: function (on) { musicOn = !!on; if (musicOn) startMusic(); else stopMusic(); },
    /* Pause everything while the game is paused or hidden. */
    suspend: function () { suspendedByGame = true; stopMusic(); if (ctx && ctx.state === "running") ctx.suspend(); },
    resume: function () { suspendedByGame = false; if (ctx && ctx.state === "suspended") ctx.resume(); if (musicOn) startMusic(); },
    get soundOn() { return soundOn; },
    get musicOn() { return musicOn; },
    get musicPlaying() { return !!musicTimer; }
  };
  root.TPAudio = api;
})(this);
