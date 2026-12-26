import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createComponent } from "solid-js";
import { expect, it, vi } from "vitest";
import { channelViewsOpenId, channelViewsShown, SidebarChannelViewList } from "./SidebarChannelRow";
import { type SidebarScope, SidebarScopeContext } from "./sidebar-scope";
import type { SidebarChannelViews, SidebarProps } from "./sidebar-types";

type ViewsProps = Pick<SidebarProps, "channelViews" | "compact" | "collapsedSectionIds">;

function renderViews(options: {
  views: SidebarChannelViews["views"];
  open: boolean;
  compact?: boolean;
  active?: SidebarChannelViews["active"];
  onOpen?: SidebarChannelViews["onOpen"];
}) {
  const props: ViewsProps = {
    compact: options.compact ?? false,
    collapsedSectionIds: options.open ? [channelViewsOpenId("c1")] : [],
    channelViews: { views: options.views, active: options.active ?? null, onOpen: options.onOpen ?? vi.fn() },
  };
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: the list reads only these props from the sidebar scope
  const scope = { props } as SidebarScope;
  render(() =>
    createComponent(SidebarScopeContext, {
      value: scope,
      get children() {
        return createComponent(SidebarChannelViewList, { channelId: "c1" });
      },
    }),
  );
}

it("lists only the views the server allows, and only while the project is open", () => {
  renderViews({ views: ["chat"], open: true });
  expect(screen.getByRole("button", { name: "Chat" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Work" })).toBeNull();
});

it("shows no views when the project is closed", () => {
  renderViews({ views: ["chat", "work"], open: false });
  expect(screen.queryByRole("button", { name: "Work" })).toBeNull();
});

it("shows no views in the compact sidebar", () => {
  renderViews({ views: ["chat", "work"], open: true, compact: true });
  expect(screen.queryByRole("button", { name: "Work" })).toBeNull();
});

it("marks the active view and reports the chosen channel and view", () => {
  const onOpen = vi.fn();
  renderViews({
    views: ["chat", "work"],
    open: true,
    active: { channelId: "c1", view: "work" },
    onOpen,
  });
  expect(screen.getByRole("button", { name: "Work" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("button", { name: "Chat" }).getAttribute("aria-current")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Chat" }));
  expect(onOpen).toHaveBeenCalledWith("c1", "chat");
});

it("needs the channel views prop and an open, non-compact project to show views", () => {
  const open: ViewsProps = {
    collapsedSectionIds: [channelViewsOpenId("c1")],
    compact: false,
    channelViews: undefined,
  };
  expect(channelViewsShown(open, "c1")).toBe(false);
  const withViews: ViewsProps = { ...open, channelViews: { views: ["chat"], active: null, onOpen: vi.fn() } };
  expect(channelViewsShown(withViews, "c1")).toBe(true);
  expect(channelViewsShown(withViews, "c2")).toBe(false);
  expect(channelViewsShown({ ...withViews, compact: true }, "c1")).toBe(false);
});
