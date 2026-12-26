const DRAG_THRESHOLD_PX = 5;

export interface SlpcOrgSpot {
  channelId: string;
  agentId: string | null;
}

export interface SlpcOrgPoint {
  x: number;
  y: number;
}

export interface SlpcOrgPull {
  from: SlpcOrgPoint;
  to: SlpcOrgPoint;
  over: string | null;
}

export function orgSpotAt(element: Element | null): SlpcOrgSpot | null {
  const channelId = element?.closest<HTMLElement>("[data-org-department]")?.dataset.orgDepartment;
  if (channelId === undefined) return null;
  return { channelId, agentId: element?.closest<HTMLElement>("[data-org-agent]")?.dataset.orgAgent ?? null };
}

export function followPointer(
  event: PointerEvent,
  callbacks: { onMove: (to: SlpcOrgPoint, from: SlpcOrgPoint) => void; onEnd: (to: SlpcOrgPoint | null) => void },
): void {
  const from = { x: event.clientX, y: event.clientY };
  let dragging = false;
  const finish = (to: SlpcOrgPoint | null) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", cancel);
    window.removeEventListener("keydown", onKey, true);
    if (dragging) callbacks.onEnd(to);
  };
  const cancel = () => finish(null);
  const up = (next: PointerEvent) => finish({ x: next.clientX, y: next.clientY });
  const move = (next: PointerEvent) => {
    if (!dragging && Math.hypot(next.clientX - from.x, next.clientY - from.y) < DRAG_THRESHOLD_PX) return;
    dragging = true;
    callbacks.onMove({ x: next.clientX, y: next.clientY }, from);
  };
  const onKey = (next: KeyboardEvent) => {
    if (next.key !== "Escape") return;
    next.stopPropagation();
    cancel();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", cancel);
  window.addEventListener("keydown", onKey, true);
}

export function beginOrgPull(
  event: PointerEvent,
  sourceChannelId: string | null,
  callbacks: { onPull: (pull: SlpcOrgPull | null) => void; onDrop: (target: SlpcOrgSpot) => void },
): void {
  const targetAt = ({ x, y }: SlpcOrgPoint) => {
    const spot = orgSpotAt(document.elementFromPoint(x, y));
    return spot === null || spot.channelId === sourceChannelId ? null : spot;
  };
  followPointer(event, {
    onMove: (to, from) => callbacks.onPull({ from, to, over: targetAt(to)?.channelId ?? null }),
    onEnd: (to) => {
      const target = to && targetAt(to);
      callbacks.onPull(null);
      if (target) callbacks.onDrop(target);
    },
  });
}
