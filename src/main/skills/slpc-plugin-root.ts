import { join, resolve } from "node:path";

export function slpcPluginRoot(isPackaged: boolean, resourcesPath: string, moduleDirectory: string): string {
  return isPackaged ? join(resourcesPath, "slpc-plugin") : resolve(moduleDirectory, "../../resources/slpc-plugin");
}
