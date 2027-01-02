import { Readable } from "node:stream";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createId } from "@paralleldrive/cuid2";
import { config } from "dotenv-mono";
import { resolveFileSecret } from "../utils/file-secret";
import { buildContentDisposition } from "../utils/content-disposition";
import { describeStorageError } from "./describe-storage-error";
import {
  headUploadedObject,
  isMissingObjectError,
} from "./head-uploaded-object";
import { getObjectStore } from "./object-store";
import { withPresignedUrlOrigin } from "./presigned-url-origin";
import { proxiedBackend } from "./proxied-backend";
import { signingWindow } from "./signing-window";
import type {
  AssetObject,
  ObjectInfo,
  StorageBackend,
} from "./storage-backend";

config();

const DEFAULT_MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const DEFAULT_PRESIGN_TTL_SECONDS = 300;

const allowedImageMimeTypes = new Set([
  "image/apng",
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export function isImageContentType(contentType: string) {
  return allowedImageMimeTypes.has(contentType.toLowerCase());
}

type UploadSurface = "description" | "comment";

type StorageConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl?: string;
  presignedUrlOrigin?: string;
  forcePathStyle: boolean;
};

type TaskImageUploadContext = {
  workspaceId: string;
  projectId: string;
  taskId: string;
  surface: UploadSurface;
  filename: string;
  contentType: string;
  replacement?: { attachmentId: string; version: string };
};

type ProjectBackgroundUploadContext = {
  workspaceId: string;
  projectId: string;
  contentType: string;
  size: number;
};

let clientCache:
  | {
      cacheKey: string;
      client: S3Client;
    }
  | undefined;

function env(name: string) {
  return process.env[name]?.trim() || "";
}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (value === undefined || value.trim() === "") return fallback;
  return value.trim().toLowerCase() === "true";
}

function parsePositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value?.trim() || "", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

/**
 * Resolves static S3 credentials from the access key pair.
 *
 * Returns the explicit credentials only when BOTH the access key id and secret
 * are provided. When neither is set, returns `undefined` so the AWS SDK falls
 * back to its default credential provider chain (EC2 instance profile, ECS task
 * role, EKS IRSA, environment variables, or shared config), enabling
 * IAM-role-based access without static keys.
 *
 * Throws when exactly one of the two is set, since that is almost always a
 * misconfiguration rather than an intentional fallback.
 */
function resolveS3Credentials(
  accessKeyId: string,
  secretAccessKey: string,
): { accessKeyId: string; secretAccessKey: string } | undefined {
  const hasAccessKeyId = Boolean(accessKeyId);
  const hasSecretAccessKey = Boolean(secretAccessKey);

  if (hasAccessKeyId !== hasSecretAccessKey) {
    throw new Error(
      "Incomplete S3 credentials. Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither to use the default AWS credential provider chain (IAM role / IRSA / environment).",
    );
  }

  if (hasAccessKeyId && hasSecretAccessKey) {
    return { accessKeyId, secretAccessKey };
  }

  return undefined;
}

// Upload routes return this error to clients, so keep the file path out of it.
function storageSecret(name: string) {
  try {
    return resolveFileSecret(name)?.trim() || "";
  } catch {
    throw new Error(`S3 uploads are not configured. ${name}_FILE is invalid.`);
  }
}

function getPresignTtlSeconds() {
  return parsePositiveInt(
    process.env.S3_PRESIGN_TTL_SECONDS,
    DEFAULT_PRESIGN_TTL_SECONDS,
  );
}

export function getStorageConfig(): StorageConfig {
  const endpoint = env("S3_ENDPOINT");
  const bucket = env("S3_BUCKET");
  if (!endpoint || !bucket) {
    throw new Error(
      "S3 uploads are not configured. Set S3_ENDPOINT and S3_BUCKET (and either both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither to use the default AWS credential provider chain / IAM role).",
    );
  }

  const accessKeyId = storageSecret("S3_ACCESS_KEY_ID");
  const secretAccessKey = storageSecret("S3_SECRET_ACCESS_KEY");

  // Validate the access key pair early so misconfiguration surfaces here rather
  // than as an opaque signing error later.
  resolveS3Credentials(accessKeyId, secretAccessKey);

  return {
    endpoint,
    region: env("S3_REGION") || "us-east-1",
    bucket,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl: env("S3_PUBLIC_BASE_URL") || undefined,
    presignedUrlOrigin: env("S3_PRESIGNED_URL_ORIGIN") || undefined,
    forcePathStyle: parseBoolean(process.env.S3_FORCE_PATH_STYLE, true),
  };
}

