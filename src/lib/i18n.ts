import en from "../../shared/strings/en.json";
import hi from "../../shared/strings/hi.json";
import mr from "../../shared/strings/mr.json";

export type Locale = "en" | "hi" | "mr";
export const LOCALES: readonly Locale[] = ["en", "hi", "mr"];
export const DEFAULT_LOCALE: Locale = "en";

export type StringKey = keyof typeof en;
export type StringTable = Record<StringKey, string>;

const TABLES: Record<Locale, StringTable> = {
  en: en as StringTable,
  hi: hi as StringTable,
  mr: mr as StringTable,
};

/**
 * Accepts "en", "en-IN", "hi-IN", "mr", null... and falls back to English for
 * anything unsupported. No external i18n dependency.
 */
export function resolveLocale(input?: string | null): Locale {
  if (!input) return DEFAULT_LOCALE;
  const normalised = input.toLowerCase().replace("_", "-");
  const base = normalised.split("-")[0];
  return (LOCALES as readonly string[]).includes(base) ? (base as Locale) : DEFAULT_LOCALE;
}

export function getStrings(locale: Locale): StringTable {
  return TABLES[locale] ?? TABLES[DEFAULT_LOCALE];
}

export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

/**
 * Resolves a key in the selected locale, falling back to English so a missing
 * translation never blanks the report. Missing keys are surfaced by
 * `keyParityReport()` and the key-parity test.
 */
export function translate(
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const selected = getStrings(locale);
  const value =
    (selected as Record<string, string>)[key] ??
    (TABLES[DEFAULT_LOCALE] as Record<string, string>)[key] ??
    key;
  return interpolate(value, vars);
}

export interface Translator {
  locale: Locale;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export function createTranslator(locale: Locale): Translator {
  return {
    locale,
    t: (key, vars) => translate(locale, key, vars),
  };
}

export function localeLabel(locale: Locale): string {
  return translate(locale, `app.locale.${locale}`);
}

/** Keys present in English but absent (or empty) in another locale. */
export function missingKeys(locale: Locale): string[] {
  const baseKeys = Object.keys(TABLES.en) as StringKey[];
  const table = getStrings(locale) as Record<string, string | undefined>;
  return baseKeys.filter((key) => !table[key]);
}

/** Keys present in another locale but absent from English. */
export function extraKeys(locale: Locale): string[] {
  const baseKeys = new Set(Object.keys(TABLES.en));
  return Object.keys(getStrings(locale)).filter((key) => !baseKeys.has(key));
}

export function keyParityReport(): Record<Locale, { missing: string[]; extra: string[] }> {
  return {
    en: { missing: [], extra: [] },
    hi: { missing: missingKeys("hi"), extra: extraKeys("hi") },
    mr: { missing: missingKeys("mr"), extra: extraKeys("mr") },
  };
}
