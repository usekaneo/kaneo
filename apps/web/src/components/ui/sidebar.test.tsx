import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { Sidebar, SidebarProvider, SidebarTrigger } from "./sidebar";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("toggles the sidebar without writing a separate browser preference", () => {
  vi.stubGlobal("matchMedia", () =>
    Object.assign(new EventTarget(), { matches: false }),
  );
  const writeCookie = vi.fn();
  vi.stubGlobal("cookieStore", { set: writeCookie });
  const { container } = render(
    <SidebarProvider defaultOpen={false}>
      <SidebarTrigger />
      <Sidebar />
    </SidebarProvider>,
  );
  const sidebar = container.querySelector('[data-slot="sidebar"]');
  expect(sidebar).toHaveAttribute("data-state", "collapsed");
  fireEvent.click(screen.getByRole("button"));
  expect(sidebar).toHaveAttribute("data-state", "expanded");
  fireEvent.click(screen.getByRole("button"));
  expect(sidebar).toHaveAttribute("data-state", "collapsed");
  expect(writeCookie).not.toHaveBeenCalled();
});
