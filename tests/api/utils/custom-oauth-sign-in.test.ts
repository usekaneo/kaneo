import { describe, expect, it } from "vite-plus/test";
import {
  rememberCustomOAuthProfile,
  runCustomOAuthCallback,
  takeCustomOAuthProfile,
} from "../../../apps/api/src/utils/custom-oauth-sign-in";

describe("custom OAuth sign-in profile", () => {
  it("keeps nothing outside a callback", () => {
    rememberCustomOAuthProfile({ sub: "sub-1" });
    expect(takeCustomOAuthProfile()).toBeUndefined();
  });

  it("hands each concurrent callback its own profile exactly once", async () => {
    const signIn = (sub: string) =>
      runCustomOAuthCallback(async () => {
        rememberCustomOAuthProfile({ sub });
        await Promise.resolve();
        return [takeCustomOAuthProfile(), takeCustomOAuthProfile()];
      });
    await expect(Promise.all([signIn("a"), signIn("b")])).resolves.toEqual([
      [{ sub: "a" }, undefined],
      [{ sub: "b" }, undefined],
    ]);
  });
});
