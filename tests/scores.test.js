const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../js/scores.js");

test("names are exactly three letters", () => {
  assert.equal(S.cleanName("ab1c-d"), "ABC");
  assert.ok(S.isValidName("abc"));
  assert.ok(!S.isValidName("AB"));
  assert.ok(!S.isValidName("AB1"));
  assert.ok(!S.isValidName("ABCD"));
});

test("keeps the top five per level, highest first, and levels are separate", () => {
  const sc = S.create(S.memoryStorage());
  [300, 100, 500, 200, 400].forEach((v, i) => sc.add(1, "AA" + "BCDEF"[i], v));
  assert.deepEqual(sc.list(1).map((e) => e.score), [500, 400, 300, 200, 100]);
  assert.ok(!sc.qualifies(1, 100), "a tie with last place does not qualify");
  assert.ok(sc.qualifies(1, 101));
  assert.equal(sc.add(1, "ZZZ", 450), 1);
  assert.deepEqual(sc.list(1).map((e) => e.score), [500, 450, 400, 300, 200]);
  assert.equal(sc.add(1, "LOW", 50), -1);
  assert.deepEqual(sc.list(2), []);
  assert.ok(sc.qualifies(2, 10));
  assert.ok(!sc.qualifies(2, 0), "zero never makes the table");
  assert.equal(sc.best(1), 500);
});

test("scores survive a reload and bad stored data is ignored", () => {
  const st = S.memoryStorage();
  S.create(st).add(3, "ABC", 900, true);
  const again = S.create(st);
  assert.equal(again.list(3)[0].name, "ABC");
  assert.equal(again.list(3)[0].practice, true);
  st.setItem(S.KEY, "{not json");
  assert.deepEqual(S.create(st).list(3), []);
  st.setItem(S.KEY, JSON.stringify({ 1: [{ name: "BAD1", score: 5 }, { name: "OK", score: 1 }, { name: "YES", score: 7 }] }));
  assert.deepEqual(S.create(st).list(1).map((e) => e.name), ["YES"]);
});

test("settings fall back to defaults", () => {
  const st = S.memoryStorage();
  const sc = S.create(st);
  const d = { music: false, sound: true, reducedMotion: false, practice: false };
  assert.deepEqual(sc.loadSettings(d), d);
  sc.saveSettings({ music: true, sound: "yes" });
  assert.deepEqual(sc.loadSettings(d), { music: true, sound: true, reducedMotion: false, practice: false });
});
