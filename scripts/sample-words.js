// The labels of the made-up sources in the language of Foundry (the dnd5e words where the system has them), shared by the
// sample windows and the preview of the line window.
import { localize } from "./settings.js";
import { sampleText } from "./samples.mjs";

// The labels of the made-up sources.
export function sampleWords() {
  // The words come from the module's own texts: dnd5e has no translation for some of the languages the module has
  const dex = localize("Sample.Dexterity");
  const skill = localize("Sample.Perception");
  return {
    strength: localize("Sample.Strength"),
    dexterity: dex,
    wisdom: localize("Sample.Wisdom"),
    intelligence: localize("Sample.Intelligence"),
    proficiency: localize("Sample.Proficiency"),
    expertise: localize("Sample.Expertise"),
    cover: localize("Sample.Cover"),
    coverDetail: localize("Sample.CoverDetail"),
    weapon: sampleText("longsword"),
    weaponBonus: `${sampleText("longsword")} +1`,
    bow: sampleText("shortbow"),
    bless: localize("Sample.Bless"),
    help: localize("Sample.Help"),
    fireBrand: localize("Sample.FireBrand"),
    poisoned: localize("Sample.Poisoned"),
    darkness: localize("Sample.Darkness"),
    critNote: localize("Sample.CritNote"),
    critRange: localize("Sample.CritRange", { range: "19–20" }),
    critRangeHint: localize("Sample.CritRangeHint"),
    attackRoll: localize("Sample.AttackRoll"),
    damageRoll: localize("Sample.DamageRoll"),
    saveRoll: localize("Sample.SaveRoll", { ability: dex }),
    checkRoll: localize("Sample.CheckRoll", { skill }),
    proficiencyDetail: localize("Sample.ProficiencyDetail")
  };
}

