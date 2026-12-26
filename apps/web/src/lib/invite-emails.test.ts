import { expect, it } from "vite-plus/test";
import { parseInviteEmails } from "./invite-emails";

it("reports malformed addresses at their original positions across gaps", () => {
  expect(parseInviteEmails(["a@example.com", "", "nope"])).toEqual({
    ok: false,
    invalidIndexes: [2],
  });
});
