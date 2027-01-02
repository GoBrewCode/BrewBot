import { installPointerFocusGuard } from "@brewbot/ui/pointer-focus";
import { render } from "@solidjs/web";
import "katex/contrib/copy-tex";
import "./app/selection-copy";
import { App } from "./app/App";
import { startActionSounds } from "./preferences/action-sounds";
import { syncAppearance } from "./preferences/appearance-choice";
import "./app/dev-worktree";
import { startRendererTiming } from "./app/renderer-timing";
import { createRemoteChatContent, RemoteChatContentProvider } from "./features/servers/remote-chat-content";
import { WindowBackdropBubbles } from "./features/window/backdrop-bubbles";
import { readChatWindowTarget, readDashboardWindowTarget, readEmailWindowTarget } from "./features/window/chat-window";
import { syncWindowButtonsScale } from "./preferences/interface-size";
import { syncLogoColor } from "./preferences/logo-color";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Renderer root element was not found.");
}

performance.mark("openbot:renderer-start");
if (__BREWBOT_PERF_PROBES__) {
  const { installRendererPerfProbes } = await import("./app/perf-probes");
  installRendererPerfProbes();
}
installPointerFocusGuard();
syncAppearance({ windowGlass: true });
syncLogoColor();
syncWindowButtonsScale();
startActionSounds();
startRendererTiming();

render(
  () => (
    <RemoteChatContentProvider value={createRemoteChatContent(window.brewbot.hostAdmin)}>
      <WindowBackdropBubbles>
        <App
          chatWindow={readChatWindowTarget(window.location.search)}
          emailWindow={readEmailWindowTarget(window.location.search)}
          dashboardWindow={readDashboardWindowTarget(window.location.search)}
        />
      </WindowBackdropBubbles>
    </RemoteChatContentProvider>
  ),
  root,
);
