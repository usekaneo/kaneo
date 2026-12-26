import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vite-plus/test";
import { httpExceptionResponse } from "./http-exception-response";

describe("httpExceptionResponse", () => {
  it("standardizes a JSON response that carries a message", async () => {
    const response = await httpExceptionResponse(
      new HTTPException(403, {
        res: Response.json({ message: "Access denied" }, { status: 403 }),
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      message: "Access denied",
      code: "FORBIDDEN",
    });
  });

  it("passes an OAuth error response through untouched", async () => {
    const original = Response.json(
      { error: "temporarily_unavailable", error_description: "Retry later" },
      { status: 429, headers: { "Retry-After": "60" } },
    );
    const response = await httpExceptionResponse(
      new HTTPException(429, { res: original }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(await response.json()).toEqual({
      error: "temporarily_unavailable",
      error_description: "Retry later",
    });
  });

  it("falls back to a generic message for an empty body", async () => {
    const response = await httpExceptionResponse(
      new HTTPException(418, { res: new Response(null, { status: 418 }) }),
    );

    expect(await response.json()).toEqual({
      message: "Request failed",
      code: "HTTP_418",
    });
  });
});
