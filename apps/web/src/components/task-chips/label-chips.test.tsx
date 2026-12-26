import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReactNode } from "react";
import type Task from "@/types/task";
import { LabelChips } from "./label-chips";

vi.mock("@/components/task/task-labels-popover", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en-US", resolvedLanguage: "en-US" },
  }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

afterEach(cleanup);

describe("LabelChips", () => {
  it("shows truncatable labels and the full list in the tooltip", () => {
    const labels = ["Bug", "Client: Totem", "Regression"].map((name) => ({
      id: name,
      name,
      color: "red",
    }));
    render(<LabelChips task={{ labels } as Task} workspaceId="workspace" />);
    const labelName = screen.getByText("Client: Totem");
    expect(labelName).toHaveClass("truncate");
    expect(
      labelName.parentElement?.querySelector('[aria-hidden="true"]'),
    ).toHaveClass("shrink-0");
    expect(screen.getByText("Bug")).toBeVisible();
    expect(screen.getByText("+1")).toBeVisible();
    expect(screen.queryByText("Regression")).toBeNull();
    expect(screen.getByRole("button")).toHaveAttribute(
      "title",
      "Bug, Client: Totem, Regression",
    );
  });
});
