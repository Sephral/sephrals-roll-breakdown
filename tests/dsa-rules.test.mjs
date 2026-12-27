import assert from "node:assert/strict";
import test from "node:test";

import { d20Chance, evaluateD20Check, evaluateSkillCheck, skillChance } from "../scripts/dsa-rules.js";

const ATTR = [20, 16, 20];

test("3d20 check: dice above an attribute cost points of the skill value", () => {
  const r = evaluateSkillCheck({ attributes: ATTR, dice: [4, 19, 12], skillValue: 13, modifier: 9 });
  assert.equal(r.effective, 4);
  assert.deepEqual(r.perDie.map((d) => d.over), [0, 3, 0]);
  assert.equal(r.spent, 3);
  assert.equal(r.points, 1);
  assert.equal(r.success, true);
});

test("3d20 check: a negative effective value lowers every attribute and leaves no points", () => {
  const r = evaluateSkillCheck({ attributes: ATTR, dice: [3, 9, 15], skillValue: 13, modifier: 20 });
  assert.equal(r.effective, -7);
  assert.deepEqual(r.perDie.map((d) => d.usable), [13, 9, 13]);
  assert.deepEqual(r.perDie.map((d) => d.over), [0, 0, 2]);
  assert.equal(r.pool, 0);
  assert.equal(r.points, -2);
  assert.equal(r.success, false);
});

test("3d20 check: the points left never exceed the skill value, an easier check keeps the cap", () => {
  const r = evaluateSkillCheck({ attributes: ATTR, dice: [1, 5, 5], skillValue: 13, modifier: -6 });
  assert.equal(r.effective, 19);
  assert.equal(r.points, 13);
  assert.equal(r.capped, true);
});

test("3d20 check: double 1 always succeeds with at least 1 point, double 20 always fails", () => {
  const one = evaluateSkillCheck({ attributes: ATTR, dice: [1, 1, 20], skillValue: 2, modifier: 12 });
  assert.equal(one.critical, "doubleOne");
  assert.equal(one.success, true);
  assert.equal(one.points, 1);
  const twenty = evaluateSkillCheck({ attributes: ATTR, dice: [20, 20, 2], skillValue: 13 });
  assert.equal(twenty.critical, "doubleTwenty");
  assert.equal(twenty.success, false);
});

test("3d20 check: a prayer has no automatic success or failure", () => {
  const twenties = evaluateSkillCheck({ attributes: [14, 15, 15], dice: [20, 20, 20], skillValue: 18, modifier: -7, automatic: false });
  assert.equal(twenties.critical, null);
  assert.equal(twenties.success, true);
  assert.equal(twenties.points, 9);
  const ones = evaluateSkillCheck({ attributes: [14, 15, 15], dice: [1, 1, 20], skillValue: 2, automatic: false });
  assert.equal(ones.critical, null);
  assert.equal(ones.success, false);
  const chance = skillChance({ attributes: [14, 15, 15], skillValue: 18, modifier: -7, automatic: false });
  assert.equal(chance.success, 1);
  assert.equal(chance.doubleTwenty, 0);
});

test("3d20 check: a skill value of 0 still yields 1 point on a success in the current system, not in the old one", () => {
  const now = evaluateSkillCheck({ attributes: ATTR, dice: [5, 5, 5], skillValue: 0 });
  assert.equal(now.points, 1);
  const old = evaluateSkillCheck({ attributes: ATTR, dice: [5, 5, 5], skillValue: 0, minOne: false });
  assert.equal(old.points, 0);
  assert.equal(old.success, true);
});

test("3d20 chance counts all 8000 results", () => {
  // Without a skill value only dice at or under the attributes succeed, plus double 1
  const chance = skillChance({ attributes: [10, 10, 10], skillValue: 0, minOne: false });
  let expected = 0;
  for (let a = 1; a <= 20; a++) for (let b = 1; b <= 20; b++) for (let c = 1; c <= 20; c++) {
    const ones = [a, b, c].filter((d) => d === 1).length;
    const twenties = [a, b, c].filter((d) => d === 20).length;
    const over = [a, b, c].filter((d) => d > 10).length;
    if (twenties >= 2) continue;
    if (ones >= 2 || over === 0 || [a, b, c].every((d) => d <= 10)) expected++;
  }
  assert.equal(Math.round(chance.success * 8000), expected);
  assert.ok(chance.doubleOne > 0 && chance.doubleTwenty > 0);
  assert.ok(chance.atLeast(1) <= chance.success);
  // Sum of the three attributes at 20 and a huge skill value: only double 20 fails
  const sure = skillChance({ attributes: [20, 20, 20], skillValue: 10 });
  assert.equal(Math.round((1 - sure.success) * 8000), 3 * 19 + 1);
});

test("d20 check: natural 1 and 20 decide, the rest compares die plus modifier with the target", () => {
  assert.equal(evaluateD20Check({ die: 15, modifier: 0, target: 15 }).success, true);
  assert.equal(evaluateD20Check({ die: 12, modifier: 4, target: 15 }).success, false);
  assert.equal(evaluateD20Check({ die: 1, modifier: 30, target: 5 }).success, true);
  assert.equal(evaluateD20Check({ die: 20, modifier: -30, target: 25 }).success, false);
  assert.equal(evaluateD20Check({ die: 1, modifier: 0, target: 5, naturals: false }).success, true);
  assert.equal(evaluateD20Check({ die: 20, modifier: -10, target: 12, naturals: false }).success, true);
});

test("d20 check: a 1 or a 20 is confirmed by the second roll", () => {
  const lucky = evaluateD20Check({ die: 1, modifier: 2, target: 15, confirm: 13 });
  assert.equal(lucky.confirmed, true);
  assert.equal(lucky.critical, "success");
  assert.equal(evaluateD20Check({ die: 1, modifier: 2, target: 15, confirm: 14 }).confirmed, false);
  const botch = evaluateD20Check({ die: 20, modifier: 0, target: 15, confirm: 16 });
  assert.equal(botch.confirmed, true);
  assert.equal(botch.critical, "failure");
  assert.equal(evaluateD20Check({ die: 20, modifier: 0, target: 15, confirm: 15 }).confirmed, false);
  assert.equal(evaluateD20Check({ die: 7, modifier: 0, target: 15, confirm: null }).confirmed, null);
});

test("d20 chance", () => {
  const c = d20Chance({ target: 15, modifier: 4 });
  assert.equal(c.success, 11 / 20);
  assert.equal(d20Chance({ target: 15, modifier: 0 }).success, 15 / 20 + 0);
  assert.equal(d20Chance({ target: 30, modifier: 0 }).success, 19 / 20);
  assert.equal(d20Chance({ target: 15, modifier: 0, naturals: false }).success, 15 / 20);
  assert.ok(Math.abs(c.luckyConfirmed + c.botchConfirmed - 1 / 20) < 1e-12);
  assert.equal(d20Chance({ target: 15, naturals: false }).lucky, 0);
});
