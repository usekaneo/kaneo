import { expect, it } from "vite-plus/test";
import { getLinkRepository } from "./get-link-repository";

it.each([
  ["https://github.com/acme/web/pull/12", "acme/web"],
  ["https://github.com/acme/web/issues/12#issuecomment-1", "acme/web"],
  ["https://gitea.example/acme/web/pulls/12", "acme/web"],
  [
    "https://gitlab.example/group/sub/project/-/merge_requests/12",
    "group/sub/project",
  ],
  ["https://gitlab.example/group/project/-/issues/12", "group/project"],
  ["https://forge.example/team/caf%E9/pulls/12", "team/caf%E9"],
  ["https://github.com/acme/web/tree/main", null],
  ["https://example.com/issues/12", null],
  ["not a url", null],
])("reads the repository from %s", (url, repository) => {
  expect(getLinkRepository(url)).toBe(repository);
});
