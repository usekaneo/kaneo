const ECHO_WINDOW_MS = 5000;

export function isOutboundStateEcho(
  metadata: Record<string, unknown>,
  state: string,
  updatedAt?: string,
) {
  const lastOutbound = metadata.lastOutboundStateSyncAt;
  return (
    metadata.state === state &&
    typeof lastOutbound === "number" &&
    Number.isFinite(lastOutbound) &&
    typeof updatedAt === "string" &&
    Math.abs(Date.parse(updatedAt) - lastOutbound) <= ECHO_WINDOW_MS
  );
}
