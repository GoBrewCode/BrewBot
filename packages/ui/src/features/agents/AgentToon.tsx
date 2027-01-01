import { bloubAvatarProfile } from "../../bloub-avatar";
import type { AgentProfile } from "../../data";
import { AgentAvatar } from "./AgentAvatar";

export interface AgentToonProps {
  agent: Pick<AgentProfile, "avatarSeed" | "avatarHue" | "avatarColor" | "avatarUrl"> | undefined;
  seed: string;
  size: "sm" | "md" | "lg";
  working?: boolean;
  /** "hover" keeps the head still until the figure is hovered or focused. */
  motion?: "always" | "hover";
}

export function AgentToon(props: AgentToonProps) {
  const seed = () => props.agent?.avatarSeed ?? props.seed;
  const color = () => bloubAvatarProfile(seed(), props.agent?.avatarHue ?? null).color;
  return (
    <span
      class="toon"
      data-size={props.size}
      data-working={props.working ? "" : undefined}
      style={{ "--toon-color": color() }}
      aria-hidden="true"
    >
      <span class="toon-shadow" />
      <span class="toon-foot" />
      <span class="toon-foot toon-foot-end" />
      <span class="toon-body" />
      <span class="toon-arm" />
      <span class="toon-arm toon-arm-end" />
      <AgentAvatar
        agent={props.agent}
        seed={seed()}
        class="toon-head"
        motion={props.motion ?? "always"}
        mood={props.working ? "working" : "idle"}
      />
    </span>
  );
}
