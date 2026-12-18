import { HTTPException } from "hono/http-exception";
import { schema } from "../../database";
import { recordCommentMutation } from "../../activity/controllers/mutate-comment";
import { toAgentComment } from "../comment-record";
import type { AgentAction, AgentSnapshot, AgentSubject } from "../types";

// Deletes the posted comment only while it is exactly as the agent wrote it.
export async function undoComment(
  tx: Parameters<typeof recordCommentMutation>[0],
  subject: AgentSubject,
  proposalId: string,
  action: Extract<AgentAction, { type: "comment.create" }>,
  after: AgentSnapshot,
) {
  if (!after.commentId)
    throw new HTTPException(409, { message: "Proposal has no comment" });
  const removed = await recordCommentMutation(
    tx,
    subject.userId,
    after.commentId,
    null,
    subject.workspaceId,
    (comment) => {
      if (
        comment &&
        subject.projectId &&
        comment.projectId !== subject.projectId
      ) {
        throw new HTTPException(404, {
          message: "Task not found in agent scope",
        });
      }
      if (
        !comment ||
        comment.taskId !== action.taskId ||
        comment.content !== action.body ||
        comment.updatedAt.getTime() !== comment.createdAt.getTime()
      ) {
        throw new HTTPException(409, {
          message:
            "Comment changed after the agent posted it; cannot safely undo",
        });
      }
    },
  );
  await tx.insert(schema.agentEffectTable).values({
    proposalId,
    userId: subject.userId,
    payload: {
      kind: "comment.delete",
      comment: toAgentComment(removed.activity),
      projectId: removed.projectId,
    },
  });
}
