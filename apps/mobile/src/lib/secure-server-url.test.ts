import { describe, expect, it } from "vite-plus/test";
import { isSecureServerUrl } from "./secure-server-url";

describe("mobile server transport", () => {
  it.each(["https://cloud.kaneo.app", "https://kaneo.local:1337"])(
    "allows HTTPS servers at %s",
    (url) => expect(isSecureServerUrl(url)).toBe(true),
  );

  it.each(["http://kaneo.local", "http://192.168.1.20:1337", "kaneo.local"])(
    "rejects insecure or invalid server URLs such as %s",
    (url) => expect(isSecureServerUrl(url)).toBe(false),
  );
});
