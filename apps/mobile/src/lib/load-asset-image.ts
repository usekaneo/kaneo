import { fetch } from "expo/fetch";

import { credentialHeaders } from "./api/client";
import { instanceAssetUrl } from "./instance-asset";
import type { Session } from "./session";

/** The WebView and native image cache only receive the pixels, never the session. */
export async function loadAssetImage(
  uri: string,
  session: Pick<Session, "serverUrl" | "credentialType" | "token"> | null,
  signal?: AbortSignal,
): Promise<string | null> {
  // Validate again here because the WebView can supply arbitrary input.
  if (!session || signal?.aborted) return null;
  const url = instanceAssetUrl(uri, session.serverUrl);
  if (!url) return null;
  try {
    const response = await fetch(url, {
      headers: {
        ...credentialHeaders(session),
        "Cache-Control": "no-cache, no-store",
      },
      credentials: "omit",
      redirect: "error",
      signal,
    });
    if (signal?.aborted || !response.ok || response.redirected) return null;
    const type = response.headers.get("content-type")?.split(";")[0].trim();
    if (
      !type ||
      !/^image\/(apng|avif|gif|heic|heif|jpe?g|png|webp)$/i.test(type)
    )
      return null;
    const blob = await response.blob();
    if (signal?.aborted) return null;
    const reader = new FileReader();
    const cancel = () => reader.abort();
    signal?.addEventListener("abort", cancel);
    return await new Promise<string | null>((resolve) => {
      reader.onabort = () => resolve(null);
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    }).finally(() => signal?.removeEventListener("abort", cancel));
  } catch {
    return null;
  }
}
