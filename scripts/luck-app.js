import { curvePoints, EXPECTED_AVERAGE, luckStats, mirrorRolls, mirrorStats, naturalsOfRoll, normalizeLuck, recordNaturals, sessionIsCurrent } from "./luck.js";
import { getModuleLanguage, localize, localizeSystemTranslation, MODULE_ID, SETTINGS } from "./settings.js";
import { countFeature } from "./usage.mjs";
import { renderTip } from "./tips.mjs";

// "My dice luck": the natural d20 results of a player against the expected 10.5. Each client keeps the numbers of its own
// rolls in its own user flag, so nobody needs extra permissions. A player opens only the own page, the GM sees a table of
// everybody and starts a new evening for all.

const FLAG = "luck";
let instance = null;
// One write after the other: a second roll may arrive before the first flag update came back
let queue = Promise.resolve();

// dsa-41: a low die is the good one. The flag holds mirrored numbers, the window shows the real ones with its own words.
function mirrored() {
  return game.system?.id === "dsa-41";
}

// Words of the window, the ones of the game system where it has its own
function word(key, data) {
  if (mirrored()) {
    const own = localizeSystemTranslation(`SRB.Dsa41.Luck.${key}`, data);
    if (own !== `SRB.Dsa41.Luck.${key}`) return own;
  }
  return localize(`Luck.${key}`, data);
}

function eveningStart() {
  try {
    return Number(game.settings.get(MODULE_ID, SETTINGS.LUCK_EVENING)) || 0;
  } catch {
    return 0;
  }
}

// Called for every new chat message. Only the client of the author counts, and only natural d20 results.
export function trackLuck(message, userId, rolls) {
  if (!game.user || userId !== game.user.id) return;
  const naturals = (Array.isArray(rolls) ? rolls : []).flatMap((roll) => naturalsOfRoll(roll, game.system?.id));
  if (!naturals.length) return;
  queue = queue
    .then(async () => {
      const current = game.user.getFlag(MODULE_ID, FLAG);
      const next = recordNaturals(current, naturals, { now: Date.now(), eveningStart: eveningStart(), messageId: message?.id ?? null });
      if (next.all.n === normalizeLuck(current).all.n) return;
      await game.user.setFlag(MODULE_ID, FLAG, next);
    })
    .catch((error) => console.warn(`${MODULE_ID} | The dice luck could not be saved`, error));
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
}

