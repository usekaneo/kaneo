import { Effect, Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { NotSignedIn, SessionExpired } from "../errors/errors.js";
import { optionalSection } from "./section-result.js";

describe("optionalSection", () => {
  it("lets sign-in failures through", async () => {
    const apiUrl = "https://kaneo.test";
    for (const error of [
      new NotSignedIn({ apiUrl }),
      new SessionExpired({ apiUrl }),
    ]) {
      const section = optionalSection(Effect.fail(error));
      expect(await Effect.runPromise(Effect.result(section))).toEqual(
        Result.fail(error),
      );
    }
  });
});
