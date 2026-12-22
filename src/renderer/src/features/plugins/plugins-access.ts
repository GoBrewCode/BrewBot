import { serverCanAdminister } from "../servers/server-capabilities";

export function pluginsPageAvailable(server: Parameters<typeof serverCanAdminister>[0]): boolean {
  return server?.kind === "local" && serverCanAdminister(server);
}