function getMaxImageUploadBytes() {
  return parsePositiveInt(
    process.env.S3_MAX_IMAGE_UPLOAD_BYTES,
    DEFAULT_MAX_IMAGE_UPLOAD_BYTES,
  );
}

function getClient(config: StorageConfig) {
  const cacheKey = JSON.stringify({
    endpoint: config.endpoint,
    region: config.region,
    accessKeyId: config.accessKeyId,
    bucket: config.bucket,
    forcePathStyle: config.forcePathStyle,
  });

  if (clientCache?.cacheKey === cacheKey) {
    return clientCache.client;
  }

  const clientConfig: S3ClientConfig = {
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    // Avoid auto-injecting checksum params for presigned PUT URLs. Some
    // S3-compatible providers (e.g. Garage/R2) reject mismatched hoisted CRCs.
    requestChecksumCalculation: "WHEN_REQUIRED",
  };

  const credentials = resolveS3Credentials(
    config.accessKeyId,
    config.secretAccessKey,
  );

  // Only pin explicit credentials when both keys are provided. Otherwise leave
  // `credentials` unset so the AWS SDK resolves them from its default provider
  // chain (EC2 instance profile, ECS task role, EKS IRSA, env, shared config),
  // which is how IAM-role-based access works.
  if (credentials) {
    clientConfig.credentials = credentials;
  }

  const client = new S3Client(clientConfig);
  clientCache = { cacheKey, client };
  return client;
}

function s3Backend(config: StorageConfig): StorageBackend {
  const client = getClient(config);
  const Bucket = config.bucket;

  return {
    async createUpload({ key, contentType, size }) {
      const command = new PutObjectCommand({
        Bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      });
      const expiresIn = getPresignTtlSeconds();
      const { signingDate, expiresAt } = signingWindow(expiresIn);
      const uploadUrl = await getSignedUrl(client, command, {
        expiresIn,
        signingDate,
        signableHeaders: new Set(["content-length", "content-type"]),
      });
      return {
        uploadUrl: withPresignedUrlOrigin(uploadUrl, config.presignedUrlOrigin),
        // The browser supplies Content-Length from the File body. It is signed,
        // but must not be set by JS because it is a forbidden request header.
        headers: { "Content-Type": contentType },
        // Temporary credentials may expire sooner.
        expiresAt: expiresAt.toISOString(),
      };
    },
    async createDownload({ key, filename }) {
      const command = new GetObjectCommand({
        Bucket,
        Key: key,
        ResponseContentDisposition: buildContentDisposition(filename, false),
        // A CDN in front of storage would otherwise serve it past expiry and deletion.
        ResponseCacheControl: "private, no-store",
      });
      const expiresIn = getPresignTtlSeconds();
      const { signingDate, expiresAt } = signingWindow(expiresIn);
      const url = await getSignedUrl(client, command, {
        expiresIn,
        signingDate,
      });
      return {
        url: withPresignedUrlOrigin(url, config.presignedUrlOrigin),
        headers: {},
        expiresAt: expiresAt.toISOString(),
      };
    },
    async head(key, abortSignal) {
      const object = await headUploadedObject(client, Bucket, key, abortSignal);
      return {
        size: object.ContentLength,
        // S3 always stores a type, so a missing one must fail verification.
        contentType: object.ContentType ?? "",
      };
    },
    async read(key, range) {
      const response = await client.send(
        new GetObjectCommand({ Bucket, Key: key, Range: range }),
      );
      if (!response.Body) throw new Error("Storage object body is missing.");
      return {
        body:
          "transformToWebStream" in response.Body
            ? response.Body.transformToWebStream()
            : Readable.toWeb(response.Body as Readable),
        contentType: response.ContentType,
        contentLength: response.ContentLength,
        contentRange: response.ContentRange,
        etag: response.ETag,
        lastModified: response.LastModified,
      };
    },
    async copy(sourceKey, destinationKey) {
      await client.send(
        new CopyObjectCommand({
          Bucket,
          CopySource: [Bucket, ...sourceKey.split("/")]
            .map(encodeURIComponent)
            .join("/"),
          Key: destinationKey,
        }),
      );
    },
    async remove(key, abortSignal) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }), {
        abortSignal,
      });
    },
    async probe(abortSignal) {
      await client.send(new HeadBucketCommand({ Bucket }), { abortSignal });
    },
  };
}

