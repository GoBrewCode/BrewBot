import type { SlpcRoom } from "@brewbot/contracts/ipc";
import { Button, Progress } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { roomProgress } from "./slpc-board-model";

export function SlpcRooms(props: {
  rooms: readonly SlpcRoom[];
  selectedRoomId: number | null;
  onSelectRoom: (id: number | null) => void;
}) {
  const { t, format } = useText();
  return (
    <nav class="slpc-rooms" aria-label={t("slpcBoard.rooms.title")}>
      <h2 class="slpc-rooms-title">{t("slpcBoard.rooms.title")}</h2>
      <Button
        variant="ghost"
        class="slpc-room"
        aria-pressed={props.selectedRoomId === null ? "true" : "false"}
        onClick={() => props.onSelectRoom(null)}
      >
        <span class="slpc-room-title">{t("slpcBoard.rooms.all")}</span>
      </Button>
      <Show when={props.rooms.length > 0} fallback={<p class="slpc-rooms-empty">{t("slpcBoard.rooms.empty")}</p>}>
        <For each={props.rooms}>
          {(room) => {
            const progress = roomProgress(room);
            return (
              <Button
                variant="ghost"
                class="slpc-room"
                aria-pressed={props.selectedRoomId === room.item.id ? "true" : "false"}
                onClick={() => props.onSelectRoom(room.item.id)}
              >
                <span class="slpc-room-title">
                  <span class="slpc-item-id">#{format.number(room.item.id)}</span> {room.item.title}
                </span>
                <span class="slpc-room-progress">
                  <Progress class="slpc-progress" value={progress.percent} maxValue={100} />
                  <span class="slpc-room-count">
                    {t("slpcBoard.room.progress", { closed: progress.closed, total: progress.total })}
                  </span>
                </span>
              </Button>
            );
          }}
        </For>
      </Show>
    </nav>
  );
}
