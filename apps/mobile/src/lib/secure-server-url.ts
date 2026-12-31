/** Require TLS before passing an instance address to the native network stack. */
export function isSecureServerUrl(value: string): boolean {
  return /^https:\/\/[^/?#\s]+/i.test(value);
}
