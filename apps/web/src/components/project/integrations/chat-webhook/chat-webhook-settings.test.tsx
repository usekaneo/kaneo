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
  toastError: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: mocks.toastError },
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

  it("requires a URL before connecting with the chosen events", async () => {
    renderSettings(slackChatProvider, null);

    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "settings:slackIntegration.connect" }),
    );

    expect(
      await screen.findByText(
        "settings:slackIntegration.validation.webhookInvalid",
      ),
    ).toBeTruthy();
    expect(request).not.toHaveBeenCalled();

    fireEvent.change(
      screen.getByLabelText("settings:chatIntegrations.webhookUrlLabel"),
      { target: { value: ` ${slackUrl} ` } },
    );
    const events = within(
      screen.getByRole("group", { name: "settings:chatIntegrations.postWhen" }),
    );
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
      events: {
        ...toChatEvents(),
        taskCreated: true,
        taskPriorityChanged: true,
      },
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

    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(requestBody("PATCH")).toEqual({
      channelName: "#launch",
      events: toChatEvents(),
    });
  });

  it("rejects a different provider and clears the replacement after saving", async () => {
    renderSettings(slackChatProvider, connectedIntegration);

    const urlInput = screen.getByLabelText(
      "settings:chatIntegrations.webhookUrlLabel",
    );
    const save = screen.getByRole("button", {
      name: "settings:chatIntegrations.saveChanges",
    });
    fireEvent.change(urlInput, {
      target: { value: "https://discord.com/api/webhooks/1/abc" },
    });
    fireEvent.click(save);
    await screen.findByText(
      "settings:slackIntegration.validation.webhookInvalid",
    );
    expect(request).not.toHaveBeenCalled();

    fireEvent.change(urlInput, { target: { value: slackUrl } });
    fireEvent.click(save);

    await waitFor(() => expect(urlInput).toHaveValue(""));
    expect(requestBody("PATCH")).toMatchObject({ webhookUrl: slackUrl });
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

  it("requires confirmation and keeps the dialog open to retry a failed disconnect", async () => {
    renderSettings(slackChatProvider, connectedIntegration);

    const disconnect = { name: "settings:chatIntegrations.disconnect" };
    fireEvent.click(screen.getByRole("button", disconnect));
    const dialog = await screen.findByRole("alertdialog");
    request
      .mockResolvedValueOnce(
        Response.json({ message: "Unavailable" }, { status: 503 }),
      )
      .mockResolvedValueOnce(Response.json({ deleted: true }))
      .mockResolvedValueOnce(Response.json(null));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", disconnect));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledOnce());
    requestBody("DELETE");

    request.mockClear();
    const retry = await within(screen.getByRole("alertdialog")).findByRole(
      "button",
      disconnect,
    );
    fireEvent.click(retry);
    await screen.findByRole("button", {
      name: "settings:slackIntegration.connect",
    });
    expect(screen.queryByRole("switch")).toBeNull();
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

    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(requestBody("PATCH", discordChatProvider)).toEqual({
      channelName: null,
      events: toChatEvents(),
    });
  });
});
