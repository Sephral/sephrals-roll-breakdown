import assert from "node:assert/strict";
import test from "node:test";

import { importStable, resetGlobals } from "./helpers/test-helpers.mjs";
import { installLangFetch, installSystemGame } from "./helpers/system-fixtures.mjs";

class DSADie { constructor(results, modifiers = []) { this.results = results; this.modifiers = modifiers; this.faces = 20; } }
class Die { constructor(result) { this.results = [{ result, active: true }]; this.faces = 20; } }
class OperatorTerm { constructor(operator) { this.operator = operator; } }
class NumericTerm { constructor(number) { this.number = number; } }

const part = (attr, d) => `min((${attr} - 1d20 ${d >= 0 ? "+" : "-"} ${Math.abs(d)}),0)`;
const skill = (dice, { deficit = 0, pool, cap, data = {} }) => ({
  formula: `min(${part(20, deficit)} + ${part(16, deficit)} + ${part(20, deficit)} + ${pool},${cap})`,
  total: 0, terms: [], dice: dice.map((d) => new Die(d)),
  data: { is3d20Roll: true, skillType: "talent", skillCheckData: [{ name: "courage", value: 20 }, { name: "agility", value: 16 }, { name: "strength", value: 20 }], ...data }
});

function install() {
  resetGlobals();
  installLangFetch();
  const game = installSystemGame("dsa-41");
  game.i18n.localize = (key) => ({ "DSA.courage_abbr": "MU", "DSA.agility_abbr": "GE", "DSA.strength_abbr": "KK", "DSA.courage": "Mut", "DSA.agility": "Gewandtheit", "DSA.strength": "Körperkraft" })[key] ?? key;
}

async function load() {
  const module = await importStable("scripts/adapters/dsa41-adapter.js");
  return new module.Dsa41RollAdapter();
}

test("dsa-41 3d20 check explains each die, the points spent and what is left", async () => {
  install();
  const adapter = await load();
  const roll = skill([4, 19, 12], { pool: 4, cap: 13, data: { modifiers: [["a", { name: "Wunden", mod: 6, nameIsLocalized: true }], ["b", { name: "Belastung", mod: 3, nameIsLocalized: true }]] } });
  roll.total = 1;
  const message = { id: "d1", rolls: [roll], flags: {} };
  assert.equal(adapter.supportsMessage(message), true);
  const [breakdown] = await adapter.buildBreakdowns(message);
  assert.deepEqual(breakdown.diceTerms.map((t) => [t.sourceLabel, t.totalText]), [["MU 20", "4"], ["GE 16", "19"], ["KK 20", "12"]]);
  assert.equal(breakdown.diceTerms[1].notes.length, 1);
  assert.match(breakdown.diceTerms[1].notes[0], /3/);
  assert.deepEqual(breakdown.modifiers.map((m) => [m.sourceLabel, m.value]), [["Wunden", 6], ["Belastung", 3]]);
  assert.deepEqual(breakdown.modifiers.map((m) => m.valueText), ["+6", "+3"]);
  assert.equal(breakdown.totalStaticModifier, 9);
  const rows = breakdown.sections[0].items;
  assert.deepEqual(rows.map((r) => r.value), ["13", "13 − 9 = 4", "3", "1"]);
  assert.ok(breakdown.pills.some((p) => /1 TaP\*|1 TP\*/.test(p.text)));
  assert.match(breakdown.lineInfo.totalText, /^1 /);
});

test("dsa-41 names the points as the card does: talent, spell, ritual, liturgy", async () => {
  install();
  const adapter = await load();
  for (const [skillType, short, points] of [["talent", "TV", "TP*"], ["spell", "SV", "SP*"], ["formula", "SV", "SP*"], ["ritual", "RV", "RP*"], ["liturgy", "KV", "KP*"]]) {
    const roll = skill([4, 19, 12], { pool: 13, cap: 13, data: { skillType } });
    roll.total = 10;
    const [breakdown] = await adapter.buildBreakdowns({ id: `k-${skillType}`, rolls: [roll], flags: {} });
    assert.ok(breakdown.pills.some((p) => p.text === `${short} 13`), skillType);
    assert.ok(breakdown.lineInfo.totalText.endsWith(points), `${skillType}: ${breakdown.lineInfo.totalText}`);
  }
});

