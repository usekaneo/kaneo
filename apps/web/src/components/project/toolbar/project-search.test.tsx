import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { ProjectSearch } from "./project-search";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

function Harness() {
  const [value, setValue] = useState("");
  return <ProjectSearch value={value} onChange={setValue} />;
}

it("focuses search by click or shortcut and keeps a query on blur", () => {
  render(<Harness />);
  expect(screen.queryByRole("searchbox")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "tasks:toolbar.search" }));
  const field = screen.getByRole("searchbox", { name: "tasks:toolbar.search" });
  expect(field).toHaveFocus();

  fireEvent.keyDown(field, { key: "Escape" });
  expect(screen.queryByRole("searchbox")).toBeNull();

  fireEvent.keyDown(window, { key: "f", metaKey: true });
  const reopened = screen.getByRole("searchbox");
  expect(reopened).toHaveFocus();
  fireEvent.change(reopened, { target: { value: "invite" } });
  fireEvent.blur(reopened);
  expect(screen.getByRole("searchbox")).toHaveValue("invite");
});
