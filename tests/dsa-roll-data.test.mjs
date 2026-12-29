import assert from "node:assert/strict";
import test from "node:test";

import { parseFlavorTarget, parseSkillFormula, readD20Roll, readSkillRoll } from "../scripts/dsa-roll-data.js";
import { dsaChance, findDsaTarget } from "../scripts/dsa-targets.js";

// Shapes taken from messages of the system (formula, dice, roll data)
class DSADie { constructor(results, modifiers = []) { this.results = results; this.modifiers = modifiers; this.faces = 20; } }
class Die { constructor(result) { this.results = [{ result, active: true }]; this.faces = 20; } }
class OperatorTerm { constructor(operator) { this.operator = operator; } }
class NumericTerm { constructor(number) { this.number = number; } }

const FORMULA = (d, pool, cap) => `min(min((20 - 1d20 ${d >= 0 ? "+" : "-"} ${Math.abs(d)}),0) + min((16 - 1d20 ${d >= 0 ? "+" : "-"} ${Math.abs(d)}),0) + min((20 - 1d20 ${d >= 0 ? "+" : "-"} ${Math.abs(d)}),0) + ${pool},${cap})`;

function skillRoll(dice, { deficit = 0, pool = 13, cap = 13, data = {}, total = 0 } = {}) {
  return {
    formula: FORMULA(deficit, pool, cap),
    total,
    dice: dice.map((d) => new Die(d)),
    data: { is3d20Roll: true, skillType: "talent", baseTalentValue: 13, skillCheckData: [{ name: "courage", value: 20 }, { name: "agility", value: 16 }, { name: "strength", value: 20 }], ...data }
  };
}

function d20Roll(results, mod, { cc = true, data = {} } = {}) {
  const die = new DSADie(results.map((result, index) => ({ result, active: index === 0 })), cc ? ["cc"] : []);
  return { formula: `1dz${cc ? "cc" : ""} + ${mod}`, total: results[0] + mod, dice: [die], terms: [die, new OperatorTerm("+"), new NumericTerm(mod)], data };
}

test("the formula of a 3d20 check holds attributes, deficit, pool and cap", () => {
  assert.deepEqual(parseSkillFormula(FORMULA(0, 4, 13)), { attributes: [20, 16, 20], deficit: 0, pool: 4, cap: 13 });
  assert.deepEqual(parseSkillFormula(FORMULA(-4, 0, 3)), { attributes: [20, 16, 20], deficit: -4, pool: 0, cap: 3 });
  assert.equal(parseSkillFormula("1d20 + 3"), null);
});

test("a 3d20 check reads skill value and modifier from formula and roll data", () => {
  const roll = skillRoll([4, 19, 12], {
    pool: 4, total: 1,
    data: { modifiers: [["a", { name: "Wounds", mod: 6, nameIsLocalized: true }], ["b", { name: "Load", mod: 3 }]] }
  });
  const model = readSkillRoll(roll);
  assert.equal(model.skillValue, 13);
  assert.equal(model.modifier, 9);
  assert.equal(model.unlisted, 0);
  assert.deepEqual(model.dice, [4, 19, 12]);
  assert.deepEqual(model.attributes.map((a) => [a.value, a.name]), [[20, "courage"], [16, "agility"], [20, "strength"]]);
});

test("a 3d20 check with a deficit knows the skill value", () => {
  const roll = skillRoll([3, 9, 15], { deficit: -7, pool: 0, cap: 13, data: { modifiers: [["a", { name: "Dark", mod: 20 }]] } });
  const model = readSkillRoll(roll);
  assert.equal(model.effective, -7);
  assert.equal(model.skillValue, 13);
  assert.equal(model.modifier, 20);
});

test("modifiers missing from the roll data show up as unlisted", () => {
  const model = readSkillRoll(skillRoll([5, 5, 5], { pool: 8, cap: 13 }));
  assert.equal(model.skillValue, 13);
  assert.equal(model.modifier, 5);
  assert.equal(model.unlisted, 5);
});

