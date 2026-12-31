import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TrelloConnectForm } from "@/components/import/connect-forms/trello-connect-form";
import { EMPTY_CONNECT_VALUES } from "@/components/import/connect-values";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

const authorizeName = /settings:workspaceImport\.trello\.authorizeButton/;

describe("TrelloConnectForm", () => {
  it("uses the server link and associates errors with the masked token", () => {
    render(
      <TrelloConnectForm
        values={EMPTY_CONNECT_VALUES}
        onChange={vi.fn()}
        error="Trello rejected this token."
        trelloAuthorizeUrl="https://trello.com/1/authorize?key=server"
      />,
    );

    expect(
      screen.queryByLabelText("settings:workspaceImport.trello.apiKeyLabel"),
    ).toBeNull();
    const authorize = screen.getByRole("link", { name: authorizeName });
    expect(authorize).toHaveAttribute(
      "href",
      "https://trello.com/1/authorize?key=server",
    );
    expect(authorize).toHaveAttribute("target", "_blank");
    expect(authorize).toHaveAttribute("rel", "noopener noreferrer");
    const token = screen.getByLabelText(
      "settings:workspaceImport.trello.tokenLabel",
    );
    expect(token).toHaveAttribute("type", "password");
    expect(token).toHaveAttribute("aria-invalid", "true");
    expect(token).toHaveAccessibleDescription(
      expect.stringContaining("Trello rejected this token."),
    );
  });

  it("asks for an API key first when the server has none", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <TrelloConnectForm
        values={{ ...EMPTY_CONNECT_VALUES, apiKey: "  " }}
        onChange={onChange}
        error={null}
        trelloAuthorizeUrl={null}
      />,
    );

    expect(screen.getByRole("button", { name: authorizeName })).toBeDisabled();
    fireEvent.change(
      screen.getByLabelText("settings:workspaceImport.trello.apiKeyLabel"),
      { target: { value: " a&b " } },
    );
    expect(onChange).toHaveBeenCalledWith({ apiKey: " a&b " });

    rerender(
      <TrelloConnectForm
        values={{ ...EMPTY_CONNECT_VALUES, apiKey: " a&b " }}
        onChange={onChange}
        error={null}
        trelloAuthorizeUrl={null}
      />,
    );
    const link = screen.getByRole<HTMLAnchorElement>("link", {
      name: authorizeName,
    });
    const url = new URL(link.href);
    expect(url.origin + url.pathname).toBe("https://trello.com/1/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      key: "a&b",
      scope: "read",
      expiration: "1day",
      response_type: "token",
    });
  });
});
