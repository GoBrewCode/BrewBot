import { formatLocale, resolveLocale } from "@brewbot/i18n";
import { render } from "@solidjs/web";
import { syncColorScheme } from "../../preferences/color-scheme";
import { StaticI18nProvider } from "../../providers/i18n-context";
import { PhoneChatScreen } from "./PhoneChatScreen";
import "../../styles.css";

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
    </StaticI18nProvider>
  ),
  root,
);
