import { lookup } from "node:dns/promises";
import net from "node:net";
import {
  isDisallowedAddress,
  privateDestinationsAllowed,
} from "../utils/assert-public-destination";

export class SmtpAddressError extends Error {
  // nodemailer's category, so delivery logs and status checks stay readable.
  readonly code = "EDNS";

  constructor(readonly reason: "not_found" | "not_public") {
    super(`SMTP host is ${reason.replace("_", " ")}`);
  }
}

/**
 * The address to connect to for an SMTP host an administrator saved. Connecting
 * to the checked address stops DNS from pointing the host at a private service
 * between the check and the connection.
 */
export async function resolveSmtpAddress(host: string): Promise<string> {
  if (privateDestinationsAllowed()) return host;
  const addresses = net.isIP(host)
    ? [host]
    : await lookup(host, { all: true, verbatim: true }).then(
        (entries) => entries.map((entry) => entry.address),
        () => [],
      );
  if (addresses.some(isDisallowedAddress)) {
    throw new SmtpAddressError("not_public");
  }
  const address = addresses.find((item) => net.isIPv4(item)) ?? addresses[0];
  if (!address) throw new SmtpAddressError("not_found");
  return address;
}
