import { randomUUID } from "node:crypto";
import { schema } from "../../../../apps/api/src/database";
import { insertFixture } from "../fixtures";

export async function createInstanceAdmin() {
  const userId = `admin-${randomUUID()}`;
  return insertFixture(schema.userTable, {
    id: userId,
    email: `${userId}@example.com`,
    emailVerified: true,
    name: "Instance Admin",
    role: "admin",
  });
}
