import { beforeAll, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { enMessages } from "../../../locales/locale-loader";
import { ensureLocaleLoaded, i18n as appI18n } from "../instance";
import { readAllLocaleMessages, readLocaleFragments } from "./support/read-locales";

const examples = [
  ["settings.ai.models.count", "model", "models"],
  ["settings.usage.activity.tokenCount", "token", "tokens"],
  ["spaces.space.nodeCount", "item", "items"],
  ["spaces.richtext.statistics.words", "word", "words"],
  ["spaces.richtext.statistics.characters", "character", "characters"],
] as const;

describe("desktop count messages", () => {
  const i18n = createI18n({ legacy: false, locale: "en", messages: { en: enMessages } });

  it.each(examples)("selects the full singular and plural message for %s", (key, singular, plural) => {
    expect(i18n.global.t(key, { count: 1 })).toBe(`1 ${singular}`);
    expect(i18n.global.t(key, { count: 2 })).toBe(`2 ${plural}`);
    expect(i18n.global.t(key, { count: 0 })).toBe(`0 ${plural}`);
  });
  it("keeps archived deletion and subset counts grammatical at one", () => {
    expect(i18n.global.t("settings.archivedSpaces.deleteAll.description", { count: 1 })).toBe(
      "Permanently delete 1 archived Space and its contents? This cannot be undone.",
    );
    expect(i18n.global.t("settings.archivedSpaces.deleteAll.description", { count: 2 })).toBe(
      "Permanently delete 2 archived Spaces and their contents? This cannot be undone.",
    );
    expect(i18n.global.t("spaces.processing.document.resources.occurrences", { count: 1 }, 1)).toBe(
      "Used 1 time",
    );
  });
});

const localizedTokenCounts = [
  ["zh-CN", 5, "5 个 Token"],
  ["zh-TW", 5, "5 個 Token"],
  ["ja", 5, "5 トークン"],
  ["ko", 5, "5 토큰"],
  ["fr", 0, "0 jeton"],
  ["fr", 1, "1 jeton"],
  ["fr", 2, "2 jetons"],
  ["de", 2, "2 Token"],
  ["es", 2, "2 tokens"],
  ["pt-BR", 0, "0 tokens"],
  ["pt-BR", 1, "1 token"],
  ["pt-BR", 2, "2 tokens"],
  ["it", 2, "2 token"],
  ["ru", 1, "1 токен"],
  ["ru", 2, "2 токена"],
  ["ru", 5, "5 токенов"],
] as const;

describe("localized token count messages", () => {
  it.each(localizedTokenCounts)("formats %s tokens at %s", async (locale, count, expected) => {
    await ensureLocaleLoaded(locale);
    const previous = appI18n.global.locale.value;
    appI18n.global.locale.value = locale;
    try {
      const formattedCount = new Intl.NumberFormat(locale).format(count);
      const actual = appI18n.global.t("settings.usage.activity.tokenCount", { count: formattedCount }, count);
      expect(actual).toBe(expected);
    } finally {
      appI18n.global.locale.value = previous;
    }
  });
});

describe("Russian count messages", () => {
  beforeAll(async () => {
    await ensureLocaleLoaded("ru");
  });

  it.each([
    [0, "0 моделей"],
    [1, "1 модель"],
    [2, "2 модели"],
    [5, "5 моделей"],
    [11, "11 моделей"],
    [12, "12 моделей"],
    [14, "14 моделей"],
    [21, "21 модель"],
    [22, "22 модели"],
    [25, "25 моделей"],
    [101, "101 модель"],
    [111, "111 моделей"],
  ])("selects the correct form for %s", (count, expected) => {
    const previous = appI18n.global.locale.value;
    appI18n.global.locale.value = "ru";
    try {
      expect(appI18n.global.t("settings.ai.models.count", { count }, count)).toBe(expected);
    } finally {
      appI18n.global.locale.value = previous;
    }
  });
  it.each([
    [1, "1 слово", "1 символ"],
    [2, "2 слова", "2 символа"],
    [5, "5 слов", "5 символов"],
  ])("inflects editor statistics at %s", (count, words, characters) => {
    const previous = appI18n.global.locale.value;
    appI18n.global.locale.value = "ru";
    try {
      expect(appI18n.global.t("spaces.richtext.statistics.words", { count }, count)).toBe(words);
      expect(appI18n.global.t("spaces.richtext.statistics.characters", { count }, count)).toBe(characters);
    } finally {
      appI18n.global.locale.value = previous;
    }
  });

  it("keeps plural forms exhaustive across Russian (3 forms) and two-form locales", () => {
    type Tree = { readonly [key: string]: Tree | string };
    const flatten = (tree: Tree, prefix = "", out = new Map<string, string>()) => {
      for (const [k, v] of Object.entries(tree)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (typeof v === "string") out.set(key, v);
        else flatten(v, key, out);
      }
      return out;
    };
    const all = readAllLocaleMessages(readLocaleFragments());
    const en = flatten(all.en as Tree);
    const pluralKeys = [...en.entries()].filter(([, value]) => value.includes(" | ")).map(([k]) => k);
    expect(pluralKeys.length).toBeGreaterThan(0);

    const ru = flatten(all.ru as Tree);
    const badRu = pluralKeys.filter((k) => (ru.get(k) ?? "").split(" | ").length !== 3);
    expect(badRu).toEqual([]);

    for (const locale of ["fr", "de", "es", "pt-BR", "it"] as const) {
      const map = flatten(all[locale] as Tree);
      const bad = pluralKeys.filter((k) => {
        const forms = (map.get(k) ?? "").split(" | ").length;
        return forms !== 2 && forms !== 1;
      });
      expect({ locale, bad }).toEqual({ locale, bad: [] });
    }
  });
});
