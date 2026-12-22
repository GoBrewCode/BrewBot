import { renderAvatarSvg } from "open-bot-avatar";
import { type MountedAvatar, mountAvatar } from "open-bot-avatar/dom";
import { fluffy } from "open-bot-avatar/materials/fluffy";
import { createEffect, onCleanup, onSettled } from "solid-js";
import { APP_LOGO_AVATAR } from "./app-logo-shape";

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
    color: style.getPropertyValue("--app-logo-background").trim() || "#f5a623",
    eyeColor: style.getPropertyValue("--app-logo-eye").trim() || "#151515",
  };
}

export function appLogoSvg(color: string, eyeColor: string): string {
  return renderAvatarSvg(APP_LOGO_AVATAR, { color, eyeColor, reducedMotion: true });
}

const FACING = { yaw: 0.3, pitch: -0.2 };
const NO_TURN = { yaw: 0, pitch: 0 };

export function AppLogo(props: AppLogoProps) {
  const className = () => ["app-logo", props.class].filter(Boolean).join(" ");
  const animation = () => props.animation ?? "none";
  const mood = () => (animation() === "surprised" ? "happy" : "neutral");
  const followPointer = () => props.interactive === true || props.pointerArea !== undefined;
  const still = () => animation() === "none" && props.interactive !== true;
  let host: HTMLSpanElement | undefined;
  let avatar: MountedAvatar | undefined;
  let celebrateTimer: number | undefined;

  function celebrate(): void {
    if (!props.interactive) return;
    window.clearTimeout(celebrateTimer);
    avatar?.update({ state: "done" });
    celebrateTimer = window.setTimeout(() => avatar?.update({ state: "idle" }), CELEBRATE_MS);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    celebrate();
  }

  createEffect(
    () => ({ followPointer: followPointer(), view: followPointer() ? NO_TURN : FACING, still: still(), mood: mood() }),
    (options) => avatar?.update(options),
  );

  createEffect(
    () => props.variant,
    () => {
      if (host) avatar?.update(colorsOf(host));
    },
  );

  onSettled(() => {
    if (!host) return;
    const element = host;
    avatar = mountAvatar(element, {
      definition: APP_LOGO_AVATAR,
      ...colorsOf(element),
      material: fluffy,
      followPointer: followPointer(),
      view: followPointer() ? NO_TURN : FACING,
      still: still(),
      mood: mood(),
      reducedMotion: "system",
      label: props.interactive ? "Animate BrewBot logo" : "",
    });
    const observer = new MutationObserver(() => avatar?.update(colorsOf(element)));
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
    avatar?.destroy();
    avatar = undefined;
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
