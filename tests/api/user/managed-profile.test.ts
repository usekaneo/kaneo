import { describe, expect, it } from "vite-plus/test";
import { buildAvatarUrl } from "../../../apps/api/src/user/avatar";
import {
  changesManagedProfile,
  planManagedProfileRefresh,
  type StoredProfile,
} from "../../../apps/api/src/user/managed-profile";

const upload = buildAvatarUrl("avatar-1");
const picture = "https://id.example.com/jane.png";

function stored(overrides: Partial<StoredProfile> = {}): StoredProfile {
  return { name: "Jane Doe", image: null, locale: "en-US", ...overrides };
}

describe("changesManagedProfile", () => {
  it("ignores fields the request leaves out", () => {
    expect(changesManagedProfile({ name: undefined }, stored(), ["name"])).toBe(
      false,
    );
  });
});

describe("planManagedProfileRefresh", () => {
  it("derives the managed name without changing picture or locale", () => {
    expect(
      planManagedProfileRefresh(
        { given_name: "Janet", family_name: "Doe", picture, locale: "de" },
        stored(),
        ["name"],
      ),
    ).toEqual({ update: { name: "Janet Doe" }, removeUploadedAvatar: false });
  });

  it("leaves an unchanged profile alone", () => {
    expect(
      planManagedProfileRefresh(
        { name: "Jane Doe", picture, locale: "en" },
        stored({ image: picture }),
        ["name", "image", "locale"],
      ),
    ).toEqual({ update: {}, removeUploadedAvatar: true });
  });

  it("keeps an upload when the provider picture URL is invalid", () => {
    expect(
      planManagedProfileRefresh(
        { picture: "not a url" },
        stored({ image: upload }),
        ["image"],
      ),
    ).toEqual({ update: {}, removeUploadedAvatar: false });
  });
});
