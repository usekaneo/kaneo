import i18n from "i18next";
import { describe, expect, it, vi } from "vite-plus/test";
import { HttpError, isUnauthorizedError } from "./http-error";
import { isWorkspaceArchivedError } from "./is-workspace-archived-error";

vi.mock("i18next", async (importOriginal) => {
  const { default: i18next } = await importOriginal<typeof import("i18next")>();
  const instance = i18next.createInstance();
  await instance.init({ lng: "en-US", resources: {} });
  return { default: instance };
});

describe("isUnauthorizedError", () => {
  it("recognizes session expiry even across prototypes", () => {
    expect(isUnauthorizedError({ name: "HttpError", status: 401 })).toBe(true);
    expect(isUnauthorizedError({ status: 401 })).toBe(false);
  });

  it("does not sign the user out for an invalid login", () => {
    const error = new HttpError(401, "Invalid login", {
      code: "INVALID_EMAIL_OR_PASSWORD",
    });
    expect(isUnauthorizedError(error)).toBe(false);
  });
});

describe("HttpError.fromResponse", () => {
  it("distinguishes missing permissions from an archived workspace on a 403", async () => {
    const error = await HttpError.fromResponse(
      Response.json(
        {
          message: "Forbidden",
          code: "MISSING_PERMISSION",
          missingPermissions: ["task:update"],
        },
        { status: 403 },
      ),
    );

    expect(error).toMatchObject({
      status: 403,
      message: "Forbidden",
      code: "MISSING_PERMISSION",
      missingPermissions: ["task:update"],
    });
    expect(isWorkspaceArchivedError(error)).toBe(false);

    const archived = await HttpError.fromResponse(
      Response.json(
        { message: "Forbidden", code: "WORKSPACE_ARCHIVED" },
        { status: 403 },
      ),
    );
    expect(isWorkspaceArchivedError(archived)).toBe(true);
  });

  it("keeps validation issues", async () => {
    const error = await HttpError.fromResponse(
      Response.json(
        {
          message: "title: Required",
          code: "VALIDATION_ERROR",
          issues: [
            { path: "body.title", message: "Required" },
            { path: "body.priority", message: "Invalid option" },
          ],
        },
        { status: 400 },
      ),
    );

    expect(error.message).toBe("title: Required");
    expect(error.issues).toEqual([
      { path: "body.title", message: "Required" },
      { path: "body.priority", message: "Invalid option" },
    ]);
  });

  it("falls back to a text body from an older API", async () => {
    const error = await HttpError.fromResponse(
      new Response("Task not found", { status: 404 }),
    );

    expect(error.status).toBe(404);
    expect(error.message).toBe("Task not found");
    expect(isUnauthorizedError(error)).toBe(false);
    expect(error.code).toBeUndefined();
  });

  it("reads legacy error-only JSON without exposing malformed details", async () => {
    const error = await HttpError.fromResponse(
      Response.json(
        {
          error: "Integration not found",
          code: 3,
          issues: [{ path: 1 }],
          missingPermissions: [true],
        },
        { status: 404 },
      ),
    );

    expect(error.message).toBe("Integration not found");
    expect(error.code).toBeUndefined();
    expect(error.issues).toBeUndefined();
    expect(error.missingPermissions).toBeUndefined();
  });

  it("treats an unreadable body as empty", async () => {
    const error = await HttpError.fromResponse({
      status: 500,
      text: () => Promise.reject(new Error("aborted")),
    });

    expect(error.status).toBe(500);
    expect(error.message).toBe("Server error. Please try again later.");
  });

  it("keeps the code when the JSON message is blank", async () => {
    const error = await HttpError.fromResponse(
      Response.json({ message: "  ", code: "CONFLICT" }, { status: 409 }),
    );

    expect(error.message).toBe("An unexpected error occurred.");
    expect(error.code).toBe("CONFLICT");
  });

  it("uses the loaded translation once resources are available", async () => {
    i18n.addResourceBundle("en-US", "common", {
      error: { messages: { server: "Translated server error" } },
    });
    try {
      const error = await HttpError.fromResponse(
        new Response(null, { status: 503 }),
      );

      expect(error.message).toBe("Translated server error");
    } finally {
      i18n.removeResourceBundle("en-US", "common");
    }
  });
});
