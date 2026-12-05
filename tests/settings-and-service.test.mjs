import assert from "node:assert/strict";
import test from "node:test";

import { createGameStub, importFresh, importStable, installHTMLElement, resetGlobals } from "./helpers/test-helpers.mjs";

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

function createRoot({ hasBreakdown = false } = {}) {
  const BaseElement = globalThis.HTMLElement;

  class FakeElement extends BaseElement {
    constructor() {
      super();
      this.markup = [];
    }

    querySelector(selector) {
      if (selector === ".message-content") return this.messageContent ?? null;
      if (hasBreakdown && selector === ".srb-breakdown") return {};
      return null;
    }

    insertAdjacentHTML(position, markup) {
      this.markup.push({ position, markup });
    }
  }

  const root = new FakeElement();
  root.messageContent = new FakeElement();
  return root;
}

test("settings load system translations, cache results, and honor render permissions", async () => {
  resetGlobals();

  const fetchCalls = [];
  globalThis.fetch = async (url) => {
    fetchCalls.push(url);
    return {
      ok: true,
      async json() {
        if (String(url).endsWith("dnd5e_en.json")) {
          return {
            "SRB.Rule.Test": "EN {value}",
            "SRB.Rule.Shared": "Shared"
          };
        }

        return {
          "SRB.Rule.Test": "DE {value}"
        };
      }
    };
  };

  const translations = {
    "SRB.Settings.Language.Name": "Language",
    "SRB.Settings.Language.Hint": "Language hint",
    "SRB.Settings.Enabled.Name": "Enabled name",
    "SRB.Settings.Enabled.Hint": "Enabled hint",
    "SRB.Settings.DefaultExpanded.Name": "Expanded name",
    "SRB.Settings.DefaultExpanded.Hint": "Expanded hint",
    "SRB.Settings.Visibility.Name": "Visibility name",
    "SRB.Settings.Visibility.Hint": "Visibility hint",
    "SRB.Settings.HideNpcRolls.Name": "Hide NPC name",
    "SRB.Settings.HideNpcRolls.Hint": "Hide NPC hint",
    "SRB.Visibility.Gm": "GM only",
    "SRB.Visibility.Owners": "Owners and GM",
    "SRB.Visibility.All": "Everyone",
    "SRB.Settings.ShowUnknown.Name": "Unknown name",
    "SRB.Settings.ShowUnknown.Hint": "Unknown hint",
    "SRB.Settings.Debug.Name": "Debug name",
    "SRB.Settings.Debug.Hint": "Debug hint",
    "SRB.Language.Default": "Follow Foundry",
    "SRB.Language.De": "Deutsch",
    "SRB.Language.En": "English"
  };

  const { game, registrations, settingsValues } = createGameStub({
    lang: "de",
    systemId: "dnd5e",
    settingsValues: {
      enabled: true,
      defaultExpanded: true,
      playersVisible: false,
      showUnknown: false,
      gmOnly: true,
      debug: true
    },
    translations
  });

  globalThis.game = game;

  const settings = await importStable("scripts/settings.js");

  await settings.ensureSystemTranslationsLoaded();
  await settings.ensureSystemTranslationsLoaded();

  assert.equal(fetchCalls.length, 2);
  assert.equal(settings.localizeSystemTranslation("SRB.Rule.Test", { value: "hit" }), "DE hit");
  assert.equal(settings.localizeSystemTranslation("SRB.Rule.Shared"), "Shared");
  assert.equal(settings.localizeSystemTranslation("SRB.Rule.Missing"), "SRB.Rule.Missing");

  settings.registerSettings();
  assert.equal(registrations.length, 24);
  assert.deepEqual(registrations.find((entry) => entry.key === settings.SETTINGS.UI_LANGUAGE).data.choices, {
    default: "Follow Foundry",
    de: "Deutsch",
    en: "English"
  });
  const visibility = registrations.find((entry) => entry.key === settings.SETTINGS.VISIBILITY).data;
  assert.equal(visibility.scope, "world");
  assert.equal(visibility.config, true);
  assert.equal(visibility.default, "all");
  assert.deepEqual(visibility.choices, { gm: "GM only", owners: "Owners and GM", all: "Everyone" });
  const hideNpcRolls = registrations.find((entry) => entry.key === settings.SETTINGS.HIDE_NPC_ROLLS).data;
  assert.equal(hideNpcRolls.scope, "world");
  assert.equal(hideNpcRolls.default, true);
  // The replaced toggles stay registered but hidden, so their stored values remain readable.
  for (const key of [settings.SETTINGS.PLAYERS_VISIBLE, settings.SETTINGS.GM_ONLY]) {
    const legacy = registrations.find((entry) => entry.key === key).data;
    assert.equal(legacy.scope, "world");
    assert.equal(legacy.config, false);
  }

  game.user.isGM = false;
  assert.equal(settings.shouldRenderForCurrentUser(), false);
  settingsValues.gmOnly = false;
  settingsValues.playersVisible = true;
  assert.equal(settings.shouldRenderForCurrentUser(), true);
  settingsValues.enabled = false;
  assert.equal(settings.shouldRenderForCurrentUser(), false);
  settingsValues.enabled = true;
  game.user.isGM = true;
  assert.equal(settings.shouldRenderForCurrentUser(), true);
  assert.deepEqual(settings.getRenderOptions(), { lineParts: ["sources", "crit"], cardDisplay: "both", lineHover: true, showChance: true, turningMode: "owners", showTurning: true, defaultExpanded: true, showUnknown: false });
  assert.equal(settings.isDebugEnabled(), true);
});

