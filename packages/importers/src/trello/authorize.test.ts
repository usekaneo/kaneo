import { describe, expect, it } from "vite-plus/test";
import { trelloAuthorizeUrl } from "./authorize.js";

describe("trelloAuthorizeUrl", () => {
  it("asks for a read-only, one day token for Kaneo", () => {
    expect(trelloAuthorizeUrl(" a&b ")).toBe(
      "https://trello.com/1/authorize?expiration=1day&scope=read&response_type=token&name=Kaneo&key=a%26b",
    );
  });
});
