import { expect, it } from "vite-plus/test";
import { formatDateDefault } from "./describe-custom-field";

it("formats the calendar day without shifting time zones", () => {
  expect(formatDateDefault("2026-01-01T23:30:00-05:00", "en-US")).toBe(
    "Jan 1, 2026",
  );
});
