import { resolveApiBaseUrl } from "@kaneo/libs";

export function getApiUrl(path: string) {
  const base = resolveApiBaseUrl(import.meta.env.VITE_API_URL);
  return `${base}/${path.replace(/^\/+/, "")}`;
}
