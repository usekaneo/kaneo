import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import db from "../../database";
import {
  projectGroupTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import { projectAccessCondition } from "../../project-access/project-access-condition";

type ProjectGroupStatistics = {
  completionPercentage: number;
  totalTasks: number;
  projectCount: number;
};

const EMPTY_STATISTICS: ProjectGroupStatistics = {
  completionPercentage: 0,
  totalTasks: 0,
  projectCount: 0,
};

async function getProjectGroups(workspaceId: string, userId: string) {
  const groups = await db.query.projectGroupTable.findMany({
    where: eq(projectGroupTable.workspaceId, workspaceId),
    orderBy: (group, { asc }) => [
      asc(group.position),
      asc(group.createdAt),
      asc(group.id),
    ],
  });

  if (groups.length === 0) return [];

  // Rollups cover active projects only, matching the sidebar's project list.
  const activeGroupProjects = and(
    eq(projectTable.workspaceId, workspaceId),
    isNull(projectTable.archivedAt),
    isNotNull(projectTable.groupId),
  );

  const [projectCounts, taskCounts] = await Promise.all([
    db
      .select({
        groupId: projectTable.groupId,
        projectCount: count().as("project_count"),
      })
      .from(projectTable)
      .where(
        and(
          activeGroupProjects,
          projectAccessCondition(userId, projectTable.id),
        ),
      )
      .groupBy(projectTable.groupId),
    // Aggregate per project first so project access is evaluated per project
    // (groups carry no access rules of their own), then sum per group below.
    db
      .select({
        groupId: projectTable.groupId,
        totalTasks: count().as("total_tasks"),
        completedTasks: count(
          sql`case when ${taskTable.status} in ('done', 'archived') then 1 end`,
        ).as("completed_tasks"),
      })
      .from(taskTable)
      .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
      .where(activeGroupProjects)
      .groupBy(projectTable.groupId, projectTable.id)
      .having(projectAccessCondition(userId, projectTable.id)),
  ]);

  type Totals = {
    projectCount: number;
    totalTasks: number;
    completedTasks: number;
  };
  const totalsByGroup = new Map<string, Totals>();
  const totalsFor = (groupId: string): Totals => {
    let totals = totalsByGroup.get(groupId);
    if (!totals) {
      totals = { projectCount: 0, totalTasks: 0, completedTasks: 0 };
      totalsByGroup.set(groupId, totals);
    }
    return totals;
  };

  for (const row of projectCounts) {
    if (!row.groupId) continue;
    totalsFor(row.groupId).projectCount = Number(row.projectCount);
  }

  for (const row of taskCounts) {
    if (!row.groupId) continue;
    const totals = totalsFor(row.groupId);
    totals.totalTasks += Number(row.totalTasks);
    totals.completedTasks += Number(row.completedTasks);
  }

  return groups.map((group) => {
    const totals = totalsByGroup.get(group.id);
    if (!totals) return { ...group, statistics: EMPTY_STATISTICS };

    return {
      ...group,
      statistics: {
        projectCount: totals.projectCount,
        totalTasks: totals.totalTasks,
        completionPercentage:
          totals.totalTasks > 0
            ? Math.round((totals.completedTasks / totals.totalTasks) * 100)
            : 0,
      },
    };
  });
}

export default getProjectGroups;
