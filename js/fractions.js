/* ==========================================================================
   Tidepool Catch · fractions.js
   Fraction math, the answer key for every level, shell generators and the
   one-sentence reasons shown in the end-of-round review.
   Pure functions, no DOM. Loaded as a classic script in the browser
   (window.TPFractions) and with require() in the Node tests.
   ========================================================================== */
(function (root) {
  "use strict";

  /* Grade 4 fraction denominators (CCSS 4.NF): 2, 3, 4, 5, 6, 8, 10, 12. */
  var DENOMS = [2, 3, 4, 5, 6, 8, 10, 12];

  /* Comparisons are only generated between denominators whose least common
     denominator is 24 or less, so every reason can be explained with parts a
     grade 4 learner can picture (no 40ths or 60ths). */
  var MAX_COMMON_DENOM = 24;

  var PART_PLURAL = { 2: "halves", 3: "thirds", 4: "fourths", 5: "fifths", 6: "sixths", 8: "eighths", 10: "tenths", 12: "twelfths" };

  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = b; b = a % b; a = t; } return a; }
  function lcm(a, b) { return (a / gcd(a, b)) * b; }

  function frac(n, d) {
    if (!Number.isInteger(n) || !Number.isInteger(d) || d <= 0 || n < 0) throw new Error("Bad fraction " + n + "/" + d);
    return { n: n, d: d };
  }
  function str(f) { return f.n + "/" + f.d; }
  function parse(s) { var p = String(s).split("/"); return frac(parseInt(p[0], 10), parseInt(p[1], 10)); }
  function simplify(f) { var g = gcd(f.n, f.d) || 1; return frac(f.n / g, f.d / g); }
  function isSimplest(f) { return gcd(f.n, f.d) === 1; }
  /* -1 if a < b, 0 if equal, 1 if a > b (exact: cross multiplication). */
  function compare(a, b) { var l = a.n * b.d, r = b.n * a.d; return l < r ? -1 : l > r ? 1 : 0; }
  function equal(a, b) { return compare(a, b) === 0; }
  function addLike(a, b) {
    if (a.d !== b.d) throw new Error("addLike needs like denominators");
    return frac(a.n + b.n, a.d);
  }
  function toDenominator(f, d) {
    if ((f.n * d) % f.d !== 0) return null;
    return frac((f.n * d) / f.d, d);
  }
  function properFractions(denoms) {
    var out = [];
    (denoms || DENOMS).forEach(function (d) { for (var n = 1; n < d; n++) out.push(frac(n, d)); });
    return out;
  }
  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ---------- Rules ------------------------------------------------------ */
  var RULES = {
    equivalent: { id: "equivalent", short: "Equal to", sign: "=", verb: "Catch shells equal to" },
    greater: { id: "greater", short: "Greater than", sign: ">", verb: "Catch shells greater than" },
    sum: { id: "sum", short: "Make", sign: "+", verb: "Catch two shells that add up to" }
  };

  /* Targets per rule, in the order they appear. Level 1 starts at 1/2. */
  var TARGETS = {
    equivalent: ["1/2", "1/3", "3/4", "2/3", "1/4", "2/5", "1/6", "3/5", "5/6", "4/5"].map(parse),
    greater: ["1/2", "1/3", "3/4", "2/3", "1/4", "3/8", "2/5", "5/8", "3/5"].map(parse),
    sum: ["3/4", "4/5", "5/6", "3/5", "5/8", "2/3", "7/8", "7/10", "5/12", "9/10", "7/12"].map(parse)
  };

  /* Shells the generator may use against a target: proper fractions whose
     denominator pairs with the target's within MAX_COMMON_DENOM. Level 3
     shells always share the target's denominator. */
  function candidatePool(rule, target) {
    if (rule === "sum") return properFractions([target.d]);
    return properFractions().filter(function (f) { return lcm(f.d, target.d) <= MAX_COMMON_DENOM; });
  }

  /* ---------- The answer key --------------------------------------------
     isMatch(rule, target, shell, basket)
       equivalent: shell has the same value as target.
       greater:    shell is strictly greater than target (equal is not).
       sum:        basket empty: shell is a usable first piece, a like-
                   denominator fraction smaller than the target.
                   basket full: basket + shell equals target exactly.     */
  function isMatch(rule, target, shell, basket) {
    if (rule === "equivalent") return equal(shell, target);
    if (rule === "greater") return compare(shell, target) > 0;
    if (rule === "sum") {
      if (shell.d !== target.d) return false;
      if (!basket) return shell.n >= 1 && shell.n < target.n;
      return basket.d === target.d && basket.n + shell.n === target.n;
    }
    throw new Error("Unknown rule " + rule);
  }

  /* For level 3: the shell that would finish the pair. */
  function complement(target, basket) {
    if (!basket || basket.d !== target.d || basket.n >= target.n) return null;
    return frac(target.n - basket.n, target.d);
  }

  /* ---------- Explanations ----------------------------------------------- */
  /* Why two fractions are equal, as a clause. */
  function equalWhy(a, b) {
    var s = simplify(a);
    if (a.n === b.n && a.d === b.d) return str(a) + " is exactly the target";
    if (isSimplest(a) || isSimplest(b)) {
      var small = isSimplest(a) ? a : b, big = small === a ? b : a;
      var k = big.d / small.d;
      return "multiply the top and bottom of " + str(small) + " by " + k + " to get " + str(big);
    }
    return str(a) + " and " + str(b) + " both simplify to " + str(s);
  }

  /* Why a and b (not equal) compare the way they do. Returns { rel, why }
     where rel is -1 (a smaller) or 1 (a bigger) and why is a clause that
     makes the comparison easy to see. */
  function explainCompare(a, b) {
    var rel = compare(a, b);
    if (rel === 0) return { rel: 0, why: equalWhy(a, b) };
    var half = frac(1, 2);
    if (a.d === b.d) {
      return { rel: rel, why: "both are in " + PART_PLURAL[a.d] + ", and " + a.n + " " + PART_PLURAL[a.d] + " is " + (rel < 0 ? "less" : "more") + " than " + b.n };
    }
    if (a.n === b.n) {
      var bigger = a.d < b.d ? a : b, smaller = bigger === a ? b : a;
      return { rel: rel, why: PART_PLURAL[bigger.d] + " are bigger parts than " + PART_PLURAL[smaller.d] + ", and both have " + a.n + " part" + (a.n === 1 ? "" : "s") };
    }
    if (a.d % b.d === 0 || b.d % a.d === 0) {
      var lo = a.d < b.d ? a : b, hi = lo === a ? b : a;
      var conv = toDenominator(lo, hi.d);
      return { rel: rel, why: str(lo) + " is the same as " + str(conv) };
    }
    var ca = compare(a, half), cb = compare(b, half);
    if (ca !== 0 && cb !== 0 && ca !== cb) {
      return { rel: rel, why: str(a) + " is " + (ca < 0 ? "less" : "more") + " than half and " + str(b) + " is " + (cb < 0 ? "less" : "more") + " than half" };
    }
    if (ca === 0 || cb === 0) {
      var other = ca === 0 ? b : a, oc = ca === 0 ? cb : ca;
      return { rel: rel, why: str(half) + " is half, and " + str(other) + " is " + (oc < 0 ? "less" : "more") + " than half" };
    }
    var L = lcm(a.d, b.d);
    return { rel: rel, why: str(a) + " is " + str(toDenominator(a, L)) + " and " + str(b) + " is " + str(toDenominator(b, L)) };
  }

  function relWord(rel) { return rel < 0 ? "less than" : rel > 0 ? "more than" : "equal to"; }

  /* ---------- Review entries --------------------------------------------
     kind: "wrong"  the crab caught a shell that did not fit the rule
           "missed" a shell that fit the rule sank to the sand
     Returns { kind, rule, target, shell, basket, sentence, bars }.
     bars: fraction bars for the review, each { label, n, d, role, add? }. */
  function reviewEntry(kind, rule, target, shell, basket) {
    var sentence, bars;
    var T = str(target), S = str(shell);
    if (rule === "equivalent") {
      if (kind === "wrong") {
        var e = explainCompare(shell, target);
        sentence = "Not equal: " + e.why + ", so " + S + " is " + relWord(e.rel) + " " + T + ".";
      } else {
        sentence = S + " was a match: " + equalWhy(target, shell) + ".";
      }
      bars = [{ label: "Target " + T, n: target.n, d: target.d, role: "target" }, { label: "Shell " + S, n: shell.n, d: shell.d, role: "shell" }];
    } else if (rule === "greater") {
      var c = explainCompare(shell, target);
      if (kind === "wrong") {
        sentence = c.rel === 0
          ? S + " is the same amount as " + T + " (" + c.why + "), so it is not greater."
          : capitalize(c.why) + ", so " + S + " is less than " + T + ".";
      } else {
        sentence = S + " was a match: " + c.why + ", so " + S + " is more than " + T + ".";
      }
      bars = [{ label: "Target " + T, n: target.n, d: target.d, role: "target" }, { label: "Shell " + S, n: shell.n, d: shell.d, role: "shell" }];
    } else if (rule === "sum") {
      if (kind === "wrong") {
        if (!basket) {
          sentence = shell.d !== target.d
            ? S + " is in " + PART_PLURAL[shell.d] + ", but you need " + PART_PLURAL[target.d] + " to make " + T + "."
            : shell.n === target.n
              ? S + " is the whole target by itself, but this rule needs two shells that add up to " + T + ", like " + str(frac(1, target.d)) + " + " + str(frac(target.n - 1, target.d)) + "."
              : S + " is already more than " + T + ", so there is no room for a second shell.";
          bars = [{ label: "Target " + T, n: target.n, d: target.d, role: "target" }, { label: "Shell " + S, n: shell.n, d: shell.d, role: "shell" }];
        } else {
          var total = addLike(basket, shell);
          sentence = str(basket) + " + " + S + " = " + str(total) + (total.n === total.d ? " (one whole)" : "") + ", which is " + (total.n < target.n ? "less" : "more") + " than " + T + "; you needed " + str(complement(target, basket)) + ".";
          bars = [{ label: "Target " + T, n: target.n, d: target.d, role: "target" },
            { label: str(basket) + " + " + S, n: basket.n, d: basket.d, add: shell.n, role: "shell" }];
        }
      } else {
        var sum = addLike(basket, shell);
        sentence = str(basket) + " + " + S + " = " + str(sum) + ", so " + S + " would have finished the pair.";
        bars = [{ label: "Target " + T, n: target.n, d: target.d, role: "target" },
          { label: str(basket) + " + " + S, n: basket.n, d: basket.d, add: shell.n, role: "shell" }];
      }
    } else {
      throw new Error("Unknown rule " + rule);
    }
    return { kind: kind, rule: rule, target: target, shell: shell, basket: basket || null, sentence: sentence, bars: bars };
  }

  /* ---------- Generators -------------------------------------------------- */
  /* Seeded RNG (mulberry32) so rounds and tests are reproducible. */
  function rng(seed) {
    var a = seed >>> 0;
    var f = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = function (lo, hi) { return lo + Math.floor(f() * (hi - lo + 1)); };
    f.pick = function (arr) { return arr[Math.floor(f() * arr.length)]; };
    return f;
  }

  /* Distractors that target common misconceptions, when they exist. */
  function nearMisses(rule, target) {
    var out = [];
    if (rule === "sum") return out; // level 3 shells always share the target's denominator
    var add = function (n, d) {
      if (DENOMS.indexOf(d) < 0 || n < 1 || n >= d) return;
      var f = frac(n, d);
      if (lcm(d, target.d) > MAX_COMMON_DENOM) return;
      if (isMatch(rule, target, f, null)) return;
      if (!out.some(function (g) { return g.n === f.n && g.d === f.d; })) out.push(f);
    };
    // Adding the same number to top and bottom (1/2 -> 2/3), same top with a
    // different bottom (1/2 -> 1/3, 1/4), one part off (3/4 -> 2/4).
    add(target.n + 1, target.d + 1);
    add(target.n + 2, target.d + 2);
    DENOMS.forEach(function (d) { add(target.n, d); });
    add(target.n - 1, target.d); add(target.n + 1, target.d);
    for (var k = 2; k * target.d <= 12; k++) { add(target.n * k - 1, target.d * k); add(target.n * k + 1, target.d * k); }
    if (rule === "greater") {
      // Equal shells are the key distractor for "greater than".
      for (var m = 2; m * target.d <= 12; m++) out.push(frac(target.n * m, target.d * m));
    }
    return out;
  }

  /* makeShellFraction(rule, target, basket, wantMatch, r) -> fraction.
     Always returns a fraction whose isMatch() equals wantMatch. */
  function makeShellFraction(rule, target, basket, wantMatch, r) {
    var pool = candidatePool(rule, target);
    var matches = pool.filter(function (f) { return isMatch(rule, target, f, basket); });
    var others = pool.filter(function (f) { return !isMatch(rule, target, f, basket); });
    if (rule === "sum" && basket) {
      var c = complement(target, basket);
      matches = c ? [c] : [];
    }
    if (rule === "equivalent" && wantMatch) {
      // Prefer equivalents that are not the target itself; show the target
      // itself now and then so the rule stays clear.
      var nonTrivial = matches.filter(function (f) { return f.d !== target.d; });
      if (nonTrivial.length && r() < 0.8) matches = nonTrivial;
    }
    if (rule === "sum") {
      // A shell equal to the whole target looks like the right answer to a
      // new player, but this rule needs two shells. It never sinks.
      others = others.filter(function (f) { return !(f.d === target.d && f.n === target.n); });
    }
    if (!wantMatch) {
      var near = nearMisses(rule, target).filter(function (f) { return !isMatch(rule, target, f, basket); });
      if (near.length && r() < 0.5) return r.pick(near);
    }
    var list = wantMatch ? matches : others;
    if (!list.length) list = wantMatch ? others : matches; // never happens for the shipped targets (tested)
    return r.pick(list);
  }

  var api = {
    DENOMS: DENOMS, MAX_COMMON_DENOM: MAX_COMMON_DENOM, PART_PLURAL: PART_PLURAL, RULES: RULES, TARGETS: TARGETS,
    gcd: gcd, lcm: lcm, frac: frac, str: str, parse: parse, simplify: simplify, isSimplest: isSimplest,
    compare: compare, equal: equal, addLike: addLike, toDenominator: toDenominator, properFractions: properFractions,
    candidatePool: candidatePool, isMatch: isMatch, complement: complement,
    equalWhy: equalWhy, explainCompare: explainCompare, reviewEntry: reviewEntry,
    nearMisses: nearMisses, makeShellFraction: makeShellFraction, rng: rng
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TPFractions = api;
})(this);