test("roll breakdown service skips hidden cases and renders supported messages", async () => {
  resetGlobals();
  installHTMLElement();

  const consoleCalls = [];
  const originalDebug = console.debug;
  console.debug = (...args) => consoleCalls.push(args);

  try {
    const { game, settingsValues } = createGameStub({
      settingsValues: {
        enabled: true,
        defaultExpanded: false,
        playersVisible: true,
        showUnknown: true,
        gmOnly: false,
        debug: true
      }
    });
    globalThis.game = game;

    const { RollBreakdownService } = await importStable("scripts/roll-breakdown-service.js");

    const adapterCalls = [];
    const rendererCalls = [];
    const service = new RollBreakdownService({
      adapter: {
        supportsMessage(message) {
          adapterCalls.push(["supports", message.id]);
          return message.id === "ok";
        },
        async buildBreakdowns(message) {
          adapterCalls.push(["build", message.id]);
          return message.id === "ok" ? [{ hasVisibleContent: true }] : [];
        }
      },
      renderer: {
        async appendBreakdown(message, html, breakdowns, options) {
          rendererCalls.push({ messageId: message.id, html, breakdowns, options });
          return true;
        }
      }
    });

    await service.enhanceChatMessage({ id: "hidden", visible: false }, createRoot());
    await service.enhanceChatMessage({ id: "duplicate" }, createRoot({ hasBreakdown: true }));
    await service.enhanceChatMessage({ id: "table", flags: { "core.RollTable": "table-1" } }, createRoot());

    settingsValues.enabled = false;
    await service.enhanceChatMessage({ id: "disabled" }, createRoot());
    settingsValues.enabled = true;

    await service.enhanceChatMessage({ id: "unsupported" }, createRoot());
    await service.enhanceChatMessage({ id: "ok" }, createRoot());

    assert.deepEqual(adapterCalls, [
      ["supports", "unsupported"],
      ["supports", "ok"],
      ["build", "ok"]
    ]);
    assert.equal(rendererCalls.length, 1);
    assert.deepEqual(rendererCalls[0].options, { lineParts: ["sources", "crit"], cardDisplay: "both", lineHover: true, showChance: true, turningMode: "owners", showTurning: true, defaultExpanded: false, showUnknown: true });
    assert.equal(consoleCalls.length, 6);
  } finally {
    console.debug = originalDebug;
  }
});

test("settings tolerate translation fetch failures and service handles array roots without output", async () => {
  resetGlobals();
  installHTMLElement();

  globalThis.fetch = async () => {
    throw new Error("network");
  };

  const { game, settingsValues } = createGameStub({
    settingsValues: {
      enabled: true,
      defaultExpanded: true,
      playersVisible: true,
      showUnknown: false,
      gmOnly: false,
      debug: false
    },
    translations: {
      "SRB.Chat.Toggle": "Toggle"
    }
  });
  globalThis.game = game;

  const settings = await importStable("scripts/settings.js");
  game.system.id = "pf2e";
  game.i18n.lang = "fr";
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    if (fetchCount === 1) {
      return { ok: false, async json() { return {}; } };
    }

    throw new Error("network");
  };

  assert.deepEqual(await settings.ensureSystemTranslationsLoaded(), {});
  assert.equal(settings.localize("Chat.Toggle"), "Toggle");
  assert.equal(settings.getSetting(settings.SETTINGS.ENABLED), true);

  const { RollBreakdownService } = await importStable("scripts/roll-breakdown-service.js");
  const root = createRoot();
  const service = new RollBreakdownService({
    adapter: {
      supportsMessage() {
        return true;
      },
      async buildBreakdowns() {
        return [];
      }
    },
    renderer: {
      async appendBreakdown() {
        throw new Error("renderer should not run");
      }
    }
  });

  await service.enhanceChatMessage({ id: "array-root", isContentVisible: true }, [root]);
  await service.enhanceChatMessage({ id: "no-root" }, { not: "an element" });

  settingsValues.showUnknown = true;
  assert.deepEqual(settings.getRenderOptions(), { lineParts: ["sources", "crit"], cardDisplay: "both", lineHover: true, showChance: true, turningMode: "owners", showTurning: true, defaultExpanded: true, showUnknown: true });
});

