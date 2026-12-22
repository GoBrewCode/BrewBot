import type { AppTranslate, MessageCatalog, TranslatedLocale } from "@brewbot/i18n";
import { localeDirection, resolveLocale } from "@brewbot/i18n/locale";
import { createTranslate } from "@brewbot/i18n/message";
import { getLanguage } from "obsidian";

declare const BREWBOT_CATALOGS: Record<TranslatedLocale, MessageCatalog>;

const locale = resolveLocale("system", getLanguage());
export const direction = localeDirection(locale);
export const t: AppTranslate = createTranslate({
  locale,
  sourceLocale: "en",
  source: BREWBOT_CATALOGS.en,
  translation: BREWBOT_CATALOGS[locale],
});
