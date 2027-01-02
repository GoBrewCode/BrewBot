import { AppLoadingShell } from "@brewbot/ui/features/account/AppLoadingShell";
import { Loading, lazy, onSettled } from "solid-js";
import { markSoftwareRendering } from "../../src/renderer/src/app/software-rendering";
import { WebSlowLoadNotice } from "../../src/renderer/src/features/web-client/WebSlowLoadNotice";
import { showSavedAppearance } from "../../src/renderer/src/features/web-client/web-appearance-preference";
import "../../src/renderer/src/features/web-client/web-client.css";

const LoadingScreen = lazy(async () => ({
  default: (await import("@brewbot/ui/features/account/AppLoadingScreen")).AppLoadingScreen,
}));

function StartingApp() {
  return (
    <div class="web-app">
      <Loading fallback={<AppLoadingShell />}>
        <LoadingScreen />
      </Loading>
      <WebSlowLoadNotice startsWait />
    </div>
  );
}

export function createBrowserAppPage(loadWebApp: () => Promise<typeof import("@brewbot/renderer-web")>) {
  const WebApp = lazy(async () => {
    const app = await loadWebApp();
    await app.loadSavedLanguage().catch(() => undefined);
    return { default: app.WebApp };
  });

  return function BrowserAppPage() {
    onSettled(showSavedAppearance);
    onSettled(markSoftwareRendering);
    return (
      <div id="root">
        <Loading fallback={<StartingApp />}>
          <WebApp />
        </Loading>
      </div>
    );
  };
}
