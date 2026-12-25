import { AdapterRegistry, createApi } from "./adapter-registry.js";
import { CrucibleRollAdapter } from "./adapters/crucible-adapter.js";
import { Dsa41RollAdapter } from "./adapters/dsa41-adapter.js";
import { DaggerheartRollAdapter } from "./adapters/daggerheart-adapter.js";
import { GenericRollAdapter } from "./adapters/generic-adapter.js";
import { Pf2eRollAdapter } from "./adapters/pf2e-adapter.js";
import { SwadeRollAdapter } from "./adapters/swade-adapter.js";
import { Tormenta20RollAdapter } from "./adapters/tormenta20-adapter.js";
import { secretTargets, snapshotTormenta20Target, T20_TARGET_FLAG } from "./tormenta20-targets.js";
import { ChatCardRenderer } from "./chat-card-renderer.js";
import { debugTrace, registerDebug } from "./debug.js";
import { saveDebugFile } from "./debug-file.mjs";
import { registerHubModule } from "./hub.mjs";
import { registerTools } from "./menu.mjs";
import { registerTips } from "./tips.mjs";
import { applyGmRollPrivacy, isOwnHiddenGmRoll, PRIVACY_KINDS } from "./gm-roll-privacy.js";
import { RollBreakdownService } from "./roll-breakdown-service.js";
import { BreakdownStore } from "./stored-breakdown.js";
import {
  getRenderOptions,
  getLineParts,
  ensureModuleTranslationsLoaded,
  ensureSystemTranslationsLoaded,
  localize,
  migrateLegacyVisibility,
  MODULE_ID,
  registerSettings,
  SETTINGS
} from "./settings.js";
import { Dnd5eRollAdapter, rememberRollContext } from "./adapters/dnd5e-adapter.js";
import { TESTED_VERSIONS, noticeNewVersions, runSelfTest } from "./selftest.js";
import { openLuck, refreshLuckWindow, trackLuck } from "./luck-app.js";
import { countFeature, registerUsage } from "./usage.mjs";
import { sampleWindows } from "./sample-windows.js";

// How long the core hook waits for dnd5e's own render hook before it renders the panel itself.
// Systems such as Crucible finish their chat card after the render hook. The panel waits until the card is
// in the chat log, at most for this grace period.
const SYSTEM_HOOK_GRACE_MS = 1000;
const CARD_POLL_MS = 50;

const registry = new AdapterRegistry();
registry.register("dnd5e", new Dnd5eRollAdapter());
registry.register("crucible", new CrucibleRollAdapter());
registry.register("pf2e", new Pf2eRollAdapter("pf2e"));
registry.register("sf2e", new Pf2eRollAdapter("sf2e"));
registry.register("swade", new SwadeRollAdapter());
registry.register("daggerheart", new DaggerheartRollAdapter());
registry.register("tormenta20", new Tormenta20RollAdapter());
registry.register("dsa-41", new Dsa41RollAdapter());

function createAdapter() {
  return registry.resolve(game.system?.id, new GenericRollAdapter());
}

const api = createApi({
  registry,
  onRegister(systemId, adapter) {
    // Adapters registered after init take over right away for the running system.
    if (systemId === game.system?.id) service.adapter = adapter;
  },
  runSelfTest: (options) => runSelfTest(service, options),
  saveDebugFile: (messageId) => saveDebugFile(messageId ?? null, { moduleId: MODULE_ID }),
  // Chat cards and the dice luck window with made-up rolls, nothing saved (translators, testing; see samples.mjs)
  samples: () => sampleWindows(),
  // The window that customizes the short line (the same one the settings and the card open)
  openLineSettings: async () => (await import("./line-app.js")).openLineApp(),
  getBreakdown: (messageOrId) => {
    const message = typeof messageOrId === "string" ? game.messages?.get?.(messageOrId) : messageOrId;
    return service.getBreakdowns(message ?? null);
  }
});

