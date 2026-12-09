import { credentialHeaders } from "./api/client";
import type { Session } from "./session";

type ImageSession = Pick<Session, "serverUrl" | "credentialType" | "token">;

/** Credentials go only to the instance's asset route, never to other routes or hosts. */
export function imageSource(uri: string, session: ImageSession | null) {
  if (!session) return { uri };
  const base = session.serverUrl.replace(/\/+$/, "");
  if (!uri.startsWith(`${base}/api/asset/`)) return { uri };
  return { uri, headers: credentialHeaders(session) };
}

export async function loadImageDataUri(
  uri: string,
  session: ImageSession | null,
): Promise<string | null> {
  const source = imageSource(uri, session);
  if (!source.headers) return null;
  const response = await fetch(source.uri, { headers: source.headers });
  if (!response.ok) return null;
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
