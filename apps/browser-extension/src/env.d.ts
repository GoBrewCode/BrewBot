interface ImportMetaEnv {
  readonly VITE_BREWBOT_API_URL: string;
  readonly VITE_BREWBOT_WEB_URL: string;
  readonly VITE_BREWBOT_X_RULES_URL: string;
  readonly VITE_BREWBOT_ANALYTICS_URL: string;
}

declare const __BREWBOT_X_NOTES__: boolean;

declare var brewbotRefs: Map<string, WeakRef<Element>> | undefined;
declare var brewbotOverlayHost: HTMLElement | undefined;
declare var brewbotControlQueue: string[] | undefined;
declare var brewbotControlWake: (() => void) | undefined;
declare var brewbotControlListening: boolean | undefined;
declare var brewbotAgentPress: { x: number; y: number; until: number } | undefined;
