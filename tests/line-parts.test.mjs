import test from "node:test";
import assert from "node:assert/strict";
import {
  availableParts,
  buildCardLine,
  buildRollSegments,
  chooseVisible,
  DEFAULT_LINE_PARTS,
  describeOutcome,
  LINE_PARTS,
  lineHtml,
  marginText,
  outcomeText,
  parseLineParts,
  serializeLineParts,
  togglePart,
  totalText,
  unavailableReason
} from "../scripts/line-parts.js";

const words = {
  advantage: "advantage", disadvantage: "disadvantage", from: "from", other: "other", cancelled: "cancel",
  crit: "crit {range}", critMargin: "crit at +{margin}", nat20: "natural 20", nat1: "natural 1", roll: "Roll", trims: [],
  versus: "{result} vs {kind} {target}",
  outcomeCrit: "Critical hit", outcomeHit: "Hit", outcomeMiss: "Miss", outcomeFumble: "Critical miss",
  outcomeCritSuccess: "Critical success", outcomeSuccess: "Success", outcomeFailure: "Failure", outcomeCritFailure: "Critical failure",
  marginOver: "{n} over", marginUnder: "{n} short", marginExact: "exact",
  chancePercent: "{percent} chance", chanceBetter: "{percent} or better", bonus: "Bonus {value}", turningLabel: "Turning point",
  kinds: { dc: "DC", ac: "AC", difficulty: "Difficulty" }, percent: "{value} %", under: "< 1 %", over: "> 99 %"
};

const breakdown = {
  rollTotal: 27,
  totalStaticModifier: 7,
  diceTerms: [{ expression: "2d20kh", total: 17, sourceLabel: null }, { expression: "1d4", total: 3, sourceLabel: "Bless" }],
  modifiers: [{ value: 3, sourceLabel: "STR" }, { value: 3, sourceLabel: "Prof" }, { value: 1, sourceLabel: "Longsword" }],
  advantageContext: { state: "advantage", attributions: [{ type: "ADV", displayName: "Help" }] },
  lineInfo: { critFrom: 19, natural: 20 }
};
const target = { value: 15, kind: "ac", known: true, critFrom: 20, fumble: 1 };

test("a stored choice of parts is read in the fixed order, empty means none", () => {
  assert.deepEqual(parseLineParts("crit,total,nonsense"), ["total", "crit"]);
  assert.deepEqual(parseLineParts(""), []);
  assert.deepEqual(parseLineParts("nonsense"), [...DEFAULT_LINE_PARTS]);
  assert.deepEqual(parseLineParts(null), [...DEFAULT_LINE_PARTS]);
  assert.deepEqual(parseLineParts(undefined, ["margin"]), ["margin"]);
  assert.equal(serializeLineParts(["crit", "outcome", "x"]), "outcome,crit");
  assert.deepEqual(togglePart(["sources"], "chance", true), ["chance", "sources"]);
  assert.deepEqual(togglePart(["sources", "crit"], "crit", false), ["sources"]);
  assert.deepEqual(togglePart(["sources"], "unknown", true), ["sources"]);
  assert.equal(LINE_PARTS.length, 8);
});

test("parts that cannot show for this viewer are told and dropped", () => {
  assert.equal(unavailableReason("chance", { showChance: false }), "chance");
  assert.equal(unavailableReason("chance", { showChance: true }), null);
  assert.equal(unavailableReason("turning", { turningMode: "off" }), "turning");
  assert.equal(unavailableReason("turning", { showTurning: false, turningMode: "owners" }), "turning");
  assert.equal(unavailableReason("turning", { turningMode: "gm", isGM: false }), "turningGm");
  assert.equal(unavailableReason("turning", { turningMode: "gm", isGM: true }), null);
  assert.deepEqual(availableParts(["chance", "turning", "total"], { showChance: false, turningMode: "off" }), ["total"]);
});

