// Sample windows (api.samples, contract in samples.mjs): chat cards with made-up rolls and the My dice luck window, so
// translators and testers see every text in its place without rolling a die first. Nothing here writes: the cards are
// chat messages that are never saved (rolls built from fixed results in memory), the luck window shows made-up numbers
// and its button does nothing, no usage counter counts (the renderer skips messages flagged as samples).
import { MODULE_ID, localize } from "./settings.js";
import { buildLuckHtml } from "./luck-app.js";
import { sampleCards, sampleLuckRows } from "./sample-data.js";
import { compactBreakdown, rollSignature, STORE_KEY, STORE_VERSION } from "./stored-breakdown.js";
import { openSampleHtml, sampleCast, sampleText } from "./samples.mjs";
import { tipListHtml } from "./tips.mjs";
import { customizerElement, fitPreview, readModel } from "./line-app.js";
import { sampleWords } from "./sample-words.js";

/** The flag that marks a message as a sample: the card renders like a real one but counts nothing. */
export const SAMPLE_FLAG = "sample";

const CARD_ID_PREFIX = "srbSample";

// A chat message that is never saved: real Roll objects from fixed results, the stored breakdown in the module flag.
function buildMessage(card, index) {
  const Roll = CONFIG.Dice.Roll ?? foundry.dice.Roll;
  const rolls = card.rolls.map((entry) => Roll.fromData(foundry.utils.deepClone(entry.data)));
  const speaker = sampleCast().find((member) => member.id === card.speaker);
  const stored = {
    v: STORE_VERSION,
    adapter: "dnd5e",
    lang: game.i18n?.lang ?? "en",
    rolls: rolls.map((roll, rollIndex) => ({ s: rollSignature(roll), b: compactBreakdown({ ...card.rolls[rollIndex].breakdown, rollIndex }) }))
  };
  const Message = getDocumentClass("ChatMessage");
  return new Message({
    _id: `${CARD_ID_PREFIX}${String(index).padStart(7, "0")}`,
    content: "",
    flavor: card.flavor,
    speaker: { alias: speaker?.name ?? sampleText("troll") },
    author: game.user.id,
    timestamp: Date.now(),
    rolls,
    flags: { [MODULE_ID]: { [SAMPLE_FLAG]: true, [STORE_KEY]: stored, ...(card.turning ? { sampleTurning: card.turning } : {}) } }
  });
}

// The panel is added a moment after the card is drawn (template render): wait for it, at most a few seconds.
async function waitForPanel(root, timeout = 3000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const panel = root.querySelector(".srb-breakdown");
    if (panel) return panel;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

async function cardBody(card, index, { hiddenFromPlayers = false } = {}) {
  const message = buildMessage(card, index);
  const rendered = typeof message.renderHTML === "function" ? await message.renderHTML() : (await message.getHTML())?.[0];
  const log = document.createElement("ol");
  log.className = "chat-log sephral-sample-chat";
  log.style.cssText = "list-style:none;margin:0;padding:0;";
  if (!rendered) return log;
  log.append(rendered);
  if (hiddenFromPlayers) {
    // What a player gets of a GM roll with the setting "Hide GM rolls from players": the total only
    rendered.classList.add("srb-gm-hidden", "srb-gm-no-crits");
    return log;
  }
  const panel = await waitForPanel(rendered);
  // The details element opens like the real one (the click on it works in a sample as well)
  if (panel && !panel.open) panel.open = true;
  return log;
}

function luckBody(profile, { isGM = false } = {}) {
  const own = sampleCast().find((member) => member.id === "ari");
  const rows = sampleLuckRows(profile, own?.player ?? "Lena");
  const wrapper = document.createElement("div");
  wrapper.innerHTML = buildLuckHtml(rows, { isGM, mirror: false });
  return wrapper;
}

/**
 * The sample windows of the module (api.samples).
 * @returns {{id: string, label: string, group: string, open: () => Promise<object>}[]}
 */
export function sampleWindows() {
  const chatGroup = localize("Sample.Chat");
  const luckGroup = localize("Sample.LuckGroup");
  const entries = [];
  const labels = {
    attack: "Sample.CardAttack",
    crit: "Sample.CardCrit",
    damage: "Sample.CardDamage",
    save: "Sample.CardSave",
    check: "Sample.CardCheck",
    two: "Sample.CardTwo",
    turning: "Sample.CardTurning",
    gm: "Sample.CardGm"
  };
  // The cards are built again on every render, so they follow the language while one types.
  sampleCards(sampleWords()).forEach((card, index) => {
    const label = localize(labels[card.id]);
    entries.push({
      id: `card-${card.id}`,
      label,
      group: chatGroup,
      open: () => openSampleHtml({
        moduleId: MODULE_ID,
        id: `card-${card.id}`,
        title: label,
        width: 380,
        classes: ["sephral-sample-chat-window"],
        body: () => cardBody(sampleCards(sampleWords())[index], index, { hiddenFromPlayers: Boolean(card.gm) })
      })
    });
  });
  const luck = (id, labelKey, profile, isGM) => {
    const label = localize(labelKey);
    entries.push({
      id,
      label,
      group: luckGroup,
      open: () => openSampleHtml({
        moduleId: MODULE_ID,
        id,
        title: localize("Luck.Title"),
        width: 480,
        classes: ["srb-luck-window"],
        body: () => luckBody(profile, { isGM })
      })
    });
  };
  // The window that customizes the short line, with a fixed choice (a click on it does nothing)
  const lineLabel = localize("Sample.LineApp");
  entries.push({
    id: "line-app",
    label: lineLabel,
    group: localize("Sample.LineGroup"),
    open: () => openSampleHtml({
      moduleId: MODULE_ID,
      id: "line-app",
      title: localize("LineApp.Title"),
      width: 520,
      classes: ["srb-line-window"],
      body: () => {
        const element = customizerElement(readModel({ sample: {
          isGM: true,
          scope: "table",
          follow: true,
          world: ["outcome", "margin", "chance", "sources", "crit", "turning"],
          own: [],
          options: { cardDisplay: "both", showChance: true, showTurning: true, turningMode: "owners", showUnknown: true, defaultExpanded: false, isGM: true }
        } }));
        // The preview is measured once it is in the window
        setTimeout(() => fitPreview(element), 0);
        return element;
      }
    })
  });
  // Every tip of the module as a list
  entries.push({
    id: "tips",
    label: localize("Sample.Tips"),
    group: localize("Sample.LineGroup"),
    open: () => openSampleHtml({ moduleId: MODULE_ID, id: "tips", title: localize("Sample.Tips"), body: () => tipListHtml(MODULE_ID) })
  });
  luck("luck-above", "Sample.LuckAbove", "above", false);
  luck("luck-below", "Sample.LuckBelow", "below", false);
  luck("luck-even", "Sample.LuckEven", "even", false);
  luck("luck-few", "Sample.LuckFew", "few", false);
  luck("luck-gm", "Sample.LuckGm", "above", true);
  return entries;
}
