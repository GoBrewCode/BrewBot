import { createSignal } from "solid-js";

export type FactoryEntry =
  | { kind: "list"; view: "cards" | "diagram" }
  | { kind: "project"; channelId: string; taskId?: number | undefined }
  | { kind: "schedule"; channelId?: string | undefined };

const [pending, setPending] = createSignal<FactoryEntry | null>(null);

export const pendingFactoryEntry = pending;

export function takeFactoryEntry(): FactoryEntry | null {
  const entry = pending();
  setPending(null);
  return entry;
}

export function openFactoryCards(): void {
  setPending({ kind: "list", view: "cards" });
}

export function openFactoryDiagram(): void {
  setPending({ kind: "list", view: "diagram" });
}

export function openFactoryProject(channelId: string): void {
  setPending({ kind: "project", channelId });
}

export function openFactoryTask(channelId: string, taskId: number): void {
  setPending({ kind: "project", channelId, taskId });
}

export function openFactorySchedule(channelId?: string): void {
  setPending({ kind: "schedule", channelId });
}
