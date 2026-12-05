// The window "Customize the short line": which parts the one line on a roll card shows, with a live preview built from the
// sample cards. The GM sets the default of the table, everybody can follow it or choose their own parts.
import { getRenderOptions, localize, MODULE_ID, SETTINGS } from "./settings.js";
import {
  availableParts,
  DEFAULT_LINE_PARTS,
  LINE_PARTS,
  parseLineParts,
  serializeLineParts,
  togglePart,
  unavailableReason
} from "./line-parts.js";
import { observeLine } from "./line-fit.js";
import { buildLineData, buildRollInput, buildTurning, getChanceEnvironment } from "./chat-card-renderer.js";
import { describeChance, resolveChance } from "./chance-target.js";
import { normalizeBreakdown } from "./adapter-registry.js";
import { sampleCards } from "./sample-data.js";
import { sampleWords } from "./sample-words.js";
import { showsToggleLabel } from "./summary-line.js";
import { countFeature } from "./usage.mjs";
import { tipUsed } from "./tips.mjs";

// The width of a chat card line in the preview, in pixels
export const PREVIEW_WIDTHS = Object.freeze({ narrow: 230, normal: 290, wide: 390 });
const PREVIEW_CARDS = Object.freeze({ attack: "Sample.CardAttack", crit: "Sample.CardCrit", save: "Sample.CardSave", damage: "Sample.CardDamage", turning: "Sample.CardTurning" });

let instance = null;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
}

function read(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key);
  } catch {
    return fallback;
  }
}

/**
 * What the window shows. Reads the settings, or takes a fixed model (the sample window).
 * scope "table": the default of the table (GM only), "me": the own choice.
 */
export function readModel({ scope = null, width = "normal", sample = null } = {}) {
  if (sample) return { ...sample, width, sample: true };
  const isGM = Boolean(game.user?.isGM);
  const defaults = serializeLineParts(DEFAULT_LINE_PARTS);
  const world = parseLineParts(read(SETTINGS.LINE_PARTS, defaults));
  const follow = read(SETTINGS.LINE_FOLLOW, true) !== false;
  const own = parseLineParts(read(SETTINGS.LINE_OWN, serializeLineParts(world)), world);
  const chosen = isGM && scope === "table" ? "table" : "me";
  const render = getRenderOptions();
  return { isGM, scope: chosen, follow, world, own, width, options: { ...render, isGM } };
}

function editedParts(model) {
  if (model.scope === "table") return model.world;
  return model.follow ? model.world : model.own;
}

function previewEntries(model) {
  const Roll = CONFIG.Dice?.Roll ?? foundry.dice.Roll;
  const parts = editedParts(model);
  const options = { ...model.options, lineParts: parts, systemId: "dnd5e", assumeGM: true };
  const words = sampleWords();
  const wanted = Object.keys(PREVIEW_CARDS);
  return sampleCards(words).filter((card) => wanted.includes(card.id)).sort((a, b) => wanted.indexOf(a.id) - wanted.indexOf(b.id)).map((card) => {
    const rolls = card.rolls.map((entry) => Roll.fromData(foundry.utils.deepClone(entry.data)));
    const message = { id: `srbPreview-${card.id}`, timestamp: Date.now(), blind: false, whisper: [], flags: { [MODULE_ID]: { sample: true, ...(card.turning ? { sampleTurning: card.turning } : {}) } } };
    const breakdowns = card.rolls.map((entry, index) => normalizeBreakdown({ ...foundry.utils.deepClone(entry.breakdown), rollIndex: index }));
    return { id: card.id, label: localize(PREVIEW_CARDS[card.id]), line: buildLineData(breakdowns.map((breakdown, index) => buildRollInput(message, breakdown, rolls, options, previewExtras(message, breakdown, rolls, options))), options) };
  });
}

// Chance and turning points of a sample roll, worked out like on a real card
function previewExtras(message, breakdown, rolls, options) {
  const roll = rolls[breakdown.rollIndex ?? 0];
  let chance = null;
  try {
    chance = describeChance(resolveChance({ roll, message, systemId: "dnd5e", env: getChanceEnvironment(options) }), {});
  } catch {
    chance = null;
  }
  return { chance, turning: buildTurning(message, breakdown, rolls, options) };
}

