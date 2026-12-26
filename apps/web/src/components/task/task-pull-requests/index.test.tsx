import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { preloadNamespaces } from "@/lib/i18n";
import type { ExternalLink } from "@/types/external-link";
import { TaskPullRequests } from ".";

const onParentClick = vi.fn();

beforeAll(() => preloadNamespaces("en-US"));
beforeAll(() => document.body.addEventListener("click", onParentClick));
afterAll(() => document.body.removeEventListener("click", onParentClick));
afterEach(() => {
  cleanup();
  onParentClick.mockClear();
});

function pullRequest(externalId: string, title: string): ExternalLink {
  return {
    id: `link-${externalId}`,
    taskId: "task-1",
    integrationId: "integration-1",
    resourceType: "pull_request",
    externalId,
    url: `https://github.com/o/r/pull/${externalId}`,
    title,
    metadata: { merged: false, draft: false },
  } as ExternalLink;
}

describe("TaskPullRequests", () => {
  it("announces and links a closed pull request without activating its parent", () => {
    const closed = {
      ...pullRequest("42", "Fix it"),
      metadata: { state: "closed" },
    };
    render(<TaskPullRequests externalLinks={[closed]} />);

    const link = screen.getByRole("link", { name: /Closed.*#42/ });
    expect(link).toHaveAttribute("href", "https://github.com/o/r/pull/42");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(link);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("lists every pull request in the hover card", async () => {
    render(
      <TaskPullRequests
        externalLinks={[
          pullRequest("42", "Fix it"),
          pullRequest("43", "Follow up"),
        ]}
      />,
    );

    const trigger = screen.getByRole("button", { name: "2 PRs" });
    fireEvent.click(trigger);
    expect(onParentClick).not.toHaveBeenCalled();

    fireEvent.focus(trigger);
    fireEvent.pointerEnter(trigger);
    fireEvent.mouseEnter(trigger);

    const first = await screen.findByRole("link", { name: /Fix it/ });
    const second = screen.getByRole("link", { name: /Follow up/ });
    expect(first).toHaveAttribute("href", "https://github.com/o/r/pull/42");
    expect(second).toHaveAttribute("href", "https://github.com/o/r/pull/43");

    fireEvent.click(second);
    expect(onParentClick).not.toHaveBeenCalled();
  });
});
