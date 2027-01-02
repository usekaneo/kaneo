import { fetch } from "expo/fetch";

import { ApiError, credentialHeaders, httpMessage } from "./api/client";
import { clearAttachmentCache, deliverAttachment } from "./attachment-file";
import { i18n } from "./i18n";
import { sameImageOwner } from "./image-owner";
import { instanceAssetUrl } from "./instance-asset";
import { sessionStore, type Session } from "./session";

function attachmentFilename(disposition: string | null): string {
  const encoded = disposition?.match(
    /;\s*filename\*\s*=\s*UTF-8''([^;]+)/i,
  )?.[1];
  const plain = disposition?.match(/;\s*filename\s*=\s*(?:"([^"]*)"|([^;]+))/i);
  let filename = plain?.[1] ?? plain?.[2];
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded);
    } catch {
      // Keep the plain filename when the encoded name is invalid.
    }
  }
  const safe = filename?.replace(/[\\/\p{Cc}\p{Bidi_Control}]/gu, "_").trim();
  if (!safe || /^\.+$/.test(safe)) return "attachment";
  // Native filesystems limit a single path component in bytes.
  if (new TextEncoder().encode(safe).length > 255) {
    return "attachment" + (safe.match(/\.[a-z0-9]{1,16}$/i)?.[0] ?? "");
  }
  return safe;
}

// Native share sheets only accept one request at a time, even across comments.
let active: AbortController | undefined;

export function clearAttachmentDownloads() {
  active?.abort();
  active = undefined;
  clearAttachmentCache();
}

export async function shareAttachment(
  uri: string,
  session: Session,
): Promise<void> {
  const url = instanceAssetUrl(uri, session.serverUrl);
  if (!url) throw new ApiError(i18n.t("mobile:taskDetail.links.openFailed"));
  if (active || !sameImageOwner(session, sessionStore.get().session)) return;

  const controller = new AbortController();
  active = controller;
  const current = () =>
    !controller.signal.aborted &&
    sameImageOwner(session, sessionStore.get().session);
  try {
    const response = await fetch(url, {
      headers: {
        ...credentialHeaders(session),
        "Cache-Control": "no-cache, no-store",
      },
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    }).catch(() => {
      throw new ApiError(i18n.t("mobile:errors.unreachable"));
    });
    if (!current()) return;
    if (!response.ok) {
      throw new ApiError(httpMessage(response.status, null), response.status);
    }
    const disposition = response.headers.get("content-disposition");
    const type = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (
      response.status !== 200 ||
      response.redirected ||
      !response.body ||
      (!disposition && (type === "text/html" || type === "application/json"))
    ) {
      throw new ApiError(i18n.t("mobile:taskDetail.links.openFailed"));
    }
    await deliverAttachment(response, attachmentFilename(disposition), current);
  } catch (error) {
    if (!current()) return;
    if (error instanceof ApiError) throw error;
    throw new ApiError(i18n.t("mobile:taskDetail.links.openFailed"));
  } finally {
    controller.abort();
    if (active === controller) active = undefined;
  }
}
