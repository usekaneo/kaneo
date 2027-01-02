import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import db from "../../database";
import {
  externalLinkTable,
  integrationTable,
  jobLeaseTable,
  taskTable,
} from "../../database/schema";
import { activeIntegrationCondition } from "../active-integration-condition";
import { IssuePreparationError } from "./issue-preparation-error";
import { sameConfig } from "./same-config";
import { githubRetryAt } from "../github/utils/restore-retry";
import { formatTaskDescriptionFromIssue } from "../github/utils/format";
import type { PluginContext, TaskCreatedEvent } from "../types";
import {
  exportIntentKey,
  exportTextKey,
  issueCreationScope,
} from "./issue-creation-scope";
import { canCreateIssue } from "./issue-repository";
import { issueTextReceipt, recoveredIssueText } from "./issue-text-receipt";

function definitelyRejected(error: unknown) {
  const response = error as {
    status?: number;
    response?: { status?: number };
    code?: string;
    cause?: { code?: string };
  } | null;
  const status = response?.status ?? response?.response?.status;
  const code = response?.code ?? response?.cause?.code;
  return (
    (typeof status === "number" &&
      status >= 400 &&
      status < 500 &&
      status !== 408) ||
    error instanceof IssuePreparationError ||
    (code &&
      [
        "ENOTFOUND",
        "EAI_AGAIN",
        "ECONNREFUSED",
        "ERR_INVALID_URL",
        "UND_ERR_CONNECT_TIMEOUT",
      ].includes(code))
  );
}

type IssueCreation<T> = {
  issue: T;
  recovered: boolean;
  submitted?: { name: string; owner: string };
};

// On recovery, only use a provider field as the original baseline after
// verifying it against the text sent in the POST.
export function issueCreationText(
  event: TaskCreatedEvent,
  {
    issue,
    recovered,
    submitted,
  }: IssueCreation<
    | { title: string; body?: string | null }
    | { title: string; description: string | null }
  >,
) {
  if (!recovered)
    return { title: event.title, description: event.description ?? "" };
  const body = "description" in issue ? issue.description : issue.body;
  const baseline = recoveredIssueText(submitted, {
    title: issue.title,
    description: formatTaskDescriptionFromIssue(body ?? null, event.taskId),
  });
  // Blank task descriptions all produce the same footer-only issue body.
  if (baseline.description === "" && !event.description?.trim())
    baseline.description = event.description ?? "";
  return baseline;
}

