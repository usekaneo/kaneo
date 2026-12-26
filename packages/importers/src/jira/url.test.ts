import { describe, expect, it } from "vite-plus/test";
import { MISSING_URL_MESSAGE, parseJiraUrl } from "./url.js";

describe("parseJiraUrl", () => {
  it("strips a pasted Cloud path, query and fragment", () => {
    expect(
      parseJiraUrl("  ACME.atlassian.net/wiki/spaces/ENG?tab=1#top  "),
    ).toEqual({
      baseUrl: "https://acme.atlassian.net",
      cloud: true,
    });
  });

  it.each([
    [
      "https://jira.example.com/projects/ABC/issues/ABC-1?filter=all",
      "https://jira.example.com",
    ],
    ["https://jira.example.com/rest/api/2/myself", "https://jira.example.com"],
    ["https://example.com/jira/browse/ABC-1", "https://example.com/jira"],
    ["http://localhost:8080/jira/", "http://localhost:8080/jira"],
    [
      "https://example.com/tools/jira/issues/?jql=",
      "https://example.com/tools/jira",
    ],
    ["https://example.com/jira/login.jsp", "https://example.com/jira"],
  ])("keeps the Data Center origin and context path of %s", (url, baseUrl) => {
    expect(parseJiraUrl(url)).toEqual({ baseUrl, cloud: false });
  });

  it("drops Cloud style app paths on other hosts", () => {
    expect(
      parseJiraUrl(
        "https://jira.example.com/jira/software/projects/ABC/boards/1",
      ),
    ).toEqual({ baseUrl: "https://jira.example.com", cloud: false });
  });

  it.each(["   ", "ftp://jira.example.com", "https://", null])(
    "asks for a site URL when given %j",
    (url) => {
      expect(() => parseJiraUrl(url)).toThrow(MISSING_URL_MESSAGE);
    },
  );
});