function whenCardIsFinished(html, callback) {
  const root = html?.[0] ?? html;
  const startedAt = Date.now();
  const check = () => {
    if (root?.isConnected || Date.now() - startedAt >= SYSTEM_HOOK_GRACE_MS) {
      callback();
      return;
    }
    setTimeout(check, CARD_POLL_MS);
  };
  setTimeout(check, 0);
}

const service = new RollBreakdownService({
  adapter: new GenericRollAdapter(),
  renderer: new ChatCardRenderer(),
  trace: debugTrace
});

const store = new BreakdownStore({
  getAdapter: () => service.adapter,
  log: (message, extra) => service.log(message, extra)
});

// Chat elements that dnd5e.renderChatMessage has already handed to the service.
const systemHookElements = new WeakSet();

// "Did you know?" tips, shown in the window My dice luck (the module has no main window). The tips about the line lead to
// the window that customizes it.
function lineTips() {
  const openLine = () => void import("./line-app.js").then((module) => module.openLineApp());
  const turningWorks = () => {
    const options = getRenderOptions();
    if (!["dnd5e", "pf2e", "sf2e"].includes(game.system?.id)) return false;
    if (options.showTurning === false || options.turningMode === "off") return false;
    return options.turningMode !== "gm" || Boolean(game.user?.isGM);
  };
  return [
    { key: "lineCustomized", text: "SRB.Tips.lineCustomized", show: openLine },
    { key: "lineChance", text: "SRB.Tips.lineChance", available: () => getRenderOptions().showChance, used: () => getLineParts().includes("chance"), show: openLine },
    { key: "lineTurning", text: "SRB.Tips.lineTurning", available: turningWorks, used: () => getLineParts().includes("turning"), show: openLine },
    { key: "lineHovered", text: "SRB.Tips.lineHovered", available: () => getRenderOptions().lineHover },
    { key: "panelOpened", text: "SRB.Tips.panelOpened" }
  ];
}

Hooks.once("init", () => {
  registerHubModule({ moduleId: MODULE_ID, tested: TESTED_VERSIONS });
  registerTools(MODULE_ID, { tools: [{ id: "luck", title: () => localize("Luck.Title"), icon: "fa-solid fa-clover", category: "table", order: 50, open: () => openLuck() }] });
  service.adapter = createAdapter();
  const module = game.modules?.get?.(MODULE_ID);
  if (module) module.api = api;
  registerSettings();
  registerTips(MODULE_ID, lineTips());
  registerDebug(service);
  registerUsage(MODULE_ID, {
    features: ["panelOpened", "panelSettings", "lineShown", "lineClicked", "lineHovered", "selfTestRun", "gmRollHidden", "chanceShown", "turningShown", "luckViewed", "lineCustomized"],
    settings: [SETTINGS.CARD_DISPLAY, SETTINGS.LINE_HOVER, SETTINGS.LINE_PARTS, SETTINGS.LINE_FOLLOW, SETTINGS.SHOW_CHANCE, SETTINGS.TURNING_POINTS, SETTINGS.SHOW_TURNING, SETTINGS.VISIBILITY, SETTINGS.DEFAULT_EXPANDED, SETTINGS.HIDE_NPC_ROLLS, SETTINGS.GM_ROLL_PRIVACY, SETTINGS.GM_ROLL_PUBLIC, SETTINGS.GM_ROLL_PRIVATE]
  });
  void ensureModuleTranslationsLoaded();
  void ensureSystemTranslationsLoaded();
  // The globals are deprecated since v13 and removed in v15.
  const preloadTemplates = globalThis.foundry?.applications?.handlebars?.loadTemplates ?? globalThis.loadTemplates;
  if (typeof preloadTemplates === "function") {
    void preloadTemplates([`modules/${MODULE_ID}/templates/breakdown-panel.hbs`]);
  }
});

// Foundry sets the language after init, so a client that follows Foundry only now knows which translations it needs.
Hooks.once("i18nInit", () => {
  void ensureModuleTranslationsLoaded();
  void ensureSystemTranslationsLoaded();
});

