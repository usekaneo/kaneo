import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DeliveryFooter } from "./delivery-footer";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("DeliveryFooter", () => {
  afterEach(cleanup);

  it("keeps the confirmation open when disconnecting fails", async () => {
    const onDisconnect = vi.fn().mockResolvedValue(false);
    render(
      <DeliveryFooter
        busy={false}
        connectLabel="Connect Slack"
        connected
        disconnectDescription="Kaneo stops posting to Slack."
        disconnectTitle="Disconnect Slack?"
        disconnecting={false}
        onDisconnect={onDisconnect}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:chatIntegrations.disconnect",
      }),
    );
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "settings:chatIntegrations.disconnect",
      }),
    );

    await waitFor(() => expect(onDisconnect).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
});
