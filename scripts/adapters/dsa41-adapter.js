import { GenericRollAdapter } from "./generic-adapter.js";
import { parseRoll, summarizeBreakdown } from "../formula-parser.js";
import { ensureSystemTranslationsLoaded } from "../settings.js";
import { evaluateSkillCheck } from "../dsa-rules.js";
import { dsaHidesValues, evaluateD20Model } from "../dsa-targets.js";
import { hasVeiled, isKept, readD20Roll, readSkillRoll } from "../dsa-roll-data.js";
import { getSpeakerActor } from "../roll-actors.js";
import { createDataModifier, createItem, createPill, createSection, finalizeBreakdown, systemText } from "./system-adapter-utils.js";

// The checks of the game system dsa-41: a 3d20 check explains each die against its attribute, the points that make up for it
// and what is left; a single d20 check (attack, parry, attribute) shows the target, the confirmation and the natural 1 and 20.
// The numbers come from the roll itself (formula, dice, roll data), see dsa-roll-data.js. Other rolls fall back to the generic parse.

const ID = "dsa-41";

function localize(key) {
  const text = globalThis.game?.i18n?.localize?.(key);
  return typeof text === "string" && text !== key ? text : null;
}

function plain(value) {
  return value < 0 ? `−${Math.abs(value)}` : String(value);
}

