import { publishEvent } from "../../events";
import { mutateComment } from "./mutate-comment";

async function deleteComment(userId: string, id: string) {
  const { activity, projectId } = await mutateComment(userId, id, null);
  await publishEvent("comment.deleted", { ...activity, projectId, userId });
  return activity;
}

export default deleteComment;
