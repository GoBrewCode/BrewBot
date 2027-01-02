import type { ProjectFileEdit, ProjectReview } from "@brewbot/contracts/ipc";
import type { AgentProfile } from "@brewbot/ui/data";
import { FactoryReviewView, type ReviewBot } from "@brewbot/ui/features/factory/review/FactoryReviewView";
import type { ReviewDraft } from "@brewbot/ui/features/factory/review/review-edits";
import { currentText } from "@brewbot/ui/text";
import { createSignal, onCleanup, onSettled, untrack } from "solid-js";
import type { FactoryHost } from "./factory-port";

export interface FactoryReviewScreenProps {
  host: FactoryHost;
  channelId: string;
  itemId: number;
  agents: readonly AgentProfile[];
  onBack: () => void;
}

const drafts = new Map<string, ReviewDraft>();

export function FactoryReviewScreen(props: FactoryReviewScreenProps) {
  const { t } = currentText();
  const [review, setReview] = createSignal<ProjectReview | null>(null);
  const [status, setStatus] = createSignal<"loading" | "ready" | "error">("loading");
  const [pending, setPending] = createSignal(false);
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [copyBytes, setCopyBytes] = createSignal<number | null>(null);
  let alive = true;
  let request = 0;

  const target = () => ({ channelId: props.channelId, itemId: props.itemId });
  const draftKey = untrack(() => `${props.channelId}:${props.itemId}`);
  const messageOf = (error: unknown): string =>
    error instanceof Error && error.message !== "" ? error.message : t("factoryReview.error.action");

  async function load(quiet = false): Promise<void> {
    const current = ++request;
    if (!quiet && status() !== "loading") setStatus("loading");
    try {
      const next = await props.host.review(target());
      if (!alive || current !== request) return;
      setReview(next);
      setStatus("ready");
      const bytes = next.copyKept
        ? await props.host.worktreeSize(target()).then(
            (size) => size.bytes,
            () => null,
          )
        : null;
      if (alive && current === request) setCopyBytes(bytes);
    } catch {
      if (!alive || current !== request) return;
      setReview(null);
      setStatus("error");
    }
  }

  async function act(work: () => Promise<void>, onDone: () => void = () => props.onBack()): Promise<void> {
    setPending(true);
    setActionError(null);
    try {
      await work();
      if (alive) onDone();
    } catch (error) {
      if (alive) {
        setActionError(messageOf(error));
        void load(true);
      }
    } finally {
      if (alive) setPending(false);
    }
  }

  async function sendBack(reason: string, rule?: string): Promise<void> {
    setPending(true);
    setActionError(null);
    try {
      await props.host.sendBack({ ...target(), reason, rule });
    } catch (error) {
      if (alive) {
        setActionError(messageOf(error));
        void load(true);
      }
      throw error;
    } finally {
      if (alive) setPending(false);
    }
    if (alive) props.onBack();
  }

  async function saveFiles(headSha: string, files: ProjectFileEdit[]): Promise<void> {
    setPending(true);
    setActionError(null);
    try {
      await props.host.saveFiles({ ...target(), headSha, files });
      drafts.delete(draftKey);
    } finally {
      if (alive) setPending(false);
    }
    if (alive) props.onBack();
  }

  onSettled(() => void load());
  onCleanup(() => {
    alive = false;
  });

  const bots = (): ReviewBot[] =>
    props.agents.map((agent) => ({ id: agent.id, name: agent.name, avatarUrl: agent.avatarUrl ?? null }));

  return (
    <FactoryReviewView
      review={review()}
      bots={bots()}
      status={status()}
      pending={pending()}
      error={actionError()}
      copyBytes={copyBytes()}
      onBack={props.onBack}
      draft={drafts.get(draftKey)}
      onDraft={(draft) => {
        if (draft === null) drafts.delete(draftKey);
        else drafts.set(draftKey, draft);
      }}
      files={{
        list: () => props.host.listFiles(target()),
        read: (path) => props.host.readFile({ ...target(), path }),
        save: saveFiles,
      }}
      onRetry={() => void load()}
      onApprove={(headSha) => void act(() => props.host.approve({ ...target(), headSha }))}
      onSendBack={sendBack}
      onDeleteCopy={() =>
        void act(
          () => props.host.removeWorktree(target()),
          () => void load(true),
        )
      }
      onOpenExternal={(path) => {
        setActionError(null);
        props.host.openFile({ ...target(), path }).catch((error: unknown) => setActionError(messageOf(error)));
      }}
    />
  );
}
