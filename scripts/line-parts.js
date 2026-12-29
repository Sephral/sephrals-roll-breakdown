// The short line put together from parts. Pure functions over what the renderer knows of each roll, so the rules are
// testable without Foundry.
//
// Parts, in the order they stand in the line:
//   total      "27 = 17 + 3 + 7"          the total and the dice and bonus it is made of
//   outcome    "Hit vs AC 15"             result against a known AC or DC (never against one the viewer may not know)
//   margin     "3 over" / "2 short"       distance to that number
//   chance     "55 % chance"              chance of success, or "12 % or better" without a known number
//   modifiers  "Bonus +7"                 the bonus in total
//   sources    "+3 STR, +3 Prof, ..."     where the bonuses come from (the line of earlier versions)
//   crit       "crit 19–20, natural 20"   critical range and natural 20 or 1
//   turning    a small light bulb         its tip carries the turning points (privacy rules of turning-points.js)
//
// One line: every part is a segment with a priority. When the room is short, the segments with the highest priority number
// drop out first (later ones first among equals) and a "…" stays. A roll label of a card with several rolls stays only as
// long as one of its segments does.
import { buildContextParts, buildCritParts, buildParts, MAX_PARTS } from "./summary-line.js";
import { formatPercent } from "./chance.js";
import { pf2eDegree } from "./turning-points.js";

export const LINE_PARTS = Object.freeze(["total", "outcome", "margin", "chance", "modifiers", "sources", "crit", "turning"]);
export const DEFAULT_LINE_PARTS = Object.freeze(["sources", "crit"]);
// A game system may read better with other parts: the checks of dsa-41 have no bonus to name, so the result and the chance lead.
export function defaultLineParts(systemId = globalThis.game?.system?.id) {
  return systemId === "dsa-41" ? ["total", "outcome", "chance", "sources", "crit"] : [...DEFAULT_LINE_PARTS];
}

// Lower stays longer. Sources count up from 6, so the later a source, the earlier it goes.
export const PRIORITY = Object.freeze({ outcome: 1, crit: 1, turning: 1, total: 2, margin: 3, chance: 4, modifiers: 5, sources: 6 });

const MAX_DICE_TERMS = 4;

// A stored list ("total,sources"). An empty text is a valid choice (no part), a text without any known part is not.
export function parseLineParts(value, fallback = DEFAULT_LINE_PARTS) {
  if (typeof value !== "string") return [...fallback];
  const tokens = value.split(/[\s,;|]+/).filter(Boolean);
  if (!tokens.length) return [];
  const wanted = new Set(tokens);
  const known = LINE_PARTS.filter((id) => wanted.has(id));
  return known.length ? known : [...fallback];
}

export function serializeLineParts(list) {
  const wanted = new Set(Array.isArray(list) ? list : []);
  return LINE_PARTS.filter((id) => wanted.has(id)).join(",");
}

export function togglePart(list, id, on) {
  const wanted = new Set(Array.isArray(list) ? list : []);
  if (!LINE_PARTS.includes(id)) return LINE_PARTS.filter((part) => wanted.has(part));
  if (on) wanted.add(id);
  else wanted.delete(id);
  return LINE_PARTS.filter((part) => wanted.has(part));
}

// Why a part cannot show for this user right now: "chance" (the setting Show the chance is off), "turning" (turning points
// are off for the world or for this user), "turningGm" (only the GM gets them), or null.
export function unavailableReason(part, options = {}) {
  if (part === "chance" && options.showChance === false) return "chance";
  if (part === "turning") {
    if (options.showTurning === false || options.turningMode === "off") return "turning";
    if (options.turningMode === "gm" && options.isGM === false) return "turningGm";
  }
  return null;
}

export function availableParts(parts, options = {}) {
  return (Array.isArray(parts) ? parts : []).filter((part) => !unavailableReason(part, options));
}

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function signed(value) {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

function fill(template, values) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (match, key) => (values[key] === undefined ? match : String(values[key])));
}

