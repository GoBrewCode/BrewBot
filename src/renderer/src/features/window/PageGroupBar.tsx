import { PageGroupTabs } from "@brewbot/ui/features/window/PageGroupTabs";
import { type PageGroupPage, pageGroupTabsFor } from "@brewbot/ui/features/window/page-groups";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import { openWindowPage, useWindowPage } from "./window-page-context";

const LABEL = {
  slpcBoard: "app.pageGroup.workItems",
  tasks: "app.rail.tasks",
  dashboard: "app.pageGroup.overview",
  library: "app.rail.library",
  schedule: "app.rail.schedule",
  workflows: "app.rail.workflows",
  openFactory: "app.rail.openFactory",
} as const satisfies Record<PageGroupPage, string>;

export function PageGroupBar(props: {
  page: string;
  available: (page: PageGroupPage) => boolean;
  onOpen: (page: PageGroupPage) => void;
}) {
  const { t } = useText();
  const tabs = () => pageGroupTabsFor(props.page, props.available).map((page) => ({ id: page, label: t(LABEL[page]) }));
  return (
    <Show when={tabs().length > 0}>
      <PageGroupTabs
        label={t("app.rail.label")}
        tabs={tabs()}
        value={props.page}
        onChange={(id) => {
          const page = tabs().find((tab) => tab.id === id);
          if (page) props.onOpen(page.id);
        }}
      />
    </Show>
  );
}

export function WindowGroupBar(props: { page: string }) {
  const windowPage = useWindowPage();
  return (
    <PageGroupBar
      page={props.page}
      available={windowPage.pageAvailable}
      onOpen={(page) => openWindowPage(windowPage, page, null)}
    />
  );
}
