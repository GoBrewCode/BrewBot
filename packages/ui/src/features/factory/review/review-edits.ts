import type { ProjectFileEdit, ProjectFileText } from "@brewbot/contracts/ipc";
import { createSignal, onCleanup } from "solid-js";

export interface ReviewFileAccess {
  list(): Promise<string[]>;
  read(path: string): Promise<ProjectFileText>;
  save(headSha: string, files: ProjectFileEdit[]): Promise<void>;
}

export interface ReviewFileDraft extends ProjectFileText {
  original: string;
}

export interface ReviewDraft {
  headSha: string;
  files: Record<string, ReviewFileDraft>;
}

export interface ReviewEditsOptions {
  access: () => ReviewFileAccess | undefined;
  headSha: () => string;
  initial: ReviewDraft | undefined;
  onDraft: (draft: ReviewDraft | null) => void;
  failure: (error: unknown) => string;
}

export function changedFiles(draft: ReviewDraft | null): ProjectFileEdit[] {
  return Object.entries(draft?.files ?? {})
    .filter(([, file]) => file.text !== file.original)
    .map(([path, file]) => ({ path, hash: file.hash, text: file.text }));
}

export function createReviewEdits(options: ReviewEditsOptions) {
  let current: ReviewDraft | null = options.initial ?? null;
  let request = 0;
  const [draft, setDraft] = createSignal<ReviewDraft | null>(current);
  const [path, setPath] = createSignal<string | null>(changedFiles(current)[0]?.path ?? null);
  const [paths, setPaths] = createSignal<readonly string[]>([]);
  const [opening, setOpening] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  function store(next: ReviewDraft | null): void {
    current = next;
    setDraft(next);
    options.onDraft(changedFiles(next).length > 0 ? next : null);
  }

  async function open(target: string): Promise<void> {
    const access = options.access();
    if (!access) return;
    const mine = ++request;
    setError(null);
    if (current?.files[target]) {
      setOpening(false);
      setPath(target);
      return;
    }
    const headSha = current?.headSha ?? options.headSha();
    setOpening(true);
    try {
      const file = await access.read(target);
      if (mine !== request) return;
      store({ headSha, files: { ...current?.files, [target]: { ...file, original: file.text } } });
      setPath(target);
    } catch (cause) {
      if (mine === request) setError(options.failure(cause));
    } finally {
      if (mine === request) setOpening(false);
    }
  }

  function close(): void {
    request++;
    setOpening(false);
    setError(null);
    setPath(null);
  }

  function discard(): void {
    close();
    store(null);
  }

  onCleanup(() => {
    request++;
  });

  return {
    path,
    paths,
    opening,
    error,
    changed: () => changedFiles(draft()),
    text: (target: string) => draft()?.files[target]?.text ?? "",
    open,
    close,
    discard,
    change(target: string, text: string): void {
      const file = current?.files[target];
      if (!current || !file || file.text === text) return;
      store({ ...current, files: { ...current.files, [target]: { ...file, text } } });
    },
    async loadPaths(): Promise<void> {
      try {
        setPaths((await options.access()?.list()) ?? []);
      } catch (cause) {
        setError(options.failure(cause));
      }
    },
    async save(): Promise<void> {
      const access = options.access();
      const files = changedFiles(current);
      if (!access || !current || files.length === 0) return;
      setError(null);
      try {
        await access.save(current.headSha, files);
      } catch (cause) {
        setError(options.failure(cause));
        return;
      }
      discard();
    },
  };
}

export type ReviewEdits = ReturnType<typeof createReviewEdits>;
