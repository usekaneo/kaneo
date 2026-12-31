import { and, asc, count, eq, isNull, min, sql } from "drizzle-orm";
import db from "../../database";
import { projectTable, taskTable } from "../../database/schema";
import { projectAccessCondition } from "../../project-access/project-access-condition";

type ProjectStatistics = {
  completionPercentage: number;
  totalTasks: number;
  dueDate: Date | null;
  dueDateTimeZone: string | null;
};

const EMPTY_STATISTICS: ProjectStatistics = {
  completionPercentage: 0,
  totalTasks: 0,
  dueDate: null,
  dueDateTimeZone: null,
};

async function getProjectStatistics(
  workspaceId: string,
  userId: string,
  includeArchived: boolean,
) {
  const statisticsByProject = new Map<string, ProjectStatistics>();

  // Aggregate in the database instead of loading every task row into memory.
  // This endpoint needs three numbers per project; the previous
  // `with: { tasks: true }` made both the query and the response grow linearly
  // with the number of tasks in the workspace. Scoping by workspaceId through
  // a join (rather than an `IN (...projectIds)` list) keeps the statement size
  // constant regardless of how many projects the workspace has.
  const statistics = db
    .select({
      projectId: taskTable.projectId,
      totalTasks: count().as("total_tasks"),
      completedTasks: count(
        sql`case when ${taskTable.status} in ('done', 'archived') then 1 end`,
      ).as("completed_tasks"),
      dueDate: min(taskTable.dueDate).as("first_due_date"),
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(
      includeArchived
        ? eq(projectTable.workspaceId, workspaceId)
        : and(
            eq(projectTable.workspaceId, workspaceId),
            isNull(projectTable.archivedAt),
          ),
    )
    .groupBy(taskTable.projectId)
    .having(projectAccessCondition(userId, taskTable.projectId))
    .as("statistics");

  // Keep the zone paired with the earliest timestamp without aggregating
  // every task into an array. Break ties deterministically.
  const firstDue = db
    .select({ dueDateTimeZone: taskTable.dueDateTimeZone })
    .from(taskTable)
    .where(
      and(
        eq(taskTable.projectId, statistics.projectId),
        eq(taskTable.dueDate, statistics.dueDate),
      ),
    )
    .orderBy(asc(taskTable.id))
    .limit(1)
    .as("first_due");
  const rows = await db
    .select({
      projectId: statistics.projectId,
      completedTasks: statistics.completedTasks,
      totalTasks: statistics.totalTasks,
      dueDate: statistics.dueDate,
      dueDateTimeZone: firstDue.dueDateTimeZone,
    })
    .from(statistics)
    .leftJoinLateral(firstDue, sql`true`);

  for (const row of rows) {
    const totalTasks = Number(row.totalTasks);
    const completedTasks = Number(row.completedTasks);

    statisticsByProject.set(row.projectId, {
      totalTasks,
      completionPercentage:
        totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      dueDate: row.dueDate ?? null,
      dueDateTimeZone: row.dueDateTimeZone,
    });
  }

  return statisticsByProject;
}

async function getProjects(
  workspaceId: string,
  userId: string,
  includeArchived = false,
) {
  const projects = await db.query.projectTable.findMany({
    where: and(
      eq(projectTable.workspaceId, workspaceId),
      includeArchived ? undefined : isNull(projectTable.archivedAt),
      projectAccessCondition(userId, projectTable.id),
    ),
    // `id` is the deterministic tie-breaker: without it, rows sharing both a
    // position and a createdAt come back in an unspecified order.
    orderBy: (project, { asc }) => [
      asc(project.position),
      asc(project.createdAt),
      asc(project.id),
    ],
  });

  const statisticsByProject = await getProjectStatistics(
    workspaceId,
    userId,
    includeArchived,
  );

  return projects.map((project) => ({
    ...project,
    statistics: statisticsByProject.get(project.id) ?? EMPTY_STATISTICS,
    archivedTasks: [],
    plannedTasks: [],
    columns: [],
  }));
}

export default getProjects;
