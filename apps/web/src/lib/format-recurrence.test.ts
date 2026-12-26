import type { TFunction } from "i18next";
import { expect, it, vi } from "vite-plus/test";
import { formatRecurrence } from "./format-recurrence";

it("names the weekdays of a repeating rule Monday first", () => {
  const translate = vi.fn().mockReturnValueOnce("every two weeks");
  formatRecurrence(
    translate as unknown as TFunction,
    { frequency: "weekly", interval: 2, weekdays: [5, 0, 1] },
    "en-US",
  );

  expect(translate).toHaveBeenCalledWith("tasks:recurrence.weekly", {
    count: 2,
  });
  expect(translate).toHaveBeenCalledWith("tasks:recurrence.onDays", {
    rule: "every two weeks",
    days: "Monday, Friday, and Sunday",
  });
});
