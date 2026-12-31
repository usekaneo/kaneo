import { readFileSync } from "node:fs";
import { beforeEach, expect, it } from "vite-plus/test";
import { getDatabasePool } from "../../apps/api/src/database";
import { resetTestDatabase } from "./helpers/database";

function migration(name: string) {
  return readFileSync(
    new URL(`../../apps/api/drizzle/${name}.sql`, import.meta.url),
    "utf8",
  );
}

const reconcile = migration("0081_reconcile_253_maintenance");

// Model the stable journal and the main-only objects restored by 0080.
// The Tangled migration has the same timestamp on all three paths.
const stableHistory = `
  DROP TRIGGER label_pending_deletion_guard ON label;
  DROP TABLE label_deletion, plugin_storage, workspace_plugin;
  DROP FUNCTION guard_pending_label_deletion();
  ALTER TABLE job_lease DROP COLUMN last_scheduled_at;
  DELETE FROM drizzle.__drizzle_migrations
    WHERE created_at >= 1795859344312 AND created_at <> 1795887239165;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
    VALUES ('maintenance roles', 1795859344311);
`;

const before253 = `
  DROP TRIGGER task_archive_completion_trigger ON task;
  DROP FUNCTION record_task_archive_completion();
  ALTER TABLE task DROP COLUMN completed_before_archive;
  ALTER TABLE label DROP COLUMN workspace_label_id;
  DROP TABLE detached_github_issue;
  ALTER TABLE apikey DROP COLUMN rate_limit_window_start;
`;

const seed = `
  INSERT INTO "user"(id, name, email, email_verified) VALUES ('u', 'Member', 'user@example.test', true);
  INSERT INTO workspace(id, name, slug, created_at) VALUES ('w', 'Workspace', 'w', now()), ('other', 'Other', 'other', now());
  INSERT INTO project(id, workspace_id, slug, name) VALUES ('p', 'w', 'p', 'Project');
  INSERT INTO "column"(id, project_id, name, slug, is_final) VALUES ('done', 'p', 'Done', 'done', true);
  INSERT INTO task(id, project_id, title, status, column_id, number) VALUES
    ('t', 'p', 'Task', 'done', 'done', 1), ('old', 'p', 'Old archive', 'archived', null, 2);
  INSERT INTO label(id, workspace_id, task_id, name, color) VALUES
    ('root', 'w', null, 'Bug', 'red'), ('assigned', 'w', 't', 'Bug', 'blue'),
    ('remote', 'w', 'old', 'Bug', 'red'),
    ('provider', 'w', 't', 'Local', 'red'), ('foreign', 'other', null, 'Local', 'red');
  INSERT INTO external_link(id, task_id, resource_type, external_id, url, metadata) VALUES
    ('issue', 'old', 'issue', '1', 'https://example.test/issues/1', 'legacy metadata'),
    ('pull', 't', 'pull_request', '2', 'https://example.test/pulls/2', null);
  INSERT INTO apikey(id, reference_id, key, created_at, updated_at, rate_limit_enabled, last_request, request_count) VALUES
    ('active', 'u', 'active-hash', now(), now(), true, timestamp '2026-09-10 01:00:10', 3),
    ('disabled', 'u', 'disabled-hash', now(), now(), false, timestamp '2026-09-10 01:00:10', 0);
  INSERT INTO mcp_oauth_state(id, kind, key, payload, expires_at) VALUES
    ('live', 'client', 'live', '{}', now() + interval '1 day'),
    ('expired', 'client', 'expired', '{}', now() - interval '1 day'),
    ('long', 'client', 'long', '{}', now() + interval '90 days'),
    ('code', 'code', 'code', '{}', now() + interval '1 day');
`;

const alreadyUpgraded = `
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES
    ('auth', 1795887239166), ('detached', 1795887239167),
    ('labels', 1795887239168), ('archive', 1795887239169);
  UPDATE apikey SET rate_limit_window_start = timestamp '2026-09-10 01:00:00' WHERE id = 'active';
  UPDATE label SET workspace_label_id = 'root' WHERE id = 'assigned';
  INSERT INTO label(id, workspace_id, name, color) VALUES ('later', 'w', 'Local', 'green');
  INSERT INTO detached_github_issue(task_id, repository_id, issue_number, paused) VALUES ('t', 'repo', '42', true);
  UPDATE task SET status = 'archived', column_id = null WHERE id = 't';
`;

