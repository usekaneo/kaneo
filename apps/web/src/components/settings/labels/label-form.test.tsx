import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { WorkspaceLabel } from "@/components/settings/labels/workspace-label";
import { Dialog, DialogPopup } from "@/components/ui/dialog";
import { LabelForm } from "./label-form";

const { createLabel, updateLabel } = vi.hoisted(() => ({
  createLabel: vi.fn(),
  updateLabel: vi.fn(),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/mutations/label/use-create-label", () => ({
  default: () => ({ mutateAsync: createLabel, isPending: false }),
}));
vi.mock("@/hooks/mutations/label/use-update-label", () => ({
  default: () => ({ mutateAsync: updateLabel, isPending: false }),
}));

const text = (key: string) => `settings:workspaceLabels.${key}`;
const hexField = () => screen.getByLabelText(text("customColor"));
const picker = () => screen.getByLabelText(text("pickColor"));

beforeEach(() => {
  createLabel.mockReset().mockResolvedValue({});
  updateLabel.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

function renderForm(color?: string) {
  const label = color
    ? ({ id: "label-1", name: "bug", color } as WorkspaceLabel)
    : null;
  render(
    <Dialog open>
      <DialogPopup>
        <LabelForm label={label} workspaceId="workspace-1" onClose={vi.fn()} />
      </DialogPopup>
    </Dialog>,
  );
  fireEvent.change(screen.getByLabelText(text("nameLabel")), {
    target: { value: "bug" },
  });
}

const save = (key: string) =>
  fireEvent.click(screen.getByRole("button", { name: text(key) }));

it.each([
  ["#1D4ED8", "#1d4ed8"],
  ["1d4ed8", "#1d4ed8"],
  [" #0af ", "#00aaff"],
])("saves the typed color %j as %s", async (typed, saved) => {
  renderForm();
  fireEvent.change(hexField(), { target: { value: typed } });
  save("createLabel");

  await waitFor(() =>
    expect(createLabel).toHaveBeenCalledWith({
      name: "bug",
      color: saved,
      workspaceId: "workspace-1",
    }),
  );
});

it("saves a color from the picker and shows its hex value", async () => {
  renderForm("gray");
  fireEvent.change(picker(), { target: { value: "#ff8800" } });

  expect(hexField()).toHaveValue("#ff8800");
  expect(screen.getByRole("button", { name: "Stone" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  save("saveLabel");
  await waitFor(() =>
    expect(updateLabel).toHaveBeenCalledWith({
      id: "label-1",
      name: "bug",
      color: "#ff8800",
    }),
  );
});

it.each(["#12", "#1234", "blue-ish", ""])(
  "rejects the color %j until it is fixed",
  async (typed) => {
    renderForm("#1d4ed8");
    fireEvent.change(hexField(), { target: { value: typed } });
    save("saveLabel");

    expect(await screen.findByText(text("colorInvalid"))).toBeInTheDocument();
    expect(hexField()).toHaveAttribute("aria-invalid", "true");
    expect(updateLabel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ocean" }));
    expect(screen.queryByText(text("colorInvalid"))).toBeNull();
    expect(hexField()).toHaveValue("");
    save("saveLabel");
    await waitFor(() =>
      expect(updateLabel).toHaveBeenCalledWith(
        expect.objectContaining({ color: "blue" }),
      ),
    );
  },
);

it("keeps an imported CSS color when only the name changes", async () => {
  renderForm("lightblue");
  save("saveLabel");

  await waitFor(() =>
    expect(updateLabel).toHaveBeenCalledWith(
      expect.objectContaining({ color: "lightblue" }),
    ),
  );
});

it("previews a hex color typed without the leading #", () => {
  renderForm();
  fireEvent.change(hexField(), { target: { value: "1d4ed8" } });

  const preview = screen.getByText(text("preview")).parentElement;
  expect(preview?.querySelector("[style]")).toHaveStyle({
    backgroundColor: "#1d4ed8",
  });
});
