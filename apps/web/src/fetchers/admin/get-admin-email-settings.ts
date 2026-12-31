import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function getAdminEmailSettings() {
  const response = await client.admin.email.$get();
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
