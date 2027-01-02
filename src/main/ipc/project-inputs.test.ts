// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  openProjectFile,
  parseProjectApproveInput,
  parseProjectArchiveInput,
  parseProjectAttachInput,
  parseProjectCreateInput,
  parseProjectDocumentAddInput,
  parseProjectDocumentInput,
  parseProjectDocumentListInput,
  parseProjectFileInput,
  parseProjectInitInput,
  parseProjectSaveFilesInput,
  parseProjectSendBackInput,
  parseProjectUpdateInput,
  parseWorkspaceImportRunInput,
} from "./project-inputs";

const create = {
  token: "token-1",
  name: "Shop",
  mainBranch: "main",
  mode: "simple",
  memberAgentIds: ["chief", "builder"],
  leadAgentId: "builder",
  useRepoRoot: false,
};

describe("projects IPC inputs", () => {
  it("accepts a well-formed create input", () => {
    expect(parseProjectCreateInput(create)).toEqual(create);
  });

  it("refuses a mode outside the two known kinds", () => {
    expect(() => parseProjectCreateInput({ ...create, mode: "shared" })).toThrow("Invalid project mode input.");
  });

  it("refuses an empty or oversized member list", () => {
    expect(() => parseProjectCreateInput({ ...create, memberAgentIds: [] })).toThrow("Invalid project members input.");
    expect(() => parseProjectCreateInput({ ...create, memberAgentIds: Array(201).fill("bot") })).toThrow(
      "Invalid project members input.",
    );
  });

  it("requires the repo-root answer to be a real boolean", () => {
    expect(() => parseProjectCreateInput({ ...create, useRepoRoot: "yes" })).toThrow("Invalid project create input.");
    expect(() =>
      parseProjectAttachInput({ ...create, channelId: "ops", useRepoRoot: false, keepInstructions: "yes" }),
    ).toThrow("Invalid project attach input.");
    expect(() =>
      parseProjectAttachInput({ ...create, channelId: "ops", useRepoRoot: 1, keepInstructions: true }),
    ).toThrow("Invalid project attach input.");
  });

  it("refuses a token or name that is empty or too long", () => {
    expect(() => parseProjectInitInput({ token: "" })).toThrow("token is required.");
    expect(() => parseProjectCreateInput({ ...create, token: "t".repeat(101) })).toThrow("token is too long.");
    expect(() => parseProjectCreateInput({ ...create, name: "n".repeat(81) })).toThrow("name is too long.");
  });

  it("refuses a thread limit that is not a whole number", () => {
    expect(() => parseProjectUpdateInput({ channelId: "ops", threadLimit: 2.5 })).toThrow(
      "Invalid thread limit input.",
    );
  });

  it("keeps the fields that update did not send out of the result", () => {
    expect(parseProjectUpdateInput({ channelId: "ops", testCommand: null })).toEqual({
      channelId: "ops",
      testCommand: null,
    });
  });

  it("refuses a payload that is not an object", () => {
    expect(() => parseProjectArchiveInput("ops")).toThrow("Invalid project archive input.");
  });

  it("parses an approve input with the reviewed commit", () => {
    expect(parseProjectApproveInput({ channelId: "ops", itemId: 7, headSha: "abc123" })).toEqual({
      channelId: "ops",
      itemId: 7,
      headSha: "abc123",
    });
  });

  it("refuses an approve input with no commit or a bad item", () => {
    expect(() => parseProjectApproveInput({ channelId: "ops", itemId: 7, headSha: " " })).toThrow(
      "headSha is required.",
    );
    expect(() => parseProjectApproveInput({ channelId: "ops", itemId: 0, headSha: "abc" })).toThrow(
      "Invalid project review item input.",
    );
  });

  it("requires a non-blank reason to send a task back", () => {
    expect(parseProjectSendBackInput({ channelId: "ops", itemId: 7, reason: "Fix the test" }).reason).toBe(
      "Fix the test",
    );
    expect(() => parseProjectSendBackInput({ channelId: "ops", itemId: 7, reason: "   " })).toThrow(
      "reason is required.",
    );
  });

  it("takes an optional rule of at most 500 characters when a task is sent back", () => {
    expect(parseProjectSendBackInput({ channelId: "ops", itemId: 7, reason: "Fix it" }).rule).toBeUndefined();
    expect(
      parseProjectSendBackInput({ channelId: "ops", itemId: 7, reason: "Fix it", rule: "Always add a test" }).rule,
    ).toBe("Always add a test");
    expect(() => parseProjectSendBackInput({ channelId: "ops", itemId: 7, reason: "Fix it", rule: "  " })).toThrow(
      "rule is required.",
    );
    expect(() =>
      parseProjectSendBackInput({ channelId: "ops", itemId: 7, reason: "Fix it", rule: "x".repeat(501) }),
    ).toThrow("rule is too long.");
  });

  it("parses a file request and refuses an empty path", () => {
    expect(parseProjectFileInput({ channelId: "ops", itemId: 7, path: "src/a.ts" }).path).toBe("src/a.ts");
    expect(() => parseProjectFileInput({ channelId: "ops", itemId: 7, path: "" })).toThrow("path is required.");
  });

  it("parses saved files, keeps the text as it is and refuses bad lists", () => {
    const file = { path: "src/a.ts", hash: "abc", text: "" };
    const input = { channelId: "ops", itemId: 7, headSha: "abc", files: [file] };
    expect(parseProjectSaveFilesInput(input)).toEqual(input);
    const refused = [[], [file, file], [{ ...file, text: 1 }], [{ ...file, text: "x".repeat(1_000_001) }]];
    for (const files of refused) expect(() => parseProjectSaveFilesInput({ ...input, files })).toThrow();
  });
});

