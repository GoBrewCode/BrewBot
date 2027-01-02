import { NotificationObserver, Toaster } from "@brewbot/ui";
import { nativeBrowserPageShown, nativeBrowserPageToastOffset } from "../features/browser/native-browser-page";
import { WindowAmbientMotion } from "../features/window/window-ambient-motion";
import { AppAccessGate } from "./AppView";
import { type AppProps, AppProviders } from "./app-providers";
import { reportNotification } from "./error-reports";

export function App(props: AppProps = {}) {
  return (
    <NotificationObserver onShown={reportNotification}>
      <AppProviders
        landingPreview={props.landingPreview}
        peopleEnabled={props.peopleEnabled}
        chatWindow={props.chatWindow}
        emailWindow={props.emailWindow}
        dashboardWindow={props.dashboardWindow}
      >
        <WindowAmbientMotion>
          <AppAccessGate />
        </WindowAmbientMotion>
      </AppProviders>
      <Toaster
        hidden={nativeBrowserPageShown()}
        offset={nativeBrowserPageToastOffset()}
        onToastShown={reportNotification}
      />
    </NotificationObserver>
  );
}
