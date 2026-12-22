import type { BrewBotDatabase } from "../brewbot-database";
import { withTransaction } from "../database/sqlite-transaction";

export function workflowTransaction<T>(database: BrewBotDatabase, work: () => T): T {
  return withTransaction(database.connection, work);
}
