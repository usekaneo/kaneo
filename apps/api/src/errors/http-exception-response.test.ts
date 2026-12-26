import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vite-plus/test";
import { httpExceptionResponse } from "./http-exception-response";

describe("httpExceptionResponse", () => {
  it("standardizes a JSON response that carries a message", async () => {
    const response = await httpExceptionResponse(
      new HTTPException(400, {
        res: Response.json(
          { message: "Use the comment endpoint" },
          { status: 400 },
        ),
      }),
    );

    expect(await response.json()).toEqual({
      message: "Use the comment endpoint",
      code: "BAD_REQUEST",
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

    expect(response).toBe(original);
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