Hooks.once("ready", () => {
  void migrateLegacyVisibility();
  noticeNewVersions();
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  // Players see GM rolls without formula and dice, private GM rolls not at all
  if (applyGmRollPrivacy(message, html, service.adapter) === PRIVACY_KINDS.PRIVATE) return;

  if (game.system?.id !== "dnd5e") {
    if (service.adapter?.waitForCard && html && typeof html === "object") {
      whenCardIsFinished(html, () => void service.enhanceChatMessage(message, html));
      return;
    }
    void service.enhanceChatMessage(message, html);
    return;
  }

  // dnd5e rewrites the content of usage cards after this hook (e.g. Midi-QOL merged attack/damage cards),
  // which would drop the panel again. In dnd5e worlds the system hook below handles every message instead.
  // Safety net: if that hook does not fire for a roll message (e.g. renamed in a later dnd5e version),
  // render from here once dnd5e is done with the card.
  const rolls = service.adapter?.getMessageRolls?.(message) ?? message?.rolls ?? [];
  if (!rolls.length || !html || typeof html !== "object") return;
  setTimeout(() => {
    if (systemHookElements.has(html)) return;
    service.log("dnd5e.renderChatMessage did not fire, using the core render hook.", { messageId: message.id });
    void service.enhanceChatMessage(message, html);
  }, SYSTEM_HOOK_GRACE_MS);
});

// The situational bonus of the roll dialog and the chosen ability are not on the card, keep them in the roll options.
Hooks.on("dnd5e.postRollConfiguration", (rolls, config) => {
  if (game.system?.id === "dnd5e") rememberRollContext(rolls, config);
});

Hooks.on("dnd5e.renderChatMessage", (message, html) => {
  if (html && typeof html === "object") systemHookElements.add(html);
  void service.enhanceChatMessage(message, html);
});

// Tormenta20 works out no hit and keeps no targets on its cards. The client that makes an item roll stores the Defense of
// the single creature it targets, so the chance and the hit stay on the card when it is read later.
const pendingSecretTargets = new WeakMap();
Hooks.on("preCreateChatMessage", (message, data, options, userId) => {
  if (game.system?.id !== "tormenta20" || userId !== game.user?.id) return;
  try {
    if (!message?.flags?.tormenta20?.itemData) return;
    // A message flag reaches every client, so only the Defense of a creature a player owns is stored. The Defense of a monster stays secret.
    const target = snapshotTormenta20Target(game.user?.targets);
    const owned = target?.uuid ? Boolean(globalThis.fromUuidSync?.(target.uuid)?.hasPlayerOwner) : false;
    if (target && !owned && game.user?.isGM) { pendingSecretTargets.set(message, target); if (options && typeof options === "object") options.sephralsT20Secret = target; }
    if (target && owned) message.updateSource({ [`flags.${MODULE_ID}.${T20_TARGET_FLAG}`]: target });
  } catch (error) {
    console.warn(`${MODULE_ID} | The target of the roll could not be stored`, error);
  }
});

// The client that adds rolls to a message stores their breakdown on it (adapters with storeBreakdowns).
Hooks.on("createChatMessage", (message, options, userId) => {
  const secret = pendingSecretTargets.get(message) ?? options?.sephralsT20Secret;
  if (secret && message.id) secretTargets.set(message.id, secret);
  store.onCreate(message, options, userId);
  trackLuck(message, userId, service.adapter?.getMessageRolls?.(message) ?? message?.rolls ?? []);
  if (game.user?.isGM && isOwnHiddenGmRoll(message, service.adapter)) countFeature(MODULE_ID, "gmRollHidden");
});

// A flag changed: an open dice luck window shows the new numbers.
Hooks.on("updateUser", (user, changes) => {
  if (changes?.flags?.[MODULE_ID]) refreshLuckWindow();
});

Hooks.on("updateChatMessage", (message, changes, options, userId) => {
  store.onUpdate(message, changes, options, userId);
});
