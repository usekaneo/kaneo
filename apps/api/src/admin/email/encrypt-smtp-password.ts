import { encryptPlaintext } from "../../notification-preferences/secrets";
import { assertCanStoreSecrets } from "../assert-can-store-secrets";

export function encryptSmtpPassword(password: string) {
  assertCanStoreSecrets();
  return encryptPlaintext(password);
}
