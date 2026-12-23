import { SLPC_STATES, type SlpcState } from "@brewbot/contracts/ipc";

const DRAG_THRESHOLD_PX = 5;

export interface SlpcBoardDragCallbacks {
  canDrop: (state: SlpcState) => boolean;
  onStart: () => void;
  onHover: (state: SlpcState | null) => void;
  onDrop: (state: SlpcState) => void;
  onEnd: () => void;
}

function stateAt(x: number, y: number): SlpcState | null {
  const state = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-board-state]")?.dataset.boardState;
  return SLPC_STATES.find((candidate) => candidate === state) ?? null;
}

function ghostOf(card: HTMLElement): HTMLElement {
  const box = card.getBoundingClientRect();
  const ghost = document.createElement("div");
  ghost.className = "slpc-card-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
  const copy = card.cloneNode(true);
  ghost.append(copy);
  document.body.append(ghost);
  return ghost;
}

export function beginCardDrag(event: PointerEvent, card: HTMLElement, callbacks: SlpcBoardDragCallbacks): void {
  if (event.button !== 0) return;
  const startX = event.clientX;
  const startY = event.clientY;
  let dragging = false;
  let hover: SlpcState | null = null;
  let ghost: HTMLElement | null = null;

  const detach = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", cancel);
    window.removeEventListener("keydown", onKey, true);
  };
  const finish = (target: SlpcState | null) => {
    detach();
    ghost?.remove();
    if (!dragging) return;
    callbacks.onHover(null);
    callbacks.onEnd();
    if (target !== null && callbacks.canDrop(target)) callbacks.onDrop(target);
  };
  const cancel = () => finish(null);
  const up = (event: PointerEvent) => finish(dragging ? stateAt(event.clientX, event.clientY) : null);
  const move = (event: PointerEvent) => {
    if (!dragging) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD_PX) return;
      dragging = true;
      ghost = ghostOf(card);
      callbacks.onStart();
    }
    if (ghost) ghost.style.transform = `translate(${event.clientX - startX}px, ${event.clientY - startY}px)`;
    const next = stateAt(event.clientX, event.clientY);
    if (next !== hover) {
      hover = next;
      callbacks.onHover(next);
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    cancel();
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", cancel);
  window.addEventListener("keydown", onKey, true);
}