function signed(value) {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

// talent, spell, ritual or karma value, as the chat card of the system names them
function valueKind(skillType) {
  if (skillType === "ritual") return "Ritual";
  if (["spell", "formula", "source"].includes(skillType)) return "Spell";
  if (["liturgy", "karma"].includes(skillType)) return "Karma";
  return "Talent";
}

function attributeLabel(entry) {
  return localize(`DSA.${entry.name}_abbr`) ?? entry.name ?? "?";
}

function attributeName(entry) {
  return localize(`DSA.${entry.name}`) ?? entry.name ?? "?";
}

// The system names its modifiers without the prefix of its texts ("ironBan" is the text DSA.ironBan).
function term(name) {
  return localize(name) ?? localize(`DSA.${name}`) ?? name;
}

function modifierLabel(modifier) {
  let label = modifier.nameIsLocalized ? modifier.name : term(modifier.name);
  if (modifier.className && modifier.name !== modifier.className) label = `${term(modifier.className)} (${label})`;
  if (modifier.source) label += ` [${term(modifier.source)}]`;
  if (modifier.multiplier > 1) label = `${modifier.multiplier} x ${label}`;
  return label || systemText("Dsa41.Modifier");
}

function baseBreakdown(roll, rollIndex) {
  return {
    adapterId: ID,
    rollIndex,
    formula: String(roll?.formula ?? "").trim(),
    rollTotal: null,
    diceTerms: [],
    modifiers: [],
    computedTerms: [],
    unresolvedTerms: [],
    totalStaticModifier: 0,
    sourceConfidence: "resolved",
    sourceSummary: null,
    hasVisibleContent: false
  };
}

// The modifiers with the sign of the rules and of the chat card: a plus makes the check harder, a minus easier.
function dsaModifier(entry) {
  return { ...createDataModifier(entry), valueText: signed(entry.value) };
}

// "MR von Kriegerin": the row stands there even at 0, its absence would tell. The system words it on its card and window.
function veiledModifier(modifier) {
  const { kind, of } = modifier.veiled;
  const text = of ? globalThis.game?.i18n?.format?.(`DSA.veiled.of.${kind}`, { name: of }) : localize(`DSA.veiled.all.${kind}`);
  const label = text && !text.startsWith("DSA.") ? text : modifierLabel(modifier);
  return { ...createDataModifier({ label, value: 0, detail: localize("DSA.veiled.help") }), expression: "?", valueText: "?" };
}

// The total as the card says it: "+1 und MR"
function openTotalText(model, total, hides) {
  const kinds = [...new Set(model.modifiers.filter((entry) => isKept(entry, hides)).map((entry) => entry.veiled.kind).filter((kind) => kind !== "silent"))];
  return [signed(total), ...kinds.map((kind) => localize(`DSA.veiled.and.${kind}`)).filter(Boolean)].join(" ");
}

// secret: this reader is not told a value that counts here (its number, and everything that would give it away), as
// dsaHidesValues says it
function addModifiers(breakdown, model, secret = false) {
  for (const modifier of model.modifiers) {
    if (isKept(modifier, secret)) {
      // a silent one is nothing the player should hear about at all
      if (modifier.veiled.kind !== "silent") breakdown.modifiers.push(veiledModifier(modifier));
      continue;
    }
    if (!modifier.value) continue;
    breakdown.modifiers.push(dsaModifier({
      label: modifierLabel(modifier),
      value: modifier.value,
      detail: modifier.modifierType ? systemText(`Dsa41.ModifierType.${modifier.modifierType}`) : null
    }));
  }
  if (model.unlisted && !secret) {
    breakdown.modifiers.push(dsaModifier({ label: systemText("Dsa41.Modifier"), value: model.unlisted, confidence: "derived" }));
  }
  breakdown.totalStaticModifier = breakdown.modifiers.reduce((sum, entry) => sum + entry.value, 0);
  if (secret) breakdown.staticModifierText = openTotalText(model, breakdown.totalStaticModifier, secret);
}

export function buildSkillBreakdown(model, roll, { rollIndex = 0, secret = false } = {}) {
  const kind = valueKind(model.skillType);
  const short = systemText(`Dsa41.Short.${kind}`);
  const points = systemText(`Dsa41.Points.${kind}`);
  const result = evaluateSkillCheck({
    attributes: model.attributes.map((entry) => entry.value),
    dice: model.dice,
    skillValue: model.skillValue,
    modifier: model.modifier,
    cap: model.cap,
    kept: model.kept,
    automatic: model.automatic
  });
  const breakdown = baseBreakdown(roll, rollIndex);
  // The formula holds the effective value
  if (secret) breakdown.formula = "";
  breakdown.diceTerms = result.perDie.map((entry, index) => {
    const attribute = model.attributes[index];
    const lowered = result.deficit < 0 && !secret;
    const label = lowered ? `${attributeLabel(attribute)} ${entry.usable}` : `${attributeLabel(attribute)} ${entry.attribute}`;
    return {
      expression: systemText("Dsa41.Die"),
      total: entry.die,
      totalText: String(entry.die),
      faces: 20,
      number: 1,
      sourceLabel: label,
      sourceDetail: lowered
        ? systemText("Dsa41.AttributeLowered", { name: attributeName(attribute), value: entry.attribute, deficit: Math.abs(result.deficit) })
        : attributeName(attribute),
      notes: secret ? [] : [entry.ok ? systemText("Dsa41.DieOk") : systemText(result.spent <= result.pool ? "Dsa41.DieOver" : "Dsa41.DieOverOnly", { over: entry.over, short })],
      muted: false,
      lineSkip: true,
      confidence: "exact"
    };
  });
  addModifiers(breakdown, model, secret);
  summarizeBreakdown(breakdown);
  breakdown.totalStaticModifier = breakdown.modifiers.reduce((sum, entry) => sum + entry.value, 0);

  // Where the skill value comes from, when the roll names bonuses
  const valueItems = [];
  if (model.baseValue !== null && model.bonuses.length && model.baseValue !== model.skillValue) {
    valueItems.push(createItem({ text: systemText("Dsa41.BaseValue"), value: String(model.baseValue) }));
    for (const bonus of model.bonuses) {
      const name = bonus.kind ? systemText(`Dsa41.Bonus.${bonus.kind}`) : term(bonus.name);
      valueItems.push(createItem({ text: name, value: signed(bonus.value) }));
    }
  }
  valueItems.push(createItem({ text: `${systemText(`Dsa41.Value.${kind}`)} (${short})`, value: String(model.skillValue) }));
  if (model.modifier !== 0 && !secret) {
    valueItems.push(createItem({
      text: systemText(model.modifier > 0 ? "Dsa41.EffectiveHarder" : "Dsa41.EffectiveEasier", { short }),
      tag: result.deficit < 0 ? systemText("Dsa41.BelowZero") : null,
      tooltip: result.deficit < 0 ? systemText("Dsa41.BelowZeroHint", { deficit: Math.abs(result.deficit) }) : null,
      value: `${model.skillValue} ${model.modifier > 0 ? "−" : "+"} ${Math.abs(model.modifier)} = ${result.effective}`
    }));
  }
  // The points of the effective value make up for dice above their attribute. What they cannot cover is missing.
  const madeUp = Math.min(result.spent, result.pool);
  const missing = Math.max(result.spent - result.pool, 0);
  if (!secret && (madeUp > 0 || missing === 0)) {
    valueItems.push(createItem({ text: systemText("Dsa41.Spent"), tooltip: systemText("Dsa41.SpentHint", { short }), value: String(madeUp) }));
  }
  if (missing > 0 && !secret) {
    valueItems.push(createItem({ text: systemText("Dsa41.Missing"), tooltip: systemText("Dsa41.MissingHint", { short }), value: String(missing) }));
  }
  if (secret ? result.success : result.raw >= 0 || result.success) {
    const tags = [];
    const kept = result.critical === "doubleOne" && Number.isFinite(model.kept);
    if (kept) tags.push(systemText("Dsa41.doubleOne"));
    else if (!secret && result.capped) tags.push(systemText("Dsa41.Capped", { short }));
    else if (!secret && result.success && result.raw < 1) tags.push(systemText("Dsa41.AtLeastOne"));
    valueItems.push(createItem({
      text: systemText("Dsa41.Left", { points }),
      tag: tags[0] ?? null,
      tooltip: result.capped && !kept && !secret ? systemText("Dsa41.CappedHint", { short, cap: result.cap }) : null,
      value: String(result.points)
    }));
  }

  const pills = [
    createPill(`${short} ${model.skillValue}`, { tooltip: `${systemText(`Dsa41.Value.${kind}`)} ${model.skillValue}` }),
    createPill(systemText(result.success ? "Dsa41.Success" : "Dsa41.Failure"), { emphasis: true }),
    // A failure by two 20s has no points worth naming, and how many are missing would tell the hidden value
    result.critical === "doubleTwenty" || (secret && !result.success) ? null : createPill(`${plain(result.points)} ${points}`, { emphasis: true })
  ];
  if (result.critical) {
    pills.push(createPill(systemText(`Dsa41.${result.critical}`), { emphasis: true, tooltip: systemText(`Dsa41.${result.critical}Hint`) }));
  }
  const stored = Number.isFinite(model.storedTotal) ? model.storedTotal : null;
  const sections = [createSection(systemText("Dsa41.Check"), valueItems)];
  if (stored !== null && stored !== result.points && !secret) {
    sections.push(createSection(null, [createItem({ text: systemText("Dsa41.Differs", { stored, points: result.points }), muted: true })]));
  }
  finalizeBreakdown(breakdown, { sections, pills, forceVisible: true });
  const pointText = `${plain(result.points)} ${points}`;
  breakdown.lineInfo = {
    totalText: result.success ? pointText : result.critical === "doubleTwenty" || secret ? systemText("Dsa41.Failure") : systemText("Dsa41.LineFailure", { points: pointText }),
    ...(result.critical ? { extra: [systemText(`Dsa41.${result.critical}`)] } : {})
  };
  return breakdown;
}

export function buildD20Breakdown(model, roll, { rollIndex = 0, secret = false } = {}) {
  const breakdown = baseBreakdown(roll, rollIndex);
  if (secret) breakdown.formula = "";
  const hasTarget = Number.isFinite(model.target);
  const result = hasTarget
    ? evaluateD20Model(model)
    : null;
  const die = (value, label, muted = false) => ({
    expression: systemText("Dsa41.Die"),
    total: value,
    totalText: String(value),
    faces: 20,
    number: 1,
    sourceLabel: label,
    notes: [],
    muted,
    lineSkip: true,
    confidence: "exact"
  });
  breakdown.diceTerms.push(die(model.die, null));
  if (model.confirm !== null) breakdown.diceTerms.push(die(model.confirm, systemText("Dsa41.Confirmation")));
  addModifiers(breakdown, model, secret);
  summarizeBreakdown(breakdown);
  breakdown.totalStaticModifier = breakdown.modifiers.reduce((sum, entry) => sum + entry.value, 0);

  const withMod = (value) => (model.modifier === 0 || secret ? String(value) : `${value} ${model.modifier > 0 ? "+" : "−"} ${Math.abs(model.modifier)} = ${value + model.modifier}`);
  const items = [];
  if (hasTarget) items.push(createItem({ text: systemText("Dsa41.TargetValue"), tooltip: systemText(model.badTrait ? "Dsa41.TraitHint" : "Dsa41.TargetHint"), value: String(model.target) }));
  // Without a target and a modifier the die says it all
  if (!secret && (hasTarget || model.modifier !== 0)) items.push(createItem({ text: systemText("Dsa41.RollWithModifier"), value: withMod(model.die) }));
  const pills = [];
  if (hasTarget) pills.push(createPill(systemText("Dsa41.TargetPill", { target: model.target })));
  const extra = [];
  if (result) {
    pills.push(createPill(systemText(model.badTrait ? (result.good ? "Dsa41.Resisted" : "Dsa41.Yielded") : result.success ? "Dsa41.Success" : "Dsa41.Failure"), { emphasis: true }));
    if (result.special) {
      const word = result.special === "lucky" ? "Lucky" : "Botch";
      if (model.confirm !== null) {
        const state = result.confirmed ? "Confirmed" : "Unconfirmed";
        const text = systemText(`Dsa41.${word}${state}`);
        items.push(createItem({
          text: systemText("Dsa41.ConfirmationRoll"),
          tag: systemText(result.confirmed ? "Dsa41.TagConfirmed" : "Dsa41.TagUnconfirmed"),
          tooltip: systemText(`Dsa41.${word}ConfirmHint`, { target: model.target }),
          value: withMod(model.confirm)
        }));
        pills.push(createPill(text, { emphasis: true, tooltip: systemText(`Dsa41.${word}ConfirmHint`, { target: model.target }) }));
        extra.push(text);
      } else {
        const text = systemText(`Dsa41.Natural${word}`);
        pills.push(createPill(text, { emphasis: true, tooltip: systemText(`Dsa41.Natural${word}${model.badTrait ? "Trait" : ""}Hint`) }));
        extra.push(text);
      }
    }
  }
  const sections = [createSection(systemText("Dsa41.Check"), items)];
  finalizeBreakdown(breakdown, { sections, pills, forceVisible: true });
  const total = secret ? model.die : model.die + model.modifier;
  breakdown.lineInfo = {
    totalText: model.modifier === 0 || secret ? String(total) : `${total} = ${model.die} ${model.modifier > 0 ? "+" : "−"} ${Math.abs(model.modifier)}`,
    ...(extra.length ? { extra } : {})
  };
  return breakdown;
}

// Initiative is a die plus one number. The roll carries what the number is made of (options.initiative), but only those
// who may open the character see it, everybody else reads one line. Older rolls have the number alone.
function nameInitiative(breakdown, roll, message, actor) {
  const parts = roll?.options?.initiative;
  if (!parts && !message?.flags?.core?.initiativeRoll) return;
  const fixed = breakdown.totalStaticModifier;
  if (!fixed) return;
  const lines = [{ name: "base", mod: Number(parts?.base) }, ...(Array.isArray(parts?.parts) ? parts.parts : [])].filter((entry) => entry.mod);
  const known = lines.reduce((sum, entry) => sum + entry.mod, 0) === fixed;
  const open = Boolean(globalThis.game?.user?.isGM || actor?.isOwner);
  breakdown.modifiers = known && open
    ? lines.map((entry) => createDataModifier({ label: entry.label ?? localize(`DSA.initiativePart.${entry.name}`) ?? term("initiative"), value: entry.mod }))
    : [createDataModifier({ label: term("initiative"), value: fixed })];
  summarizeBreakdown(breakdown);
  breakdown.totalStaticModifier = fixed;
}

// The system names the fixed numbers of a damage roll in the language of whoever rolled and leaves the key beside it.
function nameDamage(breakdown, roll) {
  for (const { options } of roll?.terms ?? []) {
    const text = options?.damageLabel ? localize(`DSA.${options.damageLabel}`) : null;
    if (!text) continue;
    for (const entry of breakdown.modifiers) if (entry.sourceLabel === options.flavor) entry.sourceLabel = text;
  }
}

// The chat card of the system writes dice with the letter of the language (1W6 in German), the breakdown says the same.
function writeDice(breakdown) {
  const letter = localize("DSA.unit.dice");
  if (!letter) return;
  for (const entry of breakdown.diceTerms) {
    if (typeof entry.expression === "string") entry.expression = entry.expression.replace(/d(?=\d)/g, letter);
  }
}

export class Dsa41RollAdapter extends GenericRollAdapter {
  constructor() {
    super();
    this.id = ID;
  }

  supportsMessage(message) {
    return globalThis.game?.system?.id === ID && super.supportsMessage(message);
  }

  async buildBreakdowns(message) {
    await ensureSystemTranslationsLoaded();
    const skipPrefixes = ["DSA.attackTarget", "DSA.zone"].map((key) => `${localize(key) ?? ""}:`).filter((text) => text !== ":");
    const hidden = dsaHidesValues();
    return super.getMessageRolls(message)
      .map((roll, index) => {
        const skill = readSkillRoll(roll);
        if (skill) return buildSkillBreakdown(skill, roll, { rollIndex: index, secret: hasVeiled(skill, hidden) && hidden });
        const d20 = readD20Roll(roll, message, { skipPrefixes });
        if (d20) return buildD20Breakdown(d20, roll, { rollIndex: index, secret: hasVeiled(d20, hidden) && hidden });
        // Damage, initiative and everything else keep the generic explanation
        const plain = parseRoll(roll, { adapterId: ID, rollIndex: index });
        if (plain) {
          nameInitiative(plain, roll, message, getSpeakerActor(message));
          nameDamage(plain, roll);
          writeDice(plain);
          plain.lineInfo = { ...plain.lineInfo, hideOther: true };
        }
        return plain;
      })
      .filter((breakdown) => breakdown?.hasVisibleContent);
  }
}
