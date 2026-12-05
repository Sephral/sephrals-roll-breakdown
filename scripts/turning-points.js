// Turning points: a short hint of what would have changed a d20 result against a known AC or DC ("2 more would have
// hit", "4 more for a critical success", "Shield would turn this hit into a miss"). Pure functions over plain data, so the
// rules are testable without Foundry. The renderer reads the actors and passes the translated words.
//
// Two kinds of hints:
//  * generic ones only need the numbers of the roll and follow the visibility of the chance against the target
//  * resource hints (inspiration, luck, hero points, a spell of the defender) tell something about an actor and show only to
//    the GM and the owners of that actor

export const TURNING_MODES = Object.freeze({ OFF: "off", GM: "gm", OWNERS: "owners" });
export const DEFAULT_TURNING_MODE = TURNING_MODES.OWNERS;

export function normalizeTurningMode(value) {
  return Object.values(TURNING_MODES).includes(value) ? value : DEFAULT_TURNING_MODE;
}

// How far from the next result a roll counts as close: a miss by up to 5, a success by up to 3. A reroll is worth naming
// for a miss by up to 8 (a clear miss shows nothing).
export const NEAR = Object.freeze({ up: 5, down: 3, reroll: 8 });
// Shield adds 5 to the armor class
export const SHIELD_BONUS = 5;

// What each system's hints look for, by item identifier (the slug of the item name unless the table says otherwise)
export const FEATURES = Object.freeze({
  dnd5e: Object.freeze({
    lucky: "lucky",
    shield: "shield",
    // Bardic Inspiration is an active effect on the roller, named like the feature
    bardicEffect: /bardic[\s-]*inspiration/i,
    bardicIdentifier: "bardic-inspiration"
  }),
  pf2e: Object.freeze({})
});

const DEGREES = Object.freeze(["criticalFailure", "failure", "success", "criticalSuccess"]);

function finite(value) {
  const number = Number(value);
  return value !== null && value !== undefined && value !== "" && Number.isFinite(number) ? number : null;
}

function list(collection) {
  if (!collection) return [];
  try {
    return Array.from(collection);
  } catch {
    return [];
  }
}

function fill(template, values) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
}

// ----- Pathfinder 2e degrees -----

// The degree of success (0 critical failure to 3 critical success) of a total against a DC. A natural 20 raises it by a
// step and a natural 1 lowers it, the way the system counts.
export function pf2eDegree(total, dc, natural = null) {
  const base = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  const shift = natural === 20 ? 1 : natural === 1 ? -1 : 0;
  return { base, shift, degree: Math.max(0, Math.min(3, base + shift)) };
}

// The lowest total of a base degree
function pf2eThreshold(baseDegree, dc) {
  return baseDegree === 3 ? dc + 10 : baseDegree === 2 ? dc : baseDegree === 1 ? dc - 9 : -Infinity;
}

// ----- generic hints -----

// Hints from the numbers of the roll alone. Returns [{ text }] (at most one) or [].
//   kind: "attack" | "check", target: { value }, total, natural, critFrom, fumble
export function genericHints({ system, kind = "check", total, natural = null, target, critFrom = 20, fumble = 1, words = {} }) {
  const dc = finite(target?.value);
  if (dc === null || !Number.isFinite(total)) return [];
  const attack = kind === "attack";
  if (system === "pf2e" || system === "sf2e") {
    const { base, shift, degree } = pf2eDegree(total, dc, natural);
    // A shift that hit the end of the scale makes the count of steps ambiguous
    if (base + shift !== degree) return [];
    const hints = [];
    if (degree < 3) {
      const gap = pf2eThreshold(base + 1, dc) - total;
      if (gap > 0 && gap <= NEAR.up) return [{ text: fill(words.degreeMore, { n: gap, degree: words.degreeFor?.[DEGREES[degree + 1]] ?? "" }) }];
    }
    if (degree > 0) {
      const gap = total - pf2eThreshold(base, dc) + 1;
      if (gap > 0 && gap <= NEAR.down && base > 0) hints.push({ text: fill(words.degreeLess, { n: gap, degree: words.degreeWas?.[DEGREES[degree - 1]] ?? "" }) });
    }
    return hints;
  }
  if (system !== "dnd5e") return [];
  // Only attacks have automatic hits and misses, saves and checks count the total alone
  const crit = attack && Number.isFinite(natural) && natural >= critFrom;
  const fumbled = attack && Number.isFinite(natural) && natural <= fumble && !crit;
  if (crit || fumbled) return [];
  const missed = total < dc;
  if (missed) {
    const gap = dc - total;
    // Which natural result would have been needed: more than the crit range means only a critical hit helps
    if (Number.isFinite(natural)) {
      const needed = dc - (total - natural);
      if (needed >= critFrom && attack) return [{ text: fill(words.onlyCrit, { range: critFrom >= 20 ? "20" : `${critFrom}–20` }) }];
    }
    if (gap <= NEAR.up) return [{ text: fill(attack ? words.moreHit : words.moreSuccess, { n: gap }) }];
    return [];
  }
  const margin = total - dc;
  if (margin < NEAR.down) return [{ text: fill(attack ? words.lessMiss : words.lessFail, { n: margin + 1 }) }];
  return [];
}

