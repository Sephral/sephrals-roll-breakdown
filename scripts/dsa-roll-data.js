// What a chat roll of the game system tells about itself, read into a plain model. Pure over the roll object (terms, dice,
// data, formula, total) and the chat message (flavor), so it is testable with fake rolls.
//
// The system keeps these numbers in the roll:
//   3d20 check: the formula holds the three attributes, the effective skill value and the cap
//     min(min((MU - 1d20 + deficit),0) + min((...),0) + min((...),0) + pool, cap)
//     roll.data: skillCheckData [{name, value} x 3], skillType, baseTalentValue, modifiers [[key, descriptor]]
//   d20 check (attack, parry, attribute): formula 1dzcc + mod (cc confirms a 1 or a 20) or 1dz + mod,
//     roll.data.modifiers, sometimes skillValue (creature attacks). The target value is only in the flavor text:
//     "Attack (15) Success", "Name (base + bonus = target) ...".
//
// Newer versions of the system also store what it knows in roll.data.event (kind, success, critical = the confirmed 1 or 20,
// luckyRoll, targetValue) and roll.data.check { skillValue, mod } on 3d20 checks. They win over everything read from
// the formula and the flavor, which stay as the fallback for the original system.
//
// Returns null for every other roll (damage, initiative, anything typed into the chat).

const SKILL_PART = /min\(\s*\(\s*(-?\d+)\s*-\s*1d20\s*([+-])\s*(\d+)\s*\)\s*,\s*0\s*\)/g;
const SKILL_TAIL = /\+\s*(-?\d+)\s*,\s*(-?\d+)\s*\)\s*$/;

