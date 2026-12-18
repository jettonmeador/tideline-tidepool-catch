/* Answer-key tests. Every fraction answer the game can give is checked
   against an independent oracle: each fraction is converted to 27720ths
   (27720 is the least common multiple of 1..12) and compared as whole
   numbers, which is a different method from the cross multiplication the
   game uses. Run with: npm test */
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../js/fractions.js");

const BASE = 27720;
const units = (f) => { assert.equal(BASE % f.d, 0, `denominator ${f.d} divides 27720`); return (f.n * BASE) / f.d; };
const oracle = {
  equivalent: (t, s) => units(s) === units(t),
  greater: (t, s) => units(s) > units(t),
  sum: (t, s, b) => {
    if (s.d !== t.d) return false;
    if (!b) return units(s) > 0 && units(s) < units(t);
    return b.d === t.d && units(b) + units(s) === units(t);
  }
};
const RULES = ["equivalent", "greater", "sum"];
const ALL_PROPER = F.properFractions(); // every shell value the game can draw
const key = (f) => `${f.n}/${f.d}`;

test("basic arithmetic agrees with the oracle", () => {
  for (const a of ALL_PROPER) for (const b of ALL_PROPER) {
    const c = F.compare(a, b);
    const o = Math.sign(units(a) - units(b));
    assert.equal(c, o, `compare ${key(a)} ${key(b)}`);
    assert.equal(F.equal(a, b), o === 0);
  }
  for (const a of ALL_PROPER) {
    const s = F.simplify(a);
    assert.equal(units(s), units(a), `simplify ${key(a)}`);
    assert.equal(F.gcd(s.n, s.d), 1);
  }
  assert.equal(F.lcm(4, 6), 12);
  assert.deepEqual(F.addLike(F.frac(1, 5), F.frac(2, 5)), F.frac(3, 5));
  assert.throws(() => F.addLike(F.frac(1, 2), F.frac(1, 3)));
});