function getBackend(): StorageBackend {
  const store = getObjectStore();
  return store
    ? proxiedBackend(store, getPresignTtlSeconds())
    : s3Backend(getStorageConfig());
}

function sanitizePathSegment(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-+|-+$/g, "") || "file"
  );
}

function getFileExtension(filename: string) {
  const normalized = filename.trim();
  const extension = normalized.includes(".")
    ? normalized.split(".").pop() || ""
    : "";

  return sanitizePathSegment(extension).slice(0, 12);
}

function buildObjectKeyPrefix(
  context: Omit<TaskImageUploadContext, "filename" | "contentType">,
) {
  const surfaceFolder =
    context.surface === "comment" ? "comments" : "descriptions";
  const { replacement } = context;

  return [
    "workspace",
    sanitizePathSegment(context.workspaceId),
    "project",
    sanitizePathSegment(context.projectId),
    "task",
    sanitizePathSegment(context.taskId),
    ...(replacement
      ? [
          "replacements",
          sanitizePathSegment(replacement.attachmentId),
          sanitizePathSegment(replacement.version),
        ]
      : [surfaceFolder]),
  ].join("/");
}

function buildObjectKey(context: TaskImageUploadContext) {
  const extension = getFileExtension(context.filename);
  const objectKeyPrefix = buildObjectKeyPrefix(context);
  const timestamp = Date.now();
  const randomId = createId();

  const baseName = sanitizePathSegment(
    context.filename.replace(/\.[^/.]+$/, "") || "image",
  ).slice(0, 64);

  const fileName = extension
    ? `${baseName}-${timestamp}-${randomId}.${extension}`
    : `${baseName}-${timestamp}-${randomId}`;

  return `${objectKeyPrefix}/${fileName}`;
}

function buildProjectBackgroundObjectKey(
  context: Pick<ProjectBackgroundUploadContext, "workspaceId" | "projectId">,
) {
  const objectKeyPrefix = buildProjectBackgroundObjectKeyPrefix(context);
  const version = createId();

  const fileName = `background-${version}`;

  return {
    rawKey: `${objectKeyPrefix}/${fileName}`,
    version,
  };
}

function buildProjectBackgroundObjectKeyPrefix(
  context: Pick<ProjectBackgroundUploadContext, "workspaceId" | "projectId">,
) {
  return [
    "workspace",
    sanitizePathSegment(context.workspaceId),
    "project",
    sanitizePathSegment(context.projectId),
    "backgrounds",
  ].join("/");
}

/** Throws when storage is not configured. */
function applyKeyPrefix(key: string) {
  getBackend();
  const prefix = env("S3_KEY_PREFIX");
  if (!prefix) return key;
  const trimmed = prefix.replace(/\/+$/, "");
  return `${trimmed}/${key}`;
}

export function validateTaskAssetUploadInput(
  contentType: string,
  size: number,
) {
  const maxImageUploadBytes = getMaxImageUploadBytes();

  if (!contentType.trim()) {
    throw new Error("A valid content type is required.");
  }

  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error("Upload size must be a positive safe integer.");
  }

  if (size > maxImageUploadBytes) {
    throw new Error(
      `Upload exceeds the maximum upload size of ${Math.floor(maxImageUploadBytes / (1024 * 1024))}MB.`,
    );
  }
}

export function validateProjectBackgroundUploadInput(
  contentType: string,
  size: number,
) {
  const maxImageUploadBytes = getMaxImageUploadBytes();

  if (!contentType.trim()) {
    throw new Error("A valid content type is required.");
  }

  if (!isImageContentType(contentType)) {
    throw new Error(
      `Unsupported content type "${contentType}". Upload a supported image.`,
    );
  }

  if (size <= 0) {
    throw new Error("Upload size must be greater than zero.");
  }

  if (size > maxImageUploadBytes) {
    throw new Error(
      `Upload exceeds the maximum upload size of ${Math.floor(maxImageUploadBytes / (1024 * 1024))}MB.`,
    );
  }
}

export async function createPrivateObjectDownloadUrl(
  key: string,
  filename: string,
) {
  return getBackend().createDownload({ key, filename });
}

export async function createTaskImageUploadUrl(
  context: TaskImageUploadContext & { size: number },
) {
  validateTaskAssetUploadInput(context.contentType, context.size);
  const key = applyKeyPrefix(buildObjectKey(context));
  return { key, ...(await getBackend().createUpload({ ...context, key })) };
}

