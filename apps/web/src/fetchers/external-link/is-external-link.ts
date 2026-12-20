import type { ExternalLink } from "@/types/external-link";

export function isExternalLink(
  link: Pick<ExternalLink, "id" | "resourceType" | "url" | "title">,
) {
  return (
    typeof link.id === "string" &&
    typeof link.resourceType === "string" &&
    typeof link.url === "string" &&
    (link.title == null || typeof link.title === "string")
  );
}
