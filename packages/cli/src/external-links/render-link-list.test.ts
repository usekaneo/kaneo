import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { toLinkJson } from "./link-json.js";
import { renderLinkChange } from "./render-link-change.js";
import { renderLinkList } from "./render-link-list.js";
import { externalLink } from "./test-links.js";

const ui = makeUi(plainCapabilities);

const view = {
  taskLabel: "KAN-3",
  taskTitle: "Fix login redirect",
  taskUrl: "https://kaneo.test/t",
};

describe("renderLinkList", () => {
  it("lists links with short ids at 80 columns", () => {
    const lines = renderLinkList(ui, {
      ...view,
      links: [
        toLinkJson(
          externalLink({
            id: "tsl4l6e5rvapbu3zo2ff2lt6",
            url: "https://example.com/spec",
            title: "Design spec",
          }),
        ),
        toLinkJson(
          externalLink({
            id: "eh2p47610rlk2ri520mxu5b9",
            url: "https://github.com/usekaneo/kaneo/pull/1958",
            integrationId: "i1",
            resourceType: "pull_request",
            title:
              "fix(calendar): allow feeds without label filters, a long pull request title",
            integration: { id: "i1", type: "github" },
          }),
        ),
      ],
    });
    expect(lines[3]).toContain("tsl4l6e5  Design spec");
    expect(lines[3]).toContain("example.com/spec");
    expect(lines[4]?.endsWith("github")).toBe(true);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});

describe("renderLinkChange", () => {
  it("truncates the URL on one line", () => {
    const [, line = ""] = renderLinkChange(ui, {
      verb: "Unlinked",
      taskLabel: "KAN-3",
      taskUrl: "https://kaneo.test/t",
      linkTitle: `https://example.com/${"x".repeat(100)}`,
    });
    expect(line.endsWith("…")).toBe(true);
    expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
