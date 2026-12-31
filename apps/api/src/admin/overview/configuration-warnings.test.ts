import { describe, expect, it } from "vite-plus/test";
import { storageFailureStatus } from "../system/probe-storage";
import { configurationWarnings } from "./configuration-warnings";

type Services = Parameters<typeof configurationWarnings>[0];

function storageWarnings(httpStatusCode: number) {
  const status = storageFailureStatus({ $metadata: { httpStatusCode } });
  const services = {
    email: { configured: true, status: "ok" },
    redis: { status: "not_configured" },
    storage: { configured: true, status, errorCode: `HTTP_${httpStatusCode}` },
  } as unknown as Services;
  return { status, warnings: configurationWarnings(services, false, 2) };
}

describe("configurationWarnings", () => {
  it("keeps upload-only storage warnings off the overview", () => {
    expect(storageWarnings(403)).toEqual({ status: "warning", warnings: [] });
  });

  it("warns about a missing bucket", () => {
    expect(storageWarnings(404)).toEqual({
      status: "down",
      warnings: ["storage_unreachable"],
    });
  });
});
