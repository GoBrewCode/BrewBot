import { stat } from "node:fs/promises";
import type { OpenFactoryRun } from "@brewbot/contracts/ipc";
import { runRedactedEffect } from "../effect-boundary";
import { type OpenFactoryRunner, openFactoryError } from "../openfactory/openfactory-runner";
import type { OpenFactoryStore } from "../openfactory/openfactory-store";

export async function runProjectCheck(
  rootPath: string,
  runner: OpenFactoryRunner,
  store: OpenFactoryStore,
): Promise<OpenFactoryRun> {
  const info = await stat(rootPath).catch(() => null);
  if (!info?.isDirectory()) throw openFactoryError("missing-folder");
  const report = await runRedactedEffect(runner.run(rootPath));
  return store.save(rootPath, report);
}