beforeEach(resetTestDatabase);

it.each(["2.52", "2.53", "main"])(
  "reconciles an existing %s installation without repeating one-time changes",
  async (source) => {
    const client = await getDatabasePool().connect();
    try {
      // All schema and journal changes are rolled back, even on failure.
      await client.query("BEGIN");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query(
        "DELETE FROM drizzle.__drizzle_migrations WHERE created_at > 1796904340000",
      );
      if (source !== "main") await client.query(stableHistory);
      if (source !== "2.53") await client.query(before253);
      await client.query(seed);
      if (source === "2.53") await client.query(alreadyUpgraded);
      if (source !== "main") {
        await client.query(migration("0079_unique_workspace_roles"));
        await client.query(migration("0080_reconcile_tangled_maintenance"));
      }
      await client.query(reconcile);
      const read = async (query: string) => (await client.query(query)).rows;
      expect(
        await read(`
        SELECT id, request_count, rate_limit_window_start::text AS anchor
        FROM apikey ORDER BY id
      `),
      ).toEqual([
        {
          id: "active",
          request_count: 3,
          anchor:
            source === "2.53" ? "2026-09-10 01:00:00" : "2026-09-10 01:00:10",
        },
        { id: "disabled", request_count: 0, anchor: null },
      ]);
      const oauth =
        "SELECT id, extract(day FROM expires_at - (now() AT TIME ZONE 'UTC'))::int AS days FROM mcp_oauth_state ORDER BY id";
      expect(await read(oauth)).toEqual([
        { id: "code", days: 1 },
        { id: "expired", days: -1 },
        { id: "live", days: source === "2.53" ? 1 : 37 },
        { id: "long", days: 90 },
      ]);
      if (source !== "2.53") {
        await client.query(`
          INSERT INTO label(id, workspace_id, name, color) VALUES ('later', 'w', 'Local', 'green');
          INSERT INTO detached_github_issue(task_id, repository_id, issue_number, paused) VALUES ('t', 'repo', '42', true);
          UPDATE task SET status = 'archived', column_id = null WHERE id = 't';
        `);
      }
      await client.query(
        "UPDATE mcp_oauth_state SET expires_at = now() + interval '2 days' WHERE id = 'live'",
      );
      await client.query(reconcile);
      expect(await read(oauth)).toContainEqual({ id: "live", days: 2 });
      expect(
        await read(
          "SELECT id, workspace_label_id FROM label WHERE task_id IS NOT NULL ORDER BY id",
        ),
      ).toEqual([
        { id: "assigned", workspace_label_id: "root" },
        { id: "provider", workspace_label_id: null },
        { id: "remote", workspace_label_id: null },
      ]);
      expect(
        await read("SELECT issue_number, paused FROM detached_github_issue"),
      ).toEqual([{ issue_number: "42", paused: true }]);
      expect(
        await read("SELECT id, completed_before_archive FROM task ORDER BY id"),
      ).toEqual([
        { id: "old", completed_before_archive: false },
        { id: "t", completed_before_archive: true },
      ]);
      expect(
        await read(
          "UPDATE task SET status = 'done' WHERE id = 't' RETURNING completed_before_archive",
        ),
      ).toEqual([{ completed_before_archive: false }]);
      await client.query("DELETE FROM label WHERE id = 'root'");
      expect(
        await read(
          "SELECT workspace_label_id FROM label WHERE id = 'assigned'",
        ),
      ).toEqual([{ workspace_label_id: null }]);
      await client.query("DELETE FROM task WHERE id = 't'");
      expect(await read("SELECT * FROM detached_github_issue")).toEqual([]);
      await client.query(
        "SELECT last_scheduled_at FROM job_lease, workspace_plugin, plugin_storage, label_deletion LIMIT 0",
      );
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  },
);
