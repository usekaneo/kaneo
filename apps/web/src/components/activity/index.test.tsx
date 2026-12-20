import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Timeline } from "../ui/timeline";
import Activity from ".";

afterEach(cleanup);

vi.mock("./comment-card", () => ({ default: () => null }));

vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace-1" } }),
}));

vi.mock("@/hooks/queries/workspace-users/use-get-workspace-users", () => ({
  default: () => ({
    data: [
      {
        user: {
          id: "user-1",
          name: "Mira",
          email: "mira@example.com",
          image: null,
        },
      },
    ],
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/format", () => ({
  formatDateMedium: () => "Apr 5, 2026",
  formatRelativeTime: () => "2 hours ago",
}));

function renderStatusChange(actor: {
  userId?: string;
  externalUserName?: string;
}) {
  return render(
    <Timeline>
      <Activity
        step={1}
        activity={{
          id: "activity-1",
          taskId: "task-1",
          type: "status_changed",
          content: null,
          createdAt: "2026-04-05T09:38:50.000Z",
          eventData: { oldStatus: "in-progress", newStatus: "in-review" },
          userId: actor.userId ?? null,
          externalUserName: actor.externalUserName ?? null,
          externalSource: actor.externalUserName ? "github" : null,
        }}
      />
    </Timeline>,
  );
}

describe("Activity", () => {
  it("names the forge user who changed the status", () => {
    renderStatusChange({ externalUserName: "GitHub · Mira" });

    expect(screen.getByText("GitHub · Mira")).toBeTruthy();
    expect(screen.queryByText("Mira")).toBeNull();
    expect(screen.queryByText("common:people.someone")).toBeNull();
  });

  it("names the workspace member who changed the status", () => {
    renderStatusChange({
      userId: "user-1",
      externalUserName: "GitHub · octocat",
    });

    expect(screen.getByText("Mira")).toBeTruthy();
  });

  it("falls back to someone when the status change has no actor", () => {
    renderStatusChange({});

    expect(screen.getByText("common:people.someone")).toBeTruthy();
  });
});
