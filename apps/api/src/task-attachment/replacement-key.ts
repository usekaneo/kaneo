import { createHash } from "node:crypto";
import { assertTaskImageKeyMatchesContext } from "../storage/s3";

/** Names the object a replacement was prepared against. */
export const objectKeyVersion = (objectKey: string) =>
  createHash("sha256").update(objectKey).digest("hex").slice(0, 16);

/** The version in a replacement key of this attachment, or null for any other key. */
export function replacementKeyVersion(
  key: string,
  scope: {
    workspaceId: string;
    projectId: string;
    taskId: string;
    attachmentId: string;
  },
) {
  const version = key.split("/").at(-2) ?? "";
  if (!/^[0-9a-f]{16}$/.test(version)) return null;
  const replacement = { attachmentId: scope.attachmentId, version };
  return assertTaskImageKeyMatchesContext(key, {
    ...scope,
    surface: "description",
    replacement,
  })
    ? version
    : null;
}
