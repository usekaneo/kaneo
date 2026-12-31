import { randomUUID } from "node:crypto";
import db, { schema } from "../../../../apps/api/src/database";
import { insertFixture } from "../fixtures";

export async function addWorkspaceMember(workspaceId: string, role = "member") {
  const userId = `user-${randomUUID()}`;
  const user = await insertFixture(schema.userTable, {
    id: userId,
    email: `${userId}@example.com`,
    emailVerified: true,
    name: `Member ${role}`,
  });
  await db.insert(schema.workspaceUserTable).values({
    workspaceId,
    userId: user.id,
    role,
    joinedAt: new Date(),
  });
  return user;
}
