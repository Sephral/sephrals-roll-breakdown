// The translated words of the short line, the chance and the turning points. Shared by the chat card and the window that
// customizes the line (line-app.js).
import { localize } from "./settings.js";

export function getLineWords(rollLabel = "Roll") {
  return {
    advantage: localize("Line.Advantage"),
    disadvantage: localize("Line.Disadvantage"),
    from: localize("Line.From"),
    other: localize("Line.Other"),
    more: localize("Line.More"),
    cancelled: localize("Line.Cancelled"),
    crit: localize("Line.Crit"),
    critMargin: localize("Line.CritMargin"),
    nat20: localize("Line.Nat20"),
    nat1: localize("Line.Nat1"),
    roll: rollLabel,
    trims: localize("Line.Trims").split("|").filter(Boolean),
    // The parts of the customized line
    versus: localize("Line.Versus"),
    outcomeCrit: localize("Line.OutcomeCrit"),
    outcomeHit: localize("Line.OutcomeHit"),
    outcomeMiss: localize("Line.OutcomeMiss"),
    outcomeFumble: localize("Line.OutcomeFumble"),
    outcomeCritSuccess: localize("Line.OutcomeCritSuccess"),
    outcomeSuccess: localize("Line.OutcomeSuccess"),
    outcomeFailure: localize("Line.OutcomeFailure"),
    outcomeCritFailure: localize("Line.OutcomeCritFailure"),
    marginOver: localize("Line.MarginOver"),
    marginUnder: localize("Line.MarginUnder"),
    marginExact: localize("Line.MarginExact"),
    chancePercent: localize("Line.ChancePercent"),
    chanceBetter: localize("Line.ChanceBetter"),
    bonus: localize("Line.Bonus"),
    turningLabel: localize("Line.TurningLabel"),
    kinds: {
      dc: localize("Chance.Dc"),
      ac: localize("Chance.Ac"),
      difficulty: localize("Chance.Difficulty"),
      evasion: localize("Chance.Evasion"),
      defense: localize("Chance.Defense")
    },
    // formatPercent
    percent: localize("Chance.Percent"),
    under: localize("Chance.Under"),
    over: localize("Chance.Over")
  };
}

// System words that are too long for one line, by the label the adapters take from the system.
export function getLineAliases() {
  const aliases = {};
  const proficiency = game.i18n?.localize?.("DND5E.Proficiency");
  const short = localize("Line.Proficiency");
  for (const word of [proficiency, "Proficiency", "Proficiency bonus"]) {
    if (typeof word === "string" && word && word !== "DND5E.Proficiency") aliases[word.toLowerCase()] = short;
  }
  return aliases;
}

export function getChanceWords() {
  return {
    success: localize("Chance.Success"),
    better: localize("Chance.Better"),
    successHint: localize("Chance.SuccessHint"),
    betterHint: localize("Chance.BetterHint"),
    dc: localize("Chance.Dc"),
    ac: localize("Chance.Ac"),
    difficulty: localize("Chance.Difficulty"),
    evasion: localize("Chance.Evasion"),
    defense: localize("Chance.Defense"),
    dualityHint: localize("Chance.DualityHint"),
    percent: localize("Chance.Percent"),
    under: localize("Chance.Under"),
    over: localize("Chance.Over")
  };
}

export function getTurningWords() {
  const degrees = (group) => ({
    criticalSuccess: localize(`Turning.${group}.CriticalSuccess`),
    success: localize(`Turning.${group}.Success`),
    failure: localize(`Turning.${group}.Failure`),
    criticalFailure: localize(`Turning.${group}.CriticalFailure`)
  });
  const reaction = game.i18n?.localize?.("DND5E.Reaction");
  return {
    moreHit: localize("Turning.MoreHit"),
    moreSuccess: localize("Turning.MoreSuccess"),
    lessMiss: localize("Turning.LessMiss"),
    lessFail: localize("Turning.LessFail"),
    onlyCrit: localize("Turning.OnlyCrit"),
    degreeMore: localize("Turning.DegreeMore"),
    degreeLess: localize("Turning.DegreeLess"),
    degreeFor: degrees("DegreeFor"),
    degreeWas: degrees("DegreeWas"),
    still: localize("Turning.Still"),
    inspiration: localize("Turning.Inspiration"),
    lucky: localize("Turning.Lucky"),
    reroll: localize("Turning.Reroll"),
    bardic: localize("Turning.Bardic"),
    heroPoint: localize("Turning.HeroPoint"),
    shield: localize("Turning.Shield"),
    reaction: reaction && reaction !== "DND5E.Reaction" ? reaction : "Reaction"
  };
}
