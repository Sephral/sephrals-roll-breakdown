import { normalizeBreakdown } from "./adapter-registry.js";
import { MODULE_ID, getRenderOptions, hasOwnSettings, localize, openModuleSettings } from "./settings.js";
import { showsLine, showsToggleLabel } from "./summary-line.js";
import { attachLineHover } from "./line-hover.js";
import { availableParts, buildCardLine, DEFAULT_LINE_PARTS, lineHtml } from "./line-parts.js";
import { observeLine } from "./line-fit.js";
import { getChanceWords, getLineAliases, getLineWords, getTurningWords } from "./line-words.js";
import { describeChance, findTarget, resolveChance } from "./chance-target.js";
import { buildTurningPoints, TURNING_MODES } from "./turning-points.js";
import { naturalFromRoll } from "./luck.js";
import { getSpeakerActor } from "./roll-actors.js";
import { daggerheartHidesTargets } from "./daggerheart-targets.js";
import { dsaHidesValues } from "./dsa-targets.js";
import { openLuck } from "./luck-app.js";
import { countFeature } from "./usage.mjs";
import { tipUsed } from "./tips.mjs";

const TEMPLATE_PATH = `modules/${MODULE_ID}/templates/breakdown-panel.hbs`;

function sanitizeSourceLabel(label) {
  if (typeof label !== "string") return label ?? null;
  const normalized = label.replace(/^external module:\s*/i, "").trim();
  return normalized || null;
}

function decorateTerm(term, fallbackLabel = null) {
  const label = sanitizeSourceLabel(term.sourceLabel ?? fallbackLabel);
  return {
    ...term,
    label,
    detail: term.sourceDetail,
    tooltip: term.sourceDetail ?? null,
    notes: Array.isArray(term.notes) ? term.notes.filter((note) => typeof note === "string" && note.trim()) : [],
    muted: Boolean(term.muted)
  };
}

function getSections(breakdown, placement) {
  return breakdown.sections.filter((section) => section.placement === placement);
}

