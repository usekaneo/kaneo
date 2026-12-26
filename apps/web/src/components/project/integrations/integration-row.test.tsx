import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { IntegrationDefinition } from "@/components/project/integrations/integration-definitions";
import { IntegrationRow } from "@/components/project/integrations/integration-row";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const disconnect = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/hooks/mutations/use-disconnect-integration", () => ({
  useDisconnectIntegration: () => ({
    mutateAsync: disconnect,
    isPending: false,
  }),
}));
const integration: IntegrationDefinition = {
  id: "github",
  name: "GitHub",
  category: "code",
  descriptionKey: "settings:projectIntegrations.githubSectionSubtitle",
  icon: () => <svg />,
  iconClassName: "",
  Settings: () => <p>Integration settings</p>,
};
afterEach(cleanup);

describe("IntegrationRow", () => {
  it("keeps only disconnect available for a connected provider turned off by an administrator", async () => {
    const props = {
      integration,
      projectId: "p1",
      onRetry: vi.fn(),
      status: { state: "connected" as const },
    };
    const { rerender } = render(<IntegrationRow {...props} />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:projectIntegrations.configure",
      }),
    );
    expect(screen.getByText("Integration settings")).toBeVisible();
    rerender(<IntegrationRow {...props} disabled />);
    expect(screen.queryByText("Integration settings")).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "settings:projectIntegrations.configure",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "settings:projectIntegrations.connect",
      }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:chatIntegrations.disconnect",
      }),
    );
    const dialog = screen.getByRole("alertdialog");
    expect(disconnect).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "settings:chatIntegrations.disconnect",
      }),
    );
    expect(disconnect).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("offers a connection only after a failed read is retried successfully", () => {
    const onRetry = vi.fn();
    const props = { integration, projectId: "p1", onRetry };
    const { rerender } = render(
      <IntegrationRow {...props} status={{ state: "loading" }} />,
    );
    const trigger = screen.getByRole("button", {
      name: "common:empty.loading",
    });
    expect(trigger).toBeDisabled();
    fireEvent.click(trigger);
    expect(
      screen.queryByRole("button", {
        name: "settings:projectIntegrations.connect",
      }),
    ).toBeNull();
    expect(screen.queryByText("Integration settings")).toBeNull();

    rerender(<IntegrationRow {...props} status={{ state: "unavailable" }} />);
    fireEvent.click(
      screen.getByRole("button", { name: "common:error.tryAgain" }),
    );
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.queryByText("Integration settings")).toBeNull();
    rerender(<IntegrationRow {...props} status={{ state: "disconnected" }} />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:projectIntegrations.connect",
      }),
    );
    expect(screen.getByText("Integration settings")).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "common:actions.cancel" }),
    );
    expect(
      screen.getByRole("button", {
        name: "settings:projectIntegrations.connect",
      }),
    ).toBeVisible();
  });

  it("keeps a paused panel open after a background status failure", () => {
    const props = { integration, projectId: "p1", onRetry: vi.fn() };
    const { rerender } = render(
      <IntegrationRow
        {...props}
        status={{ state: "paused", detail: "acme/web" }}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:projectIntegrations.configure",
      }),
    );
    const panel = screen.getByText("Integration settings");
    rerender(<IntegrationRow {...props} status={{ state: "unavailable" }} />);
    expect(screen.getByText("Integration settings")).toBe(panel);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:projectIntegrations.done" }),
    );
    expect(
      screen.getByRole("button", { name: "common:error.tryAgain" }),
    ).toBeEnabled();
  });
});
