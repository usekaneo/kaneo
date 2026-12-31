import { expect, it } from "vite-plus/test";
import { parseApiError } from "./error-handler";

it("keeps internal details out of the displayed error while retaining the cause", () => {
  const error = new Error("Cannot read properties of undefined at TaskList");
  const result = parseApiError(error);

  expect(result.message).toBe("common:error.messages.unknown");
  expect(result.originalError).toBe(error);
});

it("distinguishes Safari network failures from CORS failures", () => {
  expect(parseApiError(new Error("Load failed")).type).toBe("network");
  expect(parseApiError(new Error("Failed to fetch")).type).toBe("cors");
});
