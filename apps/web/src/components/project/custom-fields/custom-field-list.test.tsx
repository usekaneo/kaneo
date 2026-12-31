import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { CustomFieldList } from "@/components/project/custom-fields/custom-field-list";
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";

const m = vi.hoisted(() => ({
  deleteField: vi.fn(),
}));

vi.mock("@/lib/i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en-US" },
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock(
  "@/hooks/queries/custom-field/use-get-custom-fields-by-project",
  () => ({
    default: () => ({ data: [size], isLoading: false }),
  }),
);
vi.mock("@/hooks/mutations/custom-field/use-delete-custom-field", () => ({
  default: () => ({ mutateAsync: m.deleteField, isPending: false }),
}));
vi.mock("@/hooks/mutations/custom-field/use-reorder-custom-field", () => ({
  useReorderCustomFields: () => ({ mutateAsync: vi.fn() }),
}));

const size: CustomFieldDefinition = {
  id: "f1",
  projectId: "p1",
  name: "Size",
  type: "dropdown",
  required: true,
  defaultValue: "Medium",
  options: ["Small", "Medium", "Large"],
  hiddenOptions: [],
  position: 0,
  createdAt: "",
  updatedAt: "",
};

function renderList(canEdit = true) {
  render(
    <CustomFieldList
      projectId="p1"
      canEdit={canEdit}
      onCreate={() => {}}
      onEdit={() => {}}
    />,
  );
}

describe("CustomFieldList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.deleteField.mockResolvedValue(size);
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: () => [],
    });
  });
  afterEach(cleanup);

  it("deletes the field from the row menu only after confirmation", async () => {
    renderList();
    fireEvent.click(
      screen.getByRole("button", { name: "settings:customFields.actionsAria" }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "common:actions.delete" }),
    );
    const confirm = await screen.findByRole("alertdialog");
    expect(m.deleteField).not.toHaveBeenCalled();

    fireEvent.click(
      within(confirm).getByRole("button", {
        name: "settings:customFields.deleteConfirm",
      }),
    );
    await waitFor(() =>
      expect(m.deleteField).toHaveBeenCalledWith({ id: "f1" }),
    );
  });

  it("hides editing controls without permission", () => {
    renderList(false);
    expect(
      screen.getByText("settings:customFields.required"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "settings:customFields.actionsAria",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "settings:customFields.dragAria" }),
    ).toBeNull();
  });
});