const repositoryRoot = resolve(import.meta.dirname, "../../..");

function sourcesUnder(relative: string): string[] {
  return readdirSync(join(repositoryRoot, relative)).flatMap((entry) => {
    const path = join(repositoryRoot, relative, entry);
    if (statSync(path).isDirectory()) return sourcesUnder(join(relative, entry));
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [readFileSync(path, "utf8")] : [];
  });
}

describe("project approval is only reachable from the window", () => {
  const PRIVILEGED = [
    "projects.approve",
    "projects.sendBack",
    "projects.removeWorktree",
    "projects.worktreeSize",
    "projects.openFile",
    "projects.listFiles",
    "projects.readFile",
    "projects.saveFiles",
    "projects.stopTask",
    "projects.resumeTask",
    "projects:approve",
    "projects:send-back",
    "projects:remove-worktree",
    "projects:worktree-size",
    "projects:open-file",
    "projects:list-files",
    "projects:read-file",
    "projects:save-files",
    "projects:stop-task",
    "projects:resume-task",
    "createProjectApproval",
    "ProjectApproval",
  ];
  const REMOTE_AND_BOT_CODE = [
    "src/main/team-api",
    "src/main/remote-servers",
    "src/backend/agent",
    "src/backend/mcp",
    "src/backend/channel-plugins",
  ];

  it("no remote, team API, or bot code calls the approval actions", () => {
    for (const directory of REMOTE_AND_BOT_CODE) {
      for (const source of sourcesUnder(directory)) {
        for (const needle of PRIVILEGED) expect(source.includes(needle)).toBe(false);
      }
    }
  });

  it("the project handlers are not routed through the server-scoped handlers", () => {
    const handlers = readFileSync(join(repositoryRoot, "src/main/ipc/project-handlers.ts"), "utf8");
    expect(handlers).not.toMatch(/scopedHandler|scopedQueryHandler|routeToServer|scoped-handler/);
    for (const name of [
      "approve",
      "sendBack",
      "worktreeSize",
      "removeWorktree",
      "openFile",
      "listFiles",
      "readFile",
      "saveFiles",
      "stopTask",
      "resumeTask",
    ]) {
      expect(handlers).toContain(`${name}: payloadHandler(`);
    }
  });
});

describe("project file opening", () => {
  it("opens known documents and reveals everything else instead of running it", async () => {
    const opened: string[] = [];
    const revealed: string[] = [];
    const shell = {
      openPath: async (path: string) => {
        opened.push(path);
        return "";
      },
      showItemInFolder: (path: string) => {
        revealed.push(path);
      },
    };
    const documents = ["/w/report.pdf", "/w/notes.md", "/w/shot.png", "/w/data.csv"];
    const runnable = [
      "/w/run.command",
      "/w/App.app",
      "/w/setup.sh",
      "/w/tool.exe",
      "/w/pkg.pkg",
      "/w/x.bat",
      "/w/x.scpt",
      "/w/tool",
    ];
    for (const path of [...documents, ...runnable]) await openProjectFile(path, shell);
    expect(opened).toEqual(documents);
    expect(revealed).toEqual(runnable);
  });
});

describe("workspace import and project document inputs", () => {
  const run = { token: "token-1", channelId: "chan-1", projectNames: ["shop-web"], includeUnassigned: false };

  it("accepts a valid import run and refuses a bad shape or a name over the limit", () => {
    expect(parseWorkspaceImportRunInput(run)).toEqual(run);
    expect(() => parseWorkspaceImportRunInput({ ...run, projectNames: "shop-web" })).toThrow();
    expect(() => parseWorkspaceImportRunInput({ ...run, projectNames: Array(501).fill("a") })).toThrow();
    expect(() => parseWorkspaceImportRunInput({ ...run, projectNames: ["a".repeat(256)] })).toThrow();
    expect(() => parseWorkspaceImportRunInput({ ...run, includeUnassigned: "yes" })).toThrow();
    expect(() => parseWorkspaceImportRunInput(null)).toThrow();
  });

  it("accepts only the three document sections", () => {
    expect(parseProjectDocumentAddInput({ channelId: "chan-1", section: "plans" })).toEqual({
      channelId: "chan-1",
      section: "plans",
    });
    expect(() => parseProjectDocumentAddInput({ channelId: "chan-1", section: "other" })).toThrow();
    expect(() => parseProjectDocumentAddInput({ channelId: "chan-1" })).toThrow();
  });

  it("refuses a document path over the limit and a missing channel", () => {
    expect(parseProjectDocumentInput({ channelId: "chan-1", path: "docs/a.md" })).toEqual({
      channelId: "chan-1",
      path: "docs/a.md",
    });
    expect(() => parseProjectDocumentInput({ channelId: "chan-1", path: "a".repeat(1001) })).toThrow();
    expect(() => parseProjectDocumentListInput({})).toThrow();
    expect(parseProjectDocumentListInput({ channelId: "chan-1" })).toEqual({ channelId: "chan-1" });
  });
});
