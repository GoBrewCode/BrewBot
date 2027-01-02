import type {
  ProjectDocument,
  ProjectDocumentSection,
  ProjectSummary,
  WorkspaceImportPreview,
  WorkspaceImportReport,
} from "@brewbot/contracts/ipc";
import { DocsSection, type DocsStatus } from "@brewbot/ui/features/factory/harness/DocsSection";
import { WorkspaceImportDialog } from "@brewbot/ui/features/factory/harness/WorkspaceImportDialog";
import { createSignal, onCleanup, onSettled, Show } from "solid-js";
import { desktopFactoryHost } from "../factory-port";

export interface DocsSectionHostProps {
  project: ProjectSummary;
  onImported: () => void;
}

export function DocsSectionHost(props: DocsSectionHostProps) {
  const factory = desktopFactoryHost();
  const channelId = props.project.channelId;
  const [status, setStatus] = createSignal<DocsStatus>("loading");
  const [loadError, setLoadError] = createSignal<unknown>();
  const [documents, setDocuments] = createSignal<ProjectDocument[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [actionError, setActionError] = createSignal<unknown>();
  const [preview, setPreview] = createSignal<WorkspaceImportPreview | null>(null);
  const [chosen, setChosen] = createSignal<string[]>([]);
  const [includeUnassigned, setIncludeUnassigned] = createSignal(false);
  const [importBusy, setImportBusy] = createSignal(false);
  const [importError, setImportError] = createSignal<unknown>();
  const [report, setReport] = createSignal<WorkspaceImportReport | null>(null);
  let importOpener: HTMLElement | null = null;
  let alive = true;
  let loadRequest = 0;
  onCleanup(() => {
    alive = false;
  });

  async function load(): Promise<void> {
    const mine = ++loadRequest;
    setStatus("loading");
    setLoadError(undefined);
    try {
      const list = await factory.documentList({ channelId });
      if (alive && mine === loadRequest) {
        setDocuments(list);
        setStatus("ready");
      }
    } catch (cause) {
      if (alive && mine === loadRequest) {
        setLoadError(cause);
        setStatus("error");
      }
    }
  }

  onSettled(() => void load());

  async function change(action: () => Promise<ProjectDocument[]>): Promise<void> {
    setBusy(true);
    setActionError(undefined);
    try {
      setDocuments(await action());
    } catch (cause) {
      setActionError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function open(path: string): Promise<void> {
    setActionError(undefined);
    try {
      await factory.documentOpen({ channelId, path });
    } catch (cause) {
      setActionError(cause);
    }
  }

  async function chooseWorkspace(): Promise<void> {
    importOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActionError(undefined);
    try {
      const picked = await factory.workspaceChoose();
      if (picked === null || !alive) return;
      setPreview(picked);
      setChosen([]);
      setIncludeUnassigned(false);
      setImportError(undefined);
      setReport(null);
    } catch (cause) {
      setActionError(cause);
    }
  }

  async function runImport(): Promise<void> {
    const current = preview();
    if (current === null || importBusy()) return;
    setImportBusy(true);
    setImportError(undefined);
    try {
      const result = await factory.workspaceRun({
        token: current.token,
        channelId,
        projectNames: chosen(),
        includeUnassigned: includeUnassigned(),
      });
      setReport(result);
      props.onImported();
      await load();
    } catch (cause) {
      setImportError(cause);
    } finally {
      setImportBusy(false);
    }
  }

  function closeImport(): void {
    if (importBusy()) return;
    setPreview(null);
    setReport(null);
    setImportError(undefined);
    const opener = importOpener;
    importOpener = null;
    queueMicrotask(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  function toggleProject(name: string): void {
    setChosen((names) => (names.includes(name) ? names.filter((entry) => entry !== name) : [...names, name]));
  }

  return (
    <>
      <DocsSection
        status={status()}
        error={loadError()}
        documents={documents()}
        busy={busy()}
        actionError={actionError()}
        onRetry={() => void load()}
        onAdd={(section: ProjectDocumentSection) => void change(() => factory.documentAdd({ channelId, section }))}
        onOpen={(path) => void open(path)}
        onRemove={(path) => change(() => factory.documentRemove({ channelId, path }))}
        onImport={() => void chooseWorkspace()}
      />
      <Show when={preview()}>
        {(value) => (
          <WorkspaceImportDialog
            preview={value()}
            chosen={chosen()}
            includeUnassigned={includeUnassigned()}
            busy={importBusy()}
            error={importError()}
            report={report()}
            onToggle={toggleProject}
            onToggleUnassigned={() => setIncludeUnassigned(!includeUnassigned())}
            onRun={() => void runImport()}
            onClose={closeImport}
          />
        )}
      </Show>
    </>
  );
}
