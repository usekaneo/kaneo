import { and, asc, eq, sql } from "drizzle-orm";
import type db from "../../database";
import {
  columnTable,
  taskRelationTable,
  taskTable,
} from "../../database/schema";
import { subtaskIsCompleted } from "../task-is-completed";

/**
 * Find the subtasks that can follow these parents to a new status.
 *
 * A move takes the subtasks that share their parent's column. Completing a
 * parent takes every unfinished subtask. Archived subtasks and subtasks in
 * other projects stay where they are.
 */
export async function findSubtasksToMove(
  database: Pick<typeof db, "selectDistinct">,
  parentIds: string[],
  status: string,
) {
  if (parentIds.length === 0) return [];
  const parents = sql`${sql.param(parentIds)}::text[]`;
  // UNION drops repeated rows, so a cycle in old relations still terminates.
  const descendants = sql`(
    with recursive descendants(id, project_id, parent_status, parent_column_id) as (
      select relation.target_task_id, parent.project_id, parent.status, parent.column_id
      from ${taskTable} as parent
      inner join ${taskRelationTable} as relation
        on relation.source_task_id = parent.id
        and relation.relation_type = 'subtask'
      where parent.id = any(${parents}) and parent.status <> ${status}
      union
      select relation.target_task_id, descendants.project_id,
        descendants.parent_status, descendants.parent_column_id
      from descendants
      inner join ${taskTable} as child
        on child.id = descendants.id
        and child.project_id = descendants.project_id
      inner join ${taskRelationTable} as relation
        on relation.source_task_id = child.id
        and relation.relation_type = 'subtask'
    )
    select * from descendants
  ) as descendants`;

  return database
    .selectDistinct({
      id: taskTable.id,
      projectId: taskTable.projectId,
      title: taskTable.title,
      number: taskTable.number,
    })
    .from(taskTable)
    .innerJoin(
      descendants,
      and(
        sql`descendants.id = ${taskTable.id}`,
        sql`descendants.project_id = ${taskTable.projectId}`,
      ),
    )
    .where(
      and(
        sql`${taskTable.id} <> all(${parents})`,
        sql`${taskTable.status} not in (${status}, 'archived')`,
        sql`case
          when exists (
            select 1 from ${columnTable}
            where ${eq(columnTable.projectId, taskTable.projectId)}
              and ${columnTable.slug} = ${status}
              and ${columnTable.isFinal}
          ) then not ${subtaskIsCompleted}
          else ${taskTable.status} = descendants.parent_status
            and coalesce(${taskTable.columnId} = descendants.parent_column_id, true)
        end`,
      ),
    )
    .orderBy(asc(taskTable.number), asc(taskTable.id));
}
