import { describe, expect, it } from "vite-plus/test";
import { rolesAllow, rolesMissingPermissions } from "./role-permissions";

const workspaceRead = { workspace: ["read"] };

describe("rolesAllow", () => {
  const noRead = JSON.stringify({ task: ["read"] });
  const read = JSON.stringify(workspaceRead);

  it("uses only built-in grants when the stored JSON is malformed", () => {
    const permission = "{not json";
    expect(
      rolesAllow(["viewer"], [{ role: "viewer", permission }], workspaceRead),
    ).toBe(true);
    expect(
      rolesAllow(["custom"], [{ role: "custom", permission }], workspaceRead),
    ).toBe(false);
  });

  it("ignores malformed entries in the stored permission", () => {
    const permission = JSON.stringify({
      workspace: "read",
      task: ["read", 1],
    });
    const stored = [{ role: "custom", permission }];

    expect(rolesAllow(["custom"], stored, workspaceRead)).toBe(false);
    expect(rolesAllow(["custom"], stored, { task: ["read"] })).toBe(true);
    expect(rolesAllow(["custom"], stored, { task: ["read", "update"] })).toBe(
      false,
    );
  });

  it("denies when no role grants the permission", () => {
    expect(
      rolesAllow(
        ["limited", "viewer"],
        [
          { role: "limited", permission: noRead },
          { role: "viewer", permission: noRead },
        ],
        workspaceRead,
      ),
    ).toBe(false);
    expect(rolesAllow(["custom"], [], workspaceRead)).toBe(false);
    expect(rolesAllow([], [], workspaceRead)).toBe(false);
  });

  it("allows when any duplicate row for a role grants the permission", () => {
    for (const stored of [
      [
        { role: "custom", permission: noRead },
        { role: "custom", permission: read },
      ],
      [
        { role: "custom", permission: read },
        { role: "custom", permission: noRead },
      ],
    ]) {
      expect(rolesAllow(["custom"], stored, workspaceRead)).toBe(true);
    }
  });

  it("ignores stored rows for roles the member does not have", () => {
    expect(
      rolesAllow(
        ["limited"],
        [
          { role: "limited", permission: noRead },
          { role: "reader", permission: read },
        ],
        workspaceRead,
      ),
    ).toBe(false);
  });
});

describe("rolesMissingPermissions", () => {
  const required = { task: ["create", "update"], project: ["read"] };

  it("compares every duplicate row and the built-in fallback", () => {
    expect(
      rolesMissingPermissions(
        ["custom", "viewer"],
        [
          { role: "custom", permission: JSON.stringify({ task: ["read"] }) },
          {
            role: "custom",
            permission: JSON.stringify({ task: ["create", "update"] }),
          },
        ],
        required,
      ),
    ).toEqual(["project:read"]);
    expect(rolesMissingPermissions(["viewer"], [], required)).toEqual([
      "task:create",
      "task:update",
    ]);
  });

  it("lists every required permission when the member has no roles", () => {
    expect(rolesMissingPermissions([], [], required)).toEqual([
      "task:create",
      "task:update",
      "project:read",
    ]);
  });

  it("returns nothing when a role grants every permission", () => {
    expect(
      rolesMissingPermissions(
        ["limited", "admin"],
        [{ role: "limited", permission: JSON.stringify({ task: ["read"] }) }],
        required,
      ),
    ).toEqual([]);
  });
});
