import { eq } from "drizzle-orm";
import db, { schema } from "../../database";
import { getVisibleRun } from "../access";
import { jobsForRuns } from "../code/read-jobs";
import { summarizeAttachments } from "../attachment-summary";
import { readableRunTrigger } from "../automation/readable-run-trigger";
import type { AgentSubject } from "../types";

export async function getRun(subject: AgentSubject, runId: string) {
  // Keep the access check and returned steps/proposals in one snapshot. A tool
  // can add a newly restricted project while this request is reading the run.
  return db.transaction(
    async (tx) => {
      const { run, subject: scoped } = await getVisibleRun(subject, runId, tx);
      const {
        automationHandledAt: _handled,
        leaseOwner: _owner,
        leaseExpiresAt: _lease,
        attachments,
        trigger,
        touchedProjectIds: _touched,
        ...publicRun
      } = run;
      const [steps, proposals, triggerRow] = await Promise.all([
        tx
          .select()
          .from(schema.agentStepTable)
          .where(eq(schema.agentStepTable.runId, runId))
          .orderBy(schema.agentStepTable.createdAt, schema.agentStepTable.id)
          .limit(40),
        tx
          .select()
          .from(schema.agentProposalTable)
          .where(eq(schema.agentProposalTable.runId, runId))
          .orderBy(
            schema.agentProposalTable.createdAt,
            schema.agentProposalTable.id,
          )
          .limit(20),
        trigger && (trigger.events.length > 0 || trigger.moreEvents > 0)
          ? tx
              .select({ trigger: readableRunTrigger(scoped) })
              .from(schema.agentRunTable)
              .where(eq(schema.agentRunTable.id, runId))
          : [{ trigger }],
      ]);
      return {
        ...publicRun,
        trigger: triggerRow[0]?.trigger ?? null,
        jobs: await jobsForRuns([runId], subject, tx),
        attachments: summarizeAttachments(attachments),
        steps,
        proposals,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
