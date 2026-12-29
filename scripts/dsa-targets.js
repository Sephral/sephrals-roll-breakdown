// The target and the chance of a roll of the game system dsa-41. Pure over the roll and the message (see dsa-roll-data.js
// for what is read where) and a small environment: env.dsaSkipPrefixes lists the localized prefixes of flavor lines that
// carry no target value ("Target:", "Zone:"), env.dsaHidesValues says that this reader is not told the values of enemies.
import { d20Chance, evaluateD20Check, skillChance } from "./dsa-rules.js";
import { hasVeiled, readD20Roll, readSkillRoll } from "./dsa-roll-data.js";

// What this reader is not told, the same question the chat card of the system asks: true where the setting of the system
// keeps the values of enemies (their magic resistance) with the GM, "unknown" for a player without it (the level of a poison
// nobody recognised stays with the GM all the same). Older versions of the system do not have the setting.
export function dsaHidesValues() {
  try {
    if (globalThis.game?.user?.isGM) return false;
    return globalThis.game?.settings?.get?.("dsa-41", "hide-npc-values") === true || "unknown";
  } catch {
    return false;
  }
}

const skillCache = new Map();
const CACHE_LIMIT = 40;

// The 8000 dice results of a 3d20 check are counted once per set of numbers.
function cachedSkillChance(model) {
  const key = JSON.stringify([model.attributes.map((entry) => entry.value), model.skillValue, model.modifier, model.cap, model.automatic]);
  let chance = skillCache.get(key);
  if (!chance) {
    chance = skillChance({ attributes: model.attributes.map((entry) => entry.value), skillValue: model.skillValue, modifier: model.modifier, cap: model.cap, automatic: model.automatic });
    if (skillCache.size >= CACHE_LIMIT) skillCache.clear();
    skillCache.set(key, chance);
  }
  return chance;
}

// The result of a single d20 check as the model reads it. The event of newer system versions (success, confirmed critical) wins over the
// calculation, which stays for the original system and as the cross-check in the tests.
// success is the one of the check itself, good says how it went for the character: a check on a flaw is better failed.
export function evaluateD20Model(model) {
  const result = judgeD20Model(model);
  return { ...result, good: model.badTrait ? !result.success : result.success };
}

function judgeD20Model(model) {
  const result = evaluateD20Check({ die: model.die, modifier: model.modifier, target: model.target, confirm: model.confirm, naturals: model.naturals });
  const event = model.event;
  if (!event) return result;
  if (event.success !== null) result.success = event.success;
  if (result.special && model.confirm !== null) {
    result.confirmed = event.critical;
    result.critical = event.critical ? (result.special === "lucky" ? "success" : "failure") : null;
  }
  return result;
}

function readD20(roll, message, env) {
  return readD20Roll(roll, message, { skipPrefixes: env?.dsaSkipPrefixes ?? [] });
}

// What the line parts "outcome" need: the target value and whether the roll succeeded. A 3d20 check has no single target.
export function findDsaTarget({ roll, message, env = {} }) {
  if (readSkillRoll(roll)) return { skip: true };
  const model = readD20(roll, message, env);
  if (!model) return { skip: true };
  if (!Number.isFinite(model.target)) return null;
  const result = evaluateD20Model(model);
  return { value: model.target, kind: "value", known: true, needs: null, rollType: "dsa-d20", success: result.good, ...(model.badTrait ? { badTrait: true } : {}) };
}

/**
 * The chance of success before the roll: { kind: "success", probability, rule, target?, detail } or null, also when it
 * would tell a value of an enemy this reader does not know.
 * rule "skill": a 3d20 check, detail { effective, skillType, doubleOne, doubleTwenty }
 * rule "d20": a single d20 check against a target value, detail { naturals, combat, modifier }
 * rule "dsa-trait": a check on a flaw, the chance to resist it
 */
export function dsaChance({ roll, message, env = {} }) {
  const skill = readSkillRoll(roll);
  if (skill && hasVeiled(skill, env.dsaHidesValues ?? false)) return null;
  if (skill) {
    const chance = cachedSkillChance(skill);
    return {
      kind: "success",
      probability: chance.success,
      rule: "dsa-skill",
      detail: { effective: skill.effective, skillType: skill.skillType, doubleOne: chance.doubleOne, doubleTwenty: chance.doubleTwenty }
    };
  }
  const model = readD20(roll, message, env);
  if (!model || !Number.isFinite(model.target) || hasVeiled(model, env.dsaHidesValues ?? false)) return null;
  const chance = d20Chance({ target: model.target, modifier: model.modifier, naturals: model.naturals, confirms: model.combat });
  return {
    kind: "success",
    probability: model.badTrait ? 1 - chance.success : chance.success,
    rule: model.badTrait ? "dsa-trait" : model.naturals ? "dsa-d20" : "dsa-plain",
    target: model.target,
    targetKind: "value",
    detail: { naturals: model.naturals, combat: model.combat, modifier: model.modifier }
  };
}
