import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { parseBinding } from "@/lib/shortcuts/key-combo";
import { shortcutRegistry } from "@/lib/shortcuts/registry";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import { ShortcutsPanel } from "./shortcuts-panel";
import { useShortcutsPanelStore } from "./shortcuts-panel-store";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

beforeEach(() => {
  useShortcutsPanelStore.setState({ open: false });
});

afterEach(() => {
  cleanup();
});

const renderPanel = () =>
  render(
    <ShortcutTestWrapper>
      <ShortcutsPanel />
    </ShortcutTestWrapper>,
  );

describe("ShortcutsPanel", () => {
  it("opens with ?, filters by key name, then clears and closes with Escape", async () => {
    renderPanel();
    fireEvent.keyDown(document.body, {
      key: "?",
      code: "Slash",
      shiftKey: true,
    });
    const input = await screen.findByLabelText(
      "navigation:shortcuts.searchPlaceholder",
    );
    fireEvent.change(input, { target: { value: " Backspace " } });
    expect(
      screen.getByText("navigation:shortcuts.items.deleteTask"),
    ).toBeVisible();
    expect(
      screen.queryByText("navigation:shortcuts.items.createTask"),
    ).toBeNull();

    fireEvent.keyDown(input, { key: "Escape" });
    await act(async () => {});
    expect(input).toHaveValue("");
    expect(
      screen.getByText("navigation:shortcuts.items.createTask"),
    ).toBeVisible();

    fireEvent.keyDown(input, { key: "Escape" });
    await act(async () => {});
    expect(useShortcutsPanelStore.getState().open).toBe(false);
  });

  it("finds active plugin shortcuts by label and sequence key", async () => {
    const unregister = shortcutRegistry.register({
      id: "plugin:gantt:timeline",
      bindings: [parseBinding("v g")],
      scope: "view",
      listing: { label: "Timeline", keys: ["v g"], category: "views" },
      handler: vi.fn(),
    });
    useShortcutsPanelStore.setState({ open: true });
    renderPanel();

    const input = await screen.findByLabelText(
      "navigation:shortcuts.searchPlaceholder",
    );
    fireEvent.change(input, { target: { value: "timeline" } });
    expect(screen.getByText("Timeline")).toBeInTheDocument();
    expect(
      screen.queryByText("navigation:shortcuts.items.goToInbox"),
    ).toBeNull();

    fireEvent.change(input, { target: { value: "⌫" } });
    expect(
      screen.getByText("navigation:shortcuts.items.deleteTask"),
    ).toBeVisible();
    expect(screen.queryByText("Timeline")).toBeNull();

    fireEvent.change(input, { target: { value: "g" } });
    expect(screen.getByText("Timeline")).toBeInTheDocument();
    act(() => unregister());
    expect(screen.queryByText("Timeline")).toBeNull();
  });
});
