import type { ClientAgentSummary } from "@brewbot/contracts/ipc";
import { createSignal } from "solid-js";
import { appPort } from "../../app/app-port";

const [quitShortcutHintAgents, setQuitShortcutHintAgents] = createSignal<ClientAgentSummary[] | null>(null);

const quitShortcutHintShown = () => quitShortcutHintAgents() !== null;

export function watchQuitShortcutHint(): () => void {
  return appPort().onQuitShortcutHint((agents) => setQuitShortcutHintAgents(agents));
}

export { quitShortcutHintAgents, quitShortcutHintShown };