export async function createProjectBackgroundUploadUrl(
  context: ProjectBackgroundUploadContext,
) {
  validateProjectBackgroundUploadInput(context.contentType, context.size);
  const { rawKey, version } = buildProjectBackgroundObjectKey(context);
  const key = applyKeyPrefix(rawKey);
  const { uploadUrl, headers } = await getBackend().createUpload({
    ...context,
    key,
  });
  return { key, version, uploadUrl, headers };
}

export class InvalidUploadedAssetError extends Error {}

/** Call only after checking the object's task/workspace key prefix. */
export async function verifyTaskAssetUpload(
  key: string,
  expected: { size: number; contentType: string },
) {
  const backend = getBackend();
  const abortSignal = AbortSignal.timeout(10_000);
  let object: ObjectInfo;
  try {
    object = await backend.head(key, abortSignal);
  } catch (error) {
    if (isMissingObjectError(error)) {
      throw new InvalidUploadedAssetError("Uploaded object was not found.");
    }
    // Provider errors may include endpoints, signed URLs or other secrets.
    console.error(
      "Unable to verify uploaded object:",
      describeStorageError(error),
    );
    throw new Error("Unable to verify uploaded object.");
  }

  const { size, contentType = expected.contentType } = object;
  if (typeof size === "number" && size > getMaxImageUploadBytes()) {
    // Also remove oversized objects made with a still-valid older upload URL.
    // Invalid client size claims never cause deletion of an in-limit object.
    try {
      await backend.remove(key, abortSignal);
    } catch (error) {
      console.error(
        "Unable to remove oversized uploaded object:",
        describeStorageError(error),
      );
      throw new Error("Unable to remove oversized uploaded object.");
    }
    throw new InvalidUploadedAssetError(
      "Uploaded object exceeds the maximum upload size.",
    );
  }
  if (
    !Number.isSafeInteger(size) ||
    !size ||
    size !== expected.size ||
    contentType.toLowerCase() !== expected.contentType.toLowerCase()
  ) {
    throw new InvalidUploadedAssetError(
      "Uploaded object does not match the declared size and content type.",
    );
  }
  return { size, contentType };
}

export function isStorageConfigured() {
  try {
    getBackend();
    return true;
  } catch {
    return false;
  }
}

/** Check that storage answers with the configured credentials. */
export async function headStorageBucket(abortSignal: AbortSignal) {
  await getBackend().probe(abortSignal);
}

export function assertTaskImageKeyMatchesContext(
  key: string,
  context: Omit<TaskImageUploadContext, "filename" | "contentType">,
) {
  const objectPrefix = buildObjectKeyPrefix(context);
  const fullPrefix = `${applyKeyPrefix(objectPrefix)}/`;

  if (!key.startsWith(fullPrefix)) {
    return false;
  }

  // The prefix alone is not enough: gateways that normalize paths would let
  // a traversal suffix walk back out into another workspace's objects.
  const suffix = key.slice(fullPrefix.length);
  return /^[A-Za-z0-9._-]+$/.test(suffix) && !suffix.startsWith(".");
}

export function assertProjectBackgroundKeyMatchesContext(
  key: string,
  context: Pick<ProjectBackgroundUploadContext, "workspaceId" | "projectId"> & {
    version: string;
  },
) {
  const objectPrefix = buildProjectBackgroundObjectKeyPrefix(context);
  const fullPrefix = `${applyKeyPrefix(objectPrefix)}/`;

  if (!key.startsWith(fullPrefix)) {
    return false;
  }

  // The prefix alone is not enough: gateways that normalize paths would let
  // a traversal suffix walk back out into another workspace's objects.
  if (!/^[A-Za-z0-9_-]+$/.test(context.version)) {
    return false;
  }
  const suffix = key.slice(fullPrefix.length);
  return suffix === `background-${context.version}`;
}

export async function getPrivateObject(
  key: string,
  range?: string,
): Promise<AssetObject> {
  return getBackend().read(key, range);
}

export async function copyTaskAssetObject({
  sourceKey,
  destination,
}: {
  sourceKey: string;
  destination: TaskImageUploadContext;
}): Promise<string> {
  const key = applyKeyPrefix(buildObjectKey(destination));
  await getBackend().copy(sourceKey, key);
  return key;
}

export async function deleteS3Object(key: string): Promise<void> {
  await getBackend().remove(key);
}
