import { SlpcBoardView } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import type { SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { onCleanup } from "solid-js";
import { createSlpcBoardController } from "./slpc-board-controller";
import type { SlpcBoardHost } from "./slpc-board-port";

export function SlpcBoardScreen(props: { host: SlpcBoardHost; agents: readonly SlpcBoardAgent[] }) {
  const board = createSlpcBoardController(props.host);
  onCleanup(board.dispose);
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
      />
    </div>
  );
}
