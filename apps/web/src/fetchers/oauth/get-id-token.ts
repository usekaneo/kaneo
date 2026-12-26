import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function getIdToken() {
  const response = await client.oauth["id-token"].$get();

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  const data = await response.json();
  return data;
}
