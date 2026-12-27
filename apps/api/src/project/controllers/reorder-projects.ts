import { and, asc, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { projectTable } from "../../database/schema";
import {
  lockPositionRows,
  updatePositions,
} from "../../database/update-positions";
import { assertProjectAccess } from "../../project-access/assert-project-access";
import { projectAccessCondition } from "../../project-access/project-access-condition";
import { lockProjectOrdering } from "./project-placement";

async function reorderProjects(
  workspaceId: string,
  userId: string,
  projects: Array<{ id: string; position: number }>,
) {
  const ids = projects.map((project) => project.id);
  const uniqueIds = new Set(ids);

  if (uniqueIds.size !== ids.length) {
    throw new HTTPException(400, {
      message: "Duplicate project ids in reorder payload",
    });
  }

  await assertProjectAccess(userId, ids);

  return db.transaction(async (tx) => {
    // Serialize renumbering with project creates and moves in this workspace.
    await lockProjectOrdering(tx, workspaceId);

    // The whole workspace, not just the payload: the client only ever sees
    // non-archived projects, so archived ones have to hold their place in the
    // ordering without being sent. Ordering here defines each project's current
    // rank, which is what the renumbering below pins them to.
    const scope = eq(projectTable.workspaceId, workspaceId);
    const existing = await tx
      .select({ id: projectTable.id, position: projectTable.position })
      .from(projectTable)
      .where(scope)
      .orderBy(
        asc(projectTable.position),
        asc(projectTable.createdAt),
        asc(projectTable.id),
      );

    // Verify ownership of the whole batch before writing anything, so a
    // smuggled foreign id cannot leave the workspace half-renumbered.
    const currentPositions = new Map(
      existing.map((project) => [project.id, project.position]),
    );
    const foreignId = ids.find((id) => !currentPositions.has(id));

    if (foreignId !== undefined) {
      throw new HTTPException(400, {
        message: `Project ${foreignId} does not belong to this workspace`,
      });
    }

    // Positions are derived server-side rather than trusted from the client:
    // the payload only expresses a relative order. This keeps stored positions
    // in 0..n-1, so they can't drift out of the integer column's range and
    // can't develop duplicates or gaps.
    const requested = [...projects].sort((a, b) => a.position - b.position);

    // Projects the payload omits keep the rank they already hold, and the
    // payload fills the slots around them in the order it asked for. Appending
    // them instead would sink an archived project to the bottom of the
    // workspace the first time anyone dragged a visible one.
    const changes = new Map<string, number>();
    let next = 0;
    for (const [position, project] of existing.entries()) {
      const id = uniqueIds.has(project.id) ? requested[next++]!.id : project.id;
      if (currentPositions.get(id) !== position) changes.set(id, position);
    }
    if (changes.size) {
      const locked = lockPositionRows(tx, projectTable, scope, [
        ...changes.keys(),
      ]);
      await updatePositions(
        tx,
        projectTable,
        inArray(projectTable.id, locked),
        changes,
      );
    }

    return tx.query.projectTable.findMany({
      where: and(scope, projectAccessCondition(userId, projectTable.id)),
      orderBy: [
        asc(projectTable.position),
        asc(projectTable.createdAt),
        asc(projectTable.id),
      ],
    });
  });
}

export default reorderProjects;
