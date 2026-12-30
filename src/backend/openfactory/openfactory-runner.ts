import { type DynamicRecord, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { type SourceMessages, sourceText } from "@brewbot/i18n/source";
import { Effect, Schema } from "effect";
import type { ProcessLaunch } from "../processes/process-launch";
import { launchedProcessOutput } from "../processes/process-launch-output";

export const OPENFACTORY_VERSION = "v1.30.0";
export const OPENFACTORY_TIMEOUT_MS = 120_000;
export const OPENFACTORY_MAX_BUFFER_BYTES = 8 * 1024 * 1024;

export class OpenFactoryError extends Schema.TaggedError<OpenFactoryError>()("OpenFactoryError", {
  cause: Schema.Defect(),
  code: Schema.Literals(["missing-folder", "spawn", "timeout", "failed", "invalid-report"]),
  message: Schema.String,
}) {}

const ERROR_KEYS = {
  "missing-folder": "error.openfactory.folderMissing",
  spawn: "error.openfactory.nodeMissing",
  timeout: "error.openfactory.timeout",
  failed: "error.openfactory.runFailed",
  "invalid-report": "error.openfactory.reportInvalid",
} as const satisfies Record<OpenFactoryError["code"], keyof SourceMessages>;

export function openFactoryError(code: OpenFactoryError["code"], detail = "", cause: unknown = null): OpenFactoryError {
  const message = detail === "" ? sourceText(ERROR_KEYS[code]) : `${sourceText(ERROR_KEYS[code])} ${detail}`;
  return new OpenFactoryError({ code, message, cause });
}

export interface OpenFactoryRunner {
  run(folder: string): Effect.Effect<DynamicRecord, OpenFactoryError>;
}

function parseReport(stdout: string): DynamicRecord | null {
  const start = stdout.indexOf("{");
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(stdout.slice(start));
    return isDynamicRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function openFactoryRunner(launch: ProcessLaunch): OpenFactoryRunner {
  return {
    run: (folder) =>
      launchedProcessOutput(launch, {
        command: process.platform === "win32" ? "npx.cmd" : "npx",
        args: ["--yes", `github:AgentlyLabs/OpenFactory#${OPENFACTORY_VERSION}`, "--json", folder],
        cwd: process.cwd(),
        env: process.env,
        timeoutMs: OPENFACTORY_TIMEOUT_MS,
        maxBuffer: OPENFACTORY_MAX_BUFFER_BYTES,
      }).pipe(
        Effect.mapError((failure) => {
          const cause = failure.cause;
          const detail = typeof cause === "object" && cause !== null ? cause : {};
          const causeCode = "code" in detail ? detail.code : null;
          const causeMessage = "message" in detail ? String(detail.message) : "";
          const causeSignal = "signal" in detail && detail.signal ? String(detail.signal) : "";
          const code = String(causeCode ?? "");
          // The launcher kills the child at `timeoutMs`; the exit then carries SIGTERM.
          if (causeSignal === "SIGTERM" || code === "SIGTERM") return openFactoryError("timeout", "", cause);
          // A spawn that never started (no Node on the computer) surfaces as ENOENT.
          if (code === "ENOENT") return openFactoryError("spawn", "", cause);
          if (causeMessage.includes("maxBuffer") || code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
            return openFactoryError("failed", "(report too large)", cause);
          return openFactoryError("failed", `(${[code, causeSignal].filter(Boolean).join(", ")})`, cause);
        }),
        Effect.flatMap(({ stdout }) => {
          const report = parseReport(stdout);
          return report
            ? Effect.succeed(report)
            : Effect.fail(openFactoryError("invalid-report", "", stdout.slice(0, 200)));
        }),
      ),
  };
}
