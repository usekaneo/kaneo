import { describe, expect, it } from "vite-plus/test";
import { matchProject } from "./match-project.js";

const projects = [
  { id: "p1", slug: "KAN", name: "Kaneo Web" },
  { id: "p2", slug: "mob", name: "Mobile App" },
];

describe("matchProject", () => {
  it("matches by id, key and name without regard to case", () => {
    expect(matchProject(projects, "p2")?.id).toBe("p2");
    expect(matchProject(projects, "MOB")?.id).toBe("p2");
    expect(matchProject(projects, " kan ")?.id).toBe("p1");
    expect(matchProject(projects, "kaneo web")?.id).toBe("p1");
    expect(
      matchProject([{ id: "p3", slug: "doc", name: "Ｗiki" }], "wiki")?.id,
    ).toBe("p3");
  });

  it("requires a project id or unique key when names collide", () => {
    const duplicate = [
      ...projects,
      { id: "p3", slug: "mobile", name: "Mobile App" },
    ];
    expect(matchProject(duplicate, "mobile app")).toBeUndefined();
    expect(matchProject(duplicate, "p3")?.id).toBe("p3");
    expect(matchProject(duplicate, "mobile")?.id).toBe("p3");
  });

  it("does not choose the first of two equivalent project keys", () => {
    const colliding = [
      ...projects,
      { id: "p3", slug: "ＫＡＮ", name: "Second" },
    ];
    expect(matchProject(colliding, "kan")).toBeUndefined();
  });

  it("returns nothing for an unknown project", () => {
    expect(matchProject(projects, "XYZ")).toBeUndefined();
  });
});