// ----- outcome and margin -----

// The result of a total against a known number: { kind, delta } with kind one of crit, hit, miss, fumble (attacks, fumble is
// a critical miss of Pathfinder),
// criticalSuccess, success, failure, criticalFailure (everything else), or null when the system has no simple rule.
export function describeOutcome({ system = null, attack = false, total, natural = null, target } = {}) {
  const value = finite(target?.value);
  const sum = finite(total);
  if (value === null || sum === null || !target?.known || target.duality) return null;
  const delta = sum - value;
  const critFrom = finite(target.critFrom) ?? 20;
  const fumble = finite(target.fumble) ?? 1;
  if (system === "dnd5e") {
    if (!attack) return { kind: sum >= value ? "success" : "failure", delta };
    if (natural !== null && natural >= critFrom) return { kind: "crit", delta };
    // A natural 1 always misses (the crit part names it)
    if (natural !== null && natural <= fumble) return { kind: "miss", delta };
    return { kind: sum >= value ? "hit" : "miss", delta };
  }
  if (system === "pf2e" || system === "sf2e") {
    const { degree } = pf2eDegree(sum, value, natural);
    if (attack) return { kind: ["fumble", "miss", "hit", "crit"][degree], delta };
    return { kind: ["criticalFailure", "failure", "success", "criticalSuccess"][degree], delta };
  }
  if (system === "dsa-41") {
    if (typeof target.success !== "boolean") return null;
    if (target.badTrait) return { kind: target.success ? "dsaResisted" : "dsaYielded", delta: null };
    return { kind: target.success ? "dsaSuccess" : "dsaFailure", delta: null };
  }
  // Other systems: the total reaches the number or not. Against an armor class or a defense it reads as a hit.
  const hitsKind = target.kind === "ac" || target.kind === "defense" || target.kind === "evasion";
  const reached = sum >= value;
  return { kind: hitsKind ? (reached ? "hit" : "miss") : (reached ? "success" : "failure"), delta };
}

const OUTCOME_WORD = Object.freeze({
  crit: "outcomeCrit",
  hit: "outcomeHit",
  miss: "outcomeMiss",
  fumble: "outcomeFumble",
  criticalSuccess: "outcomeCritSuccess",
  success: "outcomeSuccess",
  failure: "outcomeFailure",
  criticalFailure: "outcomeCritFailure",
  // dsa-41 says success and failure with the words of the system
  dsaSuccess: "outcomeDsaSuccess",
  dsaFailure: "outcomeDsaFailure",
  dsaResisted: "outcomeDsaResisted",
  dsaYielded: "outcomeDsaYielded"
});

function targetKindWord(kind, words) {
  const kinds = words.kinds ?? {};
  return kinds[kind] ?? kinds.dc ?? "DC";
}

export function outcomeText(outcome, target, words = {}) {
  if (!outcome) return "";
  const result = words[OUTCOME_WORD[outcome.kind]];
  if (!result) return "";
  // the head of the card names the value of the flaw already, and the chance still fits beside the longer word
  if (target.badTrait) return result;
  return fill(words.versus ?? "{result} vs {kind} {target}", { result, kind: targetKindWord(target.kind, words), target: target.value });
}

export function marginText(outcome, words = {}) {
  if (!outcome || !Number.isFinite(outcome.delta)) return "";
  const { delta } = outcome;
  if (delta === 0) return words.marginExact ?? "";
  const template = delta > 0 ? words.marginOver : words.marginUnder;
  return template ? fill(template, { n: Math.abs(delta) }) : "";
}

// ----- the other parts -----