// The creation lease prevents concurrent sends. This separate receipt survives
// process loss between the provider accepting a request and our link commit.
export async function createIssueOnce<T>(
  context: PluginContext,
  event: Pick<TaskCreatedEvent, "taskId" | "title" | "description">,
  send: () => Promise<T>,
  getNumber: (value: T) => number,
  read: (number: number) => Promise<T>,
): Promise<IssueCreation<T>> {
  const { taskId, title, description } = event;
  const owner = `pending:${randomUUID()}`;
  const { name, claimed } = await db.transaction(async (tx) => {
    const [binding] = await tx
      .select({ type: integrationTable.type, config: integrationTable.config })
      .from(integrationTable)
      .innerJoin(taskTable, eq(taskTable.projectId, integrationTable.projectId))
      .where(
        and(
          eq(integrationTable.id, context.integrationId),
          eq(integrationTable.projectId, context.projectId),
          eq(taskTable.id, taskId),
          activeIntegrationCondition(),
        ),
      )
      .for("no key update", { of: integrationTable });
    if (!binding || !sameConfig(binding.config, JSON.stringify(context.config)))
      throw new Error("Issue creation target changed");
    const linked = await tx.query.externalLinkTable.findFirst({
      columns: { id: true },
      where: and(
        eq(externalLinkTable.taskId, taskId),
        eq(externalLinkTable.integrationId, context.integrationId),
        eq(externalLinkTable.resourceType, "issue"),
      ),
    });
    if (linked) throw new Error("Task is already linked");
    const scope = issueCreationScope(
      context.projectId,
      context.config,
      binding.type,
    );
    const name = exportIntentKey(context.integrationId, taskId, scope);
    // A previous attempt cannot supply evidence for a new POST, even if a
    // provider later reuses an issue number.
    const clearText = () =>
      tx
        .delete(jobLeaseTable)
        .where(eq(jobLeaseTable.name, exportTextKey(name)));
    const expected = context.expectedIssueReceipt;
    if (expected) {
      if (expected.name !== name)
        throw new Error("Issue creation target changed");
      if (!expected.owner.startsWith("retry:"))
        return { name, claimed: undefined };
      const [claimed] = await tx
        .update(jobLeaseTable)
        .set({
          owner,
          expiresAt: sql`timezone('UTC', clock_timestamp()) + interval '15 minutes'`,
        })
        .where(
          and(
            eq(jobLeaseTable.name, name),
            eq(jobLeaseTable.owner, expected.owner),
          ),
        )
        .returning({ name: jobLeaseTable.name });
      if (!claimed) throw new Error("Issue creation receipt changed");
      await clearText();
      return { name, claimed };
    }
    // Two repositories of this project must not both claim the same task.
    await tx
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(eq(taskTable.id, taskId))
      .for("no key update");
    if (!(await canCreateIssue(taskId, context.integrationId, tx)))
      throw new Error("Task belongs to another repository");
    const [claimed] = await tx
      .insert(jobLeaseTable)
      .values({
        name,
        owner,
        expiresAt: sql`timezone('UTC', clock_timestamp()) + interval '15 minutes'`,
      })
      .onConflictDoUpdate({
        target: jobLeaseTable.name,
        set: { owner, expiresAt: sql`excluded.expires_at` },
        setWhere: sql`${jobLeaseTable.owner} = 'retry' and ${jobLeaseTable.expiresAt} <= timezone('UTC', clock_timestamp())`,
      })
      .returning({ name: jobLeaseTable.name });
    if (claimed) await clearText();
    return { name, claimed };
  });
  if (!claimed) {
    // Never use the issue body or a user's display name as proof of ownership.
    // A provider-confirmed number is required to recover a missing link.
    const receipt = await db.query.jobLeaseTable.findFirst({
      where: eq(jobLeaseTable.name, name),
    });
    if (
      context.expectedIssueReceipt &&
      receipt?.owner !== context.expectedIssueReceipt.owner
    )
      throw new Error("Issue creation receipt changed");
    if (receipt?.owner === "retry" || receipt?.owner.startsWith("retry:"))
      throw new Error("Issue creation is rate limited");
    const number = Number(receipt?.owner);
    if (!Number.isSafeInteger(number) || number <= 0)
      throw new Error("Issue creation outcome needs reconciliation");
    const result = await read(number);
    if (getNumber(result) !== number)
      throw new Error("Issue creation response no longer matches");
    const submitted = await db.query.jobLeaseTable.findFirst({
      columns: { name: true, owner: true },
      where: and(
        eq(jobLeaseTable.name, exportTextKey(name)),
        sql`split_part(${jobLeaseTable.owner}, ':', 1) = ${String(number)}`,
      ),
    });
    return { issue: result, recovered: true, submitted };
  }

  const owned = and(
    eq(jobLeaseTable.name, name),
    eq(jobLeaseTable.owner, owner),
  );
  let created: T;
  try {
    created = await send();
  } catch (error) {
    // A timeout or dropped response is ambiguous. A second POST could create
    // a duplicate even after a worker restarts or the short lease expires.
    if (definitelyRejected(error)) {
      const retryAfter = (error as { retryAfter?: string } | null)?.retryAfter;
      const retryAt = githubRetryAt(
        retryAfter
          ? { response: { headers: { "retry-after": retryAfter } } }
          : error,
      );
      if (retryAt) {
        await db
          .update(jobLeaseTable)
          .set({
            owner: "retry",
            expiresAt: new Date(retryAt),
          })
          .where(owned);
      } else {
        await db.delete(jobLeaseTable).where(owned);
      }
    }
    throw error;
  }
  const number = getNumber(created);
  if (!Number.isSafeInteger(number) || number <= 0)
    throw new Error("Invalid issue creation response");
  const submitted = issueTextReceipt(name, number, { title, description });
  await db.transaction(async (tx) => {
    const [saved] = await tx
      .update(jobLeaseTable)
      .set({ owner: String(number) })
      .where(owned)
      .returning({ expiresAt: jobLeaseTable.expiresAt });
    if (!saved) throw new Error("Issue creation receipt changed");
    await tx
      .insert(jobLeaseTable)
      .values({ ...submitted, expiresAt: saved.expiresAt });
  });
  return { issue: created, recovered: false };
}
