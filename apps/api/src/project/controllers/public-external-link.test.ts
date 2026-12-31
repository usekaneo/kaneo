import { expect, it } from "vite-plus/test";
import { publicExternalLink } from "./public-external-link";

const link = {
  id: "link",
  taskId: "task",
  integrationId: "integration",
  resourceType: "pull_request",
  externalId: "42",
  url: "https://example.com/pull/42",
  title: "Linked pull request",
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

it("keeps future columns and malformed provider data out of public links", () => {
  const input = {
    ...link,
    future: "private",
    metadata: {
      state: "unknown",
      merged: "true",
      draft: { value: true },
      lastSync: { title: { value: "private" } },
    },
  };
  expect(publicExternalLink(input)).toEqual({
    ...link,
    integrationId: null,
    metadata: null,
  });
});