// ----- dnd5e actor state -----

function itemIdentifier(item) {
  return String(item?.system?.identifier ?? "").trim().toLowerCase();
}

function usesLeft(item) {
  const uses = item?.system?.uses;
  if (!uses) return null;
  const max = finite(uses.max);
  if (!max) return null;
  const value = finite(uses.value);
  if (value !== null) return value;
  const spent = finite(uses.spent);
  return spent === null ? null : max - spent;
}

function dieFaces(text) {
  const match = /(\d*)d(\d+)/i.exec(String(text ?? ""));
  return match ? Number(match[2]) : null;
}

// Whether the actor could cast the Shield spell now: the spell is prepared (or always prepared) and a slot is left.
// Spells without slots (at will, innate) count when they have no limit or uses left.
export function canCastShield(actor) {
  const spell = list(actor?.items).find((item) => item?.type === "spell" && itemIdentifier(item) === FEATURES.dnd5e.shield);
  if (!spell) return false;
  const method = String(spell.system?.method ?? "");
  const prepared = finite(spell.system?.prepared) ?? 0;
  const spells = actor?.system?.spells ?? {};
  if (method === "atwill") return true;
  if (method === "innate") {
    const left = usesLeft(spell);
    return left === null || left > 0;
  }
  if (method === "ritual") return false;
  if (prepared < 1) return false;
  if (method === "pact") {
    const pact = spells.pact;
    return finite(pact?.value) > 0 && finite(pact?.level) >= 1;
  }
  // Slots of every level from the first up work for a first level spell
  for (let level = 1; level <= 9; level += 1) if ((finite(spells[`spell${level}`]?.value) ?? 0) > 0) return true;
  return false;
}

// Whether the actor has used the reaction. dnd5e keeps no count, so only what tables mark with an effect counts: a status or an
// effect named Reaction (the convention of the effect libraries and the automation modules).
export function reactionUsed(actor, reactionWord = "Reaction") {
  const word = String(reactionWord || "Reaction").toLowerCase();
  return list(actor?.effects).some((effect) => {
    if (effect?.disabled) return false;
    const statuses = list(effect?.statuses).map((id) => String(id).toLowerCase());
    if (statuses.includes("reaction") || statuses.includes("reactionused")) return true;
    const name = String(effect?.name ?? effect?.label ?? "").trim().toLowerCase();
    return name === word || name === "reaction" || name === "reaction used";
  });
}

// The size of the die of an active Bardic Inspiration effect, or null. The die comes from the changes of the effect
// ("1d6") or from a flag the effect carries.
export function bardicDie(actor) {
  for (const effect of list(actor?.effects)) {
    if (effect?.disabled || effect?.isSuppressed) continue;
    const name = String(effect?.name ?? effect?.label ?? "");
    const originId = String(effect?.originIdentifier ?? "").toLowerCase();
    if (!FEATURES.dnd5e.bardicEffect.test(name) && originId !== FEATURES.dnd5e.bardicIdentifier) continue;
    for (const change of list(effect?.changes)) {
      const faces = dieFaces(change?.value);
      if (faces) return faces;
    }
    const flagged = dieFaces(effect?.flags?.dnd5e?.bardicInspiration ?? effect?.flags?.dnd5e?.die);
    if (flagged) return flagged;
    const named = dieFaces(name);
    if (named) return named;
  }
  return null;
}