test("dsa-41 3d20 check with double 1 and a failure by double 20", async () => {
  install();
  const adapter = await load();
  const one = skill([1, 1, 20], { pool: 1, cap: 13, data: { modifiers: [["a", { name: "Wunden", mod: 12, nameIsLocalized: true }]] } });
  one.total = 1;
  const [a] = await adapter.buildBreakdowns({ id: "d2", rolls: [one], flags: {} });
  assert.equal(a.lineInfo.extra.length, 1);
  const twenty = skill([20, 20, 2], { pool: 13, cap: 13 });
  twenty.total = 9;
  const [b] = await adapter.buildBreakdowns({ id: "d3", rolls: [twenty], flags: {} });
  // no points pill on a failure by two 20s
  assert.equal(b.pills.length, 3);
  assert.equal(b.lineInfo.extra.length, 1);
});

test("dsa-41 3d20 check below zero names the missing points and does not claim points were made up", async () => {
  install();
  const adapter = await load();
  const roll = skill([3, 9, 15], { deficit: -7, pool: 0, cap: 13, data: { modifiers: [["a", { name: "Dunkelheit", mod: 20, nameIsLocalized: true }]] } });
  roll.total = -2;
  const [breakdown] = await adapter.buildBreakdowns({ id: "d6", rolls: [roll], flags: {} });
  const rows = breakdown.sections[0].items;
  assert.deepEqual(rows.map((r) => r.value), ["13", "13 − 20 = -7", "2"]);
  assert.equal(rows.some((r) => /ausgeglichen|made up/i.test(r.text)), false);
  assert.equal(rows[2].text, "Points short");
  // the same when the overshoot is bigger than the effective value
  const over = skill([5, 19, 20], { pool: 2, cap: 13, data: { modifiers: [["a", { name: "Wunden", mod: 11, nameIsLocalized: true }]] } });
  over.total = -2;
  const [second] = await adapter.buildBreakdowns({ id: "d7", rolls: [over], flags: {} });
  assert.deepEqual(second.sections[0].items.map((r) => r.value), ["13", "13 − 11 = 2", "2", "1"]);
});

test("dsa-41 attack shows target, confirmation and the botch", async () => {
  install();
  const adapter = await load();
  const die = new DSADie([{ result: 20, active: true }, { result: 3, active: false }], ["cc"]);
  const roll = { formula: "1dzcc + 0", total: 20, dice: [die], terms: [die, new OperatorTerm("+"), new NumericTerm(0)], data: {} };
  const [breakdown] = await adapter.buildBreakdowns({ id: "d4", flavor: "Attacke (15) Misserfolg", rolls: [roll], flags: {} });
  assert.equal(breakdown.diceTerms.length, 2);
  const rows = breakdown.sections[0].items;
  assert.equal(rows[0].value, "15");
  assert.equal(rows.length, 3);
  assert.equal(breakdown.pills.length, 3);
  assert.equal(breakdown.lineInfo.extra.length, 1);
});

test("dsa-41 leaves other rolls to the generic explanation and other systems alone", async () => {
  install();
  const adapter = await load();
  const damage = { formula: "1d6 + 3", total: 7, dice: [new Die(4)], terms: [], data: {} };
  damage.dice[0].faces = 6;
  const result = await adapter.buildBreakdowns({ id: "d5", rolls: [damage], flags: {} });
  assert.ok(Array.isArray(result));
  globalThis.game.system.id = "dnd5e";
  assert.equal(adapter.supportsMessage({ rolls: [damage] }), false);
});

test("dsa-41 initiative names what its number is made of, for those who may open the character", async () => {
  install();
  const localize = globalThis.game.i18n.localize;
  globalThis.game.i18n.localize = (key) => ({ "DSA.initiative": "Initiative", "DSA.initiativePart.base": "INI-Basiswert", "DSA.initiativePart.reflexes": "Kampfreflexe" })[key] ?? localize(key);
  const adapter = await load();
  const roll = (options = {}) => ({ formula: "1d6 + 18", total: 21, dice: [new Die(3)], terms: [Object.assign(new Die(3), { number: 1, faces: 6, total: 3, expression: "1d6" }), new OperatorTerm("+"), new NumericTerm(18)], options });
  const initiative = { base: 12, parts: [{ name: "reflexes", mod: 4 }, { name: "weapon", mod: 2, label: "Schwert" }, { name: "reflexesTooHeavy", mod: 0 }] };
  const read = async (message) => (await adapter.buildBreakdowns(message))[0].modifiers.map((m) => [m.sourceLabel, m.value]);
  const message = (options) => ({ id: "i1", rolls: [roll(options)], flags: { core: { initiativeRoll: true } }, speaker: {} });
  globalThis.game.user = { isGM: true };
  assert.deepEqual(await read(message({ initiative })), [["INI-Basiswert", 12], ["Kampfreflexe", 4], ["Schwert", 2]]);
  assert.deepEqual(await read(message({ initiative: { base: 11, parts: [] } })), [["Initiative", 18]], "numbers that do not add up are not shown");
  assert.deepEqual(await read(message({})), [["Initiative", 18]], "a roll from before");
  globalThis.game.user = { isGM: false };
  assert.deepEqual(await read(message({ initiative })), [["Initiative", 18]], "a player does not read the values of a foe");
});

