export type LimitKind = "rate" | "quota" | "unknown";

// A proxy can return headers immediately but leave the 429 body open.
// Cancelling a pending read also returns done, but its prefix is not a message.
async function limitMessage(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, 250);
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (timedOut) return "";
      if (done) return (text + decoder.decode()).trim();
      size += value.byteLength;
      if (size > 4096) {
        void reader.cancel().catch(() => {});
        return "";
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function limitKind(response: Response): Promise<LimitKind> {
  const text = await limitMessage(response);
  let message: unknown = text;
  try {
    message = JSON.parse(text)?.message;
  } catch {
    // Older servers can return a plain-text denial.
  }
  if (message === "API key usage limit exceeded") return "quota";
  // Better Auth marks its own throttling with X-Retry-After. The key's
  // X-RateLimit window can be empty even when a usage quota caused the 429.
  if (
    message === "Rate limit exceeded" ||
    response.headers.has("X-Retry-After")
  )
    return "rate";
  return "unknown";
}
