import { type MountedAvatar, mountAvatar } from "open-bot-avatar/dom";
import { fluffy } from "open-bot-avatar/materials/fluffy";
import { APP_LOGO_LAYERS } from "./app-logo-shape";

export const APP_LOGO_VIEW = { yaw: 0.1, pitch: -0.1 };

export function mountAppLogoLayers(host: HTMLElement, color: string, eyeColor: string): MountedAvatar[] {
  return APP_LOGO_LAYERS.map((layer) => {
    const target = document.createElement("span");
    target.className = "app-logo-layer";
    host.appendChild(target);
    return mountAvatar(target, {
      definition: layer.definition,
      color: layer.color ?? color,
      eyeColor,
      depth: layer.depth,
      material: fluffy,
      view: APP_LOGO_VIEW,
      still: true,
      reducedMotion: "system",
      label: "",
    });
  });
}
