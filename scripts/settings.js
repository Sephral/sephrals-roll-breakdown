import { registerDebugMenu } from "./debug-file.mjs";
import { refreshLuckWindow } from "./luck-app.js";
import { DEFAULT_TURNING_MODE, TURNING_MODES, normalizeTurningMode } from "./turning-points.js";
import { CARD_DISPLAY, DEFAULT_CARD_DISPLAY, normalizeCardDisplay } from "./summary-line.js";
import { DEFAULT_LINE_PARTS, parseLineParts, serializeLineParts } from "./line-parts.js";

export const MODULE_ID = "sephrals-roll-breakdown";

export const SETTINGS = {
  UI_LANGUAGE: "uiLanguage",
  ENABLED: "enabled",
  CARD_DISPLAY: "cardDisplay",
  LINE_HOVER: "lineHover",
  // The parts of the short line: the world default, whether this user follows it, and the user's own choice
  LINE_PARTS: "lineParts",
  LINE_FOLLOW: "lineFollow",
  LINE_OWN: "lineOwn",
  LOOK: "look",
  SHOW_CHANCE: "showChance",
  TURNING_POINTS: "turningPoints",
  SHOW_TURNING: "showTurning",
  LUCK_EVENING: "luckEvening",
  DEFAULT_EXPANDED: "defaultExpanded",
  VISIBILITY: "visibility",
  HIDE_NPC_ROLLS: "hideNpcRolls",
  GM_ROLL_PRIVACY: "gmRollPrivacy",
  GM_ROLL_PUBLIC: "gmRollPublic",
  GM_ROLL_PRIVATE: "gmRollPrivate",
  GM_ROLL_CRITS: "gmRollCrits",
  SHOW_UNKNOWN: "showUnknown",
  DEBUG: "debug",
  ACKNOWLEDGED_VERSIONS: "acknowledgedVersions",
  // Replaced by VISIBILITY. Still registered (hidden) so stored values stay readable for the migration.
  PLAYERS_VISIBLE: "playersVisible",
  GM_ONLY: "gmOnly"
};

export const VISIBILITY_MODES = Object.freeze({
  GM: "gm",
  OWNERS: "owners",
  ALL: "all"
});

// Which GM rolls players see without formula and dice, or not at all
export const GM_ROLL_MODES = Object.freeze({
  OFF: "off",
  NPC: "npc",
  ALL: "all"
});

const SUPPORTED_UI_LANGUAGES = Object.freeze(["en", "de"]);
const DEFAULT_UI_LANGUAGE = "en";
const moduleTranslationLoads = new Map();
const moduleTranslationData = new Map();
const systemTranslationLoads = new Map();
const systemTranslationData = new Map();

