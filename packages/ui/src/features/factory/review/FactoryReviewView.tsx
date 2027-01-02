import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { ProjectReview, ProjectReviewFile, ProjectTestState } from "@brewbot/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, createUniqueId, For, Show, untrack } from "solid-js";
import { Button } from "../../../button";
import { Checkbox } from "../../../checkbox";
import { ConfirmDialog } from "../../../confirm-dialog";
import { Textarea } from "../../../form";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { ReviewEditPane, ReviewFileSearch } from "./ReviewEditPane";
import { createReviewEdits, type ReviewDraft, type ReviewFileAccess } from "./review-edits";
import "./factory-review.css";

export interface ReviewBot {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export type FactoryReviewStatus = "loading" | "ready" | "error";

export interface FactoryReviewViewProps {
  review: ProjectReview | null;
  bots: readonly ReviewBot[];
  status: FactoryReviewStatus;
  pending: boolean;
  error?: string | null;
  copyBytes?: number | null;
  onBack: () => void;
  onRetry: () => void;
  onApprove: (headSha: string) => void;
  onSendBack: (reason: string, rule?: string) => Promise<void>;
  onOpenExternal: (path: string) => void;
  onDeleteCopy?: () => void;
  sendBackDraft?: SendBackDraft;
  files?: ReviewFileAccess;
  draft?: ReviewDraft;
  onDraft?: (draft: ReviewDraft | null) => void;
}

interface SendBackDraft {
  reason?: string;
  rule?: string;
  error?: string;
}

const TEST_KEYS = {
  passed: "factoryReview.tests.passed",
  failed: "factoryReview.tests.failed",
  running: "factoryReview.tests.running",
  none: "factoryReview.tests.none",
  unavailable: "factoryReview.tests.unavailable",
} as const satisfies Record<ProjectTestState, string>;

const TEST_DOT: Record<ProjectTestState, "ok" | "danger" | "warning" | "muted"> = {
  passed: "ok",
  failed: "danger",
  running: "warning",
  none: "muted",
  unavailable: "muted",
};

function sumOf(files: readonly ProjectReviewFile[], key: "added" | "removed"): number {
  return files.reduce((total, file) => total + file[key], 0);
}

export function FactoryReviewView(props: FactoryReviewViewProps): JSX.Element {
  const { t } = useText();
  const [edited, setEdited] = createSignal(props.draft !== undefined);
  const [leaveOpen, setLeaveOpen] = createSignal(false);
  const ready = createMemo(() => (props.status === "ready" ? props.review : null));
  return (
    <section class="factory-review-panel" aria-busy={props.status === "loading" ? "true" : undefined}>
      <header class="factory-review-head">
        <h2 class="factory-review-title">
          <Show when={ready()} fallback={<ReviewTitleFallback status={props.status} />}>
            {(review) => <ReviewTitle review={review()} bots={props.bots} />}
          </Show>
        </h2>
        <CloseButton onClick={() => (edited() ? setLeaveOpen(true) : props.onBack())} />
      </header>
      <Show when={ready()} fallback={<ReviewState status={props.status} onRetry={props.onRetry} />}>
        {(review) => (
          <ReviewContent
            review={review()}
            bots={props.bots}
            pending={props.pending}
            error={props.error ?? null}
            copyBytes={props.copyBytes ?? null}
            onApprove={props.onApprove}
            onSendBack={props.onSendBack}
            onOpenExternal={props.onOpenExternal}
            onDeleteCopy={props.onDeleteCopy ?? (() => undefined)}
            sendBackDraft={props.sendBackDraft}
            files={props.files}
            draft={props.draft}
            onDraft={(draft) => {
              setEdited(draft !== null);
              props.onDraft?.(draft);
            }}
          />
        )}
      </Show>
      <ConfirmDialog
        open={leaveOpen()}
        tone="destructive"
        title={t("factoryReview.edit.leaveTitle")}
        description={t("factoryReview.edit.leaveDescription")}
        confirmLabel={t("factoryReview.edit.discard")}
        onCancel={() => setLeaveOpen(false)}
        onConfirm={() => {
          setLeaveOpen(false);
          props.onDraft?.(null);
          props.onBack();
        }}
      />
    </section>
  );
}

function CloseButton(props: { onClick: () => void }): JSX.Element {
  const { t } = useText();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      type="button"
      aria-label={t("factoryReview.close")}
      onClick={() => props.onClick()}
    >
      ✕
    </Button>
  );
}

function ReviewTitleFallback(props: { status: FactoryReviewStatus }): JSX.Element {
  const { t } = useText();
  return <>{props.status === "loading" ? <Spinner size="md" /> : t("factoryReview.error.title")}</>;
}

