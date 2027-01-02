import type { ProjectReviewFile } from "@brewbot/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Loading, lazy, onSettled, Show } from "solid-js";
import { Button } from "../../../button";
import { Input } from "../../../form";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { ReviewDiffPane } from "./ReviewDiffPane";
import type { ReviewEdits } from "./review-edits";

const ReviewCodeEditor = lazy(() => import("./ReviewCodeEditor"));

export interface ReviewEditPaneProps {
  edits: ReviewEdits;
  file: ProjectReviewFile | undefined;
  editable: boolean;
  pending: boolean;
  onOpenExternal: (path: string) => void;
}

export function ReviewEditPane(props: ReviewEditPaneProps): JSX.Element {
  const openable = () => props.file !== undefined && !props.file.binary && props.file.kind !== "deleted";
  return (
    <div class="factory-review-main">
      <Show when={props.editable || props.edits.path() !== null}>
        <EditToolbar {...props} openable={openable()} />
      </Show>
      <Show
        when={props.edits.path()}
        keyed
        fallback={<ReviewDiffPane file={props.file} onOpenExternal={props.onOpenExternal} />}
      >
        {(path) => (
          <Loading fallback={<Spinner size="md" />}>
            <ReviewCodeEditor
              path={path}
              text={props.edits.text(path)}
              disabled={props.pending}
              onInput={(text) => props.edits.change(path, text)}
            />
          </Loading>
        )}
      </Show>
    </div>
  );
}

function EditToolbar(props: ReviewEditPaneProps & { openable: boolean }): JSX.Element {
  const { t } = useText();
  return (
    <div class="factory-review-toolbar">
      <span class="factory-review-file-path">{props.edits.path() ?? props.file?.path ?? "--"}</span>
      <Show
        when={props.edits.path() !== null}
        fallback={
          <Button
            variant="outline"
            size="sm"
            type="button"
            disabled={props.pending || props.edits.opening() || !props.openable}
            onClick={() => props.file && void props.edits.open(props.file.path)}
          >
            {t("factoryReview.edit.button")}
          </Button>
        }
      >
        <Button variant="outline" size="sm" type="button" onClick={() => props.edits.close()}>
          {t("factoryReview.edit.showChanges")}
        </Button>
      </Show>
    </div>
  );
}

const MATCH_LIMIT = 20;

export function ReviewFileSearch(props: { edits: ReviewEdits; pending: boolean }): JSX.Element {
  const { t } = useText();
  const [query, setQuery] = createSignal("");
  const matches = createMemo(() => {
    const wanted = query().trim().toLowerCase();
    if (wanted === "") return [];
    return props.edits
      .paths()
      .filter((path) => path.toLowerCase().includes(wanted))
      .slice(0, MATCH_LIMIT);
  });
  onSettled(() => void props.edits.loadPaths());
  return (
    <div class="factory-review-files-group">
      <Input
        type="search"
        size="sm"
        value={query()}
        placeholder={t("factoryReview.edit.other")}
        aria-label={t("factoryReview.edit.other")}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
      <Show when={query().trim() !== ""}>
        <ul class="factory-review-files" aria-label={t("factoryReview.edit.other")}>
          <Show
            when={matches().length > 0}
            fallback={<li class="factory-review-muted">{t("factoryReview.edit.noFile")}</li>}
          >
            <For each={matches()}>
              {(path) => (
                <li>
                  <Button
                    variant="ghost"
                    size="sm"
                    class="factory-review-file"
                    disabled={props.pending}
                    onClick={() => {
                      setQuery("");
                      void props.edits.open(path);
                    }}
                  >
                    <span class="factory-review-file-path">{path}</span>
                  </Button>
                </li>
              )}
            </For>
          </Show>
        </ul>
      </Show>
    </div>
  );
}
