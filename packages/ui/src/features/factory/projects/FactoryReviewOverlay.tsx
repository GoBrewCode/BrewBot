import type { JSX } from "@solidjs/web";
import { onCleanup } from "solid-js";
import { Dialog } from "../../../complex";

export interface FactoryReviewOverlayProps {
  label: string;
  onClose: () => void;
  children: JSX.Element;
}

export function FactoryReviewOverlay(props: FactoryReviewOverlayProps) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  onCleanup(() => {
    if (opener?.isConnected) opener.focus();
  });
  return (
    <Dialog.Root
      open={true}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="factory-review-scrim">
          <Dialog.Content class="factory-review-overlay" as="section" aria-label={props.label}>
            {props.children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
