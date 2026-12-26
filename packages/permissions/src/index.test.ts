import { describe, expect, it } from "vite-plus/test";
import {
  admin,
  builtInRoles,
  DEFAULT_ROLE_NAMES,
  defaultRolePayloads,
  member,
  owner,
  statement,
  viewer,
} from "./index";

describe("built-in role privileges", () => {
  it("grants the owner every Kaneo action alongside Better Auth defaults", () => {
    const actions = {
      project: ["create", "read", "update", "delete", "share"],
      task: ["create", "read", "update", "delete", "assign"],
      label: ["create", "read", "update", "delete"],
      workspace: ["read", "update", "delete", "manage_settings"],
    };
    expect(statement).toMatchObject(actions);
    expect(statement.organization).toBeDefined();
    expect(statement.member).toBeDefined();
    expect(owner.statements).toMatchObject(actions);
  });

  it("viewer can read but cannot create or modify", () => {
    expect(viewer.statements.project).toEqual(["read"]);
    expect(viewer.statements.task).toEqual(["read"]);
    expect(viewer.statements.label).toEqual(["read"]);
    expect(viewer.statements.workspace).toEqual(["read"]);
  });

  it("limits members to creating projects and creating or updating tasks", () => {
    expect(member.statements.task).toEqual(["create", "read", "update"]);
    expect(member.statements.project).toEqual(["create", "read"]);
    expect(member.statements.workspace).toEqual(["read"]);
  });

  it("admin can delete tasks and manage workspace settings but cannot delete the workspace", () => {
    expect(admin.statements.task).toContain("delete");
    expect(admin.statements.task).toContain("assign");
    expect(admin.statements.project).toContain("delete");
    expect(admin.statements.project).toContain("share");
    expect(admin.statements.workspace).toContain("manage_settings");
    expect(admin.statements.workspace).not.toContain("delete");
  });
});

describe("default-role seed payloads", () => {
  it("seeds editable roles with independent copies of their built-in privileges", () => {
    expect(DEFAULT_ROLE_NAMES).toEqual(["viewer", "member", "admin"]);
    expect(new Set(Object.keys(defaultRolePayloads))).toEqual(
      new Set(DEFAULT_ROLE_NAMES),
    );
    for (const name of DEFAULT_ROLE_NAMES) {
      const payload = defaultRolePayloads[name];
      const statements = builtInRoles[name].statements;
      expect(JSON.parse(JSON.stringify(payload))).toEqual(statements);
      for (const [resource, actions] of Object.entries(statements)) {
        expect(payload[resource]).not.toBe(actions);
      }
    }
  });
});
