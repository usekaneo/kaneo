import { beforeAll, expect, it } from "vite-plus/test";
import { i18n, preloadNamespaces } from "@/lib/i18n";
import {
  describeCustomField,
  formatDateDefault,
} from "./describe-custom-field";

beforeAll(() => preloadNamespaces("en-US"));

it("formats the calendar day without shifting time zones", () => {
  expect(formatDateDefault("2026-01-01T23:30:00-05:00", "en-US")).toBe(
    "Jan 1, 2026",
  );
});

it("distinguishes stored checkbox defaults including the string false", () => {
  const checkbox = (defaultValue: string) =>
    describeCustomField(
      { type: "boolean", defaultValue, options: null },
      i18n.getFixedT("en-US"),
    );
  expect(checkbox("true")).toContain("Starts checked");
  expect(checkbox("false")).toContain("Starts unchecked");
});

it("summarizes the hidden options of a long dropdown", () => {
  const description = describeCustomField(
    {
      type: "dropdown",
      defaultValue: null,
      options: ["XS", "S", "M", "L", "XL"],
    },
    i18n.getFixedT("en-US"),
  );
  expect(description).toContain("XS, S, M +2 more");
});
