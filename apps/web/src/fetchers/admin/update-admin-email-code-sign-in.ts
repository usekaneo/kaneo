import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function updateAdminEmailCodeSignIn(enabled: boolean) {
  const response = await client.admin.email["code-sign-in"].$put({
    json: { enabled },
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
