import { expect, it } from "vite-plus/test";
import { externalActor, externalActivityName } from "./external-actor";

it.each([
  ["a missing name", undefined],
  ["an object for a name", { login: "octocat" }],
  ["only whitespace", "   "],
  ["a null byte", "octo\0cat"],
  ["a direction override", "a\u202eb"],
  ["a newline", "a\nb"],
])("drops the actor with %s", (_, name) => {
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
