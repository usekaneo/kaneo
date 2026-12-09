import { and, eq, ne } from "drizzle-orm";
import db from "../database";
import { milestoneExternalLinkTable, milestoneTable } from "../database/schema";

type Database = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The Kaneo milestone an integration's provider milestone is linked to. */
export async function findLinkedMilestone(
  database: Database,
  integrationId: string,
  externalId: string,
) {
  const [row] = await database
    .select({ milestone: milestoneTable })
    .from(milestoneExternalLinkTable)
    .innerJoin(
      milestoneTable,
      eq(milestoneTable.id, milestoneExternalLinkTable.milestoneId),
    )
    .where(
      and(
        eq(milestoneExternalLinkTable.integrationId, integrationId),
        eq(milestoneExternalLinkTable.externalId, externalId),
      ),
    );
  return row?.milestone;
}

/** The provider id a milestone is linked to for an integration. */
export async function linkedExternalId(
  database: Database,
  milestoneId: string,
  integrationId: string,
) {
  const [row] = await database
    .select({ externalId: milestoneExternalLinkTable.externalId })
    .from(milestoneExternalLinkTable)
    .where(
      and(
        eq(milestoneExternalLinkTable.milestoneId, milestoneId),
        eq(milestoneExternalLinkTable.integrationId, integrationId),
      ),
    );
  return row?.externalId;
}

/** Every provider id of a milestone, by integration. Read before deleting it. */
export async function milestoneExternalIds(
  database: Database,
  milestoneId: string,
): Promise<Record<string, string>> {
  const rows = await database
    .select({
      integrationId: milestoneExternalLinkTable.integrationId,
      externalId: milestoneExternalLinkTable.externalId,
    })
    .from(milestoneExternalLinkTable)
    .where(eq(milestoneExternalLinkTable.milestoneId, milestoneId));
  return Object.fromEntries(
    rows.map((row) => [row.integrationId, row.externalId]),
  );
}

/** Records that a milestone is the provider's milestone with this id. */
export async function linkMilestone(
  database: Database,
  milestoneId: string,
  integrationId: string,
  externalId: string,
) {
  // A provider id belongs to one milestone; drop a link left on another one.
  await database
    .delete(milestoneExternalLinkTable)
    .where(
      and(
        eq(milestoneExternalLinkTable.integrationId, integrationId),
        eq(milestoneExternalLinkTable.externalId, externalId),
        ne(milestoneExternalLinkTable.milestoneId, milestoneId),
      ),
    );
  await database
    .insert(milestoneExternalLinkTable)
    .values({ milestoneId, integrationId, externalId })
    .onConflictDoUpdate({
      target: [
        milestoneExternalLinkTable.milestoneId,
        milestoneExternalLinkTable.integrationId,
      ],
      set: { externalId },
    });
}
