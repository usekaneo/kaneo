import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { toChatEvents } from "../chat-webhook/chat-events";
import type { TelegramIntegration } from "@/fetchers/telegram-integration";
import { TelegramIntegrationSettings } from "./telegram-integration-settings";

const { state, saveIntegration } = vi.hoisted(() => ({
  state: { integration: null as TelegramIntegration },
  saveIntegration: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock(
  "@/hooks/queries/telegram-integration/use-get-telegram-integration",
  () => ({
    default: () => ({ data: state.integration, isLoading: false }),
  }),
);
vi.mock("@/hooks/mutations/use-delivery-actions", () => ({
  useDeliveryActions: () => ({
    saveIntegration,
    deleteIntegration: vi.fn(),
    isBusy: false,
    isDeleting: false,
  }),
}));

vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const token = `12345678:${"x".repeat(35)}`;

const connected: NonNullable<TelegramIntegration> = {
  id: "integration-1",
  projectId: "project-1",
  serverUrl: "https://tg.example.com",
  chatId: "chat",
  threadId: 7,
  chatLabel: "Engineering",
  disableLinkPreview: false,
  botTokenConfigured: true,
  maskedBotToken: "12345678:xxxx…xxxx",
  events: toChatEvents(),
  isActive: true,
  createdAt: "2026-09-26T00:00:00.000Z",
  updatedAt: "2026-09-26T00:00:00.000Z",
};

function type(label: string, value: string) {
  fireEvent.change(
    screen.getByLabelText(`settings:telegramIntegration.${label}`),
    {
      target: { value },
    },
  );
}

function submit(name: "connect" | "saveChanges") {
  fireEvent.click(
    screen.getByRole("button", {
      name:
        name === "connect"
          ? "settings:telegramIntegration.connect"
          : "settings:chatIntegrations.saveChanges",
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.integration = null;
});

describe("Telegram server URL", () => {
  it("rejects an invalid server URL and sends a valid one without the trailing slash", async () => {
    render(<TelegramIntegrationSettings projectId="project-1" />);
    type("botTokenLabel", token);
    type("chatIdLabel", "-1001234567890");
    fireEvent.change(
      screen.getByLabelText(/settings:telegramIntegration\.threadIdLabel/),
      { target: { value: "42" } },
    );
    type("serverUrlLabel", "tg.example.com");
    submit("connect");

    expect(
      await screen.findByText(
        "settings:telegramIntegration.validation.serverUrlInvalid",
      ),
    ).toBeInTheDocument();
    expect(saveIntegration).not.toHaveBeenCalled();

    type("serverUrlLabel", "https://tg.example.com/proxy/");
    submit("connect");

    await waitFor(() =>
      expect(saveIntegration).toHaveBeenCalledWith({
        kind: "create",
        json: {
          botToken: token,
          serverUrl: "https://tg.example.com/proxy",
          chatId: "-1001234567890",
          threadId: 42,
          chatLabel: undefined,
          disableLinkPreview: false,
          events: toChatEvents(),
        },
      }),
    );
  });

  it("edits a chat without resending the stored token or equivalent server URL", async () => {
    state.integration = connected;
    render(<TelegramIntegrationSettings projectId="project-1" />);
    type("serverUrlLabel", "https://tg.example.com/");
    type("chatIdLabel", "other-chat");
    submit("saveChanges");

    await waitFor(() =>
      expect(saveIntegration).toHaveBeenCalledWith({
        kind: "update",
        json: {
          botToken: undefined,
          chatId: "other-chat",
          threadId: 7,
          chatLabel: "Engineering",
          disableLinkPreview: false,
          events: toChatEvents(),
        },
      }),
    );
  });

  it("asks for the bot token before switching a connected integration to another server", async () => {
    state.integration = connected;
    render(<TelegramIntegrationSettings projectId="project-1" />);
    type("serverUrlLabel", "https://other.example.com");
    submit("saveChanges");

    expect(
      await screen.findByText(
        "settings:telegramIntegration.validation.botTokenRequiredForServer",
      ),
    ).toBeInTheDocument();
    expect(saveIntegration).not.toHaveBeenCalled();
  });

  it("binds a token rotation to the server displayed by a dirty form after a refetch", async () => {
    state.integration = connected;
    const { rerender } = render(
      <TelegramIntegrationSettings projectId="project-1" />,
    );
    type("botTokenLabel", token);

    state.integration = {
      ...connected,
      serverUrl: "https://other.example.com",
    };
    rerender(<TelegramIntegrationSettings projectId="project-1" />);
    expect(
      screen.getByLabelText("settings:telegramIntegration.serverUrlLabel"),
    ).toHaveValue(connected.serverUrl);
    submit("saveChanges");

    await waitFor(() =>
      expect(saveIntegration).toHaveBeenCalledWith({
        kind: "update",
        json: expect.objectContaining({
          botToken: token,
          expectedServerUrl: connected.serverUrl,
        }),
      }),
    );
    expect(saveIntegration.mock.calls[0][0].json).not.toHaveProperty(
      "serverUrl",
    );
  });

  it("goes back to the official server when the field is cleared", async () => {
    state.integration = connected;
    render(<TelegramIntegrationSettings projectId="project-1" />);
    type("serverUrlLabel", "");
    type("botTokenLabel", token);
    submit("saveChanges");

    await waitFor(() =>
      expect(saveIntegration).toHaveBeenCalledWith({
        kind: "update",
        json: expect.objectContaining({
          botToken: token,
          serverUrl: null,
          expectedServerUrl: connected.serverUrl,
        }),
      }),
    );
  });
});
