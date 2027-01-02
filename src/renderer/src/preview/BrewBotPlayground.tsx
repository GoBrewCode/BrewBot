import {
  LANDING_PREVIEW_READY_MESSAGE,
  LANDING_PREVIEW_START_MESSAGE,
} from "@brewbot/contracts/landing-preview-messages";
import { prefersReducedMotion } from "@brewbot/ui/utils";
import type { JSX } from "@solidjs/web";
import { onCleanup, onSettled } from "solid-js";
import { App } from "../app/App";
import { syncColorScheme } from "../preferences/color-scheme";
import { syncLogoColor } from "../preferences/logo-color";
import { createLandingPreviewOptions } from "./landing-fixtures";
import { createMockBrewBot, type MockBrewBotControls, type MockBrewBotOptions } from "./mock-brewbot";

const LANDING_PREVIEW_READY_RETRY_MS = 250;

export interface BrewBotPlaygroundDependencies {
  createMock: (options?: MockBrewBotOptions) => MockBrewBotControls;
  loadLandingController?: () => Promise<typeof import("./landing-demo")>;
  renderApp: () => JSX.Element;
}

export interface BrewBotPlaygroundProps {
  dependencies?: BrewBotPlaygroundDependencies;
  options?: MockBrewBotOptions | undefined;
  variant?: "default" | "landing";
  theme?: "dark" | "light";
}

export function BrewBotPlayground(props: BrewBotPlaygroundProps) {
  const landingPreview = props.variant === "landing";
  const dependencies = props.dependencies ?? {
    createMock: createMockBrewBot,
    renderApp: () => <App landingPreview={landingPreview} />,
  };
  const previousApi = window.brewbot;
  const landingOptions = landingPreview ? createLandingPreviewOptions(new Date()) : undefined;
  const mock = dependencies.createMock(landingOptions ?? props.options);
  window.brewbot = mock.api;
  let landingController: { activate: () => void; dispose: () => void } | null = null;
  let controllerLoading: Promise<void> | null = null;
  let disposed = false;

  function activateLandingController(): void {
    if (!landingPreview || disposed) return;
    if (controllerLoading) return;
    controllerLoading = (dependencies.loadLandingController?.() ?? import("./landing-demo")).then((module) => {
      if (disposed) return;
      landingController = module.createLandingDemoController(mock, {
        agents: landingOptions?.agents ?? [],
        reducedMotion: prefersReducedMotion(),
      });
      landingController.activate();
    });
    void controllerLoading;
  }

  onSettled(() => syncLogoColor());

  onSettled(() => {
    if (!landingPreview) return;
    const scheme = syncColorScheme(() => props.theme ?? "dark");
    return () => scheme.stop();
  });

  onSettled(() => {
    if (!landingPreview || window.parent === window) return;
    const parent = window.parent;
    const origin = window.location.origin;
    let firstPaintFrame: number | undefined;
    let stablePaintFrame: number | undefined;
    let readyTimer: ReturnType<typeof setInterval> | undefined;
    let started = false;
    const reportReady = () => {
      parent.postMessage({ type: LANDING_PREVIEW_READY_MESSAGE }, origin);
    };
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== parent) return;
      if (event.data?.type !== LANDING_PREVIEW_START_MESSAGE) return;
      if (started) return;
      started = true;
      if (readyTimer) clearInterval(readyTimer);
      activateLandingController();
    };
    window.addEventListener("message", handleMessage);
    firstPaintFrame = window.requestAnimationFrame(() => {
      stablePaintFrame = window.requestAnimationFrame(() => {
        reportReady();
        readyTimer = setInterval(reportReady, LANDING_PREVIEW_READY_RETRY_MS);
      });
    });
    return () => {
      if (firstPaintFrame !== undefined) window.cancelAnimationFrame(firstPaintFrame);
      if (stablePaintFrame !== undefined) window.cancelAnimationFrame(stablePaintFrame);
      if (readyTimer) clearInterval(readyTimer);
      window.removeEventListener("message", handleMessage);
    };
  });

  onCleanup(() => {
    disposed = true;
    landingController?.dispose();
    mock.dispose();
    if (window.brewbot === mock.api) window.brewbot = previousApi;
  });

  return dependencies.renderApp();
}
