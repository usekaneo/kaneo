import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  expandedRowsStorageKey,
  readExpandedRows,
  writeExpandedRows,
} from "./expanded-rows-storage";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("expanded row storage", () => {
  it("persists only expanded rows per project and removes the last collapsed row", () => {
    const key = expandedRowsStorageKey("p1");
    writeExpandedRows("p1", { "a/b": true, b: false });
    expect(JSON.parse(localStorage.getItem(key) ?? "{}")).toEqual({
      "a/b": true,
    });
    expect(readExpandedRows("p1")).toEqual({ "a/b": true });
    expect(readExpandedRows("p2")).toEqual({});

    writeExpandedRows("p1", { "a/b": false });
    expect(localStorage.getItem(key)).toBeNull();
  });

  it.each(["null", "[true]", "{bad"])(
    "ignores invalid row data %s",
    (stored) => {
      localStorage.setItem(expandedRowsStorageKey("p1"), stored);
      expect(readExpandedRows("p1")).toEqual({});
    },
  );

  it("drops non-true values rather than trusting the shape", () => {
    localStorage.setItem(
      expandedRowsStorageKey("p1"),
      JSON.stringify({ a: true, b: false, c: "yes", d: null }),
    );

    expect(readExpandedRows("p1")).toEqual({ a: true });
  });

  it("keeps the list usable when browser storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);

    expect(() => writeExpandedRows("p1", { a: true })).not.toThrow();
    expect(readExpandedRows("p1")).toEqual({});
  });
});
