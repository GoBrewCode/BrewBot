import { formatLocale, resolveLocale } from "@brewbot/i18n";
import { Toaster } from "@brewbot/ui";
import { render } from "@solidjs/web";
import { syncColorScheme } from "./color-scheme";
import { PhoneChatScreen } from "./features/phone-chat/PhoneChatScreen";
import { StaticI18nProvider } from "./i18n-context";

const loading = document.getElementById("phone-chat-loading");

await import("./phone-chat-styles.css");

loading?.remove();

const root = document.getElementById("root");

if (!root) {
  throw new Error("Renderer root element was not found.");
}

syncColorScheme(() => "system");
render(
  () => (
    <StaticI18nProvider
      locale={resolveLocale("system", navigator.language)}
      formatLocale={formatLocale("system", navigator.language)}
    >
      <PhoneChatScreen />
      <Toaster />
    </StaticI18nProvider>
  ),
  root,
);
