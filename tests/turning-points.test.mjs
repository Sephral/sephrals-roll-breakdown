import test from "node:test";
import assert from "node:assert/strict";
import {
  TURNING_MODES, buildTurningPoints, canCastShield, bardicDie, dnd5eAttackerState, genericHints, normalizeTurningMode, pf2eAttackerState, pf2eDegree, reactionUsed
} from "../scripts/turning-points.js";

const WORDS = {
  moreHit: "{n} more would have hit", moreSuccess: "{n} more would have succeeded", lessMiss: "{n} less would have missed", lessFail: "{n} less would have failed",
  onlyCrit: "Only a natural {range} hits", degreeMore: "{n} more for {degree}", degreeLess: "{n} less would have been {degree}",
  degreeFor: { criticalSuccess: "a critical success", success: "a success", failure: "a failure", criticalFailure: "a critical failure" },
  degreeWas: { criticalSuccess: "a critical success", success: "a success", failure: "a failure", criticalFailure: "a critical failure" },
  still: "Still possible: {list}", inspiration: "Heroic Inspiration", lucky: "Lucky", bardic: "Bardic Inspiration {die}",
  heroPoint: "A Hero Point", shield: "Shield would turn this hit into a miss", reaction: "Reaction"
};

const slots = (level1 = 1) => ({ spell1: { value: level1 }, spell2: { value: 0 }, pact: { value: 0, level: 0 } });
const shield = (system = {}) => ({ type: "spell", system: { identifier: "shield", level: 1, method: "spell", prepared: 1, ...system } });
const hero = (extra = {}) => ({ type: "character", system: { attributes: { inspiration: false }, spells: slots() }, items: [], effects: [], ...extra });

function dnd5e(input) {
  return buildTurningPoints({ system: "dnd5e", kind: "attack", mode: TURNING_MODES.OWNERS, words: WORDS, target: { value: 16, known: true }, viewer: { isGM: true }, ...input });
}

test("the mode falls back to owners and GM", () => {
  assert.equal(normalizeTurningMode("nonsense"), "owners");
  assert.equal(normalizeTurningMode("off"), "off");
  assert.equal(normalizeTurningMode("gm"), "gm");
});

test("dnd5e: near misses and near hits", () => {
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 14, natural: 9, target: { value: 16 }, words: WORDS }), [{ text: "2 more would have hit" }]);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 17, natural: 12, target: { value: 16 }, words: WORDS }), [{ text: "2 less would have missed" }]);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "check", total: 13, natural: 9, target: { value: 15 }, words: WORDS }), [{ text: "2 more would have succeeded" }]);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "check", total: 15, natural: 9, target: { value: 15 }, words: WORDS }), [{ text: "1 less would have failed" }]);
});

test("dnd5e: a clear hit or miss has no turning point", () => {
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 27, natural: 15, target: { value: 16 }, words: WORDS }), []);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 8, natural: 5, target: { value: 16 }, words: WORDS }), []);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "check", total: 4, natural: 2, target: { value: 15 }, words: WORDS }), []);
});

test("dnd5e: natural 20 and natural 1 on attacks decide on their own", () => {
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 14, natural: 20, target: { value: 16 }, words: WORDS }), []);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 18, natural: 1, target: { value: 16 }, words: WORDS }), []);
  // A save is no attack: a natural 20 is no automatic success
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "check", total: 14, natural: 20, target: { value: 15 }, words: WORDS }), [{ text: "1 more would have succeeded" }]);
});

test("dnd5e: only a natural 20 hits when the bonus is too low", () => {
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 5, natural: 3, target: { value: 25 }, words: WORDS }), [{ text: "Only a natural 20 hits" }]);
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 5, natural: 3, target: { value: 25 }, critFrom: 19, words: WORDS }), [{ text: "Only a natural 19–20 hits" }]);
  // Needs a 19 with a crit range of 19 to 20: only the crit range hits
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "attack", total: 10, natural: 4, target: { value: 25 }, critFrom: 19, words: WORDS }), [{ text: "Only a natural 19–20 hits" }]);
  // A save has no critical range
  assert.deepEqual(genericHints({ system: "dnd5e", kind: "check", total: 5, natural: 3, target: { value: 25 }, words: WORDS }), []);
});

