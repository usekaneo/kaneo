import { HTTPException } from "hono/http-exception";
import {
  apiRouter,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireUserSession } from "../utils/require-user-session";
import getIdToken from "./controllers/get-id-token";
import { idTokenSchema } from "./response";

const getIdTokenRoute = createRoute({
  middleware: [requireUserSession] as const,
  method: "get",
  operationId: "getOAuthIdToken",
  path: "/id-token",
  tags: ["Authentication"],
  summary: "Get OAuth id token",
  description:
    "Get the ID token for the current user's custom OAuth logout. Requires a browser cookie session. Returns null when no custom OAuth account exists.",
  responses: {
    200: jsonResponse("The id_token if available", idTokenSchema),
    403: errorResponse("A browser cookie session is required"),
  },
});

const oauth = apiRouter().openapi(getIdTokenRoute, async (c) => {
  if (/^Bearer\b/i.test(c.req.header("authorization") ?? "")) {
    throw new HTTPException(403, {
      message: "A browser cookie session is required",
    });
  }
  return c.json(await getIdToken(c.get("userId")), 200);
});

export default oauth;
