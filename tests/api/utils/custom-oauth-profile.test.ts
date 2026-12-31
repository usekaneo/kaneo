import { describe, expect, it } from "vite-plus/test";
import {
  isCustomOAuthEmailVerified,
  mapCustomOAuthProfileToUser,
  readCustomOAuthPicture,
} from "../../../apps/api/src/utils/custom-oauth-profile";

describe("mapCustomOAuthProfileToUser", () => {
  it("falls back to given and family name parts", () => {
    expect(
      mapCustomOAuthProfileToUser({
        given_name: "Jane",
        family_name: "Doe",
        preferred_username: "jdoe",
        email: "jane@example.com",
      }),
    ).toEqual({ name: "Jane Doe" });
  });

  it("falls back to preferred_username when name is missing", () => {
    expect(
      mapCustomOAuthProfileToUser({
        preferred_username: "jdoe",
        email: "jane@example.com",
      }),
    ).toEqual({ name: "jdoe" });
  });

  it("falls back to the email local part when no profile name is available", () => {
    expect(
      mapCustomOAuthProfileToUser({
        email: "jane@example.com",
      }),
    ).toEqual({ name: "jane" });
  });

  it("returns an empty mapping when no usable display value exists", () => {
    expect(mapCustomOAuthProfileToUser({ email: "" })).toEqual({});
  });

  it("prefers the provider name and leaves unmanaged fields alone", () => {
    expect(
      mapCustomOAuthProfileToUser(
        {
          name: "Jane Doe",
          given_name: "Other",
          preferred_username: "jdoe",
          picture: "https://id.example.com/jane.png",
          locale: "de",
        },
        ["name"],
      ),
    ).toEqual({ name: "Jane Doe", locale: "de" });
  });
});

describe("isCustomOAuthEmailVerified", () => {
  it.each([true, 1, "true", "1"])("accepts %o", (value) => {
    expect(isCustomOAuthEmailVerified({ xms_edov: value }, "xms_edov")).toBe(
      true,
    );
  });

  it.each([false, 0, "false", "0", "", null, undefined, ["true"], {}])(
    "rejects %o",
    (value) => {
      expect(isCustomOAuthEmailVerified({ xms_edov: value }, "xms_edov")).toBe(
        false,
      );
    },
  );
});

describe("readCustomOAuthPicture", () => {
  const pictureOfLength = (length: number) => {
    const base = "https://id.example.com/";
    return `${base}${"a".repeat(length - base.length)}`;
  };

  it.each([
    [" https:/api/auth/sign-out ", "https://api/auth/sign-out"],
    ["http:/path", "http://path/"],
    ["https:\\api/x", "https://api/x"],
  ])("stores %o as the absolute URL %o", (picture, expected) => {
    expect(readCustomOAuthPicture({ picture })).toBe(expected);
  });

  it("accepts up to 2048 characters", () => {
    const picture = pictureOfLength(2048);
    expect(readCustomOAuthPicture({ picture })).toBe(picture);
    expect(readCustomOAuthPicture({ picture: pictureOfLength(2049) })).toBe(
      null,
    );
  });

  it("measures the length of the URL it stores", () => {
    const picture = `https://id.example.com/${"a b".repeat(600)}`;
    expect(picture.length).toBeLessThanOrEqual(2048);
    expect(readCustomOAuthPicture({ picture })).toBeNull();
  });

  it.each([
    42,
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "/avatars/jane.png",
  ])("treats %o as absent", (picture) => {
    expect(readCustomOAuthPicture({ picture })).toBeNull();
  });
});
