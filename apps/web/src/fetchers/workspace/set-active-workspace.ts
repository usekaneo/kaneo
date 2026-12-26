import { authClient } from "@/lib/auth-client";
import { HttpError } from "@/lib/http-error";

export async function setActiveWorkspace(organizationId: string) {
  const { error } = await authClient.organization.setActive({ organizationId });
  if (error)
    throw new HttpError(error.status, error.message || error.statusText);
}
