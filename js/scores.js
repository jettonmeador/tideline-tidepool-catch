/* ==========================================================================
   Tidepool Catch · scores.js
   Local high scores: the top 5 per level, each with a 3-letter name, kept
   in localStorage on this device only. Also stores the settings.
   ========================================================================== */
(function (root) {
  "use strict";
  var KEY = "tidepool-catch:scores:v1";
  var SETTINGS_KEY = "tidepool-catch:settings:v1";
  var MAX = 5;
  var LEVEL_IDS = [1, 2, 3, 4];

  function memoryStorage() {
    var m = {};
    return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } };
  }
  function safeStorage(st) {
    if (st) return st;
    try { var t = root.localStorage; t.setItem("tp-test", "1"); t.removeItem("tp-test"); return t; } catch (e) { return memoryStorage(); }
  }

  /* Names are exactly three letters A to Z. */
  function cleanName(raw) { return String(raw || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3); }
  function isValidName(raw) { return /^[A-Z]{3}$/.test(String(raw || "").toUpperCase()); }

  function create(storage) {
    var st = safeStorage(storage);
    function readAll() {
      var data;
      try { data = JSON.parse(st.getItem(KEY) || "{}"); } catch (e) { data = {}; }
      var out = {};
      LEVEL_IDS.forEach(function (id) {
        var list = Array.isArray(data[id]) ? data[id] : [];
        out[id] = list.filter(function (e) { return e && isValidName(e.name) && Number.isFinite(e.score); }).slice(0, MAX);
      });
      return out;
    }
    function writeAll(all) { try { st.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage full or blocked: scores last for this visit */ } }

    return {
      list: function (level) { return readAll()[level] || []; },
      all: readAll,
      /* Would this score make the table? Zero never does. */
      qualifies: function (level, score) {
        if (!(score > 0)) return false;
        var l = readAll()[level] || [];
        return l.length < MAX || score > l[l.length - 1].score;
      },
      /* Adds a score and returns its 0-based rank, or -1. Ties keep the older score first. */
      add: function (level, name, score, practice) {
        if (!isValidName(name)) throw new Error("Name must be 3 letters");
        if (!(score > 0)) return -1;
        var all = readAll(), l = all[level] || [];
        var entry = { name: name.toUpperCase(), score: Math.round(score), practice: !!practice, date: new Date().toISOString().slice(0, 10) };
        var at = l.length;
        for (var i = 0; i < l.length; i++) if (score > l[i].score) { at = i; break; }
        if (at >= MAX) return -1;
        l.splice(at, 0, entry);
        all[level] = l.slice(0, MAX);
        writeAll(all);
        return at;
      },
      best: function (level) { var l = readAll()[level] || []; return l.length ? l[0].score : 0; },
      clear: function () { st.removeItem(KEY); },
      loadSettings: function (defaults) {
        var s = {};
        try { s = JSON.parse(st.getItem(SETTINGS_KEY) || "{}") || {}; } catch (e) { s = {}; }
        var out = {};
        Object.keys(defaults).forEach(function (k) { out[k] = typeof s[k] === typeof defaults[k] ? s[k] : defaults[k]; });
        return out;
      },
      saveSettings: function (settings) { try { st.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
    };
  }

  var api = { create: create, cleanName: cleanName, isValidName: isValidName, MAX: MAX, KEY: KEY, memoryStorage: memoryStorage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TPScores = api;
})(this);
