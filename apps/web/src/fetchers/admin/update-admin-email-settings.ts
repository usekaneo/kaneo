import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { AdminEmailValues } from "./email-settings-types";

export async function updateAdminEmailSettings(json: AdminEmailValues) {
  const response = await client.admin.email.$put({ json });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
