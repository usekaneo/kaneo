import { and, type SQL, sql } from "drizzle-orm";
import type db from "./index";
import type {
  columnTable,
  customFieldDefinitionTable,
  projectTable,
} from "./schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type OrderedTable =
  | typeof projectTable
  | typeof columnTable
  | typeof customFieldDefinitionTable;

// UPDATE ... FROM can visit rows in any order. Lock only the requested rows
// in database ID order, matching lockConfirmedColumn and createTaskRelation.
export function lockPositionRows(
  tx: Transaction,
  table: OrderedTable,
  scope: SQL,
  ids: string[],
) {
  return tx
    .select({ id: table.id })
    .from(table)
    .where(and(scope, sql`${table.id} = ANY(${sql.param(ids)}::text[])`))
    .orderBy(table.id)
    .for("no key update");
}

// A map guarantees a single source row per target, even on duplicate input.
export async function updatePositions(
  tx: Transaction,
  table: OrderedTable,
  scope: SQL,
  positions: ReadonlyMap<string, number>,
) {
  if (!positions.size) return;
  const changes = Array.from(positions, ([id, position]) => ({ id, position }));
  await tx
    .update(table)
    .set({ position: sql`changes.position` })
    .from(
      sql`jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) as changes(id text, position integer)`,
    )
    .where(and(scope, sql`${table.id} = changes.id`));
}