test("dsa-41 damage names its fixed number in the reader's language", async () => {
  install();
  const localize = globalThis.game.i18n.localize;
  globalThis.game.i18n.localize = (key) => (key === "DSA.fixedDamage" ? "Feste TP" : localize(key));
  const adapter = await load();
  const roll = (options) => ({ formula: "1d6 + 7", total: 11, dice: [new Die(4)], terms: [Object.assign(new Die(4), { number: 1, faces: 6, total: 4, expression: "1d6" }), new OperatorTerm("+"), Object.assign(new NumericTerm(7), { options })], options: {} });
  const read = async (options) => (await adapter.buildBreakdowns({ id: "f1", rolls: [roll(options)], flags: {}, speaker: {} }))[0].modifiers.map((m) => [m.sourceLabel, m.value]);
  assert.deepEqual(await read({ flavor: "Fixed damage", damageLabel: "fixedDamage" }), [["Feste TP", 7]]);
  assert.deepEqual(await read({ flavor: "Fixed damage" }), [["Fixed damage", 7]], "a roll from before");
});

test("dsa-41 dice carry the letter of the system's language", async () => {
  install();
  const localize = globalThis.game.i18n.localize;
  const adapter = await load();
  const roll = { formula: "1d6 + 4", total: 7, dice: [new Die(3)], terms: [Object.assign(new Die(3), { number: 1, faces: 6, total: 3, expression: "1d6" }), new OperatorTerm("+"), new NumericTerm(4)], options: {} };
  const dice = async () => (await adapter.buildBreakdowns({ id: "w1", rolls: [roll], flags: {}, speaker: {} }))[0].diceTerms.map((t) => t.expression);
  assert.deepEqual(await dice(), ["1d6"]);
  globalThis.game.i18n.localize = (key) => (key === "DSA.unit.dice" ? "W" : localize(key));
  assert.deepEqual(await dice(), ["1W6"]);
});

test("dsa-41 modifiers show the texts of the system, not their inner names", async () => {
  install();
  const known = { "DSA.ironBan": "Bann des Eisens", "DSA.variant": "Variante", "DSA.spontaneousModifications": "Spontane Modifikation", "DSA.reduceCost": "Kosten einsparen" };
  const before = globalThis.game.i18n.localize;
  globalThis.game.i18n.localize = (key) => known[key] ?? before(key);
  const adapter = await load();
  const roll = skill([4, 5, 6], { pool: 1, cap: 13, data: { modifiers: [
    ["a", { name: "ironBan", mod: 3 }],
    ["b", { name: "Hohe Wand", class: "variant", mod: 3, nameIsLocalized: true }],
    ["c", { name: "reduceCost", class: "spontaneousModifications", mod: 3, multiplier: 2 }]
  ] } });
  roll.total = 1;
  const [breakdown] = await adapter.buildBreakdowns({ id: "d9", rolls: [roll], flags: {} });
  assert.deepEqual(breakdown.modifiers.map((m) => m.sourceLabel), ["Bann des Eisens", "Variante (Hohe Wand)", "2 x Spontane Modifikation (Kosten einsparen)"]);
});

test("dsa-41 two 1s keep the points the check names", async () => {
  install();
  const adapter = await load();
  const roll = skill([1, 1, 20], { pool: 1, cap: 13, data: { check: { skillValue: 13, mod: 12, kept: 10 }, modifiers: [["a", { name: "Wunden", mod: 12, nameIsLocalized: true }]] } });
  roll.total = 10;
  const [breakdown] = await adapter.buildBreakdowns({ id: "d10", rolls: [roll], flags: {} });
  assert.match(breakdown.lineInfo.totalText, /^10 /);
  assert.equal(breakdown.sections.length, 1);
});
