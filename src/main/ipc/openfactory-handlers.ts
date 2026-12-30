import { stat } from "node:fs/promises";
import type { OpenFactoryRun } from "@brewbot/contracts/ipc";
import type { AppTranslate } from "@brewbot/i18n";
import type { BrowserWindow } from "electron";
import { runRedactedEffect } from "../../backend/effect-boundary";
import { type OpenFactoryRunner, openFactoryError } from "../../backend/openfactory/openfactory-runner";
import type { OpenFactoryStore } from "../../backend/openfactory/openfactory-store";
import { pickFolder } from "../files/folder-dialog";
import { handler, type IpcGroupHandlers } from "./define-ipc-group";

export interface OpenFactoryIpcDependencies {
  runner: OpenFactoryRunner;
  store: OpenFactoryStore;
  getMainWindow: () => BrowserWindow | null;
  translate: AppTranslate;
}

export function openFactoryIpcHandlers({
  runner,
  store,
  getMainWindow,
  translate,
}: OpenFactoryIpcDependencies): Pick<IpcGroupHandlers, "openFactory"> {
  return {
    openFactory: {
      // Local-only by design: the checker reads a folder of this computer, chosen in this
      // computer's dialog. A joined server has none of the user's folders to check.
      chooseFolderAndRun: handler(async (): Promise<OpenFactoryRun | null> => {
        const picked = await pickFolder(getMainWindow(), {
          title: translate("dialog.chooseOpenFactoryFolder"),
          properties: ["openDirectory"],
        });
        if (picked === undefined) return null;
        const info = await stat(picked).catch(() => null);
        if (!info?.isDirectory()) throw openFactoryError("missing-folder");
        // The renderer gets only the i18n message; the raw child output stays in `cause` for the main log.
        const report = await runRedactedEffect(runner.run(picked));
        return store.save(picked, report);
      }),
      list: handler(async (): Promise<OpenFactoryRun[]> => store.list()),
    },
  };
}
