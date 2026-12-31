/** Only offer the in-app browser an explicit web URL with a visible destination. */
export function isDescriptionLink(href: string): boolean {
  if (!/^https?:\/\/[^/?#]/i.test(href) || /[\s\\\p{Cc}]/u.test(href))
    return false;
  try {
    const url = new URL(href);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}
