import { DEFAULT_APP_LANGUAGE } from "@brewbot/contracts/app-language";
import { loadLocale, resolveLocale } from "@brewbot/i18n";
import { createLazyFileRoute } from "@tanstack/solid-router";
import { createClientOnlyFn } from "@tanstack/solid-start";
import { createSignal, lazy, onSettled, Show } from "solid-js";

const loadPlayground = createClientOnlyFn(() => import("@brewbot/renderer-preview"));

const BrewBotPlayground = lazy(() =>
  Promise.all([
    loadPlayground(),
    loadLocale(resolveLocale(DEFAULT_APP_LANGUAGE, navigator.language)).catch(() => undefined),
  ]).then(([module]) => ({ default: module.BrewBotPlayground })),
);

export const Route = createLazyFileRoute("/app-preview")({ component: AppPreviewPage });

export function AppPreviewPage() {
  const [mounted, setMounted] = createSignal(false);
  onSettled(() => {
    setMounted(true);
  });

  return (
    <div id="root" class="brewbot-playground-root" data-preview-variant="landing">
      <Show
        when={mounted()}
        fallback={<div class="brewbot-playground-loading" role="status" aria-label="Loading BrewBot preview" />}
      >
        <BrewBotPlayground variant="landing" />
      </Show>
    </div>
  );
}