test("the outcome follows the rules of the system", () => {
  assert.deepEqual(describeOutcome({ system: "dnd5e", attack: true, total: 17, natural: 12, target }), { kind: "hit", delta: 2 });
  assert.deepEqual(describeOutcome({ system: "dnd5e", attack: true, total: 14, natural: 11, target }), { kind: "miss", delta: -1 });
  // natural 20 hits and is critical whatever the total, natural 1 misses
  assert.equal(describeOutcome({ system: "dnd5e", attack: true, total: 9, natural: 20, target }).kind, "crit");
  assert.equal(describeOutcome({ system: "dnd5e", attack: true, total: 30, natural: 1, target }).kind, "miss");
  assert.equal(describeOutcome({ system: "dnd5e", attack: true, total: 20, natural: 19, target: { ...target, critFrom: 19 } }).kind, "crit");
  // a save has no automatic result
  assert.equal(describeOutcome({ system: "dnd5e", attack: false, total: 5, natural: 20, target: { ...target, kind: "dc" } }).kind, "failure");
  assert.equal(describeOutcome({ system: "dnd5e", attack: false, total: 15, natural: 3, target: { ...target, kind: "dc" } }).kind, "success");
  // Pathfinder: ten over is a critical success, a natural 20 raises the degree
  assert.equal(describeOutcome({ system: "pf2e", attack: false, total: 30, natural: 15, target: { value: 20, kind: "dc", known: true } }).kind, "criticalSuccess");
  assert.equal(describeOutcome({ system: "pf2e", attack: false, total: 12, natural: 20, target: { value: 20, kind: "dc", known: true } }).kind, "success");
  assert.equal(describeOutcome({ system: "pf2e", attack: true, total: 8, natural: 2, target: { value: 20, kind: "ac", known: true } }).kind, "fumble");
  // other systems: reached or not, a hit against armor and defenses
  assert.equal(describeOutcome({ system: "daggerheart", total: 12, target: { value: 12, kind: "difficulty", known: true } }).kind, "success");
  assert.equal(describeOutcome({ system: "tormenta20", total: 12, target: { value: 14, kind: "defense", known: true } }).kind, "miss");
});

test("no outcome and no margin for a number the viewer may not know, or for duality rolls", () => {
  assert.equal(describeOutcome({ system: "dnd5e", attack: true, total: 17, natural: 12, target: { ...target, known: false } }), null);
  assert.equal(describeOutcome({ system: "dnd5e", attack: true, total: 17, natural: 12, target: null }), null);
  assert.equal(describeOutcome({ system: "daggerheart", total: 17, target: { value: 12, kind: "difficulty", known: true, duality: true } }), null);
  const hidden = buildRollSegments({ breakdown, total: 27, natural: 17, target: { ...target, known: false }, system: "dnd5e", attack: true }, ["outcome", "margin"], words);
  assert.deepEqual(hidden.segments, []);
});

test("outcome and margin texts", () => {
  const hit = describeOutcome({ system: "dnd5e", attack: true, total: 27, natural: 17, target });
  assert.equal(outcomeText(hit, target, words), "Hit vs AC 15");
  assert.equal(marginText(hit, words), "12 over");
  const miss = describeOutcome({ system: "dnd5e", attack: true, total: 13, natural: 8, target });
  assert.equal(marginText(miss, words), "2 short");
  assert.equal(marginText(describeOutcome({ system: "dnd5e", attack: true, total: 15, natural: 8, target }), words), "exact");
  assert.equal(outcomeText(describeOutcome({ system: "dnd5e", attack: false, total: 9, target: { ...target, kind: "dc", value: 14 } }), { kind: "dc", value: 14 }, words), "Failure vs DC 14");
  // words that are missing drop the part instead of printing a key
  assert.equal(outcomeText(hit, target, { versus: "{result}" }), "");
  assert.equal(marginText(hit, {}), "");
});

test("the total names the dice and the bonus", () => {
  assert.equal(totalText(breakdown, 27), "27 = 17 + 3 + 7");
  assert.equal(totalText({ diceTerms: [{ total: 12 }], totalStaticModifier: -2 }, 10), "10 = 12 − 2");
  assert.equal(totalText({ diceTerms: [{ total: 9 }], totalStaticModifier: 0 }, 9), "9");
  assert.equal(totalText({ diceTerms: [], totalStaticModifier: 0 }, 4), "4");
  assert.equal(totalText({ diceTerms: [{ total: 1 }, { total: 2 }, { total: 3 }, { total: 4 }, { total: 5 }], totalStaticModifier: 1 }, 16), "16 = 1 + 2 + 3 + 4 + … + 1");
  assert.equal(totalText({}, null), "");
});

