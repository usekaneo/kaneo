import { type SQLWrapper, sql } from "drizzle-orm";

/**
 * Every provider except the Git hosts is connected at most once per project.
 * Upserts must repeat this predicate so PostgreSQL infers the partial index.
 */
export function singleIntegration(type: SQLWrapper) {
  return sql`${type} not in ('github', 'gitea', 'gitlab', 'tangled')`;
}