function ReviewTitle(props: { review: ProjectReview; bots: readonly ReviewBot[] }): JSX.Element {
  const { t } = useText();
  const bot = () => props.bots.find((candidate) => candidate.id === props.review.agentId);
  return (
    <>
      {t("factoryReview.heading", { id: String(props.review.itemId), title: props.review.title })}
      <span>
        {" · "}
        {t("factoryReview.route", {
          agent: bot()?.name ?? "--",
          branch: props.review.branch,
          mainBranch: props.review.mainBranch,
        })}
      </span>
    </>
  );
}

function ReviewState(props: { status: FactoryReviewStatus; onRetry: () => void }): JSX.Element {
  const { t } = useText();
  return (
    <Show
      when={props.status === "error"}
      fallback={
        <div class="factory-review-state factory-review-loading" role="status">
          <Spinner size="lg" />
          <span class="factory-sr-only">{t("factoryReview.loading")}</span>
        </div>
      }
    >
      <div class="factory-review-state" role="alert">
        <p>{t("factoryReview.error.title")}</p>
        <Button variant="outline" size="sm" type="button" onClick={() => props.onRetry()}>
          {t("factoryReview.retry")}
        </Button>
      </div>
    </Show>
  );
}

interface ReviewContentProps {
  review: ProjectReview;
  bots: readonly ReviewBot[];
  pending: boolean;
  error: string | null;
  copyBytes: number | null;
  onApprove: (headSha: string) => void;
  onSendBack: (reason: string, rule?: string) => Promise<void>;
  onOpenExternal: (path: string) => void;
  onDeleteCopy: () => void;
  sendBackDraft?: SendBackDraft;
  files: ReviewFileAccess | undefined;
  draft: ReviewDraft | undefined;
  onDraft: (draft: ReviewDraft | null) => void;
}