function partRows(model) {
  const parts = editedParts(model);
  const disabledAll = model.scope === "me" && model.follow;
  return LINE_PARTS.map((id) => {
    const reason = unavailableReason(id, { ...model.options, isGM: model.options.isGM });
    const checked = parts.includes(id);
    const disabled = disabledAll || Boolean(reason) || model.sample === true;
    return `<label class="srb-line-app__part${reason ? " is-unavailable" : ""}" data-part="${id}">
      <input type="checkbox" data-part-toggle="${id}"${checked ? " checked" : ""}${disabled && !model.sample ? " disabled" : ""}>
      <span class="srb-line-app__text"><span class="srb-line-app__name">${esc(localize(`LineApp.Part.${id}.Name`))}</span>
      <span class="srb-line-app__hint">${esc(reason ? localize(`LineApp.Reason.${reason}`) : localize(`LineApp.Part.${id}.Hint`))}</span></span>
    </label>`;
  }).join("");
}

function previewHtml(model) {
  const showLabel = showsToggleLabel(model.options.cardDisplay);
  const toggle = esc(localize("Chat.Toggle"));
  const width = PREVIEW_WIDTHS[model.width] ?? PREVIEW_WIDTHS.normal;
  const items = previewEntries(model).map((entry) => {
    const inner = entry.line
      ? `<div class="srb-breakdown srb-breakdown--with-line"><div class="srb-breakdown__toggle"><span class="srb-breakdown__line">${entry.line.html}</span>${showLabel ? `<span class="srb-breakdown__toggle-label">${toggle}</span>` : ""}</div></div>`
      : `<div class="srb-breakdown srb-breakdown--with-line"><div class="srb-breakdown__toggle"><span class="srb-breakdown__toggle-label">${toggle}</span></div></div>`;
    return `<div class="srb-line-app__sample"><div class="srb-line-app__caption">${esc(entry.label)}</div><div class="srb-line-app__card" style="width:${width}px">${inner}</div></div>`;
  }).join("");
  const widthButtons = Object.keys(PREVIEW_WIDTHS).map((key) => `<button type="button" data-width="${key}" class="${model.width === key ? "is-active" : ""}" aria-pressed="${model.width === key}">${esc(localize(`LineApp.Width.${key}`))}</button>`).join("");
  return `<section class="srb-line-app__preview">
    <header><h3>${esc(localize("LineApp.Preview"))}</h3><div class="srb-line-app__widths" role="group" aria-label="${esc(localize("LineApp.Width.Label"))}">${widthButtons}</div></header>
    <div class="srb-line-app__samples">${items}</div>
    <p class="srb-line-app__note">${esc(localize("LineApp.PreviewNote"))}</p>
  </section>`;
}

export function buildCustomizerHtml(model) {
  const scopes = model.isGM
    ? `<div class="srb-line-app__scope" role="group">
        <button type="button" data-scope="table" class="${model.scope === "table" ? "is-active" : ""}" aria-pressed="${model.scope === "table"}">${esc(localize("LineApp.Scope.Table"))}</button>
        <button type="button" data-scope="me" class="${model.scope === "me" ? "is-active" : ""}" aria-pressed="${model.scope === "me"}">${esc(localize("LineApp.Scope.Me"))}</button>
      </div>`
    : "";
  const follow = model.scope === "me"
    ? `<label class="srb-line-app__follow"><input type="checkbox" data-follow${model.follow ? " checked" : ""}> <span>${esc(localize(model.isGM ? "LineApp.FollowGm" : "LineApp.Follow"))}</span></label>`
    : `<p class="srb-line-app__scopehint">${esc(localize("LineApp.TableHint"))}</p>`;
  return `<div class="srb-line-app">
    <p class="srb-line-app__intro">${esc(localize("LineApp.Intro"))}</p>
    ${scopes}
    ${follow}
    <div class="srb-line-app__parts">${partRows(model)}</div>
    ${previewHtml(model)}
    <div class="srb-line-app__footer"><button type="button" data-action="reset"><i class="fa-solid fa-rotate-left" inert></i> ${esc(localize("LineApp.Reset"))}</button></div>
  </div>`;
}

