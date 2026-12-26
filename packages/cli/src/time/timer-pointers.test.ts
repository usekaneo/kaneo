import { describe, expect, it } from "vite-plus/test";
import {
  parseTimerPointers,
  serializeTimerPointers,
  withTimerPointer,
} from "./timer-pointers.js";

describe("timer pointers", () => {
  it("round-trips both servers and clears only the selected pointer", () => {
    const first = withTimerPointer({}, "https://a.test", {
      entryId: "e1",
      taskId: "t1",
    });
    const both = withTimerPointer(first, "https://b.test", {
      entryId: "e2",
      taskId: "t2",
    });
    const stored = parseTimerPointers(serializeTimerPointers(both));
    expect(stored).toEqual({
      "https://a.test": { entryId: "e1", taskId: "t1" },
      "https://b.test": { entryId: "e2", taskId: "t2" },
    });
    expect(withTimerPointer(stored, "https://a.test", null)).toEqual({
      "https://b.test": { entryId: "e2", taskId: "t2" },
    });
  });

  it("ignores broken or foreign content", () => {
    expect(parseTimerPointers("not json")).toEqual({});
    expect(parseTimerPointers('{"timers":[1]}')).toEqual({});
    expect(
      parseTimerPointers('{"timers":{"https://a.test":{"entryId":1}}}'),
    ).toEqual({});
  });
});