// What of the roller can still change a failed d20 roll: { inspiration, lucky, bardic: faces|null }
export function dnd5eAttackerState(actor) {
  if (!actor) return { inspiration: false, lucky: false, bardic: null };
  const lucky = list(actor.items).find((item) => itemIdentifier(item) === FEATURES.dnd5e.lucky && (item.type === "feat" || item.type === "feature"));
  const left = lucky ? usesLeft(lucky) : null;
  return {
    inspiration: actor.type === "character" && actor.system?.attributes?.inspiration === true,
    lucky: Boolean(lucky) && left !== null && left > 0,
    bardic: bardicDie(actor)
  };
}

// What of a Pathfinder 2e roller can change a failed check: hero points on a character
export function pf2eAttackerState(actor) {
  const points = finite(actor?.system?.resources?.heroPoints?.value) ?? finite(actor?.heroPoints?.value);
  return { heroPoints: actor?.type === "character" && points !== null && points > 0 };
}

// ----- the whole hint set of one roll -----

// input: {
//   system, kind, total, natural, target: { value, known }, critFrom, fumble, mode,
//   viewer: { isGM, ownsRoller, ownsTarget },
//   roller: actor, targetActor: actor,   (anything with items, effects, system)
//   words: translated templates
// }
// Returns { lines: string[] } with at most two lines.
export function buildTurningPoints(input = {}) {
  const { system, kind = "check", total, natural = null, target, critFrom = 20, fumble = 1, viewer = {}, words = {} } = input;
  const mode = normalizeTurningMode(input.mode);
  const result = { lines: [] };
  const dc = finite(target?.value);
  if (mode === TURNING_MODES.OFF || dc === null || !target?.known || !Number.isFinite(total)) return result;
  const gm = Boolean(viewer.isGM);
  // The GM only mode keeps every hint to the GM, the other one gives the generic ones to everyone who sees the number
  if (mode === TURNING_MODES.GM && !gm) return result;

  const generic = genericHints({ system, kind, total, natural, target, critFrom, fumble, words });
  for (const hint of generic) result.lines.push(hint.text);

  const attack = kind === "attack";
  const crit = attack && Number.isFinite(natural) && natural >= critFrom;
  const fumbled = attack && Number.isFinite(natural) && natural <= fumble;
  const missed = fumbled || (!crit && total < dc);

  if (system === "dnd5e") {
    if (missed && (gm || viewer.ownsRoller) && input.roller) {
      const state = dnd5eAttackerState(input.roller);
      const need = dc - total;
      // Rerolls are named once: "reroll (Heroic Inspiration, Luck Point)"
      const rerolls = [];
      if (state.inspiration && need <= NEAR.reroll) rerolls.push(words.inspiration);
      if (state.lucky && need <= NEAR.reroll) rerolls.push(words.lucky);
      const options = [];
      if (rerolls.length) options.push(words.reroll ? fill(words.reroll, { list: rerolls.join(", ") }) : rerolls.join(", "));
      if (state.bardic && !fumbled && need > 0 && need <= state.bardic) options.push(fill(words.bardic, { die: `d${state.bardic}` }));
      const shown = options.filter(Boolean);
      if (shown.length) result.lines.push(fill(words.still, { list: shown.join(", ") }));
    }
    // The defender: a hit that is no critical and beat the AC by less than the bonus of Shield
    if (attack && !missed && !crit && total - dc < SHIELD_BONUS && (gm || viewer.ownsTarget) && input.targetActor) {
      if (canCastShield(input.targetActor) && !reactionUsed(input.targetActor, words.reaction)) result.lines.push(words.shield);
    }
  } else if (system === "pf2e" || system === "sf2e") {
    const { degree } = pf2eDegree(total, dc, natural);
    if (degree <= 1 && (gm || viewer.ownsRoller) && input.roller && pf2eAttackerState(input.roller).heroPoints) result.lines.push(words.heroPoint);
  }
  result.lines = result.lines.filter(Boolean).slice(0, 2);
  return result;
}

export const __test__ = { fill, dieFaces, usesLeft, pf2eThreshold, list };