function number(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

// The three attributes, the deficit of the effective skill value, the pool and the cap out of the formula of a 3d20 check.
export function parseSkillFormula(formula) {
  const text = String(formula ?? "");
  const attributes = [];
  let deficit = 0;
  for (const match of text.matchAll(SKILL_PART)) {
    attributes.push(Number(match[1]));
    deficit = (match[2] === "-" ? -1 : 1) * Number(match[3]);
  }
  const tail = text.match(SKILL_TAIL);
  if (attributes.length !== 3 || !tail) return null;
  return { attributes, deficit, pool: Number(tail[1]), cap: Number(tail[2]) };
}

// The modifiers of the roll data as [{ key, name, value, ... }] with the value the system adds (positive = harder).
export function readModifiers(data) {
  const list = Array.isArray(data?.modifiers) ? data.modifiers : [];
  return list
    .map((entry) => {
      const [key, descriptor] = Array.isArray(entry) ? entry : [null, entry];
      if (!descriptor || typeof descriptor !== "object") return null;
      const mod = number(descriptor.mod) ?? 0;
      const multiplier = number(descriptor.multiplier) || 1;
      return {
        key: key ?? null,
        name: String(descriptor.name ?? ""),
        nameIsLocalized: descriptor.nameIsLocalized === true,
        className: descriptor.class ? String(descriptor.class) : null,
        source: descriptor.source ? String(descriptor.source) : null,
        modifierType: descriptor.modifierType ?? null,
        // a value of an enemy the system may keep from the players: { kind: "mr" | "rs" | "poison" | "disease" | "silent", of: name }
        veiled: descriptor.veiled && typeof descriptor.veiled === "object"
          ? { kind: String(descriptor.veiled.kind ?? ""), of: descriptor.veiled.of ? String(descriptor.veiled.of) : null }
          : null,
        multiplier,
        mod,
        value: mod * multiplier
      };
    })
    .filter(Boolean);
}

// The level of a poison or a disease nobody recognised yet: only the GM knows it, whatever the setting says
const UNKNOWN = new Set(["poison", "disease"]);

// Whether this reader is not told a modifier. hides: true (values of enemies stay with the GM), "unknown" (only what nobody
// recognised) or false (the GM reads everything), see dsaHidesValues
export function isKept(modifier, hides) {
  return Boolean(hides && modifier.veiled && (hides !== "unknown" || UNKNOWN.has(modifier.veiled.kind)));
}

// Whether a number of this roll comes from something the reader is not told
export function hasVeiled(model, hides = true) {
  return model.modifiers.some((entry) => isKept(entry, hides));
}

export function totalOfModifiers(modifiers) {
  return modifiers.reduce((sum, entry) => sum + entry.value, 0);
}

function diceOf(roll) {
  return Array.isArray(roll?.dice) ? roll.dice : [];
}

function firstResult(die) {
  const results = Array.isArray(die?.results) ? die.results : [];
  return results.find((entry) => entry && entry.active !== false && !entry.discarded) ?? results[0] ?? null;
}

// roll.data.event as far as it is well formed
export function readEvent(data) {
  const event = data?.event;
  if (!event || typeof event !== "object") return null;
  return {
    kind: typeof event.kind === "string" ? event.kind : null,
    success: typeof event.success === "boolean" ? event.success : null,
    critical: event.critical === true,
    luckyRoll: event.luckyRoll === true,
    targetValue: number(event.targetValue),
    creature: event.weapon?.type === "creature"
  };
}

// The skill value the check was rolled with. The formula holds pool, deficit and cap, the modifiers the rest.
function skillValueOf(parsed, modifier) {
  const effective = parsed.pool + parsed.deficit;
  const derived = effective + modifier;
  // The cap is the skill value itself (at least 1 in the current system)
  if (parsed.cap > 1 && parsed.cap !== derived) return { value: parsed.cap, consistent: false };
  return { value: derived, consistent: true };
}

/**
 * Reads a 3d20 check. Returns null when the roll is none.
 * { kind: "skill", attributes: [{ value, name }], dice: [n, n, n], skillValue, modifier, modifiers, cap, effective,
 *   storedTotal, automatic, skillType, baseValue, bonuses: [{ name, value }], consistent }
 */
export function readSkillRoll(roll) {
  const dice = diceOf(roll);
  if (dice.length !== 3) return null;
  const parsed = parseSkillFormula(roll?.formula);
  if (!parsed) return null;
  const results = dice.map((die) => number(firstResult(die)?.result));
  if (results.some((value) => value === null)) return null;
  const data = roll?.data ?? {};
  const names = Array.isArray(data.skillCheckData) && data.skillCheckData.length === 3 ? data.skillCheckData.map((entry) => entry?.name ?? null) : [null, null, null];
  const modifiers = readModifiers(data);
  const listed = totalOfModifiers(modifiers);
  const effective = parsed.pool + parsed.deficit;
  // The skill value follows from the effective value and the modifiers, the cap checks it. Newer versions store both.
  const check = data.check && typeof data.check === "object" ? data.check : null;
  const stored = check && number(check.skillValue) !== null && number(check.mod) !== null ? { skillValue: number(check.skillValue), mod: number(check.mod) } : null;
  const { value: derivedValue, consistent } = skillValueOf(parsed, listed);
  const skillValue = stored ? stored.skillValue : derivedValue;
  const modifier = stored ? stored.mod : skillValue - effective;
  const bonuses = [];
  for (const entry of Array.isArray(data.skillValueBonuses) ? data.skillValueBonuses : []) {
    const value = number(entry?.value);
    if (value) bonuses.push({ name: String(entry?.name ?? ""), value, localized: true });
  }
  const miracle = number(data.miracleBonus);
  if (miracle) bonuses.push({ name: "miracle", value: miracle, kind: "miracle" });
  const craftsmanship = number(data.craftsmanshipBonus);
  if (craftsmanship) bonuses.push({ name: "craftsmanship", value: craftsmanship, kind: "craftsmanship" });
  return {
    kind: "skill",
    attributes: parsed.attributes.map((value, index) => ({ value, name: names[index] })),
    dice: results,
    skillValue,
    modifier,
    modifiers,
    unlisted: modifier - listed,
    cap: parsed.cap,
    fromCheck: Boolean(stored),
    // Newer versions keep the points on two 1s and name how many are left
    kept: number(check?.kept),
    // A prayer has no automatic success or failure there
    automatic: !(stored && data.skillType === "liturgy"),
    effective,
    storedTotal: number(roll?.total),
    skillType: typeof data.skillType === "string" ? data.skillType : "talent",
    baseValue: number(data.baseTalentValue),
    bonuses,
    consistent
  };
}

const COMBAT_MODIFIER = /^cc/i;

function isDsaDie(term) {
  if (!term) return false;
  if (term.constructor?.name === "DSADie") return true;
  return term.denomination === "z" || term.options?.denomination === "z";
}

// The modifier of a one die formula: the numeric terms after the die with their operators.
function flatModifier(roll) {
  const terms = Array.isArray(roll?.terms) ? roll.terms : [];
  let sign = 1;
  let sum = 0;
  let seenDie = false;
  for (const term of terms) {
    const type = term?.constructor?.name;
    if (type === "OperatorTerm") {
      if (term.operator === "-") sign *= -1;
    } else if (type === "NumericTerm") {
      if (seenDie) sum += sign * Number(term.number);
      sign = 1;
    } else {
      seenDie = true;
      sign = 1;
    }
  }
  return sum;
}

// The target value out of the flavor text of the card: the last number in brackets of the last line that is neither the
// target nor the hit zone line. "Attack (15) Success", "Courage (12 + 2 = 14) Failure", "Bite (Parry) (7) Failure".
export function parseFlavorTarget(flavor, { skipPrefixes = [] } = {}) {
  const text = String(flavor ?? "").replace(/<[^>]*>/g, "\n");
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const skip = skipPrefixes.map((prefix) => String(prefix).toLowerCase()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index];
    if (skip.some((prefix) => line.toLowerCase().startsWith(prefix))) continue;
    const groups = [...line.matchAll(/\(([^()]*)\)/g)].map((match) => match[1]);
    for (let g = groups.length - 1; g >= 0; g--) {
      const group = groups[g].trim();
      const plain = group.match(/^-?\d+$/);
      if (plain) return Number(group);
      const sum = group.match(/=\s*(-?\d+)\s*$/);
      if (sum && /^[\d\s+\-]+=/.test(group)) return Number(sum[1]);
    }
  }
  return null;
}

