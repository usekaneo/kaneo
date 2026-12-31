import { isSmtpConfigured } from "@kaneo/email";
import { getSavedEmail } from "./get-saved-email";

export async function isEmailConfigured() {
  return isSmtpConfigured() || (await getSavedEmail()) !== null;
}
