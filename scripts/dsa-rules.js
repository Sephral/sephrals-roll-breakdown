// The check rules of the game system, as pure functions over numbers. They follow the system's own roll code
// (rules/basic-roll-mechanic): a 3d20 check works with three attributes and a skill value, a single d20 check
// (attack, parry, attribute) compares the die plus the modifier with one target value.
//
// 3d20 check (talent, spell, liturgy):
//   effective = skill value - total modifier           (a positive modifier is harder, a negative one is easier)
//   When the effective value is below 0, the deficit lowers every one of the three attributes. Otherwise it is the
//   pool of points that make up for dice above their attribute.
//   points left = pool - sum over the dice of (die - attribute), counting only dice above their attribute
//   The points left never exceed the skill value (at least 1 on a success in the current system).
//   Two or more 20s always fail, two or more 1s always succeed, anything else succeeds with points left >= 0.
//   The check of a prayer knows neither (automatic: false).
// Single d20 check:
//   a natural 1 succeeds, a natural 20 fails, anything else succeeds when die + modifier <= target.
//   Attacks and parries confirm a 1 or a 20 with a second d20 (confirmed when second + modifier <= target for a 1,
//   when second + modifier > target for a 20).
//   Older rolls without these natural results (a creature's attack) only compare die + modifier with the target.

export const FACES = 20;
export const LUCKY = 1;
export const BOTCH = 20;

function whole(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

// ----- 3d20 check -----

/**
 * The result of one 3d20 check.
 * input: { attributes: [3 numbers], dice: [3 numbers], skillValue, modifier = 0, cap = null, minOne = true, automatic = true }
 *   modifier: the total modifier of the system (positive = harder)
 *   cap: the highest points left the formula allows (the system's formula holds it); default skill value (at least 1 with minOne)
 * Returns { effective, deficit, pool, perDie, spent, raw, cap, capped, points, success, critical }.
 */
export function evaluateSkillCheck({ attributes, dice, skillValue, modifier = 0, cap = null, minOne = true, kept = null, automatic = true } = {}) {
  const taw = whole(skillValue);
  const mod = whole(modifier);
  const effective = taw - mod;
  const deficit = Math.min(effective, 0);
  const pool = Math.max(effective, 0);
  const perDie = [0, 1, 2].map((index) => {
    const attribute = whole(attributes?.[index]);
    const die = whole(dice?.[index]);
    const usable = attribute + deficit;
    const over = Math.max(die - usable, 0);
    return { attribute, usable, die, over, spent: over, ok: over === 0 };
  });
  const spent = perDie.reduce((sum, entry) => sum + entry.spent, 0);
  const limit = cap === null || cap === undefined ? (minOne ? Math.max(taw, 1) : taw) : whole(cap);
  const raw = pool - spent;
  const capped = raw > limit;
  const left = Math.min(raw, limit);
  const ones = perDie.filter((entry) => entry.die === LUCKY).length;
  const twenties = perDie.filter((entry) => entry.die === BOTCH).length;
  const critical = !automatic ? null : twenties >= 2 ? "doubleTwenty" : ones >= 2 ? "doubleOne" : null;
  const success = critical === "doubleTwenty" ? false : critical === "doubleOne" ? true : left >= 0;
  // A success always yields at least 1 point in the current system
  // Two 1s keep the points the check names
  const points = critical === "doubleOne" && kept !== null ? whole(kept) : success && minOne && left < 1 ? 1 : left;
  return { effective, deficit, pool, perDie, spent, raw, cap: limit, capped, points, success, critical };
}

/**
 * The chance of every outcome of a 3d20 check, all 8000 dice results counted.
 * Returns { success, doubleOne, doubleTwenty, atLeast(n) } with probabilities from 0 to 1.
 * atLeast(n): the chance of a success with n points left or more.
 */
export function skillChance({ attributes, skillValue, modifier = 0, cap = null, minOne = true, automatic = true } = {}) {
  const total = FACES ** 3;
  let success = 0;
  let doubleOne = 0;
  let doubleTwenty = 0;
  const byPoints = new Map();
  for (let a = 1; a <= FACES; a++) {
    for (let b = 1; b <= FACES; b++) {
      for (let c = 1; c <= FACES; c++) {
        const result = evaluateSkillCheck({ attributes, dice: [a, b, c], skillValue, modifier, cap, minOne, automatic });
        if (result.critical === "doubleOne") doubleOne++;
        if (result.critical === "doubleTwenty") doubleTwenty++;
        if (result.success) {
          success++;
          byPoints.set(result.points, (byPoints.get(result.points) ?? 0) + 1);
        }
      }
    }
  }
  return {
    success: success / total,
    doubleOne: doubleOne / total,
    doubleTwenty: doubleTwenty / total,
    atLeast(points) {
      let count = 0;
      for (const [value, amount] of byPoints) if (value >= points) count += amount;
      return count / total;
    }
  };
}

// ----- single d20 check -----

/**
 * The result of one d20 check.
 * input: { die, modifier = 0, target, confirm = null, naturals = true }
 *   confirm: the confirmation die of an attack or parry (a second d20 after a 1 or a 20), or null
 *   naturals: false for rolls that only compare die + modifier with the target
 * Returns { total, success, special, confirmed, critical, margin } where special is "lucky" (a natural 1) or "botch"
 * (a natural 20) when the rules treat it that way, confirmed is true, false, or null (nothing to confirm), critical is
 * "success" or "failure" for a confirmed 1 or 20 and margin the points the total lies below the target (negative: above).
 */
export function evaluateD20Check({ die, modifier = 0, target, confirm = null, naturals = true } = {}) {
  const roll = whole(die);
  const mod = whole(modifier);
  const goal = whole(target);
  const total = roll + mod;
  let special = null;
  let success = total <= goal;
  if (naturals) {
    if (roll === LUCKY) {
      special = "lucky";
      success = true;
    } else if (roll === BOTCH) {
      special = "botch";
      success = false;
    }
  }
  let confirmed = null;
  let critical = null;
  if (special && confirm !== null && confirm !== undefined) {
    const reached = whole(confirm) + mod <= goal;
    confirmed = special === "lucky" ? reached : !reached;
    if (confirmed) critical = special === "lucky" ? "success" : "failure";
  }
  return { total, success, special, confirmed, critical, margin: goal - total };
}

/**
 * The chances of a single d20 check before the roll.
 * input: { target, modifier = 0, naturals = true, confirms = true }
 * Returns { success, lucky, botch, luckyConfirmed, botchConfirmed } with probabilities from 0 to 1. lucky and botch
 * are the chances of the natural 1 and 20 (0 when the rolls have no natural rules), the confirmed ones count only
 * rolls that confirm (confirms) and are zero otherwise.
 */
export function d20Chance({ target, modifier = 0, naturals = true, confirms = true } = {}) {
  const goal = whole(target);
  const mod = whole(modifier);
  let success = 0;
  for (let die = 1; die <= FACES; die++) {
    if (evaluateD20Check({ die, modifier: mod, target: goal, naturals }).success) success++;
  }
  let reached = 0;
  for (let die = 1; die <= FACES; die++) if (die + mod <= goal) reached++;
  const share = reached / FACES;
  const each = 1 / FACES;
  return {
    success: success / FACES,
    lucky: naturals ? each : 0,
    botch: naturals ? each : 0,
    luckyConfirmed: naturals && confirms ? each * share : 0,
    botchConfirmed: naturals && confirms ? each * (1 - share) : 0
  };
}