test("pf2e: degrees count the natural result", () => {
  assert.deepEqual(pf2eDegree(30, 20, 12), { base: 3, shift: 0, degree: 3 });
  assert.deepEqual(pf2eDegree(19, 20, 20), { base: 1, shift: 1, degree: 2 });
  assert.deepEqual(pf2eDegree(21, 20, 1), { base: 2, shift: -1, degree: 1 });
  assert.deepEqual(pf2eDegree(10, 20, 5), { base: 0, shift: 0, degree: 0 });
});

test("pf2e: more for the next degree and less for the one below", () => {
  const pf2e = (total, natural, dc = 20) => genericHints({ system: "pf2e", kind: "check", total, natural, target: { value: dc }, words: WORDS });
  assert.deepEqual(pf2e(26, 15), [{ text: "4 more for a critical success" }]);
  assert.deepEqual(pf2e(18, 10), [{ text: "2 more for a success" }]);
  assert.deepEqual(pf2e(21, 10), [{ text: "2 less would have been a failure" }]);
  assert.deepEqual(pf2e(31, 15), [{ text: "2 less would have been a success" }]);
  assert.deepEqual(pf2e(25, 15), [{ text: "5 more for a critical success" }]);
  assert.deepEqual(pf2e(24, 15), []);
  assert.deepEqual(pf2e(12, 8), [{ text: "2 less would have been a critical failure" }]);
  assert.deepEqual(pf2e(5, 8), []);
});

test("pf2e: a hit by a hair names the failure below", () => {
  const out = genericHints({ system: "pf2e", kind: "check", total: 20, natural: 10, target: { value: 20 }, words: WORDS });
  assert.deepEqual(out, [{ text: "1 less would have been a failure" }]);
});

test("pf2e: nothing is said when a natural result hit the end of the scale", () => {
  assert.deepEqual(genericHints({ system: "pf2e", kind: "check", total: 33, natural: 20, target: { value: 20 }, words: WORDS }), []);
  assert.deepEqual(genericHints({ system: "pf2e", kind: "check", total: 5, natural: 1, target: { value: 20 }, words: WORDS }), []);
});

test("an unknown target number gives no hints at all", () => {
  const out = dnd5e({ total: 14, natural: 9, target: { value: 16, known: false }, roller: hero({ system: { attributes: { inspiration: true } } }), viewer: { isGM: true } });
  assert.deepEqual(out.lines, []);
});

test("the setting off shows nothing, GM only keeps it from players", () => {
  const base = { total: 14, natural: 9, roller: hero({ system: { attributes: { inspiration: true }, spells: slots() } }) };
  assert.deepEqual(dnd5e({ ...base, mode: "off" }).lines, []);
  assert.equal(dnd5e({ ...base, mode: "gm", viewer: { isGM: true } }).lines.length, 2);
  assert.deepEqual(dnd5e({ ...base, mode: "gm", viewer: { isGM: false, ownsRoller: true } }).lines, []);
});

test("heroic inspiration and luck on a miss, only for the GM and the owner", () => {
  const roller = hero({
    system: { attributes: { inspiration: true }, spells: slots() },
    items: [{ type: "feat", system: { identifier: "lucky", uses: { max: 3, value: 1 } } }]
  });
  const owner = dnd5e({ total: 14, natural: 9, roller, viewer: { isGM: false, ownsRoller: true } });
  assert.deepEqual(owner.lines, ["2 more would have hit", "Still possible: Heroic Inspiration, Lucky"]);
  const other = dnd5e({ total: 14, natural: 9, roller, viewer: { isGM: false, ownsRoller: false } });
  assert.deepEqual(other.lines, ["2 more would have hit"]);
  const grouped = dnd5e({ total: 14, natural: 9, roller, viewer: { isGM: true }, words: { ...WORDS, reroll: "reroll ({list})" } });
  assert.deepEqual(grouped.lines, ["2 more would have hit", "Still possible: reroll (Heroic Inspiration, Lucky)"]);
});

