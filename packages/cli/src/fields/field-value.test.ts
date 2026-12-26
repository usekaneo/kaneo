import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  type FieldDefinition,
  fieldValueJson,
  formatJsonValue,
  parseFieldValue,
} from "./field-value.js";

const now = new Date(2026, 9, 8, 12);

function field(type: string, options: string[] = []): FieldDefinition {
  return { name: "Field", type, options };
}

describe("parseFieldValue", () => {
  it("keeps text as typed, without outer spaces", () => {
    expect(parseFieldValue(field("text"), "  Hello there ", now)).toEqual(
      Result.succeed("Hello there"),
    );
  });

  it("accepts finite numbers only", () => {
    expect(parseFieldValue(field("number"), "2.5", now)).toEqual(
      Result.succeed("2.5"),
    );
    expect(
      Result.isFailure(parseFieldValue(field("number"), "Infinity", now)),
    ).toBe(true);
  });

  it("turns yes and no words into true and false", () => {
    expect(parseFieldValue(field("boolean"), "Yes", now)).toEqual(
      Result.succeed("true"),
    );
    const off = Result.getOrThrow(
      parseFieldValue(field("boolean"), "off", now),
    );
    expect(off).toBe("false");
    expect(fieldValueJson("boolean", off)).toBe(false);
    expect(
      Result.isFailure(parseFieldValue(field("boolean"), "maybe", now)),
    ).toBe(true);
  });

  it("stores dates as YYYY-MM-DD and understands relative days", () => {
    expect(parseFieldValue(field("date"), "tomorrow", now)).toEqual(
      Result.succeed("2026-10-09"),
    );
    expect(
      Result.isFailure(parseFieldValue(field("date"), "2026-02-30", now)),
    ).toBe(true);
  });

  it("matches dropdown options without caring about case", () => {
    const platform = field("dropdown", ["iOS", "Android"]);
    expect(parseFieldValue(platform, "ios", now)).toEqual(
      Result.succeed("iOS"),
    );
    const result = parseFieldValue(platform, "Web", now);
    expect(Result.isFailure(result)).toBe(true);
  });

  it("stores multi-select choices as a JSON array", () => {
    const platforms = field("multiselect", ["iOS", "Android", "Web"]);
    expect(parseFieldValue(platforms, "web, ios, Web", now)).toEqual(
      Result.succeed('["Web","iOS"]'),
    );
    expect(
      Result.isFailure(parseFieldValue(platforms, "iOS, Desktop", now)),
    ).toBe(true);
    expect(Result.isFailure(parseFieldValue(platforms, " , ", now))).toBe(true);
  });

  it("keeps a single option containing commas", () => {
    const region = field("multiselect", ["Paris, France", "London", "Berlin"]);
    expect(parseFieldValue(region, "Paris, France", now)).toEqual(
      Result.succeed('["Paris, France"]'),
    );
  });

  it("refuses an empty value and points at --clear", () => {
    const result = parseFieldValue(field("text"), "   ", now);
    expect(Result.isFailure(result) && result.failure.hint).toContain(
      "--clear",
    );
  });
});

describe("fieldValueJson", () => {
  it("does not erase literal brackets from text or choice values", () => {
    expect(fieldValueJson("text", "   ")).toBeNull();
    expect(fieldValueJson("text", "[]")).toBe("[]");
    expect(formatJsonValue(fieldValueJson("dropdown", "[]"))).toBe("[]");
    expect(fieldValueJson("multiselect", "[ ]")).toBeNull();
    expect(fieldValueJson("multiselect", '["[]"]')).toEqual(["[]"]);
  });
});
