import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { ThemeToggle } from "@/components/public-project/theme-toggle";
import { ThemeToggleDropdown } from "@/components/theme-toggle-dropdown";
import { useUserPreferencesStore } from "@/store/user-preferences";
import { ThemeProvider } from ".";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

afterEach(() => {
  cleanup();
  useUserPreferencesStore.setState({ theme: "dark" });
  document.documentElement.classList.remove("dark", "light");
  vi.unstubAllGlobals();
});

it("keeps both toggles in sync with system changes until a theme is selected", () => {
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal("matchMedia", () => media);
  useUserPreferencesStore.setState({ theme: "system" });
  render(
    <ThemeProvider>
      <ThemeToggle />
      <ThemeToggleDropdown />
    </ThemeProvider>,
  );
  const button = screen.getByRole("button");
  const toggle = screen.getByRole("switch");
  expect(button).toHaveAccessibleName("publicProject:theme.switchToLight");
  expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(document.documentElement).toHaveClass("dark");

  act(() => {
    media.matches = false;
    media.dispatchEvent(new Event("change"));
  });
  expect(button).toHaveAccessibleName("publicProject:theme.switchToDark");
  expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(document.documentElement).toHaveClass("light");

  fireEvent.click(button);
  expect(useUserPreferencesStore.getState().theme).toBe("dark");
  expect(document.documentElement).toHaveClass("dark");
  fireEvent.click(toggle);
  expect(useUserPreferencesStore.getState().theme).toBe("light");
  expect(document.documentElement).toHaveClass("light");
});
