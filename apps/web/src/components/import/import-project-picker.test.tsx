import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ImportProjectPicker } from "@/components/import/import-project-picker";
import { getImportSource } from "@/components/import/import-source-definitions";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count === undefined ? key : `${key}:${options.count}`,
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    target,
  }: {
    children?: ReactNode;
    to: string;
    target?: string;
  }) => (
    <a href={to} target={target}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const projects = [
  { id: "eng", name: "Engineering", detail: "ENG · 412 issues" },
  { id: "des", name: "Design" },
];

function renderPicker() {
  const onStart = vi.fn();
  render(
    <ImportProjectPicker
      source={getImportSource("linear")}
      workspaceId="ws1"
      workspaceName="Acme"
      projects={projects}
      error={null}
      isStarting={false}
      onBack={vi.fn()}
      onStart={onStart}
    />,
  );
  return onStart;
}

const importButton = (count: number) =>
  screen.getByRole("button", {
    name: `settings:workspaceImport.units.team.importButton:${count}`,
  });

describe("ImportProjectPicker", () => {
  it("imports the picked teams with comments by default", () => {
    const onStart = renderPicker();

    expect(importButton(0)).toBeDisabled();
    expect(screen.getByText("ENG · 412 issues")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Engineering"));
    expect(
      screen.getByRole("link", {
        name: /settings:workspaceImport\.select\.inviteMembers/,
      }),
    ).toHaveAttribute("target", "_blank");
    fireEvent.click(importButton(1));

    expect(onStart).toHaveBeenCalledWith({
      projectIds: ["eng"],
      includeComments: true,
    });
  });

  it("selects and clears every team", () => {
    const onStart = renderPicker();

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:workspaceImport.select.selectAll",
      }),
    );
    fireEvent.click(
      screen.getByRole("switch", {
        name: "settings:workspaceImport.select.commentsLabel",
      }),
    );
    fireEvent.click(importButton(2));
    expect(onStart).toHaveBeenCalledWith({
      projectIds: ["eng", "des"],
      includeComments: false,
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:workspaceImport.select.clear",
      }),
    );
    expect(importButton(0)).toBeDisabled();
  });
});
