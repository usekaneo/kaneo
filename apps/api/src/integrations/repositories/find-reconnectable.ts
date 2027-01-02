import { savedRepositoryKey } from "./repository-key";

/**
 * The connection to update when a repository is connected again. A connection
 * with unreadable settings is repaired rather than left next to a new one.
 */
export function findReconnectable<Row extends { config: string }, Config>(
  connected: Row[],
  key: string,
  keyOf: (config: Config) => string,
) {
  return (
    connected.find((row) => savedRepositoryKey(row.config, keyOf) === key) ??
    connected.find((row) => savedRepositoryKey(row.config, keyOf) === undefined)
  );
}
