import { SlidingTabs } from "@brewbot/ui";
import { For } from "solid-js";

export interface PageGroupTab {
  id: string;
  label: string;
}

export function PageGroupTabs(props: {
  label: string;
  tabs: readonly PageGroupTab[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <SlidingTabs.Root class="page-group-bar" value={props.value} onChange={props.onChange}>
      <SlidingTabs.List class="page-group-tabs" aria-label={props.label}>
        <For each={props.tabs}>{(tab) => <SlidingTabs.Trigger value={tab.id}>{tab.label}</SlidingTabs.Trigger>}</For>
      </SlidingTabs.List>
    </SlidingTabs.Root>
  );
}
