import english from "@i18n/en-US.json";
import { cleanup, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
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

const translations = createInstance();
void translations.init({
  lng: "en-US",
  resources: { "en-US": english },
  interpolation: { escapeValue: false },
  initAsync: false,
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: translations.t }),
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
    expect(screen.queryByText("Someone")).toBeNull();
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

    expect(screen.getByText("Someone")).toBeTruthy();
  });

  it("renders field names and values as literal text beside the actor", () => {
    const { container } = render(
      <Timeline>
        <Activity
          step={1}
          activity={{
            id: "activity-1",
            taskId: "task-1",
            type: "custom_field_changed",
            content: "fallback",
            createdAt: "2026-04-05T09:38:50.000Z",
            userId: "user-1",
            eventData: {
              fieldId: "field-1",
              fieldName: "R&D <team>",
              fieldType: "text",
              oldValue: 'A "quote" to B',
              newValue: "<b>{{from}}</b> $100 & 10%",
            },
          }}
        />
      </Timeline>,
    );

    expect(container).toHaveTextContent(
      'Mira changed “R&D <team>” from “A "quote" to B” to “<b>{{from}}</b> $100 & 10%”',
    );
    expect(container.querySelector("b")).toBeNull();
  });
});
