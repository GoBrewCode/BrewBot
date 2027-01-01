import type { ProjectReviewFile } from "@brewbot/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, For, Show } from "solid-js";
import { Button } from "../../../button";
import { createListVirtualizer } from "../../../components/createListVirtualizer";
import { useText } from "../../../text";
import { parseReviewPatch, type ReviewDiffLine } from "./review-diff";

const ROW_HEIGHT = 18;
const OVERSCAN = 20;

export interface ReviewDiffPaneProps {
  file: ProjectReviewFile | undefined;
  onOpenExternal: (path: string) => void;
}

export function ReviewDiffPane(props: ReviewDiffPaneProps): JSX.Element {
  const { t } = useText();
  let pane: HTMLElement | undefined;
  const unavailable = () => props.file !== undefined && (props.file.binary || props.file.tooLarge);
  const lines = createMemo<ReviewDiffLine[]>(() => {
    const file = props.file;
    return file && !file.binary && !file.tooLarge ? parseReviewPatch(file.patch) : [];
  });
  const width = createMemo(() => `${lines().reduce((max, line) => Math.max(max, line.text.length), 0) + 4}ch`);
  const virtualizer = createListVirtualizer({
    rows: createMemo(() => lines().map((_, index) => ({ key: String(index), size: ROW_HEIGHT }))),
    getScrollElement: () => pane,
    scrollMargin: () => 0,
    pinnedIndex: () => -1,
    overscan: OVERSCAN,
  });

  createEffect(
    () => props.file?.path,
    () => {
      if (pane) pane.scrollTop = 0;
    },
  );

  return (
    <section
      ref={(element) => {
        pane = element;
      }}
      class="factory-review-diff"
      tabindex="0"
      aria-label={
        props.file ? t("factoryReview.diff.label", { path: props.file.path }) : t("factoryReview.files.label")
      }
    >
      <Show when={props.file} fallback={<p class="factory-review-state-text">{t("factoryReview.files.none")}</p>}>
        <Show when={unavailable()}>
          <div class="factory-review-unavailable">
            <p>{props.file?.binary ? t("factoryReview.files.binary") : t("factoryReview.files.tooLarge")}</p>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => props.onOpenExternal(props.file?.path ?? "")}
            >
              {t("factoryReview.files.open")}
            </Button>
          </div>
        </Show>
      </Show>
      <div class="factory-review-diff-rows" style={{ height: `${virtualizer.totalSize()}px`, width: width() }}>
        <For each={virtualizer.items()} keyed={(item) => item.key}>
          {(item) => <Show when={lines()[item().index]}>{(line) => <DiffRow line={line()} top={item().start} />}</Show>}
        </For>
      </div>
    </section>
  );
}

function DiffRow(props: { line: ReviewDiffLine; top: number }): JSX.Element {
  const { t } = useText();
  const mark = () => (props.line.kind === "hunk" ? "" : props.line.text.charAt(0));
  const content = () => (props.line.kind === "hunk" ? props.line.text : props.line.text.slice(1));
  return (
    <div class="factory-review-line" data-kind={props.line.kind} style={{ top: `${props.top}px` }}>
      <Show when={props.line.kind === "add" || props.line.kind === "del"}>
        <span class="factory-review-sr">
          {props.line.kind === "add" ? t("factoryReview.diff.added") : t("factoryReview.diff.removed")}
        </span>
      </Show>
      <span class="factory-review-mark" aria-hidden="true">
        {mark() || " "}
      </span>
      {content() || " "}
    </div>
  );
}