test("settings language overrides load module translations and rerender chat on change", async () => {
  resetGlobals();

  const fetchCalls = [];
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    if (String(url).endsWith("/lang/de.json")) {
      return {
        ok: true,
        async json() {
          return {
            "SRB.Chat.Toggle": "Aufschlüsselung"
          };
        }
      };
    }

    if (String(url).endsWith("/lang/en.json")) {
      return {
        ok: true,
        async json() {
          return {
            "SRB.Chat.Toggle": "Breakdown"
          };
        }
      };
    }

    return { ok: true, async json() { return {}; } };
  };

  const { game, registrations, settingsValues, ui, chatRenderCalls } = createGameStub({
    lang: "en",
    systemId: "dnd5e",
    settingsValues: {
      uiLanguage: "default"
    },
    translations: {
      "SRB.Settings.Language.Name": "Language",
      "SRB.Settings.Language.Hint": "Language hint",
      "SRB.Language.Default": "Follow Foundry",
      "SRB.Language.De": "Deutsch",
      "SRB.Language.En": "English",
      "SRB.Chat.Toggle": "Breakdown"
    }
  });
  globalThis.game = game;
  globalThis.ui = ui;

  const settings = await importFresh("scripts/settings.js");
  settings.resetTranslationCaches();
  settings.registerSettings();

  assert.equal(settings.getModuleLanguage(), "en");

  // Messages that already show a panel are rendered again in the new language
  const updatedMessages = [];
  ui.chat.updateMessage = async (message) => updatedMessages.push(message.id);
  game.messages = new Map([["m1", { id: "m1" }], ["m2", { id: "m2" }]]);
  globalThis.document = { querySelectorAll: () => [{ dataset: { messageId: "m1" } }, { dataset: { messageId: "m1" } }, { dataset: {} }] };

  settingsValues.uiLanguage = "de";
  await registrations.find((entry) => entry.key === settings.SETTINGS.UI_LANGUAGE).data.onChange("de");
  await flushPromises();
  delete globalThis.document;
  assert.deepEqual(updatedMessages, ["m1"]);

  assert.equal(settings.getModuleLanguage(), "de");
  assert.equal(settings.localize("Chat.Toggle"), "Aufschlüsselung");
  assert.equal(chatRenderCalls.at(-1), true);
  assert.equal(fetchCalls.some((url) => url.endsWith("/lang/de.json")), true);

  // "Follow Foundry" with a language the module does not bundle uses Foundry's (community) translation.
  settingsValues.uiLanguage = "default";
  game.i18n.lang = "fr";
  await settings.ensureModuleTranslationsLoaded("fr");
  game.i18n.localize = (key) => (key === "SRB.Chat.Toggle" ? "Détail" : key);
  assert.equal(settings.localize("Chat.Toggle"), "Détail");
});
test("the parts of the short line follow the world default or the own choice", async () => {
  resetGlobals();
  const { game, settingsValues } = createGameStub();
  globalThis.game = game;
  settingsValues.lineParts = "outcome,chance,sources";
  settingsValues.lineFollow = true;
  settingsValues.lineOwn = "total";
  const settings = await importFresh("scripts/settings.js");
  settings.registerSettings();
  assert.deepEqual(settings.getLineParts(), ["outcome", "chance", "sources"]);
  settingsValues.lineFollow = false;
  assert.deepEqual(settings.getLineParts(), ["total"]);
  settingsValues.lineOwn = "";
  assert.deepEqual(settings.getLineParts(), []);
  // a stored value that means nothing falls back to the world choice
  settingsValues.lineOwn = "nonsense";
  assert.deepEqual(settings.getLineParts(), ["outcome", "chance", "sources"]);
});