function formatSignedNumber(value) {
  if (!Number.isFinite(value)) return "0";
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

function decorateAdvantageAttribution(attribution, labels) {
  const typeLabels = {
    ADV: labels.advantage,
    DIS: labels.disadvantage,
    NOADV: labels.suppressedAdvantage,
    NODIS: labels.suppressedDisadvantage
  };

  return {
    label: attribution.displayName,
    typeLabel: typeLabels[attribution.type] ?? attribution.type,
    tooltip: attribution.source ?? null
  };
}

function getRootElement(html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  return null;
}

// What the current user may know: a monster's armor class is the GM's secret, a DC the system hides stays hidden.
// options.assumeGM: the sample line of the customizing window works with the numbers a GM knows
export function getChanceEnvironment(options = {}) {
  return {
    isGM: options.assumeGM ?? Boolean(game.user?.isGM),
    actorHasPlayerOwner: (uuid) => {
      try {
        return Boolean(globalThis.fromUuidSync?.(uuid)?.hasPlayerOwner);
      } catch {
        return false;
      }
    },
    pf2eShowsDcs: game.pf2e?.settings?.metagame?.dcs === true,
    daggerheartHidesTargets: daggerheartHidesTargets(),
    dsaSkipPrefixes: game.system?.id === "dsa-41" ? ["DSA.attackTarget", "DSA.zone"].map((key) => `${game.i18n.localize(key)}:`) : [],
    dsaHidesValues: game.system?.id === "dsa-41" && !options.assumeGM && dsaHidesValues()
  };
}

// options.systemId: the system the roll belongs to when it is not the one of the world (the sample line of the customizing window)
function buildChance(message, breakdown, rolls, options) {
  if (options.showChance === false) return null;
  const roll = Array.isArray(rolls) ? rolls[breakdown.rollIndex ?? 0] : null;
  if (!roll) return null;
  try {
    return describeChance(resolveChance({ roll, message, systemId: options.systemId ?? game.system?.id, env: getChanceEnvironment(options) }), getChanceWords());
  } catch (error) {
    console.warn(`${MODULE_ID} | The chance could not be worked out`, error);
    return null;
  }
}

// Hints about the state of a character only make sense while the roll is fresh: a card from last week does not offer a reroll.
const RESOURCE_MAX_AGE_MS = 10 * 60 * 1000;

function actorOfUuid(uuid) {
  if (!uuid) return null;
  try {
    const document = globalThis.fromUuidSync?.(uuid);
    return document?.actor ?? (document?.documentName === "Actor" ? document : null);
  } catch {
    return null;
  }
}

function isOwnedByViewer(actor) {
  try {
    return Boolean(actor && (actor.isOwner || actor.testUserPermission?.(game.user, "OWNER")));
  } catch {
    return false;
  }
}

// The turning points of one roll: a list of short lines for the panel, or null.
export function buildTurning(message, breakdown, rolls, options) {
  if (options.showTurning === false || options.turningMode === TURNING_MODES.OFF) return null;
  // A sample card (made-up data of a dnd5e roll) works in every world
  const sample = message?.flags?.[MODULE_ID]?.sample ? message.flags[MODULE_ID].sampleTurning ?? null : null;
  const systemId = sample ? "dnd5e" : options.systemId ?? game.system?.id;
  if (!["dnd5e", "pf2e", "sf2e"].includes(systemId)) return null;
  const roll = Array.isArray(rolls) ? rolls[breakdown.rollIndex ?? 0] : null;
  if (!roll) return null;
  try {
    const found = findTarget({ roll, message, systemId, env: getChanceEnvironment(options) });
    if (!found || found.skip || !Number.isFinite(found.value)) return null;
    if (systemId === "dnd5e" && found.rollType === "death") return null;
    const attack = systemId === "dnd5e" ? found.rollType === "attack" : /attack/.test(String(found.rollType ?? ""));
    const fresh = Boolean(sample) || Date.now() - Number(message.timestamp ?? 0) < RESOURCE_MAX_AGE_MS;
    const roller = fresh ? (sample?.roller ?? getSpeakerActor(message)) : null;
    const targetActor = fresh && attack && systemId === "dnd5e" ? (sample?.target ?? actorOfUuid(found.actor)) : null;
    const gm = Boolean(game.user?.isGM) || Boolean(sample);
    const result = buildTurningPoints({
      system: systemId,
      kind: attack ? "attack" : "check",
      total: Number(roll.total),
      natural: naturalFromRoll(roll),
      target: { value: found.value, known: found.known || Boolean(sample) },
      critFrom: found.critFrom ?? 20,
      fumble: found.fumble ?? 1,
      mode: options.turningMode,
      viewer: { isGM: gm, ownsRoller: Boolean(sample) || isOwnedByViewer(roller), ownsTarget: isOwnedByViewer(targetActor) },
      roller,
      targetActor,
      words: getTurningWords()
    });
    return result.lines.length ? result.lines : null;
  } catch (error) {
    console.warn(`${MODULE_ID} | The turning points could not be worked out`, error);
    return null;
  }
}

// What the parts of the short line need to know about one roll. The target number only comes with what the viewer may know
// (findTarget decides: the armor class of a monster is the GM's secret).
export function buildRollInput(message, breakdown, rolls, options, extras = {}) {
  const roll = Array.isArray(rolls) ? rolls[breakdown.rollIndex ?? 0] : null;
  const systemId = options.systemId ?? game.system?.id;
  let target = null;
  let attack = false;
  if (roll && (options.lineParts ?? []).some((part) => part === "outcome" || part === "margin")) {
    try {
      const found = findTarget({ roll, message, systemId, env: getChanceEnvironment(options) });
      if (found && !found.skip && Number.isFinite(found.value) && !(systemId === "dnd5e" && found.rollType === "death")) {
        target = found;
        attack = systemId === "dnd5e" ? found.rollType === "attack" : /attack/.test(String(found.rollType ?? ""));
      }
    } catch (error) {
      console.warn(`${MODULE_ID} | The target of the roll could not be found`, error);
    }
  }
  const total = Number(roll?.total);
  return {
    breakdown,
    system: systemId,
    total: Number.isFinite(total) ? total : breakdown.rollTotal,
    natural: roll ? naturalFromRoll(roll) : null,
    target,
    attack,
    chance: extras.chance && Number.isFinite(extras.chance.probability) ? { kind: extras.chance.kind, probability: extras.chance.probability } : null,
    turning: extras.turning ?? null
  };
}

// The line of a card: segments in a span, the plain text and the full list for the tooltip. Null without anything to say.
export function buildLineData(inputs, options) {
  const parts = availableParts(options.lineParts ?? DEFAULT_LINE_PARTS, { ...options, isGM: Boolean(game.user?.isGM) });
  const built = buildCardLine(inputs, parts, getLineWords(localize("Chat.RollLabel")), getLineAliases());
  return built ? { html: lineHtml(built), text: built.text, full: built.full } : null;
}

function buildTemplateData(message, rawBreakdowns, options, expanded, rolls = null) {
  const breakdowns = rawBreakdowns.map(normalizeBreakdown);
  const labels = {
    toggle: localize("Chat.Toggle"),
    rollLabel: localize("Chat.RollLabel"),
    status: localize("Chat.Status"),
    formula: localize("Chat.Formula"),
    dice: localize("Chat.Dice"),
    modifiers: localize("Chat.Modifiers"),
    computedTerms: localize("Chat.ComputedTerms"),
    unresolved: localize("Chat.Unresolved"),
    staticModifier: localize("Chat.StaticModifier"),
    rollTotal: localize("Chat.RollTotal"),
    possibleSources: localize("Chat.PossibleSources"),
    unknownModifier: localize("Chat.UnknownModifier"),
    unresolvedTerm: localize("Chat.UnresolvedTerm"),
    labeledSource: localize("Chat.LabeledSource"),
    derivedModifier: localize("Chat.DerivedModifier"),
    computedTerm: localize("Chat.ComputedTerm"),
    exactStatus: localize("Chat.StatusExact"),
    derivedStatus: localize("Chat.StatusDerived"),
    partialStatus: localize("Chat.StatusPartial"),
    none: localize("Chat.None"),
    advantageSection: localize("Chat.AdvantageSection"),
    advantage: localize("Chat.Advantage"),
    disadvantage: localize("Chat.Disadvantage"),
    normal: localize("Chat.Normal"),
    suppressedAdvantage: localize("Chat.SuppressedAdvantage"),
    suppressedDisadvantage: localize("Chat.SuppressedDisadvantage")
  };

  // The chance and the turning points of each roll: the panel shows them and the line may carry a part of them
  const extras = breakdowns.map((breakdown) => ({
    chance: buildChance(message, breakdown, rolls, options),
    turning: buildTurning(message, breakdown, rolls, options)
  }));
  const line = showsLine(options.cardDisplay)
    ? buildLineData(breakdowns.map((breakdown, index) => buildRollInput(message, breakdown, rolls, options, extras[index])), options)
    : null;

  return {
    messageId: message.id,
    expanded,
    line,
    lineHover: Boolean(line) && options.lineHover !== false,
    // Without a line the toggle always keeps its text, otherwise there would be nothing to click
    showToggleLabel: !line || showsToggleLabel(options.cardDisplay),
    labels,
    turningHint: localize("Turning.Hint"),
    settingsLabel: hasOwnSettings() ? localize("Chat.Settings") : null,
    lineEditLabel: localize("LineApp.Title"),
    luckLabel: localize("Luck.Title"),
    breakdowns: breakdowns.map((breakdown, index) => ({
      rollLabel: breakdown.title ?? (breakdowns.length > 1 ? `${labels.rollLabel} ${index + 1}` : null),
      formula: breakdown.formula,
      confidenceLabel:
        breakdown.sourceConfidence === "partial"
          ? labels.partialStatus
          : breakdown.sourceConfidence === "derived"
            ? labels.derivedStatus
            : labels.exactStatus,
      summaryPills: [
        breakdown.sourceSummary.labeledTermCount > 0 ? `${labels.labeledSource} ${breakdown.sourceSummary.labeledTermCount}` : null,
        breakdown.sourceSummary.derivedModifierCount > 0
          ? `${labels.derivedModifier} ${breakdown.sourceSummary.derivedModifierCount}`
          : null,
        breakdown.sourceSummary.computedTermCount > 0
          ? `${labels.computedTerm} ${breakdown.sourceSummary.computedTermCount}`
          : null,
        breakdown.sourceSummary.unresolvedTermCount > 0
          ? `${labels.unresolved} ${breakdown.sourceSummary.unresolvedTermCount}`
          : null
      ].filter(Boolean),
      diceTerms: breakdown.diceTerms.map((term) => decorateTerm(term)),
      modifiers: breakdown.modifiers.map((modifier) => decorateTerm(
        modifier,
        modifier.kind === "derived" ? labels.derivedModifier : options.showUnknown ? labels.unknownModifier : null
      )),
      computedTerms: breakdown.computedTerms.map((term) => decorateTerm(term, labels.computedTerm)),
      advantageContext: breakdown.advantageContext
        ? {
            stateLabel: labels[breakdown.advantageContext.state] ?? labels.normal,
            attributions: breakdown.advantageContext.attributions.map((attribution) => decorateAdvantageAttribution(attribution, labels))
          }
        : null,
      topSections: getSections(breakdown, "top"),
      bottomSections: getSections(breakdown, "bottom"),
      pills: breakdown.pills,
      unresolvedTerms: options.showUnknown
        ? breakdown.unresolvedTerms.map((term) => decorateTerm(term, labels.unresolvedTerm))
        : [],
      // an adapter can word the sum itself, when a part of it stays with the GM
      totalStaticModifierText: breakdown.staticModifierText ?? formatSignedNumber(breakdown.totalStaticModifier),
      rollTotalText: breakdown.rollTotal === null ? null : String(breakdown.rollTotal),
      chance: extras[index].chance,
      turning: extras[index].turning
    }))
  };
}

export class ChatCardRenderer {
  constructor() {
    // Open state per message id for this client session. A message has one panel that holds all of its rolls,
    // and every re-render (Midi-QOL updates, chat log refresh, popout) builds that panel anew.
    this.openPanels = new Map();
    // Messages whose line was counted already: a card is drawn again on every chat update
    this.countedLines = new Set();
    // Same for the hover preview: counted once per message and session
    this.countedHovers = new Set();
    // And the chance line
    this.countedChances = new Set();
    // And the turning points
    this.countedTurning = new Set();
  }

  async appendBreakdown(message, html, breakdowns, options, context = {}) {
    const root = getRootElement(html);
    const selector = `.srb-breakdown[data-message-id="${message.id}"]`;
    if (!root || root.querySelector(selector)) return false;

    const expanded = this.openPanels.get(message.id) ?? options.defaultExpanded;
    const templateData = buildTemplateData(message, breakdowns, options, expanded, context?.rolls ?? null);
    const render = globalThis.foundry?.applications?.handlebars?.renderTemplate ?? globalThis.renderTemplate;
    const markup = await render(TEMPLATE_PATH, templateData);

    // Checked again after the await: two render passes for the same card (system hook and core fallback) may overlap.
    if (root.querySelector(selector)) return false;
    const messageContent = root.querySelector(".message-content") ?? root;
    messageContent.insertAdjacentHTML("beforeend", markup);

    const panel = root.querySelector(selector);
    // A sample card (see sample-windows.js) counts nothing
    const isSample = Boolean(message?.flags?.[MODULE_ID]?.sample);
    panel?.addEventListener?.("toggle", () => this.openPanels.set(message.id, panel.open));
    // Counted on the click: the toggle event also fires for panels that are rendered open.
    if (!isSample && templateData.line && !this.countedLines.has(message.id)) {
      this.countedLines.add(message.id);
      countFeature(MODULE_ID, "lineShown");
    }
    if (!isSample && templateData.breakdowns.some((entry) => entry.chance) && !this.countedChances.has(message.id)) {
      this.countedChances.add(message.id);
      countFeature(MODULE_ID, "chanceShown");
    }
    if (!isSample && templateData.breakdowns.some((entry) => entry.turning) && !this.countedTurning.has(message.id)) {
      this.countedTurning.add(message.id);
      countFeature(MODULE_ID, "turningShown");
    }
    const lineElement = panel?.querySelector?.(".srb-breakdown__line");
    // One line: the segments with the lowest priority drop out when the room is short
    if (lineElement) observeLine(lineElement);
    let hover = null;
    if (templateData.lineHover && panel) {
      hover = attachLineHover(panel, {
        isEnabled: () => getRenderOptions().lineHover,
        onShown: () => {
          if (isSample || this.countedHovers.has(message.id)) return;
          this.countedHovers.add(message.id);
          countFeature(MODULE_ID, "lineHovered");
          tipUsed(MODULE_ID, "lineHovered");
        }
      });
    }
    // The turning point sign has a tip of its own: the preview of the whole breakdown does not open over it
    panel?.querySelector?.(".srb-seg--turning")?.addEventListener?.("pointerenter", () => hover?.dismiss());
    panel?.querySelector?.(".srb-breakdown__toggle")?.addEventListener?.("click", (event) => {
      if (panel.open || isSample) return;
      countFeature(MODULE_ID, "panelOpened");
      tipUsed(MODULE_ID, "panelOpened");
      if (event?.target?.closest?.(".srb-breakdown__line")) countFeature(MODULE_ID, "lineClicked");
    });
    panel?.querySelector?.(".srb-breakdown__settings")?.addEventListener?.("click", (event) => {
      event.preventDefault();
      if (isSample) return;
      countFeature(MODULE_ID, "panelSettings");
      void openModuleSettings();
    });
    panel?.querySelector?.(".srb-breakdown__lineedit")?.addEventListener?.("click", (event) => {
      event.preventDefault();
      if (isSample) return;
      void import("./line-app.js").then((module) => module.openLineApp());
    });
    panel?.querySelector?.(".srb-breakdown__luck")?.addEventListener?.("click", (event) => {
      event.preventDefault();
      void openLuck();
    });
    return true;
  }
}