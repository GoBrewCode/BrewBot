import type { MountedAvatar } from "open-bot-avatar/dom";
import { createEffect, onCleanup, onSettled } from "solid-js";
import { APP_LOGO_VIEW, mountAppLogoLayers } from "./app-logo-layers";

export type AppLogoAnimation = "none" | "blink" | "look-around" | "surprised";
export type AppLogoVariant = "production" | "dev" | "preview";

export interface AppLogoProps {
  variant: AppLogoVariant;
  animation?: AppLogoAnimation;
  interactive?: boolean;
  pointerArea?: HTMLElement | undefined;
  class?: string;
}

const CELEBRATE_MS = 1_800;

function colorsOf(element: HTMLElement): { color: string; eyeColor: string } {
  const style = getComputedStyle(element);
  return {
    color: style.getPropertyValue("--app-logo-background").trim() || "#5cb050",
    eyeColor: style.getPropertyValue("--app-logo-eye").trim() || "#151515",
  };
}

const NO_TURN = { yaw: 0, pitch: 0 };

export function AppLogo(props: AppLogoProps) {
  const className = () => ["app-logo", props.class].filter(Boolean).join(" ");
  const animation = () => props.animation ?? "none";
  const mood = () => (animation() === "surprised" ? "happy" : "neutral");
  const followPointer = () => props.interactive === true || props.pointerArea !== undefined;
  const still = () => animation() === "none" && props.interactive !== true;
  let host: HTMLSpanElement | undefined;
  let layers: MountedAvatar[] = [];
  let cat: MountedAvatar | undefined;
  let celebrateTimer: number | undefined;

  function recolor(element: HTMLElement): void {
    const { color, eyeColor } = colorsOf(element);
    layers[0]?.update({ color });
    cat?.update({ eyeColor });
  }

  function celebrate(): void {
    if (!props.interactive) return;
    window.clearTimeout(celebrateTimer);
    cat?.update({ state: "done" });
    celebrateTimer = window.setTimeout(() => cat?.update({ state: "idle" }), CELEBRATE_MS);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    celebrate();
  }

  createEffect(
    () => ({
      followPointer: followPointer(),
      view: followPointer() ? NO_TURN : APP_LOGO_VIEW,
      still: still(),
      mood: mood(),
    }),
    (options) => cat?.update(options),
  );

  createEffect(
    () => props.variant,
    () => {
      if (host) recolor(host);
    },
  );

  onSettled(() => {
    if (!host) return;
    const element = host;
    const { color, eyeColor } = colorsOf(element);
    layers = mountAppLogoLayers(element, color, eyeColor);
    cat = layers.at(-1);
    cat?.update({
      followPointer: followPointer(),
      view: followPointer() ? NO_TURN : APP_LOGO_VIEW,
      still: still(),
      mood: mood(),
      label: props.interactive ? "Animate BrewBot logo" : "",
    });
    const observer = new MutationObserver(() => recolor(element));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class", "data-theme"] });
    element.addEventListener("click", celebrate);
    element.addEventListener("keydown", handleKeyDown);
    return () => {
      observer.disconnect();
      element.removeEventListener("click", celebrate);
      element.removeEventListener("keydown", handleKeyDown);
    };
  });

  onCleanup(() => {
    window.clearTimeout(celebrateTimer);
    for (const layer of layers) layer.destroy();
    layers = [];
    cat = undefined;
  });

  return (
    <span
      ref={(element) => (host = element)}
      class={className()}
      data-animation={animation()}
      data-interactive={props.interactive ? "true" : undefined}
      data-variant={props.variant}
      tabindex={props.interactive ? 0 : undefined}
    />
  );
}
