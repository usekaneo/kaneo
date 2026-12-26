import { authClient } from "@/lib/auth-client";
import { HttpError } from "@/lib/http-error";

export default async function getWorkspaces() {
  const { data, error } = await authClient.organization.list();

  if (error)
    throw new HttpError(error.status, error.message || error.statusText);

  return data;
}