/**
 * Reads a single d20 check. Returns null when the roll is none.
 * { kind: "d20", die, confirm, modifier, modifiers, unlisted, target, naturals, combat, badTrait, total }
 *   naturals: false for the rolls of the older code path that only compare die + modifier with the target
 *   badTrait: a check on a flaw of the character, better failed: whoever rolls over the value has resisted it
 */
export function readD20Roll(roll, message = null, { skipPrefixes = [] } = {}) {
  const dice = diceOf(roll);
  if (dice.length !== 1 || !isDsaDie(dice[0])) return null;
  const results = Array.isArray(dice[0].results) ? dice[0].results : [];
  const first = results.find((entry) => entry && entry.active !== false) ?? results[0] ?? null;
  const die = number(first?.result);
  if (die === null) return null;
  const second = results.find((entry) => entry && entry !== first && entry.active === false) ?? null;
  const confirm = number(second?.result);
  const data = roll?.data ?? {};
  const modifiers = readModifiers(data);
  const modifier = flatModifier(roll);
  const combat = (Array.isArray(dice[0].modifiers) ? dice[0].modifiers : []).some((entry) => COMBAT_MODIFIER.test(String(entry)));
  const event = readEvent(data);
  // The target value: the event of newer system versions, the value of creature attacks, the flavor text of the original system
  const target = event?.targetValue ?? number(data.skillValue) ?? parseFlavorTarget(message?.flavor, { skipPrefixes });
  return {
    kind: "d20",
    die,
    confirm,
    modifier,
    modifiers,
    unlisted: modifier - totalOfModifiers(modifiers),
    target,
    // Rolls with an event follow the natural 1 and 20 rules, only the older code path without one does not
    naturals: event ? true : data.is3d20Roll !== false,
    event,
    combat,
    // a repeated roll that did not count has no event, but still says what it was
    badTrait: data.event?.badTrait === true || data.luckCheck?.badTrait === true,
    total: number(roll?.total)
  };
}

export function readDsaRoll(roll, message = null, options = {}) {
  return readSkillRoll(roll) ?? readD20Roll(roll, message, options);
}