test("segments come in the fixed order with their priorities", () => {
  const input = {
    breakdown, total: 27, natural: 17, target, system: "dnd5e", attack: true,
    chance: { kind: "success", probability: 0.55 },
    turning: ["Shield would turn this hit into a miss"]
  };
  const built = buildRollSegments(input, [...LINE_PARTS], words);
  assert.deepEqual(built.segments.map((segment) => segment.part), ["total", "outcome", "margin", "chance", "modifiers", "sources", "sources", "sources", "sources", "sources", "crit", "crit", "turning"]);
  const texts = built.segments.map((segment) => segment.text);
  assert.equal(texts[0], "27 = 17 + 3 + 7");
  assert.equal(texts[1], "Hit vs AC 15");
  assert.equal(texts[2], "12 over");
  assert.equal(texts[3], "55 % chance");
  assert.equal(texts[4], "Bonus +7");
  assert.ok(texts.includes("crit 19–20") && texts.includes("natural 20"));
  const turning = built.segments.at(-1);
  assert.equal(turning.icon, "fa-lightbulb");
  assert.equal(turning.tip, "Shield would turn this hit into a miss");
  assert.equal(turning.label, "Turning point");
  // sources lose their place one after the other, the last one first
  const sources = built.segments.filter((segment) => segment.part === "sources").map((segment) => segment.prio);
  assert.deepEqual(sources, [...sources].sort((a, b) => a - b));
  assert.ok(built.segments.find((segment) => segment.part === "outcome").prio < built.segments.find((segment) => segment.part === "total").prio);
});

test("the default parts give the line of earlier versions", () => {
  const built = buildRollSegments({ breakdown, total: 27, natural: 17, target, system: "dnd5e", attack: true }, DEFAULT_LINE_PARTS, words);
  assert.deepEqual(built.segments.map((segment) => segment.text), ["+3 STR", "+3 Prof", "+1 Longsword", "+1d4 Bless", "advantage from Help", "crit 19–20", "natural 20"]);
  assert.ok(built.segments.every((segment) => segment.part === "sources" || segment.part === "crit"));
});

test("sources beyond the cap stay out of the line and in the full text", () => {
  const many = { modifiers: Array.from({ length: 8 }, (_, index) => ({ value: index + 1, sourceLabel: `Source ${index}` })), diceTerms: [] };
  const built = buildRollSegments({ breakdown: many }, ["sources"], words);
  assert.equal(built.segments.length, 5);
  assert.equal(built.capped, 3);
  assert.equal(built.full.length, 8);
});

test("a part without data stays out", () => {
  const plain = { breakdown: { diceTerms: [{ total: 7 }], totalStaticModifier: 0, rollTotal: 7 }, total: 7 };
  assert.deepEqual(buildRollSegments(plain, [...LINE_PARTS], words).segments.map((segment) => segment.part), ["total"]);
  assert.equal(buildCardLine([{ breakdown: {} }], ["chance", "turning", "margin"], words), null);
  assert.equal(buildCardLine([], DEFAULT_LINE_PARTS, words), null);
});

test("a card with several rolls puts the roll label in front of each group", () => {
  const second = { ...breakdown, title: "Damage", lineInfo: null, advantageContext: null };
  const line = buildCardLine([{ breakdown: { ...breakdown, title: "Attack" }, total: 27, target, system: "dnd5e", attack: true, natural: 17 }, { breakdown: second, total: 9 }], ["outcome", "sources"], words);
  const labels = line.segments.filter((segment) => segment.label);
  assert.deepEqual(labels.map((segment) => segment.text), ["Attack:", "Damage:"]);
  assert.deepEqual(labels.map((segment) => segment.group), [0, 1]);
  assert.match(line.text, /^Attack: Hit vs AC 15, .* · Damage: \+3 STR/);
  // without a second roll there is no label
  const single = buildCardLine([{ breakdown, total: 27 }], ["sources"], words);
  assert.equal(single.segments.some((segment) => segment.label), false);
});

