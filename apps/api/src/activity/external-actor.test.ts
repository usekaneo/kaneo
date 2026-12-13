import { expect, it } from "vite-plus/test";
import { externalActor, externalActivityName } from "./external-actor";

it("keeps a name and avatar that can be stored", () => {
  expect(
    externalActor("octocat", "https://avatars.example/octocat", "github"),
  ).toEqual({
    name: "octocat",
    avatar: "https://avatars.example/octocat",
    source: "github",
  });
});

it.each([
  undefined,
  null,
  "",
  "   ",
  42,
  { login: "octocat" },
  "octo\0cat",
  "a\u202eb",
  "a\nb",
])("drops the actor when the name is %j", (name) => {
  expect(externalActor(name, "https://avatars.example/a", "gitlab")).toBe(
    undefined,
  );
});

it("keeps the provider visible on status changes but preserves comment usernames", () => {
  const external = { externalUserName: "Mira", externalSource: "github" };
  expect(externalActivityName({ ...external, type: "status_changed" })).toBe(
    "GitHub · Mira",
  );
  expect(externalActivityName({ ...external, type: "comment" })).toBe("Mira");
});

it.each([
  undefined,
  null,
  "",
  42,
  "https://avatars.example/\0",
  "not a URL",
  "data:image/svg+xml,...",
])("keeps the name without an avatar when the avatar is %j", (avatar) => {
  expect(externalActor("octocat", avatar, "gitea")).toEqual({
    name: "octocat",
    avatar: null,
    source: "gitea",
  });
});