test("a clear miss offers no reroll", () => {
  const roller = hero({ system: { attributes: { inspiration: true } } });
  assert.deepEqual(dnd5e({ total: 6, natural: 3, roller }).lines, []);
  assert.deepEqual(dnd5e({ total: 8, natural: 5, roller }).lines, ["Still possible: Heroic Inspiration"]);
});

test("a hit shows no reroll and no luck", () => {
  const roller = hero({ system: { attributes: { inspiration: true } } });
  const out = dnd5e({ total: 20, natural: 12, roller, viewer: { isGM: true } });
  assert.deepEqual(out.lines, []);
});

test("lucky without luck points left is not offered", () => {
  const roller = hero({ items: [{ type: "feat", system: { identifier: "lucky", uses: { max: 3, value: 0 } } }] });
  assert.equal(dnd5eAttackerState(roller).lucky, false);
  assert.equal(dnd5eAttackerState(hero({ items: [{ type: "feat", system: { identifier: "lucky", uses: { max: 3, spent: 1 } } }] })).lucky, true);
});

test("monsters have no heroic inspiration", () => {
  assert.equal(dnd5eAttackerState({ type: "npc", system: { attributes: { inspiration: true } }, items: [], effects: [] }).inspiration, false);
});

test("bardic inspiration counts when its die can cover the gap", () => {
  const effect = { name: "Bardic Inspiration", disabled: false, changes: [{ key: "system.bonuses.abilities.check", value: "+1d6" }] };
  const roller = hero({ effects: [effect] });
  assert.equal(bardicDie(roller), 6);
  assert.deepEqual(dnd5e({ total: 14, natural: 9, roller }).lines, ["2 more would have hit", "Still possible: Bardic Inspiration d6"]);
  // A gap of 7 is more than a d6 can give
  assert.deepEqual(dnd5e({ total: 9, natural: 5, target: { value: 16, known: true }, roller }).lines, []);
  assert.equal(bardicDie(hero({ effects: [{ ...effect, disabled: true }] })), null);
  assert.equal(bardicDie(hero({ effects: [{ name: "Bless", changes: [{ value: "+1d4" }] }] })), null);
  assert.equal(bardicDie(hero({ effects: [{ name: "Bardic Inspiration (d8)", changes: [] }] })), 8);
});

test("shield: a hit by less than 5 shows the defender what Shield would do", () => {
  const defender = hero({ items: [shield()] });
  const out = dnd5e({ total: 18, natural: 12, targetActor: defender, viewer: { isGM: false, ownsTarget: true } });
  assert.ok(out.lines.includes("Shield would turn this hit into a miss"));
  // The attacker's owner does not learn about it
  const attacker = dnd5e({ total: 18, natural: 12, targetActor: defender, viewer: { isGM: false, ownsRoller: true, ownsTarget: false } });
  assert.ok(!attacker.lines.some((line) => /Shield/.test(line)));
  // A hit by 5 or more, a critical hit and a miss show nothing
  assert.ok(!dnd5e({ total: 21, natural: 12, targetActor: defender }).lines.some((line) => /Shield/.test(line)));
  assert.ok(!dnd5e({ total: 17, natural: 20, targetActor: defender }).lines.some((line) => /Shield/.test(line)));
  assert.ok(!dnd5e({ total: 14, natural: 9, targetActor: defender }).lines.some((line) => /Shield/.test(line)));
});

