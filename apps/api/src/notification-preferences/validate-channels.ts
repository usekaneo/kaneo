import { HTTPException } from "hono/http-exception";
import type { userNotificationPreferenceTable } from "../database/schema";
import { assertPublicWebhookDestination } from "../plugins/generic-webhook/config";
import type { UpdateNotificationPreferenceInput } from "./schema";

type SavedPreferences = typeof userNotificationPreferenceTable.$inferSelect;

async function validateDestination(url: string) {
  try {
    await assertPublicWebhookDestination(url);
  } catch (error) {
    throw new HTTPException(400, {
      message:
        error instanceof Error ? error.message : "Invalid notification URL",
    });
  }
}

// Omitted fields keep their saved values. A disabled channel contacts nothing,
// so its address is only checked when it changes. A disabled channel may also be
// disconnected by explicitly clearing its destination and credentials.
export async function validateChannels(
  patch: UpdateNotificationPreferenceInput,
  existing: SavedPreferences | undefined,
  emailAddress: string | null,
) {
  if (patch.emailEnabled && !emailAddress) {
    throw new HTTPException(400, {
      message: "Email notifications require an account email address",
    });
  }

  const next = { ...existing, ...patch };
  if (
    patch.ntfyEnabled ||
    patch.ntfyServerUrl !== undefined ||
    patch.ntfyTopic !== undefined ||
    patch.ntfyToken !== undefined
  ) {
    if (
      next.ntfyEnabled ||
      next.ntfyServerUrl ||
      next.ntfyTopic ||
      next.ntfyToken
    ) {
      if (!next.ntfyServerUrl || !next.ntfyTopic) {
        throw new HTTPException(400, {
          message: "ntfy requires a server URL and topic",
        });
      }
      if (next.ntfyEnabled || next.ntfyServerUrl !== existing?.ntfyServerUrl) {
        await validateDestination(next.ntfyServerUrl);
      }
    }
  }

  if (
    patch.gotifyEnabled ||
    patch.gotifyServerUrl !== undefined ||
    patch.gotifyToken !== undefined
  ) {
    if (next.gotifyEnabled || next.gotifyServerUrl || next.gotifyToken) {
      if (!next.gotifyServerUrl || !next.gotifyToken) {
        throw new HTTPException(400, {
          message: "Gotify requires a server URL and app token",
        });
      }
      if (
        next.gotifyEnabled ||
        next.gotifyServerUrl !== existing?.gotifyServerUrl
      ) {
        await validateDestination(next.gotifyServerUrl);
      }
    }
  }

  if (
    patch.webhookEnabled ||
    patch.webhookUrl !== undefined ||
    patch.webhookSecret !== undefined
  ) {
    if (next.webhookEnabled || next.webhookUrl || next.webhookSecret) {
      if (!next.webhookUrl) {
        throw new HTTPException(400, {
          message: "Webhook notifications require an endpoint URL",
        });
      }
      if (next.webhookEnabled || next.webhookUrl !== existing?.webhookUrl) {
        await validateDestination(next.webhookUrl);
      }
    }
  }
}
