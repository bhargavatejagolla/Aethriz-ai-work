import en from "./messages/en.json";
import type { WebsiteLanguage } from "@/lib/languages-shared";

export type MessageKey = keyof typeof en;
export type Messages = Partial<Record<MessageKey, string>>;
export type MessageVars = Record<string, string | number>;

const loaders: Record<Exclude<WebsiteLanguage, "en">, () => Promise<{ default: Messages }>> = {
  hi: () => import("./messages/hi.json"),
  bn: () => import("./messages/bn.json"),
  mr: () => import("./messages/mr.json"),
  te: () => import("./messages/te.json"),
  ta: () => import("./messages/ta.json"),
  gu: () => import("./messages/gu.json"),
  or: () => import("./messages/or.json"),
  kn: () => import("./messages/kn.json"),
  ml: () => import("./messages/ml.json"),
  pa: () => import("./messages/pa.json"),
  as: () => import("./messages/as.json"),
};

const loaded = new Map<WebsiteLanguage, Messages>([["en", en]]);
const failed = new Set<WebsiteLanguage>();
const listeners = new Set<() => void>();

export function subscribeToCatalogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The wording for a language, null while it loads, or "failed" when it could not be fetched. */
export function getCatalog(locale: WebsiteLanguage): Messages | "failed" | null {
  return loaded.get(locale) ?? (failed.has(locale) ? "failed" : null);
}

export async function loadCatalog(locale: WebsiteLanguage): Promise<void> {
  if (locale === "en" || loaded.has(locale)) return;
  try {
    loaded.set(locale, (await loaders[locale]()).default);
    failed.delete(locale);
  } catch {
    failed.add(locale);
  }
  listeners.forEach((listener) => listener());
}

/** Keys that were shown in English because a catalog lacked them. Safety wording is English on purpose. */
export const missingKeys = new Set<string>();

export function translate(locale: WebsiteLanguage, messages: Messages, key: MessageKey, vars?: MessageVars): string {
  let text = messages[key];
  if (!text) {
    text = en[key];
    const id = `${locale}:${key}`;
    if (locale !== "en" && !key.startsWith("safety.") && !missingKeys.has(id)) {
      missingKeys.add(id);
      console.warn(`[i18n] Missing translation, showing English: ${id}`);
    }
  }
  return vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : text;
}

const optionKeys = new Map(
  (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("opt.")).map((key) => [en[key].toLowerCase(), key])
);

/** Finds the message for a value the app stores in English, such as "Vegetarian" or "confirmed". */
export function optionKey(value: string): MessageKey | undefined {
  return optionKeys.get(value.trim().toLowerCase());
}