test("the target of a d20 check is read from the flavor", () => {
  assert.equal(parseFlavorTarget("Attacke (15) Erfolg"), 15);
  assert.equal(parseFlavorTarget("Ziel: Wolf (1)<br>Attacke (28) Erfolg", { skipPrefixes: ["Ziel:"] }), 28);
  assert.equal(parseFlavorTarget("Biss (Parade) (7) Misserfolg"), 7);
  assert.equal(parseFlavorTarget("Mut (12 + 2 = 14) Kritischer Erfolg"), 14);
  assert.equal(parseFlavorTarget("Zone: Kopf<br/>Ziel: Ork (2)<br/>Attacke (9) Erfolg", { skipPrefixes: ["Ziel:", "Zone:"] }), 9);
  assert.equal(parseFlavorTarget("Mut Erfolg"), null);
});

test("a d20 check reads die, confirmation, modifier and target", () => {
  const roll = d20Roll([1, 7], 4, { data: { modifiers: [["m", { name: "Wuchtschlag", mod: 4 }]] } });
  const model = readD20Roll(roll, { flavor: "Attacke (15) Kritischer Erfolg" });
  assert.equal(model.die, 1);
  assert.equal(model.confirm, 7);
  assert.equal(model.modifier, 4);
  assert.equal(model.target, 15);
  assert.equal(model.combat, true);
  assert.equal(model.naturals, true);
  // creature attacks of the older code path carry the target and no natural rules
  const old = readD20Roll(d20Roll([9], 0, { cc: false, data: { is3d20Roll: false, mod: 0, skillValue: 12 } }), { flavor: "Biss (12) Erfolg" });
  assert.equal(old.target, 12);
  assert.equal(old.naturals, false);
  assert.equal(readD20Roll({ formula: "1d20", dice: [new Die(5)], terms: [], data: {} }), null);
});

test("chance and target for dsa-41 rolls", () => {
  const skill = skillRoll([4, 19, 12], { pool: 4 });
  const chance = dsaChance({ roll: skill });
  assert.equal(chance.rule, "dsa-skill");
  assert.ok(chance.probability > 0 && chance.probability < 1);
  assert.deepEqual(findDsaTarget({ roll: skill }), { skip: true });

  const attack = d20Roll([18], 4);
  const message = { flavor: "Attacke (15) Misserfolg" };
  const found = findDsaTarget({ roll: attack, message });
  assert.equal(found.value, 15);
  assert.equal(found.success, false);
  assert.equal(dsaChance({ roll: attack, message }).probability, 11 / 20);
  assert.equal(dsaChance({ roll: attack, message: { flavor: "Mut Erfolg" } }), null);
});

test("the outcome in the line uses the words of the system for dsa-41", async () => {
  const { describeOutcome, outcomeText } = await import("../scripts/line-parts.js");
  const outcome = describeOutcome({ system: "dsa-41", total: 22, target: { value: 15, kind: "value", known: true, success: false } });
  assert.equal(outcome.kind, "dsaFailure");
  const words = { versus: "{result} gegen {kind} {target}", outcomeDsaFailure: "Misserfolg", outcomeFailure: "Fehlschlag", kinds: { value: "Wert" } };
  assert.equal(outcomeText(outcome, { value: 15, kind: "value" }, words), "Misserfolg gegen Wert 15");
});

test("a check on a flaw is better failed: result and chance speak for the character", async () => {
  const { describeOutcome, outcomeText } = await import("../scripts/line-parts.js");
  const { describeChance } = await import("../scripts/chance-target.js");
  const { naturalsOfRoll } = await import("../scripts/luck.js");
  const flaw = (die, success) => d20Roll([die], 0, { cc: false, data: { event: { kind: "attribute", success, badTrait: true, targetValue: 7 } } });
  const words = { versus: "{result} gegen {kind} {target}", outcomeDsaResisted: "Widerstanden", outcomeDsaYielded: "Nicht widerstanden", kinds: { value: "Wert" } };
  const line = (roll) => {
    const target = findDsaTarget({ roll, message: {} });
    return outcomeText(describeOutcome({ system: "dsa-41", total: roll.total, target }), target, words);
  };
  assert.equal(line(flaw(2, true)), "Nicht widerstanden");
  assert.equal(line(flaw(20, false)), "Widerstanden");
  // 7 of 20 results yield to it
  const chance = dsaChance({ roll: flaw(2, true), message: {} });
  assert.equal(chance.rule, "dsa-trait");
  assert.ok(Math.abs(chance.probability - 13 / 20) < 1e-9);
  assert.equal(describeChance(chance, { percent: "{value} %", success: "Erfolgschance: {percent}", dsaTrait: "Chance zu widerstehen: {percent}", dsaTraitHint: "Wert {target}" }).hint, "Wert 7");
  // a second roll that did not count carries no event, its card still says what it was
  const kept = d20Roll([5], 0, { cc: false, data: { luckCheck: { target: 7, badTrait: true } } });
  assert.equal(findDsaTarget({ roll: kept, message: { flavor: "Angst vor Spinnen (7)" } }).success, false);
  // the high die is the good one here, it would count as bad luck
  assert.deepEqual(naturalsOfRoll(flaw(20, false), "dsa-41"), []);
});

