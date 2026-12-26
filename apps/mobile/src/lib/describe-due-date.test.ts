import { expect, it, vi } from "vite-plus/test";
import { describeActivity } from "./describe";
import { formatDate } from "./format";

vi.mock("./markdown", () => ({ toPlainText: vi.fn() }));

it("describes the due day in the original calendar zone", () => {
  const message = describeActivity("due_date_changed", {
    newDueDate: "2026-04-05T17:00:00.000Z",
    newDueDateTimeZone: "Asia/Bangkok",
  });
  expect(message).toContain(formatDate("2026-04-06"));
});
