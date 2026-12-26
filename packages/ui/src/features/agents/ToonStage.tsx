import { Button } from "@brewbot/ui";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { ChevronDown, ChevronUp } from "../../icons";
import { useText } from "../../text";

export interface ToonStageProps {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: JSX.Element;
  collapsed?: JSX.Element;
}

export function ToonStage(props: ToonStageProps) {
  const { t } = useText();
  return (
    <section class="toon-stage" aria-label={props.label} data-open={props.open ? "" : undefined}>
      <Show when={props.open} fallback={<div class="toon-stage-collapsed">{props.collapsed}</div>}>
        {props.children}
      </Show>
      <Button
        variant="ghost"
        size="icon-sm"
        class="toon-stage-toggle"
        aria-label={props.open ? t("slpcBoard.stage.hide") : t("slpcBoard.stage.show")}
        aria-expanded={props.open ? "true" : "false"}
        onClick={() => props.onOpenChange(!props.open)}
      >
        <Show when={props.open} fallback={<ChevronDown />}>
          <ChevronUp />
        </Show>
      </Button>
    </section>
  );
}

export interface ToonPodiumProps {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  tone?: string;
  children: JSX.Element;
}

export function ToonPodium(props: ToonPodiumProps) {
  return (
    <span class="toon-podium" data-level={props.level} data-tone={props.tone}>
      {props.children}
    </span>
  );
}

export function ToonCast(props: { children: JSX.Element }) {
  return <ul class="toon-cast">{props.children}</ul>;
}

export function ToonSpot(props: { children: JSX.Element }) {
  return <li class="toon-spot">{props.children}</li>;
}

export function ToonSays(props: { children: JSX.Element }) {
  return (
    <span class="toon-says">
      <span class="toon-says-text">{props.children}</span>
    </span>
  );
}
