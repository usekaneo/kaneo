import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { ProjectBackgroundRow } from "./project-background-row";

const m = vi.hoisted(() => ({
  config: undefined as { hasImageUploads: boolean } | undefined,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => ({ data: m.config }),
}));
vi.mock("@/hooks/mutations/project/use-upload-project-background", () => ({
  default: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/mutations/project/use-remove-project-background", () => ({
  default: () => ({ mutate: vi.fn(), isPending: false }),
}));

const project = { id: "p1", backgroundVersion: null } as ProjectWithTasks;

function uploadButton() {
  return screen.getByRole("button", {
    name: "settings:projectGeneral.backgroundUpload",
  });
}

describe("ProjectBackgroundRow", () => {
  afterEach(cleanup);

  it("disables uploads and explains why when storage is unavailable", () => {
    m.config = { hasImageUploads: true };
    const { rerender } = render(
      <ProjectBackgroundRow project={project} canEdit />,
    );
    expect(uploadButton()).toBeEnabled();

    m.config = { hasImageUploads: false };
    rerender(<ProjectBackgroundRow project={project} canEdit />);
    expect(uploadButton()).toBeDisabled();
    expect(
      screen.getByText("settings:projectGeneral.backgroundUnavailable"),
    ).toBeTruthy();
  });
});
