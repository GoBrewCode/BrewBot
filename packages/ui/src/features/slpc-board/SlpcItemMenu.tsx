import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { buttonVariants, DropdownMenu, Ellipsis } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { STATE_KEY } from "./slpc-board-model";

export function SlpcItemMenu(props: {
  item: SlpcListItem;
  moves?: readonly SlpcState[];
  onMove?: (state: SlpcState) => void;
  onDrop?: () => void;
  onDelete: () => void;
}) {
  const { t } = useText();
  const canDrop = () => props.onDrop !== undefined && props.item.allowedNextStates.includes("Removed");
  const moves = () => (props.moves ?? []).filter((state) => !canDrop() || state !== "Removed");
  return (
    <DropdownMenu.Root placement="bottom-end" gutter={4} modal={false}>
      <DropdownMenu.Trigger
        class={`${buttonVariants({ variant: "ghost", size: "icon-sm" })} slpc-item-menu`}
        aria-label={t("slpcBoard.menu.label")}
      >
        <Ellipsis aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content>
          <For each={moves()}>
            {(state) => (
              <DropdownMenu.Item onSelect={() => props.onMove?.(state)}>
                {t("slpcBoard.menu.move", { state: t(STATE_KEY[state]) })}
              </DropdownMenu.Item>
            )}
          </For>
          <Show when={moves().length > 0}>
            <DropdownMenu.Separator />
          </Show>
          <Show when={canDrop()}>
            <DropdownMenu.Item onSelect={() => props.onDrop?.()}>{t("slpcBoard.menu.drop")}</DropdownMenu.Item>
            <DropdownMenu.Separator />
          </Show>
          <DropdownMenu.Item class="slpc-menu-danger" onSelect={() => props.onDelete()}>
            {t("common.delete")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
