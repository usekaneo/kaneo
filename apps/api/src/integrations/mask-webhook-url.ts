import { maskValue } from "./mask-value";

export function maskWebhookUrl(value: string): string {
  try {
    const url = new URL(value);
    const parts = url.pathname.split("/").filter(Boolean);
    const last = parts.pop();
    parts.push(maskValue(last) ?? "••••");
    return `${url.origin}/${parts.join("/")}`;
  } catch {
    return "Configured";
  }
}
