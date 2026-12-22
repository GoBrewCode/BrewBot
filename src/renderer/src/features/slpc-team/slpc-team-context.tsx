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
  type SlpcTeamModelChoice,
  seatDraftsFromDefaults,
} from "@brewbot/ui/features/slpc-team/slpc-team-model";
import { useText } from "@brewbot/ui/text";
import { createContext, createSignal, type ParentProps, Show, useContext } from "solid-js";
import { useAgents } from "../agents/agents-context";
import { useServers } from "../servers/servers-context";
import { desktopSlpcTeamHost, type SlpcTeamHost } from "./slpc-team-port";

export interface SlpcTeamOpener {
  open(): void;
}

interface Session {
  readonly host: SlpcTeamHost;
  readonly defaults: SlpcTeamDefaults;
  readonly pending: SlpcTeamPending | null;
  readonly teamId: string;
}

const SlpcTeamContext = createContext<SlpcTeamOpener>();

export function useSlpcTeam(): SlpcTeamOpener {
  const context = useContext(SlpcTeamContext);
  if (!context) throw new Error("SlpcTeam is unavailable outside its provider.");
  return context;
}

function signedInProviders(defaults: SlpcTeamDefaults): AgentProviderId[] {
  return defaults.provider === null ? [] : [defaults.provider];
}

export function slpcTeamErrorStep(error: unknown): SlpcTeamStep {
  const step = error instanceof Error && "step" in error ? error.step : undefined;
  return isSlpcTeamStep(step) ? step : "bots";
}

export function slpcTeamErrorCode(error: unknown): string {
  if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code;
  return "error.slpcTeam.step";
}

export function SlpcTeamProvider(props: ParentProps<{ onCreated?: (channelId: string) => void }>) {
  const { t, errorMessage } = useText();
  const servers = useServers();
  const agents = useAgents();
  const [session, setSession] = createSignal<Session | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [done, setDone] = createSignal<readonly SlpcTeamStep[]>([]);
  const [failure, setFailure] = createSignal<SlpcTeamFailureView | null>(null);
  const [errorText, setErrorText] = createSignal<string | null>(null);
  const localServerId = () => servers.servers().find((server) => server.kind === "local")?.id ?? null;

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
    void Promise.all([host.defaults(), host.pending()]).then(([defaults, pending]) => {
      setSession({ host, defaults, pending, teamId: pending?.teamId ?? crypto.randomUUID() });
    });
  };

  const agentChoices = (): SlpcTeamAgentChoice[] =>
    agents.agentList().map((agent) => ({ id: agent.id, name: agent.name }));

  const modelChoices = (defaults: SlpcTeamDefaults): SlpcTeamModelChoice[] => {
    const seen = new Map<string, SlpcTeamModelChoice>();
    for (const seat of Object.values(defaults.seats ?? {})) {
      seen.set(`${seat.provider}:${seat.model}`, { provider: seat.provider, id: seat.model, name: seat.model });
    }
    return [...seen.values()];
  };

  const submit = async (host: SlpcTeamHost, input: Parameters<SlpcTeamHost["create"]>[0]) => {
    setBusy(true);
    setErrorText(null);
    setFailure(null);
    try {
      const result = await host.create(input);
      setDone(["bots", "group", "roles", "plugin", "harness", "goal"]);
      props.onCreated?.(result.channelId);
      close();
    } catch (error) {
      setErrorText(errorMessage(error, t("error.slpcTeam.step")));
      setFailure({ step: slpcTeamErrorStep(error), code: slpcTeamErrorCode(error) });
      setBusy(false);
    }
  };

  const startOver = () => {
    const current = session();
    if (!current) return;
    void current.host.discard(current.teamId).then(() => {
      setSession({ ...current, pending: null, teamId: crypto.randomUUID() });
    });
  };

  return (
    <SlpcTeamContext value={{ open }}>
      {props.children}
      <Show when={session()}>
        {(current) => (
          <SlpcTeamDialog
            teamId={current().teamId}
            drafts={seatDraftsFromDefaults(current().defaults)}
            signedIn={signedInProviders(current().defaults)}
            agents={agentChoices()}
            models={modelChoices(current().defaults)}
            pending={current().pending}
            busy={busy()}
            done={done()}
            failure={failure()}
            errorText={errorText()}
            onCreate={(input) => void submit(current().host, input)}
            onStartOver={startOver}
            onSignIn={() => close()}
            onClose={close}
          />
        )}
      </Show>
    </SlpcTeamContext>
  );
}
