import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ConnectedRepositories } from "./connected-repositories";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
afterEach(cleanup);

const repository = (id: string) => ({
  id,
  name: `acme/${id}`,
  isActive: true,
  panel: <p>{`${id} settings`}</p>,
});
const add = { name: "settings:codeHosting.addRepository" };

function view(ids: string[], canAdd = true) {
  return (
    <ConnectedRepositories
      repositories={ids.map(repository)}
      canAdd={canAdd}
      renderSetup={(onConnected) => (
        <button type="button" onClick={onConnected}>
          setup
        </button>
      )}
    />
  );
}

describe("connected repositories", () => {
  it("starts with the setup form and shows a single repository directly", () => {
    const { rerender } = render(view([]));
    expect(screen.getByText("setup")).toBeVisible();
    expect(screen.queryByRole("button", add)).toBeNull();
    rerender(view(["web"]));
    expect(screen.getByText("web settings")).toBeVisible();
    expect(screen.queryByText("setup")).toBeNull();
  });

  it("adds a second repository and opens only the new one", () => {
    const { rerender } = render(view([]));
    rerender(view(["web"]));
    fireEvent.click(screen.getByRole("button", add));
    fireEvent.click(screen.getByText("setup"));
    expect(screen.queryByText("setup")).toBeNull();
    rerender(view(["web", "api"]));
    expect(screen.getByText("api settings")).toBeInTheDocument();
    expect(screen.queryByText("web settings")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /acme\/web/ }));
    expect(screen.getByText("web settings")).toBeInTheDocument();
  });

  it("cancels adding and hides the action from people who cannot add", () => {
    const { rerender } = render(view(["web"]));
    fireEvent.click(screen.getByRole("button", add));
    fireEvent.click(
      screen.getByRole("button", { name: "common:actions.cancel" }),
    );
    expect(screen.queryByText("setup")).toBeNull();
    rerender(view(["web"], false));
    expect(screen.queryByRole("button", add)).toBeNull();
  });
});
