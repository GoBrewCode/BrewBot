import type {
  WorkspaceImportAdjustment,
  WorkspaceImportPreview,
  WorkspaceImportReason,
  WorkspaceImportReport,
  WorkspaceImportSkip,
} from "@brewbot/contracts/ipc";
import { WORKSPACE_IMPORT_FILE_LIMIT } from "@brewbot/contracts/ipc";
import { For, Show } from "solid-js";
import { Button } from "../../../button";
import { Checkbox } from "../../../checkbox";
import { Dialog } from "../../../complex";
import { useText } from "../../../text";

const REASON_KEY = {
  "text-too-long": "factoryProject.reason.textTooLong",
  empty: "factoryProject.reason.empty",
  "not-a-type": "factoryProject.reason.notAType",
  "not-a-source": "factoryProject.reason.notASource",
  "state-unknown": "factoryProject.reason.stateUnknown",
  "priority-unknown": "factoryProject.reason.priorityUnknown",
  "severity-invalid": "factoryProject.reason.severityInvalid",
  "severity-not-bug": "factoryProject.reason.severityNotBug",
  "time-missing": "factoryProject.reason.timeMissing",
  "path-too-long": "factoryProject.reason.pathTooLong",
  "parent-not-in-import": "factoryProject.reason.parentNotInImport",
  "parent-not-imported": "factoryProject.reason.parentNotImported",
  "work-item-not-imported": "factoryProject.reason.workItemNotImported",
  "no-work-item": "factoryProject.reason.noWorkItem",
  "excluded-name": "factoryProject.reason.excludedName",
  "outside-workspace": "factoryProject.reason.outsideWorkspace",
  "not-a-file": "factoryProject.reason.notAFile",
  missing: "factoryProject.reason.missing",
  "over-1-mb": "factoryProject.reason.over1Mb",
  "too-large": "factoryProject.reason.tooLarge",
  unreadable: "factoryProject.reason.unreadable",
  "no-temp-folder": "factoryProject.reason.noTempFolder",
} as const satisfies Record<WorkspaceImportReason, string>;

const KIND_KEY = {
  item: "factoryProject.import.kindItem",
  intervention: "factoryProject.import.kindIntervention",
  file: "factoryProject.import.kindFile",
} as const;

export interface WorkspaceImportDialogProps {
  preview: WorkspaceImportPreview;
  chosen: readonly string[];
  includeUnassigned: boolean;
  busy: boolean;
  error?: unknown;
  report: WorkspaceImportReport | null;
  onToggle: (name: string) => void;
  onToggleUnassigned: () => void;
  onRun: () => void;
  onClose: () => void;
}

