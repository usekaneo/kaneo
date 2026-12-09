import { asc, eq, sql } from "drizzle-orm";
import db from "../../database";
import { milestoneTable } from "../../database/schema";

async function getMilestones(projectId: string) {
  return db
    .select()
    .from(milestoneTable)
    .where(eq(milestoneTable.projectId, projectId))
    .orderBy(
      // Active milestones first, then the nearest due date.
      sql`${milestoneTable.state} = 'closed'`,
      sql`${milestoneTable.dueDate} asc nulls last`,
      asc(milestoneTable.title),
    );
}

export default getMilestones;
