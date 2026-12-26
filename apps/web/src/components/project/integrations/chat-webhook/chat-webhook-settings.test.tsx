import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { toChatEvents } from "./chat-events";
import type { ChatWebhookIntegration } from "@/fetchers/chat-webhook-integration";
import type { ChatWebhookProvider } from "./chat-webhook-provider";
import {
  discordChatProvider,
  slackChatProvider,
} from "./chat-webhook-providers";
import { ChatWebhookSettings } from "./chat-webhook-settings";

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/toast", () => ({
  toast: { success: mocks.toastSuccess, error: vi.fn() },
}));

const slackUrl = "https://hooks.slack.com/services/T000/B000/XXXX";

const connectedIntegration: ChatWebhookIntegration = {
  id: "integration-1",
  projectId: "project-1",
  createdAt: "",
  updatedAt: "",
  maskedWebhookUrl: "****",
  channelName: "#launch",
  webhookConfigured: true,
  events: toChatEvents(),
  isActive: true,
};

const request = vi.fn<typeof fetch>();
function renderSettings(
  provider: ChatWebhookProvider,
  integration?: ChatWebhookIntegration,
) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
    },
  });
  const key = [`${provider.id}-integration`, "project-1"];
  if (integration !== undefined) client.setQueryData(key, integration);
  render(
    <QueryClientProvider client={client}>
      <ChatWebhookSettings projectId="project-1" provider={provider} />
    </QueryClientProvider>,
  );
}

function requestBody(method: string, provider = slackChatProvider) {
  const [url, options] = request.mock.calls[0];
  expect(String(url)).toMatch(
    new RegExp(`/api/${provider.id}-integration/project/project-1$`),
  );
  expect(options).toMatchObject({ method, credentials: "include" });
  return options?.body ? JSON.parse(String(options.body)) : undefined;
}

describe("ChatWebhookSettings", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", request);
    request
      .mockReset()
      .mockImplementation(async () => Response.json(connectedIntegration));
  });

  it("offers a retry instead of a new connection after a failed load", async () => {
    request.mockResolvedValueOnce(
      Response.json({ message: "Unavailable" }, { status: 503 }),
    );
    renderSettings(slackChatProvider);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    const retry = await screen.findByRole("button", {
      name: "settings:projectIntegrations.retry",
    });
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(retry);
    await screen.findByRole("switch");
    requestBody("GET");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("rejects a URL that does not belong to the provider", async () => {
    renderSettings(slackChatProvider, null);

    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.change(
      screen.getByLabelText("settings:chatIntegrations.webhookUrlLabel"),
      { target: { value: "https://discord.com/api/webhooks/1/abc" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "settings:slackIntegration.connect" }),
    );

    expect(
      await screen.findByText(
        "settings:slackIntegration.validation.webhookInvalid",
      ),
    ).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it("connects with the chosen events", async () => {
    renderSettings(slackChatProvider, null);

    fireEvent.change(
      screen.getByLabelText("settings:chatIntegrations.webhookUrlLabel"),
      { target: { value: ` ${slackUrl} ` } },
    );
    const events = within(
      screen.getByRole("group", { name: "settings:chatIntegrations.postWhen" }),
    );
    expect(
      events.getByRole("checkbox", {
        name: "settings:chatIntegrations.events.taskCreated",
      }),
    ).toBeChecked();
    const priority = events.getByRole("checkbox", {
      name: "settings:chatIntegrations.events.taskPriorityChanged",
    });
    expect(priority).not.toBeChecked();
    fireEvent.click(priority);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:slackIntegration.connect" }),
    );

    await screen.findByRole("switch");
    expect(requestBody("POST")).toEqual({
      webhookUrl: slackUrl,
      events: { ...toChatEvents(), taskPriorityChanged: true },
    });
  });

  it("keeps the saved URL when the field is left empty", async () => {
    renderSettings(slackChatProvider, connectedIntegration);

    const urlInput = screen.getByLabelText(
      "settings:chatIntegrations.webhookUrlLabel",
    );
    expect(urlInput).toHaveValue("");

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:chatIntegrations.saveChanges",
      }),
    );

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(requestBody("PATCH")).toEqual({
      channelName: "#launch",
      events: toChatEvents(),
    });
  });

  it("clears a replaced URL from the field after saving", async () => {
    renderSettings(slackChatProvider, connectedIntegration);

    const urlInput = screen.getByLabelText(
      "settings:chatIntegrations.webhookUrlLabel",
    );
    fireEvent.change(urlInput, { target: { value: slackUrl } });
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:chatIntegrations.saveChanges",
      }),
    );

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(requestBody("PATCH")).toMatchObject({ webhookUrl: slackUrl });
    await waitFor(() => expect(urlInput).toHaveValue(""));
  });

  it("pauses posting from the switch row", async () => {
    request.mockResolvedValueOnce(
      Response.json({ ...connectedIntegration, isActive: false }),
    );
    renderSettings(slackChatProvider, connectedIntegration);

    fireEvent.click(
      screen.getByRole("switch", {
        name: "settings:chatIntegrations.activeTitle",
      }),
    );

    await waitFor(() =>
      expect(screen.getByRole("switch")).toHaveAttribute(
        "aria-checked",
        "false",
      ),
    );
    expect(requestBody("PATCH")).toEqual({ isActive: false });
  });

  it("disconnects only after confirmation", async () => {
    renderSettings(slackChatProvider, connectedIntegration);

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:chatIntegrations.disconnect",
      }),
    );
    const dialog = await screen.findByRole("alertdialog");
    request
      .mockResolvedValueOnce(Response.json({ deleted: true }))
      .mockResolvedValueOnce(Response.json(null));
    expect(request).not.toHaveBeenCalled();

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "settings:chatIntegrations.disconnect",
      }),
    );

    await waitFor(() => expect(screen.queryByRole("switch")).toBeNull());
    requestBody("DELETE");
  });

  it("clears the Discord channel with null", async () => {
    renderSettings(discordChatProvider, connectedIntegration);

    fireEvent.change(
      screen.getByLabelText(/settings:chatIntegrations\.channelLabel/),
      { target: { value: "" } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:chatIntegrations.saveChanges",
      }),
    );

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(requestBody("PATCH", discordChatProvider)).toEqual({
      channelName: null,
      events: toChatEvents(),
    });
  });
});
