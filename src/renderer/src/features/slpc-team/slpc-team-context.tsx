import {
  type AgentProviderId,
  isSlpcTeamStep,
  type SlpcTeamDefaults,
  type SlpcTeamPending,
  type SlpcTeamStep,
} from "@brewbot/contracts/ipc";
import { SlpcTeamDialog, type SlpcTeamFailureView } from "@brewbot/ui/features/slpc-team/SlpcTeamDialog";
import {
  type SlpcTeamAgentChoice,
  seatDraftsFromDefaults,
  seatDraftsFromSeats,
} from "@brewbot/ui/features/slpc-team/slpc-team-model";
import { useText } from "@brewbot/ui/text";
import { createContext, createSignal, type ParentProps, Show, useContext } from "solid-js";
import { useAgents } from "../agents/agents-context";
import { useChannels } from "../channels/channels-context";
import { useServerSettings } from "../servers/server-settings";
import { useServers } from "../servers/servers-context";
import { useWindowPage } from "../window/window-page-context";
import { createProgressRefresh, loadSlpcTeam, openCreatedGroup } from "./slpc-team-flow";
import { desktopSlpcTeamHost, type SlpcTeamHost } from "./slpc-team-port";

export interface SlpcTeamOpener {
  open(): void;
  available(): boolean;
}

interface Session {
  readonly host: SlpcTeamHost;
  readonly defaults: SlpcTeamDefaults | null;
  readonly pending: SlpcTeamPending | null;
  readonly teamId: string;
  readonly loadError: string | null;
}

const PROGRESS_INTERVAL_MS = 1000;
const ALL_STEPS: readonly SlpcTeamStep[] = ["bots", "group", "roles", "plugin", "harness", "goal"];
const EMPTY_DEFAULTS: SlpcTeamDefaults = { provider: null, seats: null };

const SlpcTeamContext = createContext<SlpcTeamOpener>();

export function useSlpcTeam(): SlpcTeamOpener {
  const context = useContext(SlpcTeamContext);
  if (!context) throw new Error("SlpcTeam is unavailable outside its provider.");
  return context;
}

export function slpcTeamErrorStep(error: unknown): SlpcTeamStep {
  const step = error instanceof Error && "step" in error ? error.step : undefined;
  return isSlpcTeamStep(step) ? step : "bots";
}

export function slpcTeamErrorCode(error: unknown): string {
  if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code;
  return "error.slpcTeam.step";
}

export function SlpcTeamProvider(props: ParentProps) {
  const { t, errorMessage } = useText();
  const servers = useServers();
  const agents = useAgents();
  const channels = useChannels();
  const windowPage = useWindowPage();
  const { openServerSettings } = useServerSettings();
  const [session, setSession] = createSignal<Session | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [done, setDone] = createSignal<readonly SlpcTeamStep[]>([]);
  const [failure, setFailure] = createSignal<SlpcTeamFailureView | null>(null);
  const [errorText, setErrorText] = createSignal<string | null>(null);
  const localServerId = () => servers.servers().find((server) => server.kind === "local")?.id ?? null;

  const available = () => servers.activeServer()?.kind === "local";

  const close = () => {
    setSession(null);
    setBusy(false);
    setDone([]);
    setFailure(null);
    setErrorText(null);
  };

  const open = () => {
    const serverId = localServerId();
    if (serverId === null) return;
    const host = desktopSlpcTeamHost(serverId);
    void loadSlpcTeam(host, (error) => errorMessage(error, t("error.slpcTeam.load"))).then((loaded) => {
      setDone(loaded.pending?.done ?? []);
      setSession({ host, ...loaded, teamId: loaded.pending?.teamId ?? crypto.randomUUID() });
    });
  };

  const signedInProviders = (): AgentProviderId[] =>
    (agents.agentStatus().providers ?? [])
      .filter((provider) => provider.state === "available")
      .map((provider) => provider.id);

  const agentChoices = (): SlpcTeamAgentChoice[] =>
    agents.agentList().map((agent) => ({ id: agent.id, name: agent.name }));

  const submit = async (host: SlpcTeamHost, input: Parameters<SlpcTeamHost["create"]>[0]) => {
    setBusy(true);
    setErrorText(null);
    setFailure(null);
    setDone([]);
    const refresh = createProgressRefresh(() => host.pending(), setDone);
    const poll = setInterval(() => void refresh(input.teamId), PROGRESS_INTERVAL_MS);
    try {
      const result = await host.create(input);
      clearInterval(poll);
      setDone(ALL_STEPS);
      close();
      openCreatedGroup(result.channelId, { showAgents: windowPage.showAgents, open: channels.open });
    } catch (error) {
      clearInterval(poll);
      setErrorText(errorMessage(error, t("error.slpcTeam.step")));
      setFailure({ step: slpcTeamErrorStep(error), code: slpcTeamErrorCode(error) });
      setBusy(false);
      await refresh(input.teamId).catch(() => undefined);
    }
  };

  const startOver = () => {
    const current = session();
    if (!current) return;
    void current.host
      .discard(current.teamId)
      .then(() => {
        close();
        open();
      })
      .catch((error: unknown) => setErrorText(errorMessage(error, t("error.slpcTeam.step"))));
  };

  const signIn = (trigger: HTMLElement) => {
    const serverId = localServerId();
    close();
    if (serverId !== null) openServerSettings(serverId, trigger, "providers");
  };

  return (
    <SlpcTeamContext value={{ open, available }}>
      {props.children}
      <Show when={session()}>
        {(current) => {
          const defaults = () => current().defaults ?? EMPTY_DEFAULTS;
          const fallback = () => seatDraftsFromDefaults(defaults());
          const pending = current().pending;
          return (
            <SlpcTeamDialog
              teamId={current().teamId}
              drafts={pending?.seats ? seatDraftsFromSeats(pending.seats, fallback()) : fallback()}
              signedIn={signedInProviders()}
              agents={agentChoices()}
              modelOptions={agents.modelOptions()}
              agentStatus={agents.agentStatus()}
              pending={pending}
              busy={busy()}
              done={done()}
              failure={failure()}
              errorText={errorText() ?? current().loadError}
              loadFailed={current().loadError !== null}
              onCreate={(input) => void submit(current().host, input)}
              onStartOver={startOver}
              onRetry={() => {
                close();
                open();
              }}
              onSignIn={signIn}
              onClose={close}
            />
          );
        }}
      </Show>
    </SlpcTeamContext>
  );
}