export function totalText(breakdown, total) {
  const sum = finite(total ?? breakdown?.rollTotal);
  if (sum === null) return "";
  const dice = (Array.isArray(breakdown?.diceTerms) ? breakdown.diceTerms : []).map((term) => finite(term?.total)).filter((value) => value !== null);
  const bonus = finite(breakdown?.totalStaticModifier) ?? 0;
  if (!dice.length) return String(sum);
  const shown = dice.slice(0, MAX_DICE_TERMS).map((value) => String(value));
  if (dice.length > MAX_DICE_TERMS) shown.push("…");
  let text = shown.join(" + ");
  if (bonus !== 0) text += ` ${bonus > 0 ? "+" : "−"} ${Math.abs(bonus)}`;
  // A roll without a bonus and a single die says its total only once
  return text === String(sum) ? text : `${sum} = ${text}`;
}

export function chanceText(chance, words = {}) {
  if (!chance || !Number.isFinite(chance.probability)) return "";
  const percent = formatPercent(chance.probability, words);
  if (!percent) return "";
  const template = chance.kind === "success" ? words.chancePercent : words.chanceBetter;
  return template ? fill(template, { percent }) : "";
}

export function bonusText(breakdown, words = {}) {
  if (breakdown?.staticModifierText) return fill(words.bonus ?? "Bonus {value}", { value: breakdown.staticModifierText });
  const bonus = finite(breakdown?.totalStaticModifier);
  if (bonus === null || bonus === 0) return "";
  return fill(words.bonus ?? "Bonus {value}", { value: signed(bonus) });
}

/**
 * The segments of one roll.
 * input: { breakdown, total, natural, target, chance, turning, system, attack }
 *   target: what findTarget gives ({ value, kind, known, critFrom, fumble, duality }) or null
 *   chance: { kind: "success" | "better", probability } or null
 *   turning: the turning point lines (already worked out under the privacy rules) or null
 * Returns { segments, full, capped }: full lists every text without the cap, capped counts the sources left out of the line.
 */
export function buildRollSegments(input = {}, parts = DEFAULT_LINE_PARTS, words = {}, aliases = {}) {
  const wanted = new Set(parts);
  const { breakdown } = input;
  const segments = [];
  const full = [];
  const push = (part, text, priority = PRIORITY[part], extra = {}) => {
    if (!text) return;
    segments.push({ part, text, prio: priority, ...extra });
    full.push(text);
  };
  const outcome = describeOutcome({ system: input.system, attack: Boolean(input.attack), total: input.total ?? breakdown?.rollTotal, natural: input.natural ?? null, target: input.target });
  if (wanted.has("total")) push("total", breakdown?.lineInfo?.totalText || totalText(breakdown, input.total));
  if (wanted.has("outcome")) push("outcome", outcomeText(outcome, input.target, words));
  if (wanted.has("margin")) push("margin", marginText(outcome, words));
  if (wanted.has("chance")) push("chance", chanceText(input.chance, words));
  if (wanted.has("modifiers")) push("modifiers", bonusText(breakdown, words));
  let capped = 0;
  if (wanted.has("sources")) {
    const all = [...buildParts(breakdown, words, aliases), ...buildContextParts(breakdown, words)];
    all.slice(0, MAX_PARTS).forEach((text, index) => push("sources", text, PRIORITY.sources + index));
    for (const text of all.slice(MAX_PARTS)) full.push(text);
    capped = Math.max(0, all.length - MAX_PARTS);
  }
  if (wanted.has("crit")) for (const text of buildCritParts(breakdown, words)) push("crit", text);
  if (wanted.has("turning") && Array.isArray(input.turning) && input.turning.length) {
    // An icon: the tip carries the lines, the text stays empty for the plain version
    segments.push({ part: "turning", text: "", prio: PRIORITY.turning, icon: "fa-lightbulb", tip: input.turning.join("\n"), label: words.turningLabel ?? "" });
  }
  return { segments, full, capped };
}

/**
 * The line of a whole card. inputs: one entry per roll (see buildRollSegments). Several rolls get their roll label in front.
 * Returns { segments, text, full, more } or null when no roll has anything to say. segments carry their group (the roll).
 */
