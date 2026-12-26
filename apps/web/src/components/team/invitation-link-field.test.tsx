import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import InvitationLinkField from "./invitation-link-field";

const copyToClipboard = vi.fn();
const error = vi.fn();

vi.mock("@/lib/copy-to-clipboard", () => ({
  copyToClipboard: (text: string) => copyToClipboard(text),
}));

vi.mock("@/lib/toast", () => ({
  toast: {
    success: vi.fn(),
    error: (msg: string) => error(msg),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("InvitationLinkField", () => {
  it("copies the link and confirms it", async () => {
    copyToClipboard.mockResolvedValue(true);
    render(<InvitationLinkField invitationId="inv-1" />);

    fireEvent.click(screen.getByRole("button"));

    expect(copyToClipboard).toHaveBeenCalledWith(
      `${window.location.origin}/invitation/accept/inv-1`,
    );
    expect(
      await screen.findByRole("button", {
        name: "team:invitations.linkCopied",
      }),
    ).toBeVisible();
  });

  it("selects the input and tells the user to copy by hand when copying fails", async () => {
    copyToClipboard.mockResolvedValue(false);
    render(<InvitationLinkField invitationId="inv-1" />);

    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input).toHaveValue(
      `${window.location.origin}/invitation/accept/inv-1`,
    );
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith("team:invitations.copyFailed"),
    );
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });
});
