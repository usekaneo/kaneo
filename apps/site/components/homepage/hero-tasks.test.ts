import { describe, expect, it } from "vite-plus/test";
import { advanceTask, heroTasks } from "./hero-tasks";

describe("advanceTask", () => {
  it("moves a task to the top of the next column", () => {
    const moved = advanceTask(heroTasks, "KAN-31");
    expect(moved.filter((task) => task.column === "doing")[0].id).toBe(
      "KAN-31",
    );
    expect(moved).toHaveLength(heroTasks.length);
  });

  it("sends finished tasks back to the start", () => {
    const moved = advanceTask(heroTasks, "KAN-22");
    expect(moved[0]).toMatchObject({ id: "KAN-22", column: "todo" });
  });
});
