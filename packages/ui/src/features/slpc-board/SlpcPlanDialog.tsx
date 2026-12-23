import { Dialog, IconButton, X } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";

export function SlpcPlanDialog(props: { title: string; onClose: () => void; children: JSX.Element }) {
  const { t } = useText();
  return (
    <Dialog.Root open onOpenChange={(open: boolean) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay class="ui-confirm-dialog-overlay">
          <Dialog.Content as="section" class="ui-confirm-dialog slpc-dialog slpc-plan-dialog">
            <header class="slpc-plan-dialog-header">
              <Dialog.Title class="slpc-dialog-title">{props.title}</Dialog.Title>
              <IconButton
                label={t("slpcBoard.sheet.close")}
                variant="ghost"
                size="icon-sm"
                onClick={() => props.onClose()}
              >
                <X aria-hidden="true" />
              </IconButton>
            </header>
            {props.children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
