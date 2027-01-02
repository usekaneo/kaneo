import { createHash, createHmac } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  assertProjectBackgroundKeyMatchesContext,
  getStorageConfig,
  assertTaskImageKeyMatchesContext,
  copyTaskAssetObject,
  createPrivateObjectDownloadUrl,
  createProjectBackgroundUploadUrl,
  createTaskImageUploadUrl,
  isStorageConfigured,
  validateProjectBackgroundUploadInput,
  validateTaskAssetUploadInput,
  verifyTaskAssetUpload,
} from "../../../apps/api/src/storage/s3";

// Recomputes the SigV4 query signature of a presigned PUT for a given Host, from
// the path and query exactly as they appear in the URL.
function presignedPutSignatureFor(
  uploadUrl: string,
  headers: { host: string; contentLength: number; contentType: string },
  secretAccessKey: string,
) {
  const afterScheme = uploadUrl.indexOf("//") + 2;
  const [path, query = ""] = uploadUrl
    .slice(uploadUrl.indexOf("/", afterScheme))
    .split("?");
  const params = new URLSearchParams(query);
  const canonicalQuery = query
    .split("&")
    .filter((pair) => !pair.startsWith("X-Amz-Signature="))
    .sort()
    .join("&");
  const canonicalHeaders = `content-length:${headers.contentLength}\ncontent-type:${headers.contentType}\nhost:${headers.host}\n`;
  const canonicalRequest = [
    "PUT",
    path,
    canonicalQuery,
    canonicalHeaders,
    params.get("X-Amz-SignedHeaders"),
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const amzDate = params.get("X-Amz-Date") ?? "";
  const scope = (params.get("X-Amz-Credential") ?? "").split("/").slice(1);
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope.join("/"),
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const signingKey = scope
    .slice(0, 4)
    .reduce<Buffer | string>(
      (key, part) => createHmac("sha256", key).update(part).digest(),
      `AWS4${secretAccessKey}`,
    );
  return createHmac("sha256", signingKey).update(stringToSign).digest("hex");
}

describe("S3 helpers", () => {
  beforeEach(() => {
    vi.stubEnv("LOCAL_STORAGE_PATH", undefined);
    vi.stubEnv("AZURE_STORAGE_CONTAINER_URL", undefined);
    vi.stubEnv("S3_ENDPOINT", "https://storage.example.test");
    vi.stubEnv("S3_BUCKET", "kaneo");
    vi.stubEnv("S3_ACCESS_KEY_ID", "test-access-key");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "test-secret-key");
    vi.stubEnv("S3_ACCESS_KEY_ID_FILE", undefined);
    vi.stubEnv("S3_SECRET_ACCESS_KEY_FILE", undefined);
    vi.stubEnv("S3_REGION", "us-east-1");
    vi.stubEnv("S3_FORCE_PATH_STYLE", undefined);
    vi.stubEnv("S3_KEY_PREFIX", undefined);
    vi.stubEnv("S3_MAX_IMAGE_UPLOAD_BYTES", undefined);
    vi.stubEnv("S3_PRESIGN_TTL_SECONDS", undefined);
    vi.stubEnv("S3_PRESIGNED_URL_ORIGIN", undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("binds project background upload URLs to the declared content length", async () => {
    vi.stubEnv("S3_KEY_PREFIX", "uploads");

    const upload = await createProjectBackgroundUploadUrl({
      workspaceId: "Workspace 1",
      projectId: "Project 1",
      contentType: "image/png",
      size: 12345,
    });

    expect(upload.key).toBe(
      `uploads/workspace/workspace-1/project/project-1/backgrounds/background-${upload.version}`,
    );
    expect(upload.version).toMatch(/^[a-z0-9]+$/);
    expect(upload.headers).toEqual({ "Content-Type": "image/png" });
    expect(
      new URL(upload.uploadUrl).searchParams.get("X-Amz-SignedHeaders"),
    ).toContain("content-length");
  });

  it("signs a no-store override into private download URLs", async () => {
    const { url } = await createPrivateObjectDownloadUrl("a.png", "a.png");

    expect(new URL(url).searchParams.get("response-cache-control")).toBe(
      "private, no-store",
    );
  });

  it("validates project background type and size", () => {
    vi.stubEnv("S3_MAX_IMAGE_UPLOAD_BYTES", "1048576");

    expect(() => validateProjectBackgroundUploadInput("", 10)).toThrow(
      "A valid content type is required.",
    );
    expect(() =>
      validateProjectBackgroundUploadInput("application/pdf", 10),
    ).toThrow('Unsupported content type "application/pdf"');
    expect(() => validateProjectBackgroundUploadInput("image/webp", 0)).toThrow(
      "Upload size must be greater than zero.",
    );
    expect(() =>
      validateProjectBackgroundUploadInput("image/webp", 1048577),
    ).toThrow("Upload exceeds the maximum upload size of 1MB.");
    expect(() =>
      validateProjectBackgroundUploadInput("IMAGE/WEBP", 1048576),
    ).not.toThrow();
  });

  it("only accepts the exact project background key and version", () => {
    vi.stubEnv("S3_KEY_PREFIX", "staging");

    const context = {
      workspaceId: "workspace-1",
      projectId: "project-1",
      version: "version-1",
    };
    const validKey =
      "staging/workspace/workspace-1/project/project-1/backgrounds/background-version-1";

    expect(assertProjectBackgroundKeyMatchesContext(validKey, context)).toBe(
      true,
    );
    expect(
      assertProjectBackgroundKeyMatchesContext(
        validKey.replace("project-1", "project-2"),
        context,
      ),
    ).toBe(false);
    expect(
      assertProjectBackgroundKeyMatchesContext(
        `${validKey}/../../project-2/background`,
        context,
      ),
    ).toBe(false);
    expect(
      assertProjectBackgroundKeyMatchesContext(
        validKey.replace("version-1", "version-2"),
        context,
      ),
    ).toBe(false);
  });

  it("requires the task prefix and rejects traversal past it", () => {
    vi.stubEnv("S3_KEY_PREFIX", "staging");
    const ctx = {
      workspaceId: "ws1",
      projectId: "p1",
      taskId: "t1",
      surface: "description" as const,
    };
    const folder = "workspace/ws1/project/p1/task/t1/descriptions";
    const prefix = `staging/${folder}`;

    expect(
      assertTaskImageKeyMatchesContext(`${folder}/image-1-abc.png`, ctx),
    ).toBe(false);

    expect(
      assertTaskImageKeyMatchesContext(`${prefix}/image-1-abc.png`, ctx),
    ).toBe(true);

    for (const suffix of [
      "../../../../../../workspace/victim/secret.png",
      "nested/deeper.png",
      "..%2Fescape.png",
      ".hidden",
      "back\\slash.png",
    ]) {
      expect(assertTaskImageKeyMatchesContext(`${prefix}/${suffix}`, ctx)).toBe(
        false,
      );
    }
  });

  it("validates upload size against the configured maximum", () => {
    vi.stubEnv("S3_MAX_IMAGE_UPLOAD_BYTES", "1048576");

    expect(() => validateTaskAssetUploadInput("", 10)).toThrow(
      "A valid content type is required.",
    );
    expect(() => validateTaskAssetUploadInput("image/png", 0)).toThrow(
      "Upload size must be a positive safe integer.",
    );
    expect(() =>
      validateTaskAssetUploadInput("image/png", 2 * 1024 * 1024),
    ).toThrow("Upload exceeds the maximum upload size of 1MB.");
    expect(() => validateTaskAssetUploadInput("image/png", 512)).not.toThrow();
  });

  it.each([0.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid byte length %s before signing",
    (size) => {
      expect(() => validateTaskAssetUploadInput("image/png", size)).toThrow(
        "Upload size must be a positive safe integer.",
      );
    },
  );

  it("signs a scoped comment key without hoisted checksum query params", async () => {
    vi.stubEnv("S3_PRESIGN_TTL_SECONDS", "0");
    const context = {
      workspaceId: "Workspace 1",
      projectId: "Project 2",
      taskId: "Task 3",
      surface: "comment" as const,
    };
    const upload = await createTaskImageUploadUrl({
      ...context,
      filename: "Sprint Plan Final!!.PNG",
      contentType: "image/png",
      size: 512,
    });

    expect(upload.key).toMatch(
      /^workspace\/workspace-1\/project\/project-2\/task\/task-3\/comments\/sprint-plan-final-\d+-[a-z0-9]+\.png$/,
    );
    expect(assertTaskImageKeyMatchesContext(upload.key, context)).toBe(true);
    const { origin, searchParams } = new URL(upload.uploadUrl);
    expect(origin).toBe("https://storage.example.test");
    expect(searchParams.get("X-Amz-Expires")).toBe("300");
    expect(searchParams.get("X-Amz-Credential")).toContain("test-access-key/");
    expect(searchParams.get("X-Amz-SignedHeaders")?.split(";")).toEqual(
      expect.arrayContaining(["content-length", "content-type", "host"]),
    );
    expect(upload.headers).not.toHaveProperty("Content-Length");
    expect(searchParams.has("x-amz-checksum-crc32")).toBe(false);
    expect(searchParams.has("x-amz-sdk-checksum-algorithm")).toBe(false);
  });

  it("hands out upload URLs on S3_PRESIGNED_URL_ORIGIN with the signed path and query", async () => {
    // No other test uses this region, so the cached S3 client is built from
    // this config.
    vi.stubEnv("S3_REGION", "eu-central-1");
    vi.stubEnv("S3_KEY_PREFIX", "uploads");
    vi.stubEnv("S3_PRESIGNED_URL_ORIGIN", "https://kaneo.example.test/");

    const task = await createTaskImageUploadUrl({
      workspaceId: "workspace-1",
      projectId: "project-1",
      taskId: "task-1",
      surface: "description",
      filename: "report.png",
      contentType: "image/png",
      size: 512,
    });
    const background = await createProjectBackgroundUploadUrl({
      workspaceId: "workspace-1",
      projectId: "project-1",
      contentType: "image/png",
      size: 512,
    });

    for (const upload of [task, background]) {
      const url = new URL(upload.uploadUrl);
      expect(url.origin).toBe("https://kaneo.example.test");
      expect(url.pathname).toBe(`/kaneo/${upload.key}`);
      // Still signed for S3_ENDPOINT: a proxy must send that Host to S3.
      const signedFor = (host: string) =>
        presignedPutSignatureFor(
          upload.uploadUrl,
          { host, contentLength: 512, contentType: "image/png" },
          "test-secret-key",
        );
      expect(url.searchParams.get("X-Amz-Signature")).toBe(
        signedFor("storage.example.test"),
      );
      expect(url.searchParams.get("X-Amz-Signature")).not.toBe(
        signedFor("kaneo.example.test"),
      );
    }
  });

  it("hands out download URLs on S3_PRESIGNED_URL_ORIGIN with the signed path and query", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 0, 2, 3, 4, 5));
    const direct = await createPrivateObjectDownloadUrl("a.png", "a.png");
    expect(direct.url).toMatch(
      /^https:\/\/storage\.example\.test\/kaneo\/a\.png\?.*X-Amz-Signature=/,
    );

    vi.stubEnv("S3_PRESIGNED_URL_ORIGIN", "https://kaneo.example.test/");
    const proxied = await createPrivateObjectDownloadUrl("a.png", "a.png");

    expect(proxied.url).toBe(
      direct.url.replace("//storage.example.test/", "//kaneo.example.test/"),
    );
  });

  it("refuses uploads, but keeps storage configured, when S3_PRESIGNED_URL_ORIGIN has a path", async () => {
    vi.stubEnv("S3_PRESIGNED_URL_ORIGIN", "https://kaneo.example.test/uploads");

    expect(isStorageConfigured()).toBe(true);
    await expect(
      createProjectBackgroundUploadUrl({
        workspaceId: "workspace-1",
        projectId: "project-1",
        contentType: "image/png",
        size: 512,
      }),
    ).rejects.toThrow("S3_PRESIGNED_URL_ORIGIN must be an origin");
  });

  it("logs a safe summary when an uploaded object cannot be verified", async () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValue(
        Object.assign(
          new Error("https://storage.example.test/kaneo?X-Amz-Signature=x"),
          { name: "InternalError", $metadata: { httpStatusCode: 500 } },
        ) as never,
      );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      verifyTaskAssetUpload("workspace/w1/project/p1/task/t1/a.png", {
        size: 12,
        contentType: "image/png",
      }),
    ).rejects.toThrow("Unable to verify uploaded object.");

    expect(send).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith("Unable to verify uploaded object:", {
      name: "InternalError",
      status: 500,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("X-Amz-Signature");
  });

  it("accepts an upload that storage refuses for a moment after the PUT", async () => {
    const forbidden = Object.assign(new Error("UnknownError"), {
      $metadata: { httpStatusCode: 403 },
    });
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValueOnce(forbidden as never)
      .mockRejectedValueOnce(forbidden as never)
      .mockResolvedValue({
        ContentLength: 12,
        ContentType: "image/png",
      } as never);

    vi.useFakeTimers();
    try {
      const verified = verifyTaskAssetUpload(
        "workspace/w1/project/p1/task/t1/a.png",
        { size: 12, contentType: "image/png" },
      );
      await vi.runAllTimersAsync();

      await expect(verified).resolves.toEqual({
        size: 12,
        contentType: "image/png",
      });
      expect(send).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("copies a stored object into the destination task prefix", async () => {
    vi.stubEnv("S3_KEY_PREFIX", "prod/kaneo-assets///");

    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockResolvedValue(undefined as never);

    const key = await copyTaskAssetObject({
      sourceKey: "workspace/w1/project/p1/task/t1/descriptions/report.png",
      destination: {
        workspaceId: "workspace-1",
        projectId: "project-1",
        taskId: "task-2",
        surface: "description",
        filename: "report.png",
        contentType: "image/png",
      },
    });

    expect(key).toMatch(
      /^prod\/kaneo-assets\/workspace\/workspace-1\/project\/project-1\/task\/task-2\/descriptions\/report-\d+-[a-z0-9]+\.png$/,
    );

    expect(send.mock.calls[0]?.[0].input).toMatchObject({
      Bucket: "kaneo",
      CopySource:
        "kaneo/workspace/w1/project/p1/task/t1/descriptions/report.png",
      Key: key,
    });
  });

  it("refuses either incomplete S3 credential pair", () => {
    vi.stubEnv("S3_SECRET_ACCESS_KEY", undefined);
    expect(() => getStorageConfig()).toThrow(/Incomplete S3 credentials/);

    vi.stubEnv("S3_ACCESS_KEY_ID", undefined);
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "test-secret-key");
    expect(() => getStorageConfig()).toThrow(/Incomplete S3 credentials/);
  });

  it("getStorageConfig throws when endpoint or bucket is missing", () => {
    vi.stubEnv("S3_ENDPOINT", undefined);
    vi.stubEnv("S3_BUCKET", undefined);

    expect(() => getStorageConfig()).toThrow(/S3 uploads are not configured/);
  });

  it("signs presigned URLs using ambient credentials when S3 keys are unset", async () => {
    const ambientAccessKeyId = `test-ambient-key-${Date.now()}`;
    const ambientSecretAccessKey = `test-ambient-secret-${Date.now()}`;

    vi.stubEnv("S3_ACCESS_KEY_ID", undefined);
    vi.stubEnv("S3_SECRET_ACCESS_KEY", undefined);
    vi.stubEnv("AWS_SESSION_TOKEN", undefined);
    vi.stubEnv("S3_ENDPOINT", "https://s3.us-east-1.amazonaws.com");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "false");
    vi.stubEnv("AWS_ACCESS_KEY_ID", ambientAccessKeyId);
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", ambientSecretAccessKey);

    const upload = await createTaskImageUploadUrl({
      workspaceId: "workspace-1",
      projectId: "project-1",
      taskId: "task-1",
      surface: "description",
      filename: "report.png",
      contentType: "image/png",
      size: 512,
    });

    const searchParams = new URL(upload.uploadUrl).searchParams;
    expect(searchParams.get("X-Amz-Credential")).toContain(ambientAccessKeyId);
    expect(searchParams.has("X-Amz-Signature")).toBe(true);
  });
});

vi.mock("../../../apps/api/src/database", () => ({ default: {} }));

const { contentReferencesAsset, extractAssetIds } =
  await import("../../../apps/api/src/storage/cleanup-assets");

describe("extractAssetIds", () => {
  it("extracts asset IDs from content with /api/asset/ URLs", () => {
    const content =
      '<p>Hello <img src="http://localhost:1337/api/asset/abc123" /> world <img src="/api/asset/def456" /></p>';
    const ids = extractAssetIds(content);
    expect(ids).toEqual(new Set(["abc123", "def456"]));
  });

  it("does not treat asset ID prefixes as references", () => {
    expect(contentReferencesAsset("/api/asset/abc123xyz", "abc123")).toBe(
      false,
    );
    expect(contentReferencesAsset("/api/asset/abc123", "abc123")).toBe(true);
  });
});
