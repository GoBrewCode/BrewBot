import { Button } from "@brewbot/ui";
import { SlpcBoardView } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import { SlpcIntakeDialog } from "@brewbot/ui/features/slpc-board/SlpcIntakeDialog";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import { EMPTY_SLPC_FILTER, type SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { useText } from "@brewbot/ui/text";
import { createSignal, onCleanup, Show } from "solid-js";
import { createSlpcBoardController } from "./slpc-board-controller";
import type { SlpcBoardHost } from "./slpc-board-port";

export function SlpcBoardScreen(props: {
  host: SlpcBoardHost;
  agents: readonly SlpcBoardAgent[];
  initialFilter?: SlpcHarnessFilter | null;
}) {
  const { t } = useText();
  const board = createSlpcBoardController(props.host);
  if (props.initialFilter) {
    board.setFilter({
      ...EMPTY_SLPC_FILTER,
      state: props.initialFilter.state ?? null,
      approval: props.initialFilter.approval ?? null,
    });
  }
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  onCleanup(board.dispose);
  const parents = () => board.items().map(({ id, title, type }) => ({ id, title, type }));
  return (
    <div class="slpc-board-window-page">
      <SlpcBoardView
        stateCounts={board.stateCounts()}
        items={board.items()}
        total={board.total()}
        page={board.page()}
        filter={board.filter()}
        agents={props.agents}
        status={board.status()}
        error={board.error()}
        onRetry={() => void board.retry()}
        onFilterChange={board.setFilter}
        onPage={board.setPage}
        onSelectItem={(id) => board.select(id)}
        actions={
          <Button variant="outline" size="sm" onClick={() => setIntakeOpen(true)}>
            {t("slpcBoard.intake.title")}
          </Button>
        }
        detail={
          <Show when={board.detail()}>
            {(detail) => (
              <SlpcSheet
                detail={detail()}
                agents={props.agents}
                parents={parents()}
                busy={board.busy()}
                error={board.actionError()}
                onClose={() => board.select(null)}
                onApply={(change) => void board.apply(change)}
              />
            )}
          </Show>
        }
      />
      <Show when={intakeOpen()}>
        <SlpcIntakeDialog
          parents={parents()}
          busy={board.busy()}
          error={board.actionError()}
          onClose={() => setIntakeOpen(false)}
          onSubmit={async (change) => {
            const result = await board.apply(change);
            if (result !== null) setIntakeOpen(false);
          }}
        />
      </Show>
    </div>
  );
}
