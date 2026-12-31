import { Option, Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import type { ProjectRecord } from "../api/project-writes.js";
import { buildProjectUpdate, parseProjectEdits } from "./project-edits.js";

const none = {
  name: Option.none<string>(),
  key: Option.none<string>(),
  description: Option.none<string>(),
  icon: Option.none<string>(),
  public: false,
  private: false,
};

const current: ProjectRecord = {
  id: "p1",
  workspaceId: "w1",
  slug: "KAN",
  name: "Kaneo Web",
  icon: "Rocket",
  description: "Board",
  isPublic: false,
  archivedAt: null,
};

describe("parseProjectEdits", () => {
  it("needs at least one change", () => {
    expect(Result.isFailure(parseProjectEdits(none))).toBe(true);
  });

  it("refuses --public with --private", () => {
    expect(
      Result.isFailure(
        parseProjectEdits({ ...none, public: true, private: true }),
      ),
    ).toBe(true);
  });

  it("validates the key and the icon", () => {
    expect(
      Result.isFailure(parseProjectEdits({ ...none, key: Option.some("a b") })),
    ).toBe(true);
    expect(
      Result.isFailure(
        parseProjectEdits({ ...none, icon: Option.some("nope") }),
      ),
    ).toBe(true);
    expect(
      Result.getOrThrow(
        parseProjectEdits({
          ...none,
          key: Option.some(" web "),
          icon: Option.some("folder-kanban"),
        }),
      ),
    ).toEqual({ key: "WEB", icon: "FolderKanban" });
  });

  it("refuses an empty name", () => {
    expect(
      Result.isFailure(parseProjectEdits({ ...none, name: Option.some("  ") })),
    ).toBe(true);
  });
});

describe("buildProjectUpdate", () => {
  it("can clear the description and make a public project private", () => {
    const edits = Result.getOrThrow(
      parseProjectEdits({
        ...none,
        description: Option.some(""),
        private: true,
      }),
    );
    expect(buildProjectUpdate({ ...current, isPublic: true }, edits)).toEqual({
      name: "Kaneo Web",
      icon: "Rocket",
      slug: "KAN",
      description: "",
      isPublic: false,
    });
  });

  it("preserves unspecified fields when making a project public", () => {
    const edits = Result.getOrThrow(
      parseProjectEdits({ ...none, name: Option.some(" Web "), public: true }),
    );
    expect(buildProjectUpdate(current, edits)).toEqual({
      name: "Web",
      icon: "Rocket",
      slug: "KAN",
      description: "Board",
      isPublic: true,
    });
  });

  it("fills the fields the API requires when they are null", () => {
    expect(
      buildProjectUpdate(
        { ...current, icon: null, description: null, isPublic: null },
        { key: "WEB" },
      ),
    ).toEqual({
      name: "Kaneo Web",
      icon: "Layout",
      slug: "WEB",
      description: "",
      isPublic: false,
    });
  });
});
