import { withTransaction } from "../database/sqlite-transaction";
import type { BrewBotDatabase } from "../openbot-database";

export function workflowTransaction<T>(database: BrewBotDatabase, work: () => T): T {
  return withTransaction(database.connection, work);
}
