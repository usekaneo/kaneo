import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function deleteAdminEmailSettings() {
  const response = await client.admin.email.$delete();
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