export function WorkspaceImportDialog(props: WorkspaceImportDialogProps) {
  const { t, format, errorMessage } = useText();
  const chosenCount = () => props.chosen.length + (props.includeUnassigned ? 1 : 0);
  const reasonText = (reason: WorkspaceImportReason) => t(REASON_KEY[reason]);
  const entryText = (
    kind: WorkspaceImportAdjustment["kind"] | WorkspaceImportSkip["kind"],
    ref: string,
    reason: WorkspaceImportReason,
  ) => t("factoryProject.import.entry", { kind: t(KIND_KEY[kind]), ref, reason: reasonText(reason) });
  const harnessText = () => {
    const status = props.preview.harness.status;
    if (status === "read") return null;
    const key =
      status === "missing"
        ? "factoryProject.import.harnessMissing"
        : status === "refused"
          ? "factoryProject.import.harnessRefused"
          : "factoryProject.import.harnessBroken";
    return t(key);
  };
  const harnessReason = () => props.preview.harness.reason;
  const projectLocked = (items: number, documents: number) => props.busy || (items === 0 && documents === 0);

  return (
    <Dialog.Root
      open
      onOpenChange={(open: boolean) => {
        if (!open && !props.busy) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="ui-confirm-dialog-overlay">
          <Dialog.Content as="section" class="ui-confirm-dialog slpc-dialog fh-import">
            <Show
              when={props.report === null}
              fallback={
                <div class="slpc-form fh-import-body">
                  <Dialog.Title class="slpc-dialog-title">{t("factoryProject.import.resultTitle")}</Dialog.Title>
                  <ul class="fh-import-counts">
                    <li>
                      {t("factoryProject.import.tasks")}:{" "}
                      {t("factoryProject.import.counts", {
                        added: props.report?.items.added ?? 0,
                        existing: props.report?.items.existing ?? 0,
                      })}
                    </li>
                    <li>
                      {t("factoryProject.import.interventions")}:{" "}
                      {t("factoryProject.import.counts", {
                        added: props.report?.interventions.added ?? 0,
                        existing: props.report?.interventions.existing ?? 0,
                      })}
                    </li>
                    <li>
                      {t("factoryProject.import.documents")}:{" "}
                      {t("factoryProject.import.counts", {
                        added: props.report?.documents.added ?? 0,
                        existing: props.report?.documents.existing ?? 0,
                      })}
                    </li>
                  </ul>
                  <Show when={(props.report?.adjusted.length ?? 0) > 0}>
                    <details class="fh-import-details">
                      <summary>
                        {t("factoryProject.import.adjusted", { count: props.report?.adjusted.length ?? 0 })}
                      </summary>
                      <ul>
                        <For each={props.report?.adjusted ?? []}>
                          {(entry) => <li>{entryText(entry.kind, String(entry.sourceId), entry.reason)}</li>}
                        </For>
                      </ul>
                    </details>
                  </Show>
                  <Show when={(props.report?.conflicts.length ?? 0) > 0}>
                    <details class="fh-import-details">
                      <summary>
                        {t("factoryProject.import.conflicts", { count: props.report?.conflicts.length ?? 0 })}
                      </summary>
                      <p class="fh-muted">{t("factoryProject.import.conflictHint")}</p>
                      <ul>
                        <For each={props.report?.conflicts ?? []}>{(path) => <li>{path}</li>}</For>
                      </ul>
                    </details>
                  </Show>
                  <Show when={(props.report?.skipped.length ?? 0) > 0}>
                    <details class="fh-import-details">
                      <summary>
                        {t("factoryProject.import.skipped", { count: props.report?.skipped.length ?? 0 })}
                      </summary>
                      <ul>
                        <For each={props.report?.skipped ?? []}>
                          {(entry) => <li>{entryText(entry.kind, entry.ref, entry.reason)}</li>}
                        </For>
                      </ul>
                    </details>
                  </Show>
                  <div class="slpc-form-actions">
                    <Button type="button" onClick={() => props.onClose()}>
                      {t("factoryProject.import.done")}
                    </Button>
                  </div>
                </div>
              }
            >
              <form
                class="slpc-form fh-import-body"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (chosenCount() > 0 && !props.busy) props.onRun();
                }}
              >
                <Dialog.Title class="slpc-dialog-title">{t("factoryProject.import.title")}</Dialog.Title>
                <p class="fh-muted">{t("factoryProject.import.explain")}</p>
                <Show when={harnessText()}>
                  {(message) => (
                    <p class="fh-import-note" role="status">
                      {message()}
                      <Show when={harnessReason()}>
                        {(reason) => (
                          <span> {t("factoryProject.import.reasonLine", { reason: reasonText(reason()) })}</span>
                        )}
                      </Show>
                    </p>
                  )}
                </Show>
                <Show when={props.preview.truncated}>
                  <p class="fh-import-note" role="status">
                    {t("factoryProject.import.truncated", { limit: format.number(WORKSPACE_IMPORT_FILE_LIMIT) })}
                  </p>
                </Show>
                <Show when={props.preview.largeFiles > 0}>
                  <p class="fh-muted">{t("factoryProject.import.largeFiles", { count: props.preview.largeFiles })}</p>
                </Show>
                <Show when={props.preview.projects.length === 0 && props.preview.unassignedItems === 0}>
                  <p class="fh-muted">{t("factoryProject.import.none")}</p>
                </Show>
                <fieldset class="fh-import-list">
                  <legend>{t("factoryProject.import.projects")}</legend>
                  <For each={props.preview.projects}>
                    {(project, index) => (
                      <div class="fh-import-row">
                        <Checkbox
                          id={`fh-import-project-${index()}`}
                          checked={props.chosen.includes(project.name)}
                          disabled={projectLocked(project.items, project.documents)}
                          onChange={() => props.onToggle(project.name)}
                        />
                        <label class="fh-ellipsis" for={`fh-import-project-${index()}`}>
                          {project.name}
                        </label>
                        <span class="fh-muted">
                          {t("factoryProject.import.projectCounts", { tasks: project.items, files: project.documents })}
                        </span>
                      </div>
                    )}
                  </For>
                  <div class="fh-import-row">
                    <Checkbox
                      id="fh-import-unassigned"
                      checked={props.includeUnassigned}
                      disabled={props.busy || props.preview.unassignedItems === 0}
                      onChange={() => props.onToggleUnassigned()}
                    />
                    <label class="fh-ellipsis" for="fh-import-unassigned">
                      {t("factoryProject.import.unassigned")}
                    </label>
                    <span class="fh-muted">
                      {t("factoryProject.import.unassignedCount", { count: props.preview.unassignedItems })}
                    </span>
                  </div>
                </fieldset>
                <Show when={props.error}>
                  <p class="slpc-sheet-error" role="alert">
                    {errorMessage(props.error, t("factoryProject.import.error"))}
                  </p>
                </Show>
                <div class="slpc-form-actions">
                  <Button type="button" variant="ghost" disabled={props.busy} onClick={() => props.onClose()}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    type="submit"
                    disabled={props.busy || chosenCount() === 0}
                    aria-busy={props.busy ? "true" : undefined}
                  >
                    {props.busy ? t("factoryProject.import.running") : t("factoryProject.import.run")}
                  </Button>
                </div>
              </form>
            </Show>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
