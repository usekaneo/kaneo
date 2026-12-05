import { sql } from "drizzle-orm";
import { schema } from "../../database";
import { touchedProjectsReadable } from "../run-visibility";
import type { AgentSubject } from "../types";
import type { AgentRunTrigger } from "./types";

// A task can move after the snapshot is saved. Check both projects and keep
// the original event order and trigger metadata for runs with hidden events.
export function readableRunTrigger(subject: AgentSubject) {
  const { trigger } = schema.agentRunTable;
  const task = schema.taskTable;
  const sourceProject = sql`event.snapshot->>'projectId'`;
  const inScope = subject.projectId
    ? sql`and ${sourceProject} = ${subject.projectId}
          and ${task.projectId} = ${subject.projectId}`
    : sql.empty();

  const readableEvents = sql`jsonb_set(
    ${trigger},
    '{events}',
    coalesce((
      select jsonb_agg(event.snapshot order by event.position)
      from jsonb_array_elements(${trigger}->'events') with ordinality as event(snapshot, position)
      join ${task} on ${task.id} = event.snapshot->>'taskId'
      where ${touchedProjectsReadable(subject, sql`array[${sourceProject}, ${task.projectId}]`)}
      ${inScope}
    ), '[]'::jsonb)
  )`;
  return sql<AgentRunTrigger | null>`jsonb_set(
    ${readableEvents},
    '{moreEvents}',
    case when ${touchedProjectsReadable(subject)}
      then coalesce(${trigger}->'moreEvents', '0'::jsonb)
      else '0'::jsonb
    end
  )`;
}
