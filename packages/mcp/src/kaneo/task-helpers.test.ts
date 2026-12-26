import { describe, expect, it } from "vite-plus/test";
import { buildFullTaskUpdateBody } from "./task-helpers.js";

describe("buildFullTaskUpdateBody", () => {
  it("does not apply an old calendar zone to a replacement timestamp or a clear", () => {
    const original = {
      title: "Test",
      status: "open",
      priority: "low",
      projectId: "p1",
      position: 1,
      dueDate: "2026-04-05T17:00:00Z",
      dueDateTimeZone: "Asia/Bangkok",
    };
    for (const dueDate of [null, "2026-04-09T15:15:00Z"]) {
      const body = buildFullTaskUpdateBody(original, { dueDate });
      expect(body.dueDateTimeZone).toBeUndefined();
    }
    const due = { dueDate: "2026-04-09", dueDateTimeZone: "Europe/Berlin" };
    expect(buildFullTaskUpdateBody(original, due)).toMatchObject(due);
  });

  it("merges patch onto existing task", () => {
    // Arrange
    const original = {
      title: "T",
      description: "D",
      status: "open",
      priority: "low",
      projectId: "p1",
      position: 1,
      userId: "u1",
    };
    const patch = { status: "done" as const };

    // Act
    const body = buildFullTaskUpdateBody(original, patch);

    // Assert
    expect(body.status).toBe("done");
    expect(body.title).toBe("T");
    expect(body.position).toBe(1);
  });
});
