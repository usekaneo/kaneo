/** SigV4 and token dates have second precision. */
export function signingWindow(ttlSeconds: number) {
  const signingDate = new Date(Math.floor(Date.now() / 1000) * 1000);
  return {
    signingDate,
    expiresAt: new Date(signingDate.getTime() + ttlSeconds * 1000),
  };
}