test("shield needs the spell prepared, a slot left and an unused reaction", () => {
  assert.equal(canCastShield(hero({ items: [shield()] })), true);
  assert.equal(canCastShield(hero({ items: [shield({ prepared: 0 })] })), false);
  assert.equal(canCastShield(hero({ items: [shield({ prepared: 2 })] })), true);
  assert.equal(canCastShield({ type: "character", system: { spells: slots(0) }, items: [shield()] }), false);
  assert.equal(canCastShield({ type: "character", system: { spells: { spell1: { value: 0 }, spell3: { value: 2 } } }, items: [shield()] }), true);
  assert.equal(canCastShield({ type: "character", system: { spells: { pact: { value: 1, level: 2 } } }, items: [shield({ method: "pact" })] }), true);
  assert.equal(canCastShield({ type: "character", system: { spells: { pact: { value: 0, level: 2 } } }, items: [shield({ method: "pact" })] }), false);
  assert.equal(canCastShield({ type: "npc", system: {}, items: [shield({ method: "innate", prepared: 0, uses: { max: 3, value: 0 } })] }), false);
  assert.equal(canCastShield({ type: "npc", system: {}, items: [shield({ method: "atwill", prepared: 0 })] }), true);
  assert.equal(canCastShield(hero({ items: [shield({ method: "ritual" })] })), false);
  assert.equal(canCastShield(hero({ items: [{ type: "spell", system: { identifier: "shield-of-faith", method: "spell", prepared: 1 } }] })), false);
  assert.equal(canCastShield(hero({ items: [{ type: "feat", system: { identifier: "shield" } }] })), false);
  const used = hero({ items: [shield()], effects: [{ name: "Reaction", disabled: false, statuses: [] }] });
  assert.equal(reactionUsed(used), true);
  assert.equal(reactionUsed(hero({ effects: [{ name: "Blessed", statuses: ["reaction"] }] })), true);
  assert.equal(reactionUsed(hero({ effects: [{ name: "Reaction", disabled: true }] })), false);
  const out = dnd5e({ total: 18, natural: 12, targetActor: used });
  assert.ok(!out.lines.some((line) => /Shield/.test(line)));
});

test("pf2e: a hero point on a failure or a critical failure", () => {
  const roller = { type: "character", system: { resources: { heroPoints: { value: 2 } } } };
  const pf2e = (total, natural, viewer) => buildTurningPoints({ system: "pf2e", kind: "check", mode: "owners", words: WORDS, target: { value: 20, known: true }, total, natural, roller, viewer });
  assert.deepEqual(pf2e(14, 8, { isGM: false, ownsRoller: true }).lines, ["A Hero Point"]);
  assert.deepEqual(pf2e(5, 3, { isGM: false, ownsRoller: true }).lines, ["A Hero Point"]);
  assert.deepEqual(pf2e(18, 8, { isGM: false, ownsRoller: true }).lines, ["2 more for a success", "A Hero Point"]);
  assert.deepEqual(pf2e(14, 8, { isGM: false, ownsRoller: false }).lines, []);
  assert.deepEqual(pf2e(24, 8, { isGM: true }).lines, []);
  assert.equal(pf2eAttackerState({ type: "character", system: { resources: { heroPoints: { value: 0 } } } }).heroPoints, false);
  assert.equal(pf2eAttackerState({ type: "npc", system: { resources: { heroPoints: { value: 1 } } } }).heroPoints, false);
});

test("at most two lines", () => {
  const roller = hero({
    system: { attributes: { inspiration: true }, spells: slots() },
    items: [{ type: "feat", system: { identifier: "lucky", uses: { max: 3, value: 1 } } }]
  });
  assert.ok(dnd5e({ total: 14, natural: 9, roller }).lines.length <= 2);
});

test("the sample card has a miss by 2 that offers the roller's resources", async () => {
  const { sampleCards } = await import("../scripts/sample-data.js");
  const card = sampleCards().find((entry) => entry.id === "turning");
  const data = card.rolls[0].data;
  const natural = data.terms[0].results[0].result;
  const out = buildTurningPoints({
    system: "dnd5e", kind: "attack", mode: "owners", words: WORDS, total: data.total, natural,
    target: { value: data.options.target, known: true }, viewer: { isGM: true }, roller: card.turning.roller
  });
  assert.deepEqual(out.lines, ["2 more would have hit", "Still possible: Heroic Inspiration, Lucky"]);
});
