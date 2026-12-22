interface ImportMetaEnv {
  readonly VITE_BREWBOT_API_URL: string;
  readonly VITE_BREWBOT_WEB_URL: string;
  readonly VITE_BREWBOT_X_RULES_URL: string;
  readonly VITE_BREWBOT_ANALYTICS_URL: string;
}

declare const __BREWBOT_X_NOTES__: boolean;

declare var openbotRefs: Map<string, WeakRef<Element>> | undefined;
declare var openbotOverlayHost: HTMLElement | undefined;
declare var openbotControlQueue: string[] | undefined;
declare var openbotControlWake: (() => void) | undefined;
declare var openbotControlListening: boolean | undefined;
declare var openbotAgentPress: { x: number; y: number; until: number } | undefined;