test("the system's event wins over the flavor text, the flavor stays the fallback", async () => {
  const { evaluateD20Model } = await import("../scripts/dsa-targets.js");
  const event = { kind: "attack", success: true, critical: false, luckyRoll: true, targetValue: 15 };
  // no number in the flavor at all: the target comes from the event
  const withEvent = readD20Roll(d20Roll([1, 7], 4, { data: { event } }), { flavor: "Angriff" });
  assert.equal(withEvent.target, 15);
  assert.equal(withEvent.naturals, true);
  // the calculation would confirm the 1 (7 + 4 <= 15), the event says it was not confirmed
  assert.equal(evaluateD20Model(withEvent).confirmed, false);
  assert.equal(evaluateD20Model(withEvent).critical, null);
  // the event wins over a flavor with another number
  assert.equal(readD20Roll(d20Roll([9], 0, { data: { event: { ...event, targetValue: 12 } } }), { flavor: "Attacke (15) Erfolg" }).target, 12);
  // without an event the flavor and the calculation do the work
  const plain = readD20Roll(d20Roll([1, 7], 4), { flavor: "Attacke (15) Kritischer Erfolg" });
  assert.equal(plain.event, null);
  assert.equal(evaluateD20Model(plain).confirmed, true);
  // a confirmed fumble
  const fumble = readD20Roll(d20Roll([20, 18], 0, { data: { event: { kind: "parry", success: false, critical: true, targetValue: 10 } } }), {});
  assert.equal(evaluateD20Model(fumble).critical, "failure");
  // creatures have no confirmation roll: a natural 1 is critical by itself and follows the natural rules
  const creature = readD20Roll(d20Roll([1], 0, { cc: false, data: { is3d20Roll: false, mod: 0, skillValue: 12, event: { kind: "attack", success: true, critical: true, weapon: { type: "creature" } } } }), {});
  assert.equal(creature.naturals, true);
  assert.equal(evaluateD20Model(creature).special, "lucky");
  assert.equal(evaluateD20Model(creature).confirmed, null);
});

test("a 3d20 check takes skill value and modifier from roll.data.check", () => {
  // the roll data lists no modifiers, the check says 13 and 5
  const roll = skillRoll([5, 5, 5], { pool: 8, cap: 13, data: { check: { skillValue: 13, mod: 5 } } });
  const model = readSkillRoll(roll);
  assert.equal(model.fromCheck, true);
  assert.equal(model.skillValue, 13);
  assert.equal(model.modifier, 5);
  assert.equal(model.unlisted, 5);
  assert.equal(model.automatic, true);
  // a prayer has no automatic results, an older version without the check counts them
  const prayer = (check) => readSkillRoll(skillRoll([20, 20, 20], { pool: 25, cap: 18, data: { skillType: "liturgy", ...check } }));
  assert.equal(prayer({ check: { skillValue: 18, mod: -7 } }).automatic, false);
  assert.equal(prayer({}).automatic, true);
  // a skill value of 0 is no guess from the cap here
  const zero = readSkillRoll(skillRoll([5, 5, 5], { pool: 0, cap: 1, data: { check: { skillValue: 0, mod: 0 } } }));
  assert.equal(zero.skillValue, 0);
  assert.equal(readSkillRoll(skillRoll([5, 5, 5], { pool: 8, cap: 13 })).fromCheck, false);
});
