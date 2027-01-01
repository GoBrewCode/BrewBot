export type ReviewDiffLineKind = "hunk" | "add" | "del" | "context";

export interface ReviewDiffLine {
  kind: ReviewDiffLineKind;
  text: string;
}

const FILE_HEADER =
  /^(diff |index |--- |\+\+\+ |new file mode|deleted file mode|old mode|new mode|similarity index|rename |copy |Binary files)/;

export function parseReviewPatch(patch: string): ReviewDiffLine[] {
  const lines: ReviewDiffLine[] = [];
  let inHunk = false;
  for (const text of patch.replace(/\n$/, "").split("\n")) {
    if (text.startsWith("@@")) {
      inHunk = true;
      lines.push({ kind: "hunk", text });
      continue;
    }
    if (!inHunk && FILE_HEADER.test(text)) continue;
    if (text.startsWith("\\")) continue;
    const mark = text.charAt(0);
    const kind: ReviewDiffLineKind = mark === "+" ? "add" : mark === "-" ? "del" : "context";
    lines.push({ kind, text });
  }
  return lines;
}
