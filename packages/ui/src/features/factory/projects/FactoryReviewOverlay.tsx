import type { JSX } from "@solidjs/web";
import { onCleanup } from "solid-js";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface FactoryReviewOverlayProps {
  label: string;
  onClose: () => void;
  children: JSX.Element;
}

export function FactoryReviewOverlay(props: FactoryReviewOverlayProps) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let panel: HTMLElement | undefined;
  const focusables = (): HTMLElement[] =>
    panel ? [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.offsetParent !== null) : [];
  onCleanup(() => {
    if (opener?.isConnected) opener.focus();
  });
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      props.onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusables();
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !panel?.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !panel?.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }
  return (
    <div class="factory-review-scrim">
      <section
        ref={(element) => {
          panel = element;
          queueMicrotask(() => focusables()[0]?.focus());
        }}
        class="factory-review-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={props.label}
        onKeyDown={onKeyDown}
      >
        {props.children}
      </section>
    </div>
  );
}
