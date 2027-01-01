import { LOCAL_SERVER_ID } from "@brewbot/contracts/ipc";
import { SkillsView } from "@brewbot/ui/features/skills/SkillsView";
import { createEffect, createSignal, Show, untrack } from "solid-js";
import { useNavigation } from "../../navigation";
import { useAgents } from "../agents/agents-context";
import { useConversationController } from "../conversation/conversation-controller-context";
import { serverCanAdminister } from "../servers/server-capabilities";
import { useServers } from "../servers/servers-context";
import { createMarketplaceController } from "../settings/marketplace-controller";
import { AddSkillDialog } from "./AddSkillDialog";

export interface SkillsPageProps {
  serverId: string;
  agentId?: string | undefined;
  onBack: () => void;
}

export function SkillsPage(props: SkillsPageProps) {
  const { agentList } = useAgents();
  const { servers } = useServers();
  const { selectAgent } = useNavigation();
  const conversation = useConversationController();
  const server = () => servers().find((entry) => entry.id === props.serverId);
  const canWrite = () =>
    serverCanAdminister(server(), "skills-admin-v1") &&
    !conversation.submitting() &&
    conversation.voicePhase() === "idle" &&
    !conversation.editingDeliveryId();
  const writeSkill = (botId: string) => {
    const target = server();
    if (!serverCanAdminister(target, "skills-admin-v1")) return;
    selectAgent(botId);
    conversation.startSkillCreation({ serverId: target.id, agentId: botId });
    props.onBack();
  };
  const hostServerId = () => (props.serverId === LOCAL_SERVER_ID ? undefined : props.serverId);
  const controller = createMarketplaceController({
    open: true,
    get agents() {
      return agentList().map((agent) => ({
        id: agent.id,
        name: agent.name,
        title: agent.title,
        avatarSeed: agent.avatarSeed,
        avatarHue: agent.avatarHue,
        avatarUrl: agent.avatarUrl,
      }));
    },
    get activeAgentId() {
      return props.agentId ?? "";
    },
    onOpenChange: () => undefined,
    get hostServerId() {
      return hostServerId();
    },
    skillLibrary: true,
    githubSkills: true,
  });
  const model = controller.model;
  const [botId, setBotId] = createSignal<string | null>(props.agentId ?? null);
  const [adding, setAdding] = createSignal<{ botId: string | null } | null>(null);

  createEffect(
    () => agentList().length,
    () => untrack(() => model.readSkills()),
  );

  return (
    <>
      <SkillsView
        model={model}
        botId={botId()}
        onBotChange={setBotId}
        onBack={props.onBack}
        onAdd={(picked) => setAdding({ botId: picked })}
      />
      <Show when={adding()} keyed>
        {(request) => (
          <AddSkillDialog
            model={model}
            serverId={hostServerId()}
            initialBotId={request.botId}
            onWriteSkill={canWrite() ? writeSkill : undefined}
            onDone={() => setAdding(null)}
            onCancel={() => setAdding(null)}
          />
        )}
      </Show>
    </>
  );
}