test("the answer key matches the oracle for every target, every shell and every basket", () => {
  let checked = 0;
  for (const rule of RULES) {
    for (const t of F.TARGETS[rule]) {
      const baskets = rule === "sum" ? [null, ...F.properFractions([t.d])] : [null];
      for (const b of baskets) {
        for (const s of ALL_PROPER) {
          assert.equal(F.isMatch(rule, t, s, b), oracle[rule](t, s, b), `${rule} target ${key(t)} basket ${b && key(b)} shell ${key(s)}`);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 3000, `checked ${checked} answers`);
});

test("level 1 starts with the target 1/2", () => {
  assert.equal(key(F.TARGETS.equivalent[0]), "1/2");
});

test("every target has enough right and wrong shells to play", () => {
  for (const rule of RULES) {
    for (const t of F.TARGETS[rule]) {
      const pool = F.candidatePool(rule, t);
      const right = pool.filter((s) => oracle[rule](t, s, null));
      const wrong = pool.filter((s) => !oracle[rule](t, s, null));
      assert.ok(right.length >= 1, `${rule} ${key(t)} has a match`);
      // Level 3 in fourths has only one wrong first shell (3/4); once a shell
      // is in the basket there are always more.
      assert.ok(wrong.length >= (rule === "sum" ? 1 : 3), `${rule} ${key(t)} has distractors`);
      if (rule === "equivalent") assert.ok(right.some((s) => s.d !== t.d), `${key(t)} has an equivalent with another denominator`);
      if (rule !== "sum") assert.ok(F.isSimplest(t), `${key(t)} is in simplest form`);
      if (rule === "sum") {
        assert.ok(t.n >= 2 && t.n < t.d, `${key(t)} can be split into two pieces`);
        for (let n = 1; n < t.n; n++) {
          const c = F.complement(t, F.frac(n, t.d));
          assert.equal(units(c) + units(F.frac(n, t.d)), units(t), `complement for ${n}/${t.d}`);
        }
      }
      for (const s of pool) {
        assert.ok(F.DENOMS.includes(s.d), "grade 4 denominator");
        assert.ok(s.n >= 1 && s.n < s.d, "proper fraction");
        assert.ok(F.lcm(s.d, t.d) <= F.MAX_COMMON_DENOM, "explainable common denominator");
      }
    }
  }
});

test("generated shells are right when asked for right and wrong when asked for wrong", () => {
  for (const rule of RULES) {
    for (const t of F.TARGETS[rule]) {
      const baskets = rule === "sum" ? [null, ...F.properFractions([t.d]).filter((b) => b.n < t.n)] : [null];
      for (const b of baskets) {
        const r = F.rng(1234 + t.n * 31 + t.d);
        for (let i = 0; i < 200; i++) {
          const want = i % 2 === 0;
          const s = F.makeShellFraction(rule, t, b, want, r);
          // Level 3 never drops a shell equal to the whole target. When that
          // was the only wrong shell (3/4 with an empty basket), a right one
          // comes instead: easier, never a trap.
          const wrongs = F.properFractions([t.d]).filter((f) => !oracle[rule](t, f, b) && !(f.n === t.n));
          const expect = rule === "sum" && !want && !wrongs.length ? true : want;
          assert.equal(oracle[rule](t, s, b), expect, `${rule} ${key(t)} basket ${b && key(b)} want ${want} got ${key(s)}`);
          if (rule === "sum") assert.ok(!(s.n === t.n && s.d === t.d), "never the whole target in level 3");
          assert.ok(s.n >= 1 && s.n < s.d);
          if (rule === "sum") assert.equal(s.d, t.d, `level 3 shell ${key(s)} shares the denominator of ${key(t)}`);
          else assert.ok(F.lcm(s.d, t.d) <= F.MAX_COMMON_DENOM, "explainable common denominator");
        }
      }
    }
  }
});

test("near-miss distractors are never secretly right", () => {
  for (const rule of ["equivalent", "greater"]) {
    for (const t of F.TARGETS[rule]) {
      for (const s of F.nearMisses(rule, t)) {
        // The greater-than list deliberately includes equal shells, which are wrong.
        assert.equal(oracle[rule](t, s, null), false, `${rule} ${key(t)} near miss ${key(s)}`);
      }
    }
  }
  // Classic misconception distractors are present.
  const half = F.frac(1, 2);
  const nm = F.nearMisses("equivalent", half).map(key);
  assert.ok(nm.includes("2/3"), "adding one to top and bottom");
  assert.ok(nm.includes("1/4"), "same numerator, bigger denominator");
  assert.ok(F.nearMisses("greater", half).map(key).includes("2/4"), "equal is not greater");
});

/* Pull the relation a reason sentence claims, then check it with the oracle. */
function claimedRelation(sentence, a, b) {
  const A = key(a), B = key(b);
  if (sentence.includes(`${A} is less than ${B}`)) return -1;
  if (sentence.includes(`${A} is more than ${B}`)) return 1;
  if (sentence.includes(`${A} is the same amount as ${B}`) || sentence.includes(`${A} was a match`)) return 0;
  return null;
}

/* Every "x is the same as y", "x is y and z is w" and "multiply ... by k to get y"
   in a sentence must be true. */
function checkStatedFacts(sentence) {
  for (const m of sentence.matchAll(/(\d+\/\d+) is the same as (\d+\/\d+)/g)) {
    assert.equal(units(F.parse(m[1])), units(F.parse(m[2])), `"${m[0]}" in: ${sentence}`);
  }
  for (const m of sentence.matchAll(/(\d+\/\d+) is (\d+\/\d+) and (\d+\/\d+) is (\d+\/\d+)/g)) {
    assert.equal(units(F.parse(m[1])), units(F.parse(m[2])), sentence);
    assert.equal(units(F.parse(m[3])), units(F.parse(m[4])), sentence);
  }
  for (const m of sentence.matchAll(/multiply the top and bottom of (\d+)\/(\d+) by (\d+) to get (\d+)\/(\d+)/g)) {
    const [n, d, k, n2, d2] = m.slice(1).map(Number);
    assert.equal(n * k, n2, sentence); assert.equal(d * k, d2, sentence);
  }
  for (const m of sentence.matchAll(/(\d+\/\d+) is (less|more) than half/g)) {
    const c = Math.sign(units(F.parse(m[1])) - BASE / 2);
    assert.equal(c, m[2] === "less" ? -1 : 1, sentence);
  }
  for (const m of sentence.matchAll(/(\d+)\/(\d+) \+ (\d+)\/(\d+) = (\d+)\/(\d+)/g)) {
    const [a, d, b, d2, s, d3] = m.slice(1).map(Number);
    assert.ok(d === d2 && d2 === d3, sentence); assert.equal(a + b, s, sentence);
  }
  for (const m of sentence.matchAll(/both simplify to (\d+\/\d+)/g)) assert.ok(F.isSimplest(F.parse(m[1])), sentence);
}

test("every review reason states true facts and the right relation", () => {
  let n = 0;
  for (const rule of RULES) {
    for (const t of F.TARGETS[rule]) {
      const pool = rule === "sum" ? F.properFractions([t.d]) : F.candidatePool(rule, t);
      const baskets = rule === "sum" ? [null, ...pool.filter((b) => b.n < t.n)] : [null];
      for (const b of baskets) {
        for (const s of pool) {
          const right = oracle[rule](t, s, b);
          const kind = right ? "missed" : "wrong";
          if (rule === "sum" && right && !b) continue; // not logged as a miss in the game
          const e = F.reviewEntry(kind, rule, t, s, b);
          assert.match(e.sentence, /^[A-Z0-9].*\.$/, "a sentence");
          assert.equal((e.sentence.match(/\. /g) || []).length, 0, `one sentence: ${e.sentence}`);
          checkStatedFacts(e.sentence);
          if (rule === "equivalent" && !right) {
            const rel = Math.sign(units(s) - units(t));
            assert.ok(e.sentence.includes(`${key(s)} is ${rel < 0 ? "less" : "more"} than ${key(t)}`), e.sentence);
            assert.ok(e.sentence.startsWith("Not equal"), e.sentence);
          }
          if (rule !== "sum") {
            const claim = claimedRelation(e.sentence, s, t);
            if (claim !== null && !(rule === "equivalent" && right)) {
              assert.equal(claim, Math.sign(units(s) - units(t)), e.sentence);
            }
            if (rule === "greater" && right) assert.ok(e.sentence.includes(`${key(s)} is more than ${key(t)}`), e.sentence);
            if (rule === "greater" && !right) {
              const eq = units(s) === units(t);
              assert.ok(e.sentence.includes(eq ? "not greater" : `${key(s)} is less than ${key(t)}`), e.sentence);
            }
          } else if (b) {
            const total = b.n + s.n;
            assert.ok(e.sentence.includes(`${key(b)} + ${key(s)} = ${total}/${t.d}`), e.sentence);
            if (!right) assert.ok(e.sentence.includes(`you needed ${t.n - b.n}/${t.d}`), e.sentence);
          } else {
            assert.ok(e.sentence.includes(units(s) === units(t) ? `two shells that add up to ${key(t)}, like 1/${t.d} + ${t.n - 1}/${t.d}` : "more than"), e.sentence);
          }
          // Fraction bars show the same values as the sentence.
          assert.equal(e.bars[0].n, t.n); assert.equal(e.bars[0].d, t.d);
          const shellBar = e.bars[1];
          assert.equal(units(F.frac(shellBar.n + (shellBar.add || 0), shellBar.d)), units(b ? F.addLike(b, s) : s));
          n++;
        }
      }
    }
  }
  assert.ok(n > 300, `checked ${n} reasons`);
});

test("sample reasons read well", () => {
  const f = F.parse;
  assert.equal(F.reviewEntry("wrong", "equivalent", f("1/2"), f("2/3")).sentence,
    "Not equal: 1/2 is half, and 2/3 is more than half, so 2/3 is more than 1/2.");
  assert.equal(F.reviewEntry("wrong", "equivalent", f("1/2"), f("1/3")).sentence,
    "Not equal: halves are bigger parts than thirds, and both have 1 part, so 1/3 is less than 1/2.");
  assert.equal(F.reviewEntry("missed", "equivalent", f("1/2"), f("3/6")).sentence,
    "3/6 was a match: multiply the top and bottom of 1/2 by 3 to get 3/6.");
  assert.equal(F.reviewEntry("wrong", "greater", f("1/2"), f("3/8")).sentence,
    "1/2 is the same as 4/8, so 3/8 is less than 1/2.");
  assert.equal(F.reviewEntry("wrong", "greater", f("1/2"), f("4/8")).sentence,
    "4/8 is the same amount as 1/2 (multiply the top and bottom of 1/2 by 4 to get 4/8), so it is not greater.");
  assert.equal(F.reviewEntry("wrong", "greater", f("2/3"), f("5/8")).sentence,
    "5/8 is 15/24 and 2/3 is 16/24, so 5/8 is less than 2/3.");
  assert.equal(F.reviewEntry("wrong", "sum", f("4/5"), f("2/5"), f("1/5")).sentence,
    "1/5 + 2/5 = 3/5, which is less than 4/5; you needed 3/5.");
  assert.equal(F.reviewEntry("wrong", "sum", f("3/4"), f("2/4"), f("2/4")).sentence,
    "2/4 + 2/4 = 4/4 (one whole), which is more than 3/4; you needed 1/4.");
  assert.equal(F.reviewEntry("missed", "sum", f("4/5"), f("3/5"), f("1/5")).sentence,
    "1/5 + 3/5 = 4/5, so 3/5 would have finished the pair.");
  assert.equal(F.reviewEntry("wrong", "sum", f("3/4"), f("3/4")).sentence,
    "3/4 is the whole target by itself, but this rule needs two shells that add up to 3/4, like 1/4 + 2/4.");
});
