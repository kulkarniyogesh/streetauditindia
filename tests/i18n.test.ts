import { describe, expect, test } from "bun:test";
import en from "../shared/strings/en.json";
import hi from "../shared/strings/hi.json";
import mr from "../shared/strings/mr.json";
import {
  LOCALES,
  createTranslator,
  extraKeys,
  interpolate,
  keyParityReport,
  localeLabel,
  missingKeys,
  resolveLocale,
  translate,
} from "../src/lib/i18n";

describe("key parity", () => {
  test("hi and mr have every English key and no extras", () => {
    expect(missingKeys("hi")).toEqual([]);
    expect(missingKeys("mr")).toEqual([]);
    expect(extraKeys("hi")).toEqual([]);
    expect(extraKeys("mr")).toEqual([]);
  });

  test("all three tables declare the same key set", () => {
    const base = Object.keys(en).sort();
    expect(Object.keys(hi).sort()).toEqual(base);
    expect(Object.keys(mr).sort()).toEqual(base);
  });

  test("keyParityReport is clean", () => {
    const parity = keyParityReport();
    for (const locale of LOCALES) {
      expect(parity[locale].missing).toEqual([]);
      expect(parity[locale].extra).toEqual([]);
    }
  });

  test("no translation is empty or an English placeholder for hi/mr", () => {
    for (const table of [hi, mr]) {
      for (const [key, value] of Object.entries(table)) {
        expect(value.trim().length).toBeGreaterThan(0);
        if (key.startsWith("issue.") || key.startsWith("rec.") || key.startsWith("summary.")) {
          expect(value).not.toBe((en as Record<string, string>)[key]);
        }
      }
    }
  });
});

describe("locale resolution", () => {
  test("maps language tags to supported locales", () => {
    expect(resolveLocale("en")).toBe("en");
    expect(resolveLocale("en-IN")).toBe("en");
    expect(resolveLocale("hi-IN")).toBe("hi");
    expect(resolveLocale("mr_IN")).toBe("mr");
    expect(resolveLocale("ta-IN")).toBe("en");
    expect(resolveLocale(null)).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
  });

  test("localeLabel is localized", () => {
    expect(localeLabel("hi")).toBe(hi["app.locale.hi"]);
    expect(localeLabel("mr")).toBe(mr["app.locale.mr"]);
  });
});

describe("translation", () => {
  test("interpolates named placeholders", () => {
    expect(interpolate("{count} issues in {category}", { count: 3, category: "roads" })).toBe(
      "3 issues in roads",
    );
    expect(interpolate("no vars")).toBe("no vars");
  });

  test("falls back to English then to the key", () => {
    expect(translate("hi", "app.title")).toBe(hi["app.title"]);
    expect(translate("hi", "definitely.missing.key")).toBe("definitely.missing.key");
  });

  test("translator carries its locale", () => {
    const t = createTranslator("mr");
    expect(t.locale).toBe("mr");
    expect(t.t("severity.high")).toBe(mr["severity.high"]);
  });
});
