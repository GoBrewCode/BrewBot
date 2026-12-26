import { onSettled } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { openChat, PrototypeApp } from "./prototype-support";
import { AGENTS, CHANNEL_SEEDS, setupTeam, TEAM_ID } from "./slpc-team-app-fixtures";

const meta = {
  title: "App/SlpcTeam",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function openHarness(root: HTMLElement): boolean {
  const button = [...root.querySelectorAll<HTMLElement>("nav.window-rail button")].find((element) =>
    (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().startsWith("Harness"),
  );
  button?.click();
  return button !== undefined;
}

function TeamApp(props: { open: (root: HTMLElement) => boolean }) {
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    if (!root) return;
    const host = root;
    const observer = new MutationObserver(() => {
      if (props.open(host)) observer.disconnect();
    });
    observer.observe(host, { subtree: true, childList: true });
    return () => observer.disconnect();
  });
  return (
    <div style={{ height: "100%" }} ref={(element) => (root = element)}>
      <PrototypeApp options={{ channels: CHANNEL_SEEDS, agents: AGENTS }} setup={setupTeam} />
    </div>
  );
}

/** The channel of an SLPC team, with the team on the stage above the chat. */
export const Channel: Story = { render: () => <TeamApp open={(root) => openChat(root, TEAM_ID)} /> };

/** The Harness page of the same team, with one podium for each state. */
export const Harness: Story = { render: () => <TeamApp open={openHarness} /> };
