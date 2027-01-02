import { HighlightStyle, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { JSX } from "@solidjs/web";
import { basicSetup } from "codemirror";
import { onCleanup, untrack } from "solid-js";
import { useText } from "../../../text";

const RAISED = {
  borderColor: "var(--brewbot-border)",
  background: "var(--brewbot-bg-surface-raised)",
  color: "var(--brewbot-text-secondary)",
};
const ACTIVE_LINE = { background: "color-mix(in srgb, var(--brewbot-accent) 8%, transparent)" };

const THEME = EditorView.theme({
  "&": {
    height: "100%",
    background: "var(--brewbot-bg-surface)",
    color: "var(--brewbot-text-primary)",
    fontSize: "var(--brewbot-text-xs)",
  },
  "&.cm-focused": { outline: "2px solid var(--brewbot-focus-ring)", outlineOffset: "-2px" },
  ".cm-scroller": { fontFamily: "var(--brewbot-font-mono)" },
  ".cm-content": { caretColor: "var(--brewbot-text-primary)" },
  ".cm-cursor": { borderLeftColor: "var(--brewbot-text-primary)" },
  ".cm-gutters": RAISED,
  ".cm-panels": RAISED,
  ".cm-tooltip": RAISED,
  ".cm-activeLine": ACTIVE_LINE,
  ".cm-activeLineGutter": ACTIVE_LINE,
  "& .cm-scroller .cm-selectionLayer .cm-selectionBackground": {
    background: "color-mix(in srgb, var(--brewbot-accent) 30%, transparent)",
  },
  ".cm-textfield, .cm-button": {
    border: "1px solid var(--brewbot-border-strong)",
    borderRadius: "var(--brewbot-radius-sm)",
    background: "var(--brewbot-bg-control)",
    color: "var(--brewbot-text-primary)",
  },
});

const HIGHLIGHT = HighlightStyle.define([
  { tag: tags.comment, color: "var(--brewbot-text-muted)", fontStyle: "italic" },
  { tag: tags.keyword, color: "var(--brewbot-accent-text)" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--brewbot-success)" },
  { tag: [tags.number, tags.bool], color: "var(--brewbot-warning)" },
]);

export interface ReviewCodeEditorProps {
  path: string;
  text: string;
  disabled: boolean;
  onInput: (text: string) => void;
}

export default function ReviewCodeEditor(props: ReviewCodeEditorProps): JSX.Element {
  const { t } = useText();
  let view: EditorView | undefined;

  function mount(parent: HTMLDivElement): void {
    const { path, text } = untrack(() => ({ path: props.path, text: props.text }));
    const language = new Compartment();
    const editor = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          EditorState.lineSeparator.of(text.includes("\r\n") ? "\r\n" : "\n"),
          basicSetup,
          syntaxHighlighting(HIGHLIGHT),
          THEME,
          language.of([]),
          EditorState.phrases.of({
            Find: t("factoryReview.edit.find"),
            Replace: t("factoryReview.edit.replaceWith"),
            next: t("factoryReview.edit.next"),
            previous: t("factoryReview.edit.previous"),
            all: t("factoryReview.edit.all"),
            "match case": t("factoryReview.edit.matchCase"),
            regexp: t("factoryReview.edit.regexp"),
            "by word": t("factoryReview.edit.wholeWord"),
            replace: t("factoryReview.edit.replace"),
            "replace all": t("factoryReview.edit.replaceAll"),
            close: t("factoryReview.edit.closeFind"),
          }),
          EditorState.changeFilter.of(() => !props.disabled),
          EditorView.contentAttributes.of({ "aria-label": t("factoryReview.edit.label", { path }) }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) props.onInput(update.state.sliceDoc());
          }),
        ],
      }),
    });
    view = editor;
    editor.focus();
    void LanguageDescription.matchFilename(languages, path.split("/").at(-1) ?? path)
      ?.load()
      .then(
        (support) => {
          if (view === editor) editor.dispatch({ effects: language.reconfigure(support) });
        },
        () => undefined,
      );
  }

  onCleanup(() => {
    view?.destroy();
    view = undefined;
  });

  return (
    <div class="factory-review-code" ref={(element) => queueMicrotask(() => element.isConnected && mount(element))} />
  );
}