async function fetchTranslations(path) {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

function getRegisteredSettingValue(settingKey, fallback) {
  const fullKey = `${MODULE_ID}.${settingKey}`;
  if (!game?.settings?.settings?.has(fullKey)) return fallback;

  try {
    return game.settings.get(MODULE_ID, settingKey);
  } catch {
    return fallback;
  }
}

export function normalizeUiLanguage(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return DEFAULT_UI_LANGUAGE;
  if (SUPPORTED_UI_LANGUAGES.includes(normalized)) return normalized;

  const baseLanguage = normalized.split(/[-_.]/)[0];
  return SUPPORTED_UI_LANGUAGES.includes(baseLanguage) ? baseLanguage : DEFAULT_UI_LANGUAGE;
}

export function getPreferredLanguage() {
  return getRegisteredSettingValue(SETTINGS.UI_LANGUAGE, "default");
}

function getRequestedLanguage(preferredLanguage = getPreferredLanguage()) {
  if (SUPPORTED_UI_LANGUAGES.includes(preferredLanguage)) return preferredLanguage;
  return String(game.i18n?.lang ?? DEFAULT_UI_LANGUAGE).trim().toLowerCase() || DEFAULT_UI_LANGUAGE;
}

export function getModuleLanguage(preferredLanguage = getPreferredLanguage()) {
  if (SUPPORTED_UI_LANGUAGES.includes(preferredLanguage)) return preferredLanguage;
  return normalizeUiLanguage(game.i18n?.lang);
}

function getTranslationCacheKey(preferredLanguage = getPreferredLanguage()) {
  return getRequestedLanguage(preferredLanguage);
}

function getTranslationLanguages(preferredLanguage = getPreferredLanguage()) {
  const requestedLanguage = getRequestedLanguage(preferredLanguage);
  const normalizedLanguage = normalizeUiLanguage(requestedLanguage);

  return [...new Set(
    normalizedLanguage === "en"
      ? ["en", requestedLanguage]
      : ["en", requestedLanguage, normalizedLanguage]
  )];
}

export async function ensureModuleTranslationsLoaded(language = getModuleLanguage()) {
  const cacheKey = getTranslationCacheKey(language);
  if (moduleTranslationLoads.has(cacheKey)) return moduleTranslationLoads.get(cacheKey);

  const promise = (async () => {
    const translations = {};
    for (const currentLanguage of getTranslationLanguages(language)) {
      Object.assign(translations, await fetchTranslations(`modules/${MODULE_ID}/lang/${currentLanguage}.json`) ?? {});
    }

    moduleTranslationData.set(cacheKey, translations);
    return translations;
  })();

  moduleTranslationLoads.set(cacheKey, promise);
  return promise;
}

function getSystemTranslationLanguages() {
  return getTranslationLanguages();
}

// Systems that share the texts of another one (Starfinder 2e runs on the PF2e engine)
const SYSTEM_TRANSLATION_ALIASES = Object.freeze({ sf2e: "pf2e" });

function getTranslationSystemId() {
  const systemId = String(game.system?.id ?? "").trim();
  return SYSTEM_TRANSLATION_ALIASES[systemId] ?? systemId;
}

export async function ensureSystemTranslationsLoaded() {
  const systemId = getTranslationSystemId();
  if (!systemId) return;

  const cacheKey = `${systemId}:${getTranslationCacheKey()}`;
  if (systemTranslationLoads.has(cacheKey)) return systemTranslationLoads.get(cacheKey);

  const promise = (async () => {
    const translations = {};
    for (const language of getSystemTranslationLanguages()) {
      Object.assign(translations, await fetchTranslations(`modules/${MODULE_ID}/lang/${systemId}_${language}.json`) ?? {});
    }

    systemTranslationData.set(cacheKey, translations);
    return translations;
  })();

  systemTranslationLoads.set(cacheKey, promise);
  return promise;
}

function formatSystemTranslation(template, data) {
  if (!data) return template;
  return template.replace(/\{(\w+)\}/g, (match, token) => {
    const value = data[token];
    return value === undefined || value === null ? match : String(value);
  });
}

export function localizeSystemTranslation(key, data) {
  const systemId = getTranslationSystemId();
  const cacheKey = `${systemId}:${getTranslationCacheKey()}`;
  const translations = systemTranslationData.get(cacheKey);
  const template = translations?.[key];
  if (typeof template !== "string") return key;
  return formatSystemTranslation(template, data);
}

function formatModuleTranslation(template, data) {
  if (!data) return template;
  return template.replace(/\{(\w+)\}/g, (match, token) => {
    const value = data[token];
    return value === undefined || value === null ? match : String(value);
  });
}

// Rendering the chat log does not redraw its messages, so messages that show a panel are rendered again.
function refreshLocalizedUi() {
  ui?.chat?.render?.(true);
  const panels = globalThis.document?.querySelectorAll?.(".srb-breakdown[data-message-id]") ?? [];
  const messageIds = new Set(Array.from(panels, (panel) => panel?.dataset?.messageId).filter(Boolean));
  for (const messageId of messageIds) {
    const message = game.messages?.get?.(messageId);
    if (message) void ui?.chat?.updateMessage?.(message);
  }
}

// The messages that are in the chat log are drawn again, so a changed world setting applies to them right away.
function refreshChatMessages() {
  const elements = globalThis.document?.querySelectorAll?.(".chat-message[data-message-id]") ?? [];
  const messageIds = new Set(Array.from(elements, (element) => element?.dataset?.messageId).filter(Boolean));
  for (const messageId of messageIds) {
    const message = game.messages?.get?.(messageId);
    if (message) void ui?.chat?.updateMessage?.(message);
  }
}

// The look of the breakdown on chat cards: "chat" takes the colours of the card around it (light or dark), "classic"
// keeps the light parchment panel of earlier versions.
export const LOOKS = Object.freeze({ CHAT: "chat", CLASSIC: "classic" });

export function applyLook(value) {
  const body = globalThis.document?.body;
  if (!body?.classList) return;
  const classic = value === LOOKS.CLASSIC;
  body.classList.toggle("srb-look-classic", classic);
  body.classList.toggle("srb-look-chat", !classic);
}

function registerBooleanSetting(key, nameKey, hintKey, defaultValue, scope = "client", onChange = undefined) {
  game.settings.register(MODULE_ID, key, {
    name: localize(nameKey),
    hint: localize(hintKey),
    scope,
    config: true,
    type: Boolean,
    default: defaultValue,
    ...(onChange ? { onChange } : {})
  });
}

export function registerSettings() {
  game.settings.register(MODULE_ID, SETTINGS.UI_LANGUAGE, {
    name: game.i18n.localize("SRB.Settings.Language.Name"),
    hint: game.i18n.localize("SRB.Settings.Language.Hint"),
    scope: "client",
    config: true,
    type: String,
    default: "default",
    choices: {
      default: game.i18n.localize("SRB.Language.Default"),
      de: game.i18n.localize("SRB.Language.De"),
      en: game.i18n.localize("SRB.Language.En")
    },
    onChange: () => {
      return Promise.all([ensureModuleTranslationsLoaded(), ensureSystemTranslationsLoaded()]).then(() => refreshLocalizedUi());
    }
  });

  registerBooleanSetting(SETTINGS.ENABLED, "Settings.Enabled.Name", "Settings.Enabled.Hint", true);
  game.settings.register(MODULE_ID, SETTINGS.CARD_DISPLAY, {
    name: localize("Settings.CardDisplay.Name"),
    hint: localize("Settings.CardDisplay.Hint"),
    scope: "client",
    config: true,
    type: String,
    default: DEFAULT_CARD_DISPLAY,
    choices: {
      [CARD_DISPLAY.LINE]: localize("CardDisplay.Line"),
      [CARD_DISPLAY.BOTH]: localize("CardDisplay.Both"),
      [CARD_DISPLAY.PANEL]: localize("CardDisplay.Panel")
    },
    onChange: refreshChatMessages
  });
  const defaultParts = serializeLineParts(DEFAULT_LINE_PARTS);
  // The cards show the new line and an open window of the line shows the new state (it is loaded only once somebody opens it)
  const lineChanged = () => {
    refreshChatMessages();
    void import("./line-app.js").then((module) => module.refreshLineApp()).catch(() => {});
  };
  game.settings.register(MODULE_ID, SETTINGS.LINE_PARTS, { scope: "world", config: false, type: String, default: defaultParts, onChange: lineChanged });
  game.settings.register(MODULE_ID, SETTINGS.LINE_FOLLOW, { scope: "client", config: false, type: Boolean, default: true, onChange: lineChanged });
  game.settings.register(MODULE_ID, SETTINGS.LINE_OWN, { scope: "client", config: false, type: String, default: defaultParts, onChange: lineChanged });
  registerBooleanSetting(SETTINGS.LINE_HOVER, "Settings.LineHover.Name", "Settings.LineHover.Hint", true, "client", refreshChatMessages);
  game.settings.register(MODULE_ID, SETTINGS.LOOK, {
    name: localize("Settings.Look.Name"),
    hint: localize("Settings.Look.Hint"),
    scope: "client",
    config: true,
    type: String,
    default: LOOKS.CHAT,
    choices: { [LOOKS.CHAT]: localize("Look.Chat"), [LOOKS.CLASSIC]: localize("Look.Classic") },
    onChange: (value) => applyLook(value)
  });
  applyLook(getRegisteredSettingValue(SETTINGS.LOOK, LOOKS.CHAT));
  registerBooleanSetting(SETTINGS.SHOW_CHANCE, "Settings.ShowChance.Name", "Settings.ShowChance.Hint", true, "client", refreshChatMessages);
  game.settings.register(MODULE_ID, SETTINGS.TURNING_POINTS, {
    name: localize("Settings.TurningPoints.Name"),
    hint: localize("Settings.TurningPoints.Hint"),
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_TURNING_MODE,
    choices: {
      [TURNING_MODES.OFF]: localize("TurningPoints.Off"),
      [TURNING_MODES.GM]: localize("TurningPoints.Gm"),
      [TURNING_MODES.OWNERS]: localize("TurningPoints.Owners")
    },
    onChange: refreshChatMessages
  });
  registerBooleanSetting(SETTINGS.SHOW_TURNING, "Settings.ShowTurning.Name", "Settings.ShowTurning.Hint", true, "client", refreshChatMessages);
  game.settings.register(MODULE_ID, SETTINGS.LUCK_EVENING, { scope: "world", config: false, type: Number, default: 0, onChange: () => refreshLuckWindow() });
  registerBooleanSetting(SETTINGS.DEFAULT_EXPANDED, "Settings.DefaultExpanded.Name", "Settings.DefaultExpanded.Hint", false);
  game.settings.register(MODULE_ID, SETTINGS.VISIBILITY, {
    name: localize("Settings.Visibility.Name"),
    hint: localize("Settings.Visibility.Hint"),
    scope: "world",
    config: true,
    type: String,
    default: VISIBILITY_MODES.ALL,
    choices: {
      [VISIBILITY_MODES.GM]: localize("Visibility.Gm"),
      [VISIBILITY_MODES.OWNERS]: localize("Visibility.Owners"),
      [VISIBILITY_MODES.ALL]: localize("Visibility.All")
    }
  });
  registerBooleanSetting(SETTINGS.HIDE_NPC_ROLLS, "Settings.HideNpcRolls.Name", "Settings.HideNpcRolls.Hint", true, "world");
  game.settings.register(MODULE_ID, SETTINGS.GM_ROLL_PRIVACY, {
    name: localize("Settings.GmRollPrivacy.Name"),
    hint: localize("Settings.GmRollPrivacy.Hint"),
    scope: "world",
    config: true,
    type: String,
    default: GM_ROLL_MODES.OFF,
    choices: {
      [GM_ROLL_MODES.OFF]: localize("GmRollPrivacy.Off"),
      [GM_ROLL_MODES.NPC]: localize("GmRollPrivacy.Npc"),
      [GM_ROLL_MODES.ALL]: localize("GmRollPrivacy.All")
    },
    onChange: refreshChatMessages
  });
  registerBooleanSetting(SETTINGS.GM_ROLL_PUBLIC, "Settings.GmRollPublic.Name", "Settings.GmRollPublic.Hint", true, "world", refreshChatMessages);
  registerBooleanSetting(SETTINGS.GM_ROLL_PRIVATE, "Settings.GmRollPrivate.Name", "Settings.GmRollPrivate.Hint", true, "world", refreshChatMessages);
  registerBooleanSetting(SETTINGS.GM_ROLL_CRITS, "Settings.GmRollCrits.Name", "Settings.GmRollCrits.Hint", true, "world", refreshChatMessages);
  registerBooleanSetting(SETTINGS.SHOW_UNKNOWN, "Settings.ShowUnknown.Name", "Settings.ShowUnknown.Hint", true);
  registerBooleanSetting(SETTINGS.DEBUG, "Settings.Debug.Name", "Settings.Debug.Hint", false);

  for (const [key, defaultValue] of [[SETTINGS.PLAYERS_VISIBLE, true], [SETTINGS.GM_ONLY, false]]) {
    game.settings.register(MODULE_ID, key, { scope: "world", config: false, type: Boolean, default: defaultValue });
  }
  game.settings.register(MODULE_ID, SETTINGS.ACKNOWLEDGED_VERSIONS, { scope: "client", config: false, type: String, default: "" });

  // The unit tests register the settings without Foundry's application classes.
  if (!globalThis.foundry?.applications?.api || typeof game.settings.registerMenu !== "function") return;
  game.settings.registerMenu(MODULE_ID, "lineParts", {
    name: localize("LineApp.MenuName"),
    label: localize("LineApp.Open"),
    hint: localize("LineApp.MenuHint"),
    icon: "fa-solid fa-sliders",
    type: class RollBreakdownLineMenu extends foundry.applications.api.ApplicationV2 {
      async render() {
        const { openLineApp } = await import("./line-app.js");
        await openLineApp();
        return this;
      }
    },
    restricted: false
  });
  game.settings.registerMenu(MODULE_ID, "luck", {
    name: localize("Luck.Title"),
    label: localize("Luck.Open"),
    hint: localize("Luck.MenuHint"),
    icon: "fa-solid fa-clover",
    type: class RollBreakdownLuckMenu extends foundry.applications.api.ApplicationV2 {
      async render() {
        const { openLuck } = await import("./luck-app.js");
        await openLuck();
        return this;
      }
    },
    restricted: false
  });
  game.settings.registerMenu(MODULE_ID, "selfTest", {
    name: localize("SelfTest.Title"),
    label: localize("SelfTest.Run"),
    hint: localize("SelfTest.Hint"),
    icon: "fa-solid fa-stethoscope",
    type: class RollBreakdownSelfTestMenu extends foundry.applications.api.ApplicationV2 {
      async render() {
        if (game.user?.isGM) await game.modules.get(MODULE_ID)?.api?.runSelfTest();
        return this;
      }
    },
    restricted: true
  });
  registerDebugMenu(MODULE_ID, { name: localize("Debug.Title"), label: localize("Debug.Save"), hint: localize("Debug.Hint") });
}

export function localize(key, data = null) {
  // Bundled translations only override Foundry's own when a language was picked explicitly,
  // so "Follow Foundry" keeps community translations from game.i18n.
  const explicitLanguage = SUPPORTED_UI_LANGUAGES.includes(getPreferredLanguage());
  const template = explicitLanguage ? moduleTranslationData.get(getTranslationCacheKey())?.[`SRB.${key}`] : undefined;
  if (typeof template === "string") return formatModuleTranslation(template, data);
  if (data) return game.i18n.format(`SRB.${key}`, data);
  return game.i18n.localize(`SRB.${key}`);
}

export function resetTranslationCaches() {
  moduleTranslationLoads.clear();
  moduleTranslationData.clear();
  systemTranslationLoads.clear();
  systemTranslationData.clear();
}

export function getSetting(key) {
  return game.settings.get(MODULE_ID, key);
}

export function isDebugEnabled() {
  return Boolean(getSetting(SETTINGS.DEBUG));
}

function hasStoredWorldValue(settingKey) {
  try {
    return Boolean(game.settings.get(MODULE_ID, settingKey, { document: true })?._id);
  } catch {
    return false;
  }
}

// Both old world toggles hid the panel from players, so either one maps to "GM only".
function getLegacyVisibilityMode() {
  const gmOnly = getRegisteredSettingValue(SETTINGS.GM_ONLY, false);
  const playersVisible = getRegisteredSettingValue(SETTINGS.PLAYERS_VISIBLE, true);
  return gmOnly || !playersVisible ? VISIBILITY_MODES.GM : VISIBILITY_MODES.ALL;
}

export function getVisibilityMode() {
  // Until a GM has run the migration, the old toggles still decide.
  if (!hasStoredWorldValue(SETTINGS.VISIBILITY)) return getLegacyVisibilityMode();
  const mode = getRegisteredSettingValue(SETTINGS.VISIBILITY, VISIBILITY_MODES.ALL);
  return Object.values(VISIBILITY_MODES).includes(mode) ? mode : VISIBILITY_MODES.ALL;
}

export function shouldHideNpcRolls() {
  return Boolean(getRegisteredSettingValue(SETTINGS.HIDE_NPC_ROLLS, true));
}

export function getGmRollPrivacy() {
  const mode = getRegisteredSettingValue(SETTINGS.GM_ROLL_PRIVACY, GM_ROLL_MODES.OFF);
  return {
    mode: Object.values(GM_ROLL_MODES).includes(mode) ? mode : GM_ROLL_MODES.OFF,
    publicRolls: Boolean(getRegisteredSettingValue(SETTINGS.GM_ROLL_PUBLIC, true)),
    privateRolls: Boolean(getRegisteredSettingValue(SETTINGS.GM_ROLL_PRIVATE, true)),
    crits: Boolean(getRegisteredSettingValue(SETTINGS.GM_ROLL_CRITS, true))
  };
}

export async function migrateLegacyVisibility() {
  if (!game.user?.isActiveGM || hasStoredWorldValue(SETTINGS.VISIBILITY)) return false;

  try {
    await game.settings.set(MODULE_ID, SETTINGS.VISIBILITY, getLegacyVisibilityMode());
    return true;
  } catch (error) {
    console.warn("[SRB] Could not migrate the visibility setting.", error);
    return false;
  }
}

export function shouldRenderForCurrentUser() {
  if (!getSetting(SETTINGS.ENABLED)) return false;
  if (game.user?.isGM) return true;
  return getVisibilityMode() !== VISIBILITY_MODES.GM;
}

// The parts of the short line for this user: the world default, or the own choice when the user does not follow it.
export function getLineParts() {
  const world = parseLineParts(getRegisteredSettingValue(SETTINGS.LINE_PARTS, serializeLineParts(DEFAULT_LINE_PARTS)));
  if (getRegisteredSettingValue(SETTINGS.LINE_FOLLOW, true) !== false) return world;
  return parseLineParts(getRegisteredSettingValue(SETTINGS.LINE_OWN, serializeLineParts(world)), world);
}

export function getRenderOptions() {
  return {
    lineParts: getLineParts(),
    cardDisplay: normalizeCardDisplay(getRegisteredSettingValue(SETTINGS.CARD_DISPLAY, DEFAULT_CARD_DISPLAY)),
    lineHover: getRegisteredSettingValue(SETTINGS.LINE_HOVER, true) !== false,
    showChance: getRegisteredSettingValue(SETTINGS.SHOW_CHANCE, true) !== false,
    turningMode: normalizeTurningMode(getRegisteredSettingValue(SETTINGS.TURNING_POINTS, DEFAULT_TURNING_MODE)),
    showTurning: getRegisteredSettingValue(SETTINGS.SHOW_TURNING, true) !== false,
    defaultExpanded: Boolean(getSetting(SETTINGS.DEFAULT_EXPANDED)),
    showUnknown: Boolean(getSetting(SETTINGS.SHOW_UNKNOWN))
  };
}

// Whether the current user finds settings of this module in the settings dialog.
export function hasOwnSettings() {
  if (game.user?.isGM) return true;
  return Array.from(game.settings.settings.values()).some((setting) => setting.namespace === MODULE_ID && setting.config && setting.scope !== "world");
}

// Opens Foundry's settings on the tab of this module.
export async function openModuleSettings() {
  const sheet = game.settings.sheet;
  await sheet.render({ force: true });
  try {
    sheet.changeTab(MODULE_ID, "categories");
  } catch (error) {
    console.warn(`${MODULE_ID} | The settings have no tab for this module`, error);
  }
  sheet.bringToFront?.();
}
