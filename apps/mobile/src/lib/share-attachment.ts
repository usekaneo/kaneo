import { Directory, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { fetch } from "expo/fetch";

import { ApiError, credentialHeaders } from "./api/client";
import { i18n } from "./i18n";
import { instanceAssetUrl } from "./instance-asset";
import type { Session } from "./session";

function attachmentFilename(disposition: string | null): string {
  const encoded = disposition?.match(/;\s*filename\*=UTF-8''([^;]+)/i)?.[1];
  let filename = disposition?.match(/;\s*filename="([^"]*)"/i)?.[1];
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded);
    } catch {
      // Keep the plain filename when the encoded name is invalid.
    }
  }
  const safe = filename?.replace(/[\\/\p{Cc}]/gu, "_").trim();
  return safe && !/^\.+$/.test(safe) ? safe : "attachment";
}

export async function shareAttachment(
  uri: string,
  session: Pick<Session, "serverUrl" | "credentialType" | "token">,
): Promise<void> {
  const url = instanceAssetUrl(uri, session.serverUrl);
  if (!url) throw new ApiError(i18n.t("mobile:common.somethingWrong"));

  const response = await fetch(url, {
    headers: {
      ...credentialHeaders(session),
      "Cache-Control": "no-cache, no-store",
    },
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok || response.redirected || !response.body) {
    await response.body?.cancel();
    throw new ApiError(
      i18n.t("mobile:errors.requestFailed", { status: response.status }),
      response.status,
    );
  }

  const directory = new Directory(
    Paths.cache,
    `kaneo-attachment-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  directory.create();
  try {
    const filename = attachmentFilename(
      response.headers.get("content-disposition"),
    );
    const mimeType = response.headers.get("content-type")?.split(";")[0];
    const file = directory.createFile(filename, null);
    await response.body.pipeTo(file.writableStream());
    // Keep the cached file because the receiving app may read it after handoff.
    await shareAsync(file.uri, { mimeType });
  } catch (error) {
    if (directory.exists) directory.delete();
    throw error;
  }
}