function fmt(value, digits = 1) {
  if (!Number.isFinite(value)) return "";
  try {
    return value.toLocaleString(getModuleLanguage(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  } catch {
    return value.toFixed(digits);
  }
}

// The numbers of one user: tonight (only while it still is tonight) and overall.
export function gatherLuck(user, now = Date.now()) {
  const data = normalizeLuck(user?.getFlag?.(MODULE_ID, FLAG));
  const current = sessionIsCurrent(data.session, now, eveningStart());
  const flip = mirrored() ? mirrorStats : (stats) => stats;
  const rolls = current ? data.session.rolls : [];
  return {
    id: user?.id,
    name: user?.name ?? "",
    isSelf: user?.id === game.user?.id,
    session: flip(luckStats(current ? data.session : null)),
    rolls: mirrored() ? mirrorRolls(rolls) : rolls,
    all: flip(luckStats(data.all))
  };
}

export function gatherAll(now = Date.now()) {
  const users = game.user?.isGM ? Array.from(game.users ?? []) : [game.user].filter(Boolean);
  return users.map((user) => gatherLuck(user, now));
}

function verdict(stats, mirror = false) {
  if (stats.n < 5) return word("Few");
  const difference = stats.difference;
  if (Math.abs(difference) < 0.5) return localize("Luck.Even");
  // dsa-41: the shown difference is the real one, below the average is the lucky side
  if (mirror) return word(difference < 0 ? "Lucky" : "Unlucky", { value: fmt(Math.abs(difference)) });
  return localize(difference > 0 ? "Luck.Above" : "Luck.Below", { value: fmt(Math.abs(difference)) });
}

function statBlock(title, stats, mirror = false) {
  const average = stats.n ? fmt(stats.average) : "·";
  return `<section class="srb-luck__block">
    <h3>${esc(title)}</h3>
    <div class="srb-luck__big">${esc(average)}</div>
    <div class="srb-luck__small">${esc(localize("Luck.Expected", { value: fmt(EXPECTED_AVERAGE) }))}</div>
    <dl>
      <dt>${esc(word("Rolls"))}</dt><dd>${stats.n}</dd>
      <dt>${esc(mirror ? word("Ones") : localize("Luck.Twenties"))}</dt><dd>${stats.c20} <span>${esc(localize("Luck.ExpectedCount", { value: fmt(stats.expected20) }))}</span></dd>
      <dt>${esc(mirror ? word("Twenties") : localize("Luck.Ones"))}</dt><dd>${stats.c1} <span>${esc(localize("Luck.ExpectedCount", { value: fmt(stats.expected1) }))}</span></dd>
    </dl>
  </section>`;
}

function curve(rolls) {
  const { points, mid } = curvePoints(rolls, 200, 48);
  if (!points) return "";
  return `<figure class="srb-luck__curve" aria-label="${esc(localize("Luck.Curve"))}">
    <svg viewBox="0 0 200 48" width="100%" height="48" preserveAspectRatio="none" role="img">
      <line x1="0" y1="${mid}" x2="200" y2="${mid}" stroke="currentColor" stroke-opacity="0.35" stroke-dasharray="3 3"></line>
      <polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></polyline>
    </svg>
    <figcaption>${esc(localize("Luck.Curve"))}</figcaption>
  </figure>`;
}

function table(rows, mirror = false) {
  const body = rows.map((row) => `<tr${row.isSelf ? " class=\"is-self\"" : ""}>
      <th scope="row">${esc(row.name)}</th>
      <td>${row.session.n}</td><td>${row.session.n ? esc(fmt(row.session.average)) : "·"}</td><td>${row.session.c20}</td><td>${row.session.c1}</td>
      <td>${row.all.n}</td><td>${row.all.n ? esc(fmt(row.all.average)) : "·"}</td><td>${row.all.c20}</td><td>${row.all.c1}</td>
    </tr>`).join("");
  return `<table class="srb-luck__table">
    <thead>
      <tr><th rowspan="2">${esc(localize("Luck.Player"))}</th><th colspan="4">${esc(localize("Luck.Tonight"))}</th><th colspan="4">${esc(localize("Luck.Overall"))}</th></tr>
      <tr><th>${esc(word("Rolls"))}</th><th>${esc(localize("Luck.AverageShort"))}</th><th>${mirror ? 1 : 20}</th><th>${mirror ? 20 : 1}</th><th>${esc(word("Rolls"))}</th><th>${esc(localize("Luck.AverageShort"))}</th><th>${mirror ? 1 : 20}</th><th>${mirror ? 20 : 1}</th></tr>
    </thead>
    <tbody>${body}</tbody>
  </table>`;
}

export function buildLuckHtml(rows, { isGM = false, mirror = mirrored() } = {}) {
  const own = rows.find((row) => row.isSelf) ?? rows[0] ?? gatherLuck(null);
  let html = `<div class="srb-luck">
    <p class="srb-luck__intro">${esc(mirror ? word(isGM ? "IntroGm" : "Intro") : localize(isGM ? "Luck.IntroGm" : "Luck.Intro"))}</p>
    <div class="srb-luck__blocks">${statBlock(localize("Luck.Tonight"), own.session, mirror)}${statBlock(localize("Luck.Overall"), own.all, mirror)}</div>
    ${curve(own.rolls)}
    <p class="srb-luck__verdict">${esc(verdict(own.session, mirror))}</p>`;
  if (isGM) {
    html += `${table(rows, mirror)}
    <div class="srb-luck__footer"><button type="button" data-action="newEvening"><i class="fa-solid fa-moon" inert></i> ${esc(localize("Luck.NewEvening"))}</button></div>`;
  }
  return `${html}</div>`;
}

let appClass = null;

function getAppClass() {
  if (appClass) return appClass;
  const { ApplicationV2 } = foundry.applications.api;
  appClass = class LuckWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "srb-luck",
      classes: ["srb-luck-window"],
      tag: "div",
      window: { icon: "fa-solid fa-clover", resizable: false },
      position: { width: 480, height: "auto" },
      actions: { newEvening: LuckWindow.#onNewEvening }
    };

    get title() {
      return localize("Luck.Title");
    }

    async _prepareContext() {
      return { rows: gatherAll(), isGM: Boolean(game.user?.isGM) };
    }

    async _renderHTML(context) {
      return buildLuckHtml(context.rows, { isGM: context.isGM });
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
    }

    // A "Did you know?" tip on top (the module has no main window, this is the one every player can open from a card)
    async _onRender(context, options) {
      await super._onRender?.(context, options);
      renderTip(this.element.querySelector(".window-content"), MODULE_ID, { app: this });
    }

    static async #onNewEvening() {
      if (!game.user?.isGM) return;
      await game.settings.set(MODULE_ID, SETTINGS.LUCK_EVENING, Date.now());
      ui.notifications?.info(localize("Luck.NewEveningDone"));
    }
  };
  return appClass;
}

export async function openLuck() {
  const Window = getAppClass();
  if (!instance || instance.constructor !== Window) instance = new Window();
  countFeature(MODULE_ID, "luckViewed");
  await instance.render({ force: true });
  // The frame keeps its title when the language changed while the window was open
  if (instance.window?.title) instance.window.title.textContent = instance.title;
  return instance;
}

// A flag or the evening changed: an open window shows the new numbers.
export function refreshLuckWindow() {
  if (instance?.rendered) void instance.render();
}
