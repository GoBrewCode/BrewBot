import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { ConfirmDialog } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";

export interface SlpcDeleteDialogProps {
  item: Pick<SlpcWorkItem, "id" | "title">;
  subItems: number | null;
  busy: boolean;
  error?: unknown;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SlpcDeleteDialog(props: SlpcDeleteDialogProps) {
  const { t, format, errorMessage } = useText();
  const count = () => {
    const subItems = props.subItems;
    if (subItems === null) return t("slpcBoard.delete.counting");
    return subItems === 0
      ? t("slpcBoard.delete.none")
      : t("slpcBoard.delete.count", { count: format.number(subItems) });
  };
  return (
    <ConfirmDialog
      open
      tone="destructive"
      title={t("slpcBoard.delete.title", { id: format.number(props.item.id), title: props.item.title })}
      description={
        <>
          <p>{count()}</p>
          <p>{t("slpcBoard.delete.warning")}</p>
        </>
      }
      confirmLabel={t("common.delete")}
      cancelLabel={t("common.cancel")}
      pending={props.busy}
      error={props.error === undefined ? undefined : errorMessage(props.error, t("slpcBoard.sheet.error"))}
      onCancel={props.onCancel}
      onConfirm={props.onConfirm}
    />
  );
}
