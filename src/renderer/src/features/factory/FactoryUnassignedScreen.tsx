import { Button } from "@brewbot/ui";
import { FactoryProjectView } from "@brewbot/ui/features/factory/project/FactoryProjectView";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import { EMPTY_SLPC_FILTER } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { currentText } from "@brewbot/ui/text";
import { onCleanup, onSettled, Show } from "solid-js";
import { createSlpcBoardController } from "../slpc-board/slpc-board-controller";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";

export interface FactoryUnassignedScreenProps {
  serverId: string;
  channelId: string;
  name: string;
  onBack: () => void;
  onAttach: () => void;
}

export function FactoryUnassignedScreen(props: FactoryUnassignedScreenProps) {
  const { t } = currentText();
  const board = createSlpcBoardController(
    desktopSlpcBoardHost(props.serverId),
    { ...EMPTY_SLPC_FILTER, channelId: props.channelId },
    { allPages: true },
  );
  onSettled(() => void board.reload());
  onCleanup(() => board.dispose());
  const none = () => undefined;
  return (
    <section class="factory-unassigned-screen">
      <header class="factory-unassigned-head">
        <Button variant="ghost" size="sm" onClick={() => props.onBack()}>
          {t("factoryProjects.project.back")}
        </Button>
        <h1 class="factory-title">{props.name}</h1>
        <span class="factory-grow" />
        <Button variant="default" size="sm" onClick={() => props.onAttach()}>
          {t("factoryProjects.unassignedWork.attach")}
        </Button>
      </header>
      <div class="fp-split">
        <div class="fp-split-main">
          <FactoryProjectView
            project={null}
            activity={null}
            tasks={board.items()}
            bots={[]}
            members={[]}
            status={board.status()}
            error={board.error()}
            onBack={props.onBack}
            onRetry={() => void board.reload()}
            onRerunCheck={none}
            onOpenTask={(itemId) => board.select(itemId)}
            onOpenReview={none}
            onStopTask={none}
            onResumeTask={none}
          />
        </div>
        <Show when={board.detail()}>
          {(detail) => (
            <SlpcSheet
              detail={detail()}
              readOnly
              agents={[]}
              parents={[]}
              busy={false}
              onClose={() => board.select(null)}
              onApply={none}
            />
          )}
        </Show>
      </div>
    </section>
  );
}