function ReviewContent(props: ReviewContentProps): JSX.Element {
  const { t, format } = useText();
  const rememberId = createUniqueId();
  const [selectedPath, setSelectedPath] = createSignal<string | null>(null);
  const [approveOpen, setApproveOpen] = createSignal(false);
  const [sendBackOpen, setSendBackOpen] = createSignal(props.sendBackDraft !== undefined);
  const [reason, setReason] = createSignal(props.sendBackDraft?.reason ?? "");
  const [reasonMissing, setReasonMissing] = createSignal(false);
  const [reasonError, setReasonError] = createSignal<string | null>(props.sendBackDraft?.error ?? null);
  const [remember, setRemember] = createSignal(props.sendBackDraft?.rule !== undefined);
  const [rule, setRule] = createSignal(props.sendBackDraft?.rule ?? "");
  const [ruleError, setRuleError] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);
  const [approveSha, setApproveSha] = createSignal("");
  const [approveCount, setApproveCount] = createSignal(0);
  const [deleteOpen, setDeleteOpen] = createSignal(false);
  const edits = createReviewEdits({
    access: () => props.files,
    headSha: () => props.review.headSha,
    initial: untrack(() => props.draft),
    onDraft: (draft) => props.onDraft(draft),
    failure: (error) =>
      error instanceof Error && error.message !== "" ? error.message : t("factoryReview.error.action"),
  });
  const editable = () => props.files !== undefined && props.review.blocked === null;
  const changedPaths = () => edits.changed().map((file) => file.path);

  const noCommits = () => props.review.commits.length === 0;
  const conflictList = () => props.review.conflictFiles ?? [];

  const botFor = (id: string | null) => props.bots.find((bot) => bot.id === id);
  const botName = (id: string | null) => botFor(id)?.name ?? "--";
  const selectedFile = createMemo(
    () => props.review.files.find((file) => file.path === selectedPath()) ?? props.review.files[0],
  );
  const conflictCount = () => props.review.conflictFiles?.length ?? 0;
  const conflictTone = () => {
    const files = props.review.conflictFiles;
    if (files === null) return "muted";
    return files.length > 0 ? "danger" : "ok";
  };
  const conflictText = () => {
    const files = props.review.conflictFiles;
    if (files === null) return t("factoryReview.conflicts.unchecked");
    if (files.length > 0)
      return t("factoryReview.conflicts.some", { count: files.length, mainBranch: props.review.mainBranch });
    return t("factoryReview.conflicts.none", { mainBranch: props.review.mainBranch });
  };
  const addedTotal = () => sumOf(props.review.files, "added");
  const removedTotal = () => sumOf(props.review.files, "removed");

  const approveBlock = createMemo((): string | null => {
    const review = props.review;
    if (props.pending) return t("factoryReview.pending");
    if (changedPaths().length > 0) return t("factoryReview.edit.saveFirst");
    if (review.blocked) return review.blocked;
    if (conflictCount() > 0) return t("factoryReview.disabled.conflicts", { count: conflictCount() });
    if (review.tests.state === "failed") return t("factoryReview.disabled.testsFailed");
    if (review.tests.state === "running") return t("factoryReview.disabled.testsRunning");
    return null;
  });

  let shownSha = untrack(() => props.review.headSha);
  createEffect(
    () => props.review.headSha,
    (sha) => {
      if (sha === shownSha) return;
      shownSha = sha;
      if (!approveOpen() && !sendBackOpen()) return;
      setApproveOpen(false);
      setSendBackOpen(false);
      setNotice(t("factoryReview.notice.stale"));
    },
  );

  const approveLabel = () =>
    noCommits()
      ? t("factoryReview.approve.markDoneButton")
      : props.review.hasRemote
        ? t("factoryReview.approve.pushButton")
        : t("factoryReview.approve.mergeButton");
  const approveTitle = () =>
    noCommits()
      ? t("factoryReview.approve.markDoneTitle", { branch: props.review.branch })
      : props.review.hasRemote
        ? t("factoryReview.approve.pushTitle", { branch: props.review.branch, mainBranch: props.review.mainBranch })
        : t("factoryReview.approve.mergeTitle", { branch: props.review.branch, mainBranch: props.review.mainBranch });
  const approveDescription = () =>
    noCommits()
      ? t("factoryReview.approve.markDoneDescription", { mainBranch: props.review.mainBranch })
      : props.review.hasRemote
        ? t("factoryReview.approve.pushDescription", { mainBranch: props.review.mainBranch })
        : t("factoryReview.approve.mergeDescription", { mainBranch: props.review.mainBranch });

  const ruleText = () => rule().trim();
  function ruleProblem(): string | null {
    if (!remember()) return null;
    if (ruleText() === "") return t("factoryReview.sendBack.ruleRequired");
    if (ruleText().length > INPUT_LIMITS.projectRule)
      return t("factoryReview.sendBack.ruleTooLong", { limit: INPUT_LIMITS.projectRule });
    return null;
  }

  async function submitReason(): Promise<void> {
    const text = reason().trim();
    const problem = ruleProblem();
    setReasonMissing(text === "");
    setRuleError(problem);
    if (text === "" || problem !== null) return;
    setReasonError(null);
    try {
      await props.onSendBack(text, remember() ? ruleText() : undefined);
    } catch (error) {
      setReasonError(error instanceof Error && error.message !== "" ? error.message : t("factoryReview.error.action"));
      return;
    }
    setSendBackOpen(false);
    setReason("");
    setRemember(false);
    setRule("");
    setRuleError(null);
  }

  return (
    <>
      <ul class="factory-review-checks" aria-label={t("factoryReview.checks.label")}>
        <li class="factory-review-check">
          <i class="factory-review-dot" data-tone={TEST_DOT[props.review.tests.state]} aria-hidden="true" />
          {t(TEST_KEYS[props.review.tests.state])}
        </li>
        <li class="factory-review-check">
          <i class="factory-review-dot" data-tone={props.review.reviewerAgentId ? "ok" : "muted"} aria-hidden="true" />
          {t("factoryReview.reviewed", { name: botName(props.review.reviewerAgentId) })}
        </li>
        <li class="factory-review-check">
          <i class="factory-review-dot" data-tone={conflictTone()} aria-hidden="true" />
          {conflictText()}
        </li>
      </ul>

      <p class="factory-review-criteria">
        <span class="factory-review-label">{t("factoryReview.criteria.label")}:</span>
        <Show when={props.review.criteria.length > 0} fallback={<span>--</span>}>
          <For each={props.review.criteria}>
            {(criterion) => (
              <span class="factory-review-criterion">
                {criterion.text}{" "}
                <span aria-hidden="true">{criterion.met === true ? "✓" : criterion.met === false ? "✗" : "–"}</span>
                <span class="factory-review-sr">
                  {criterion.met === true
                    ? t("factoryReview.criteria.met")
                    : criterion.met === false
                      ? t("factoryReview.criteria.notMet")
                      : t("factoryReview.criteria.unchecked")}
                </span>
                <Show when={criterion.evidence}>
                  {(evidence) => (
                    <span class="factory-review-evidence">
                      {t("factoryReview.criteria.evidence", { evidence: evidence() })}
                    </span>
                  )}
                </Show>
              </span>
            )}
          </For>
        </Show>
      </p>

      <div class="factory-review-body">
        <aside class="factory-review-side">
          <div class="factory-review-files-group">
            <ul class="factory-review-files" aria-label={t("factoryReview.files.label")}>
              <Show
                when={props.review.files.length > 0}
                fallback={<li class="factory-review-muted">{t("factoryReview.files.none")}</li>}
              >
                <For each={props.review.files}>
                  {(file) => (
                    <li>
                      <Button
                        variant="ghost"
                        size="sm"
                        class="factory-review-file"
                        aria-current={(edits.path() ?? selectedFile()?.path) === file.path ? "true" : undefined}
                        onClick={() => {
                          setSelectedPath(file.path);
                          if (edits.path() === null) return;
                          if (file.binary || file.kind === "deleted") edits.close();
                          else void edits.open(file.path);
                        }}
                      >
                        <span class="factory-review-file-path">{file.path}</span>
                        <Show when={file.added > 0}>
                          <span class="factory-review-added">+{file.added}</span>
                        </Show>
                        <Show when={file.removed > 0}>
                          <span class="factory-review-removed">−{file.removed}</span>
                        </Show>
                      </Button>
                    </li>
                  )}
                </For>
              </Show>
            </ul>
          </div>
          <Show when={editable()}>
            <ReviewFileSearch edits={edits} pending={props.pending} />
          </Show>
          <div class="factory-review-meta">
            <h3 class="factory-review-label">{t("factoryReview.commits.label")}</h3>
            <ul>
              <Show
                when={props.review.commits.length > 0}
                fallback={<li class="factory-review-muted">{t("factoryReview.commits.none")}</li>}
              >
                <For each={props.review.commits}>
                  {(commit) => (
                    <li>
                      <code>{commit.sha.slice(0, 7)}</code> {commit.title}
                      <Show when={commit.byPerson}>
                        {" · "}
                        <strong>{t("factoryReview.edit.byYou")}</strong>
                      </Show>
                    </li>
                  )}
                </For>
              </Show>
            </ul>
            <h3 class="factory-review-label">
              {t("factoryReview.comments.label", { name: botName(props.review.reviewerAgentId) })}
            </h3>
            <ul>
              <Show
                when={props.review.comments.length > 0}
                fallback={<li class="factory-review-muted">{t("factoryReview.comments.none")}</li>}
              >
                <For each={props.review.comments}>{(comment) => <li>{comment}</li>}</For>
              </Show>
            </ul>
          </div>
        </aside>
        <ReviewEditPane
          edits={edits}
          file={selectedFile()}
          editable={editable()}
          pending={props.pending}
          onOpenExternal={props.onOpenExternal}
        />
      </div>

      <footer class="factory-review-foot">
        <Show when={props.review.copyKept}>
          <div class="factory-review-copy">
            <span class="factory-review-label">{t("factoryReview.copy.kept")}</span>
            <Show when={props.copyBytes !== null}>
              <span>{t("factoryReview.copy.size", { megabytes: ((props.copyBytes ?? 0) / 1048576).toFixed(1) })}</span>
            </Show>
            <Button
              variant="outline"
              size="sm"
              type="button"
              disabled={props.pending}
              onClick={() => setDeleteOpen(true)}
            >
              {t("factoryReview.copy.delete")}
            </Button>
          </div>
        </Show>

        <span class="factory-review-stats">
          {t("factoryReview.stats.commits", { count: props.review.commits.length })} ·{" "}
          {t("factoryReview.stats.lines", { added: addedTotal(), removed: removedTotal() })} ·{" "}
          {props.review.tokens === null
            ? "--"
            : t("factoryReview.stats.tokens", { tokens: format.compact(props.review.tokens) })}{" "}
          · {props.review.costUsd === null ? "--" : format.currencyUsd(props.review.costUsd)}
        </span>
        <span class="factory-review-grow" />
        <Show when={notice()}>
          {(text) => (
            <span class="factory-review-notice" role="status">
              {text()}
            </span>
          )}
        </Show>
        <Show when={edits.error() ?? props.error ?? props.review.error}>
          {(text) => (
            <span class="factory-review-notice" role="alert">
              {text()}
            </span>
          )}
        </Show>
        <Show when={changedPaths().length > 0}>
          <span class="factory-review-notice" role="status">
            {t("factoryReview.edit.changed", { files: changedPaths().join(", ") })}
          </span>
          <Button variant="outline" type="button" disabled={props.pending} onClick={() => edits.discard()}>
            {t("factoryReview.edit.discard")}
          </Button>
          <Button variant="default" type="button" disabled={props.pending} onClick={() => void edits.save()}>
            {t("factoryReview.edit.save")}
          </Button>
        </Show>
        <Show when={approveBlock()}>
          {(text) => (
            <span class="factory-review-notice" role="status" id="factory-review-approve-block">
              {text()}
            </span>
          )}
        </Show>
        <Show when={conflictList().length > 0}>
          <Button
            variant="outline"
            type="button"
            disabled={props.pending || changedPaths().length > 0}
            onClick={() =>
              props
                .onSendBack(
                  t("factoryReview.conflict.reason", {
                    mainBranch: props.review.mainBranch,
                    files: conflictList().join(", "),
                  }),
                )
                .catch(() => undefined)
            }
          >
            {t("factoryReview.conflict.button")}
          </Button>
        </Show>
        <Button
          variant="outline"
          type="button"
          disabled={props.pending || changedPaths().length > 0}
          onClick={() => {
            setReasonError(null);
            setSendBackOpen(true);
          }}
        >
          {t("factoryReview.sendBack.button")}
        </Button>
        <Button
          variant="default"
          type="button"
          disabled={approveBlock() !== null}
          aria-describedby={approveBlock() ? "factory-review-approve-block" : undefined}
          onClick={() => {
            setNotice(null);
            setApproveSha(props.review.headSha);
            setApproveCount(props.review.commits.length);
            setApproveOpen(true);
          }}
        >
          {approveLabel()}
        </Button>
      </footer>

      <ConfirmDialog
        open={approveOpen()}
        tone="default"
        title={approveTitle()}
        description={approveDescription()}
        confirmLabel={approveLabel()}
        pending={props.pending}
        pendingLabel={t("factoryReview.pending")}
        onCancel={() => setApproveOpen(false)}
        onConfirm={() => {
          setApproveOpen(false);
          props.onApprove(approveSha());
        }}
      >
        <p class="factory-review-confirm-facts">
          {t("factoryReview.approve.commit", { count: approveCount(), sha: approveSha().slice(0, 7) })}
        </p>
        <Show when={props.review.tests.state === "none" || props.review.tests.state === "unavailable"}>
          <p class="factory-review-confirm-facts">{t(TEST_KEYS[props.review.tests.state])}</p>
        </Show>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteOpen()}
        tone="destructive"
        title={t("factoryReview.copy.deleteTitle")}
        description={t("factoryReview.copy.deleteDescription", { mainBranch: props.review.mainBranch })}
        confirmLabel={t("factoryReview.copy.deleteConfirm")}
        pending={props.pending}
        pendingLabel={t("factoryReview.pending")}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => {
          setDeleteOpen(false);
          props.onDeleteCopy();
        }}
      />

      <ConfirmDialog
        open={sendBackOpen()}
        tone="default"
        title={t("factoryReview.sendBack.title")}
        description={t("factoryReview.sendBack.description")}
        confirmLabel={t("factoryReview.sendBack.confirm")}
        pending={props.pending}
        pendingLabel={t("factoryReview.pending")}
        initialFocus="field"
        error={reasonError() ?? (reasonMissing() ? t("factoryReview.sendBack.required") : (ruleError() ?? undefined))}
        onCancel={() => setSendBackOpen(false)}
        onConfirm={submitReason}
      >
        <label class="factory-review-reason">
          <span class="factory-review-label">{t("factoryReview.sendBack.reason")}</span>
          <Textarea
            rows={4}
            value={reason()}
            aria-invalid={reasonMissing() ? "true" : undefined}
            onInput={(event) => {
              setReason(event.currentTarget.value);
              setReasonMissing(false);
            }}
          />
        </label>
        <div class="factory-review-remember">
          <Checkbox
            id={rememberId}
            checked={remember()}
            onChange={(event) => {
              const next = event.currentTarget.checked;
              if (next && rule() === "") setRule(reason());
              setRemember(next);
              setRuleError(null);
            }}
          />
          <label for={rememberId}>{t("factoryReview.sendBack.remember")}</label>
        </div>
        <Show when={remember()}>
          <label class="factory-review-reason">
            <span class="factory-review-label">{t("factoryReview.sendBack.ruleLabel")}</span>
            <Textarea
              rows={3}
              value={rule()}
              aria-invalid={ruleError() ? "true" : undefined}
              onInput={(event) => {
                setRule(event.currentTarget.value);
                setRuleError(null);
              }}
            />
          </label>
        </Show>
      </ConfirmDialog>
    </>
  );
}
