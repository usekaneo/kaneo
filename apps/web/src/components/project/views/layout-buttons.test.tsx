import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { LayoutButtons } from "./layout-buttons";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

it("offers only the layouts it is given", () => {
  const onSelect = vi.fn();
  render(
    <LayoutButtons
      layouts={[
        { id: "board", label: "Board", icon: null },
        { id: "list", label: "List", icon: null },
      ]}
      currentView="list"
      onSelect={onSelect}
    />,
  );
  expect(screen.getAllByRole("button")).toHaveLength(2);
  expect(screen.getByRole("button", { name: "List" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "Board" }));
  expect(onSelect).toHaveBeenCalledWith("board");
});
