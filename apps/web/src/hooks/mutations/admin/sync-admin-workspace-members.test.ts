import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vite-plus/test";
import type { AdminWorkspaceMember } from "@/fetchers/admin/workspace-types";
import { syncAdminWorkspaceMembers } from "./sync-admin-workspace-members";

vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: null }),
}));

const members: AdminWorkspaceMember[] = [
  {
    userId: "ada",
    name: "Ada Lovelace",
    email: "ada@example.com",
    image: null,
    role: "owner",
    joinedAt: "2026-01-02T00:00:00.000Z",
  },
];

it("updates only the selected workspace and refreshes its member views", () => {
  const client = new QueryClient();
  const other = ["admin", "workspace-members", "other"];
  const affected = [
    ["admin", "workspaces", "page"],
    ["workspace-users", "acme"],
    ["workspace", "full", "acme"],
  ];
  for (const key of [...affected, other]) client.setQueryData(key, []);

  syncAdminWorkspaceMembers(client, "acme", members);

  expect(client.getQueryData(["admin", "workspace-members", "acme"])).toEqual(
    members,
  );
  expect(client.getQueryData(other)).toEqual([]);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  for (const key of affected)
    expect(client.getQueryState(key)?.isInvalidated, key.join("/")).toBe(true);
  client.clear();
});