/** The window body as an element, fitted (the sample window and the real one use it). */
export function customizerElement(model) {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = buildCustomizerHtml(model);
  return wrapper;
}

export function fitPreview(root) {
  root?.querySelectorAll?.(".srb-line-app__card .srb-breakdown__line").forEach((line) => observeLine(line));
}

async function save(key, value) {
  await game.settings.set(MODULE_ID, key, value);
  countFeature(MODULE_ID, "lineCustomized");
  tipUsed(MODULE_ID, "lineCustomized");
}

let appClass = null;

function getAppClass() {
  if (appClass) return appClass;
  const { ApplicationV2 } = foundry.applications.api;
  appClass = class LineWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "srb-line-app",
      classes: ["srb-line-window"],
      tag: "div",
      window: { icon: "fa-solid fa-sliders", resizable: false },
      position: { width: 520, height: "auto" }
    };

    scope = game.user?.isGM ? "table" : "me";
    width = "normal";
    focusKey = null;

    get title() {
      return localize("LineApp.Title");
    }

    async _prepareContext() {
      return readModel({ scope: this.scope, width: this.width });
    }

    async _renderHTML(context) {
      return buildCustomizerHtml(context);
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
    }

    async _onRender(context, options) {
      await super._onRender?.(context, options);
      const root = this.element.querySelector(".window-content");
      if (!root) return;
      fitPreview(root);
      if (this.focusKey) {
        const target = root.querySelector(this.focusKey);
        if (target) {
          target.focus();
          this.focusKey = null;
        }
      }
      root.onclick = (event) => void this.#click(event);
      root.onchange = (event) => void this.#change(event);
    }

    async #click(event) {
      const button = event.target.closest?.("button");
      if (!button) return;
      const model = readModel({ scope: this.scope, width: this.width });
      if (button.dataset.scope) {
        this.scope = button.dataset.scope === "table" && game.user?.isGM ? "table" : "me";
        this.focusKey = `[data-scope="${this.scope}"]`;
      } else if (button.dataset.width) {
        this.width = button.dataset.width;
        this.focusKey = `[data-width="${this.width}"]`;
      } else if (button.dataset.action === "reset") {
        this.focusKey = "[data-action=\"reset\"]";
        if (model.scope === "table") await save(SETTINGS.LINE_PARTS, serializeLineParts(DEFAULT_LINE_PARTS));
        else await save(SETTINGS.LINE_FOLLOW, true);
      } else {
        return;
      }
      await this.render();
    }

    async #change(event) {
      const input = event.target;
      const model = readModel({ scope: this.scope, width: this.width });
      // The focus goes back to the control after the window drew itself again (the setting draws it once as well)
      if (input.matches?.("[data-follow]")) {
        this.focusKey = "[data-follow]";
        // Leaving the table's choice starts from what it is now
        if (!input.checked) await game.settings.set(MODULE_ID, SETTINGS.LINE_OWN, serializeLineParts(model.world));
        await save(SETTINGS.LINE_FOLLOW, input.checked);
      } else if (input.matches?.("[data-part-toggle]")) {
        const id = input.dataset.partToggle;
        this.focusKey = `[data-part-toggle="${id}"]`;
        const next = togglePart(editedParts(model), id, input.checked);
        await save(model.scope === "table" ? SETTINGS.LINE_PARTS : SETTINGS.LINE_OWN, serializeLineParts(next));
      } else {
        return;
      }
      await this.render();
    }
  };
  return appClass;
}

export async function openLineApp() {
  const Window = getAppClass();
  if (!instance || instance.constructor !== Window) instance = new Window();
  await instance.render({ force: true });
  // The frame keeps its title when the language changed while the window was open
  if (instance.window?.title) instance.window.title.textContent = instance.title;
  return instance;
}

// A setting changed elsewhere: an open window shows the new state.
export function refreshLineApp() {
  if (instance?.rendered) void instance.render();
}

export const __test__ = { editedParts, availableParts };
