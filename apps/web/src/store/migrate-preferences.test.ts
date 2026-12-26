import { expect, it } from "vite-plus/test";
import { migratePreferences } from "./migrate-preferences";

it("keeps other layouts and already migrated state as they are", () => {
  const calendar = { taskLayout: "calendar" };
  expect(migratePreferences(calendar, 0)).toBe(calendar);
  const current = { taskLayout: "gantt" };
  expect(migratePreferences(current, 1)).toBe(current);
  expect(migratePreferences(null, 0)).toBeNull();
});
