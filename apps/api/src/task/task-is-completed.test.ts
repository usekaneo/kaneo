import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vite-plus/test";
import { subtaskIsCompleted, taskIsCompleted } from "./task-is-completed";

const dialect = new PgDialect();

describe("task completion SQL predicates", () => {
  it("keeps taskIsCompleted scoped to final workflow columns", () => {
    const { sql } = dialect.sqlToQuery(taskIsCompleted);

    expect(sql).toContain('"column"."is_final" = true');
    expect(sql).not.toContain("'archived'");
  });

  it("treats archived subtasks as completed in subtaskIsCompleted only when completedBeforeArchive is true", () => {
    const { sql } = dialect.sqlToQuery(subtaskIsCompleted);

    expect(sql).toContain('"task"."status" = \'archived\'');
    expect(sql).toContain('"task"."completed_before_archive" = true');
    expect(sql).toContain('"column"."is_final" = true');
  });
});
