import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { Button } from "../../button";

export interface PageShellProps {
  titleId: string;
  title: string;
  menuLabel: string;
  menu: JSX.Element;
  actions?: JSX.Element;
  notices?: JSX.Element;
  fill?: boolean | undefined;
  children: JSX.Element;
}

export function PageShell(props: PageShellProps) {
  return (
    <section class="page-shell" aria-labelledby={props.titleId}>
      <header class="page-shell-head">
        <h1 id={props.titleId} class="page-shell-title">
          {props.title}
        </h1>
        <div class="page-shell-actions">{props.actions}</div>
      </header>
      <div class="page-shell-frame">
        <nav class="page-shell-menu" aria-label={props.menuLabel}>
          {props.menu}
        </nav>
        <div class="page-shell-main" data-fill={props.fill ? "" : undefined}>
          {props.notices}
          {props.children}
        </div>
      </div>
    </section>
  );
}

export function PageMenuGroup(props: { label?: string | undefined; children: JSX.Element }) {
  return (
    <div class="page-menu-group">
      <Show when={props.label}>{(label) => <h2 class="page-menu-heading">{label()}</h2>}</Show>
      {props.children}
    </div>
  );
}

export function PageMenuItem(props: {
  label: string;
  current?: boolean | undefined;
  lead?: JSX.Element;
  count?: string | undefined;
  countTone?: "need" | undefined;
  countLabel?: string | undefined;
  onSelect: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      class="page-menu-item"
      aria-current={props.current ? "page" : undefined}
      onClick={() => props.onSelect()}
    >
      <Show when={props.lead}>
        <span class="page-menu-lead" aria-hidden="true">
          {props.lead}
        </span>
      </Show>
      <span class="page-menu-label">{props.label}</span>
      <Show when={props.count}>
        {(count) => (
          <span class="page-menu-count" data-tone={props.countTone} title={props.countLabel}>
            {count()}
          </span>
        )}
      </Show>
    </Button>
  );
}
