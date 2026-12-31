import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { expect, it, vi } from "vite-plus/test";
import { countLayoutTasks } from "./count-layout-tasks";

it("keeps the task count available when a plugin rule fails", () => {
  const tasks = [{ id: "a" }, { id: "b" }] as PluginTask[];
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(
      countLayoutTasks(tasks, () => {
        throw new Error("broken");
      }),
    ).toBe(2);
  } finally {
    error.mockRestore();
  }
});