test("the segments of a line are markup without spaces between them", () => {
  const line = buildCardLine([{ breakdown, total: 27, natural: 17, target, system: "dnd5e", attack: true, turning: ["Line <1> & \"2\""] }], ["outcome", "sources", "turning"], words);
  const html = lineHtml(line);
  assert.ok(!/>\s+</.test(html));
  assert.match(html, /<span class="srb-seg srb-seg--outcome" data-part="outcome" data-prio="1" data-group="0">Hit vs AC 15<\/span>/);
  // the tooltip is HTML, so the text inside is escaped once for the HTML and once for the attribute
  assert.match(html, /data-tooltip="Line &amp;lt;1&amp;gt; &amp;amp; &amp;quot;2&amp;quot;"/);
  assert.match(lineHtml(buildCardLine([{ breakdown, turning: ["one", "two"] }], ["turning"], words)), /data-tooltip="one&lt;br&gt;two"/);
  assert.match(html, /aria-label="Turning point"/);
  assert.match(html, /class="srb-seg-more" hidden data-custom="1"/);
  assert.doesNotMatch(lineHtml(buildCardLine([{ breakdown }], ["sources", "crit"], words)), /data-custom/);
  assert.equal(lineHtml(null), "");
  // sources beyond the cap show the ellipsis from the start
  const many = buildCardLine([{ breakdown: { modifiers: Array.from({ length: 8 }, (_, index) => ({ value: index + 1, sourceLabel: `S${index}` })) } }], ["sources"], words);
  assert.equal(many.more, true);
  assert.match(lineHtml(many), /data-capped="1"/);
});

test("on a narrow line the least important parts drop out first", () => {
  const items = [
    { prio: 2, group: 0, label: false, width: 90 },   // total
    { prio: 1, group: 0, label: false, width: 80 },   // outcome
    { prio: 4, group: 0, label: false, width: 70 },   // chance
    { prio: 6, group: 0, label: false, width: 50 },   // source
    { prio: 7, group: 0, label: false, width: 50 },   // source
    { prio: 1, group: 0, label: false, width: 30 }    // crit
  ];
  const total = items.reduce((sum, item) => sum + item.width, 0);
  assert.deepEqual(chooseVisible(items, total, { moreWidth: 14 }), [true, true, true, true, true, true]);
  // one source goes, the ellipsis needs room as well
  assert.deepEqual(chooseVisible(items, total - 10, { moreWidth: 14 }), [true, true, true, true, false, true]);
  assert.deepEqual(chooseVisible(items, 250, { moreWidth: 14 }), [true, true, false, false, false, true]);
  assert.deepEqual(chooseVisible(items, 290, { moreWidth: 14 }), [true, true, true, false, false, true]);
  // the outcome and the crit part stay longest
  assert.deepEqual(chooseVisible(items, 130, { moreWidth: 14 }), [false, true, false, false, false, true]);
  // one segment always stays (the earlier one of equal priority), the line cuts it with an ellipsis
  assert.deepEqual(chooseVisible(items, 10, { moreWidth: 14 }).filter(Boolean).length, 1);
  assert.deepEqual(chooseVisible(items, 10, { moreWidth: 14 }), [false, true, false, false, false, false]);
  // capped sources keep the room of the ellipsis
  assert.deepEqual(chooseVisible(items, total, { moreWidth: 14, alwaysMore: true }), [true, true, true, true, false, true]);
});

test("a roll label stays only while one of its segments does", () => {
  const items = [
    { prio: 0, group: 0, label: true, width: 40 },
    { prio: 1, group: 0, label: false, width: 60 },
    { prio: 0, group: 1, label: true, width: 40 },
    { prio: 5, group: 1, label: false, width: 60 }
  ];
  assert.deepEqual(chooseVisible(items, 200, { moreWidth: 10 }), [true, true, true, true]);
  assert.deepEqual(chooseVisible(items, 150, { moreWidth: 10 }), [true, true, false, false]);
  // the later group is the one that goes first at equal priority
  const equal = [
    { prio: 0, group: 0, label: true, width: 40 },
    { prio: 3, group: 0, label: false, width: 60 },
    { prio: 0, group: 1, label: true, width: 40 },
    { prio: 3, group: 1, label: false, width: 60 }
  ];
  assert.deepEqual(chooseVisible(equal, 150, { moreWidth: 10 }), [true, true, false, false]);
});
