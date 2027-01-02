import type { ProjectDocument, ProjectDocumentSection } from "@brewbot/contracts/ipc";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Button } from "../../../button";
import { ConfirmDialog } from "../../../confirm-dialog";
import { Field, Input, NativeSelect } from "../../../form";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";

export type DocsStatus = "loading" | "ready" | "error";

export interface DocsSectionProps {
  status: DocsStatus;
  error?: unknown;
  documents: readonly ProjectDocument[];
  busy: boolean;
  actionError?: unknown;
  onRetry: () => void;
  onAdd: (section: ProjectDocumentSection) => void;
  onOpen: (path: string) => void;
  onRemove: (path: string) => Promise<void>;
  onImport: () => void;
}

const FOLD_AT = 40;
const SECTION_KEY = {
  docs: "factoryProject.docs.sectionDocs",
  plans: "factoryProject.docs.sectionPlans",
  map: "factoryProject.docs.sectionMap",
} as const satisfies Record<ProjectDocumentSection, string>;
const SECTIONS: readonly ProjectDocumentSection[] = ["docs", "plans", "map"];

interface FolderGroup {
  folder: string;
  files: ProjectDocument[];
}

function folderOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function groupsOf(files: readonly ProjectDocument[]): FolderGroup[] {
  const groups = new Map<string, ProjectDocument[]>();
  for (const file of files) {
    const folder = folderOf(file.path);
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  return [...groups.keys()].sort().map((folder) => ({ folder, files: groups.get(folder) ?? [] }));
}

export function DocsSection(props: DocsSectionProps) {
  const { t, format, errorMessage } = useText();
  const [section, setSection] = createSignal<ProjectDocumentSection>("docs");
  const [query, setQuery] = createSignal("");
  const [removing, setRemoving] = createSignal<string | null>(null);
  const filtering = () => query().trim() !== "";
  const expanded = () => filtering() || props.documents.length <= FOLD_AT;
  const groups = createMemo(() => {
    const needle = query().trim().toLowerCase();
    const shown =
      needle === "" ? props.documents : props.documents.filter((file) => file.path.toLowerCase().includes(needle));
    return groupsOf(shown);
  });

  return (
    <section class="fh-docs" aria-label={t("factoryProject.section.docs")} aria-busy={props.busy ? "true" : undefined}>
      <p class="fh-muted">{t("factoryProject.docs.hint")}</p>
      <div class="fh-docs-toolbar">
        <Field label={t("factoryProject.docs.addTo")}>
          <NativeSelect
            class="fh-docs-select"
            value={section()}
            disabled={props.busy}
            onChange={(event) => setSection(SECTIONS.find((name) => name === event.currentTarget.value) ?? "docs")}
          >
            <For each={SECTIONS}>{(name) => <option value={name}>{t(SECTION_KEY[name])}</option>}</For>
          </NativeSelect>
        </Field>
        <Button size="sm" disabled={props.busy || props.status !== "ready"} onClick={() => props.onAdd(section())}>
          {t("factoryProject.docs.add")}
        </Button>
        <span class="fh-grow" />
        <Button variant="outline" size="sm" disabled={props.busy} onClick={() => props.onImport()}>
          {t("factoryProject.docs.import")}
        </Button>
      </div>

      <Show when={props.actionError}>
        {(failure) => (
          <p class="fh-error" role="alert">
            {errorMessage(failure(), t("factoryProject.docs.actionError"))}
          </p>
        )}
      </Show>

      <Show when={props.status === "loading"}>
        <div class="fh-loading" role="status">
          <Spinner size="lg" />
          <span class="fh-sr-only">{t("factoryProject.docs.loading")}</span>
        </div>
      </Show>

      <Show when={props.status === "error"}>
        <div class="fh-error" role="alert">
          <p>{errorMessage(props.error, t("factoryProject.docs.error"))}</p>
          <Button variant="outline" size="sm" onClick={() => props.onRetry()}>
            {t("factoryProject.retry")}
          </Button>
        </div>
      </Show>

      <Show when={props.status === "ready"}>
        <Show when={props.documents.length > 0} fallback={<p class="fh-muted">{t("factoryProject.docs.empty")}</p>}>
          <Field label={t("factoryProject.docs.filter")}>
            <Input type="search" value={query()} onValueChange={(value) => setQuery(value)} />
          </Field>
          <Show when={groups().length > 0} fallback={<p class="fh-muted">{t("factoryProject.docs.filterEmpty")}</p>}>
            <div class="fh-docs-groups">
              <For each={groups()}>
                {(group) => (
                  <details class="fh-docs-folder" open={expanded()}>
                    <summary>
                      <span class="fh-ellipsis">
                        {group.folder === "" ? t("factoryProject.docs.topLevel") : group.folder}
                      </span>
                      <span class="fh-muted">{t("factoryProject.docs.count", { count: group.files.length })}</span>
                    </summary>
                    <ul class="fh-docs-list">
                      <For each={group.files}>
                        {(file) => (
                          <li class="fh-docs-row">
                            <span class="fh-ellipsis fh-docs-name">{nameOf(file.path)}</span>
                            <span class="fh-muted">{format.fileSize(file.size)}</span>
                            <Button
                              variant="ghost"
                              size="xs"
                              disabled={props.busy}
                              aria-label={t("factoryProject.docs.openNamed", { name: nameOf(file.path) })}
                              onClick={() => props.onOpen(file.path)}
                            >
                              {t("factoryProject.docs.open")}
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              disabled={props.busy}
                              aria-label={t("factoryProject.docs.removeNamed", { name: nameOf(file.path) })}
                              onClick={() => setRemoving(file.path)}
                            >
                              {t("factoryProject.docs.remove")}
                            </Button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </details>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </Show>

      <ConfirmDialog
        open={removing() !== null}
        title={t("factoryProject.docs.removeTitle", { name: nameOf(removing() ?? "") })}
        description={t("factoryProject.docs.removeBody")}
        confirmLabel={t("factoryProject.docs.removeConfirm")}
        tone="destructive"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const path = removing();
          if (path !== null) await props.onRemove(path);
          setRemoving(null);
        }}
      />
    </section>
  );
}