export function buildCardLine(inputs, parts, words = {}, aliases = {}) {
  const list = Array.isArray(inputs) ? inputs : [];
  const segments = [];
  const text = [];
  const full = [];
  let more = false;
  list.forEach((input, index) => {
    const built = buildRollSegments(input, parts, words, aliases);
    if (!built.segments.length) return;
    const title = String(input.breakdown?.title ?? "").replace(/\s+/g, " ").trim() || `${words.roll ?? "Roll"} ${index + 1}`;
    const prefix = list.length > 1 ? `${title}: ` : "";
    if (list.length > 1) segments.push({ part: "label", label: true, text: `${title}:`, prio: 0, group: index });
    for (const segment of built.segments) segments.push({ ...segment, group: index });
    text.push(prefix + built.segments.filter((segment) => segment.text).map((segment) => segment.text).join(", "));
    full.push(prefix + built.full.join(", "));
    if (built.capped > 0) more = true;
  });
  if (!segments.length) return null;
  // A line of the user's own choice (more than the sources and the critical range) lets the Breakdown text give way (line-fit.js)
  const custom = (Array.isArray(parts) ? parts : []).some((part) => part !== "sources" && part !== "crit");
  return { segments, text: text.join(" · "), full: full.join("\n"), more, custom };
}

// ----- one line: which segments stay -----

/**
 * items: [{ prio, group, label, width }] in order of the line. Returns one boolean per item.
 * The segments with the highest priority number drop first (later first among equals) until the rest and the "…" fit.
 * The last segment stays whatever its width (the line cuts it with an ellipsis). A roll label shows with its group only.
 */
export function chooseVisible(items, available, { moreWidth = 0, alwaysMore = false } = {}) {
  const visible = items.map(() => true);
  const widthOf = () => {
    const groups = new Set();
    items.forEach((item, index) => {
      if (!item.label && visible[index]) groups.add(item.group);
    });
    let sum = 0;
    items.forEach((item, index) => {
      if (!visible[index]) return;
      if (item.label && !groups.has(item.group)) return;
      sum += item.width;
    });
    const dropped = visible.some((value, index) => !value && !items[index].label);
    return sum + (dropped || alwaysMore ? moreWidth : 0);
  };
  const stay = () => items.filter((item, index) => !item.label && visible[index]).length;
  while (widthOf() > available && stay() > 1) {
    let best = -1;
    items.forEach((item, index) => {
      if (item.label || !visible[index]) return;
      if (best < 0 || item.prio >= items[best].prio) best = index;
    });
    visible[best] = false;
  }
  const groups = new Set();
  items.forEach((item, index) => {
    if (!item.label && visible[index]) groups.add(item.group);
  });
  return items.map((item, index) => (item.label ? groups.has(item.group) : visible[index]));
}

// ----- markup -----

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
}

// The segments as spans. No whitespace between them: the separators are drawn by the stylesheet.
export function lineHtml(line) {
  if (!line) return "";
  const spans = line.segments.map((segment) => {
    const attrs = `class="srb-seg srb-seg--${esc(segment.part)}" data-part="${esc(segment.part)}" data-prio="${segment.prio}" data-group="${segment.group ?? 0}"${segment.label === true && segment.part === "label" ? " data-label=\"1\"" : ""}`;
    if (segment.icon) {
      // The tooltip is HTML in Foundry: one line of the tip under the other
      const tip = String(segment.tip ?? "").split("\n").map(esc).join("<br>");
      return `<span ${attrs} data-tooltip="${esc(tip)}" data-tooltip-direction="UP" role="img" aria-label="${esc(segment.label)}"><i class="fa-solid ${esc(segment.icon)}" inert></i></span>`;
    }
    return `<span ${attrs}>${esc(segment.text)}</span>`;
  });
  const custom = line.custom ? " data-custom=\"1\"" : "";
  const more = line.more
    ? `<span class="srb-seg-more" data-capped="1"${custom} aria-hidden="true">…</span>`
    : `<span class="srb-seg-more" hidden${custom} aria-hidden="true">…</span>`;
  return spans.join("") + more;
}

export const __test__ = { PRIORITY, signed, fill, MAX_DICE_TERMS };
