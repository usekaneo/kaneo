export type AttachmentClient = {
  json<T = unknown>(path: string, init?: RequestInit): Promise<T>;
};

export type AttachmentSurface = "description" | "comment";
export type TaskAttachmentKind = "image" | "attachment";

export type UploadTaskAttachmentInput = {
  taskId: string;
  filename: string;
  contentType: string;
  contentBase64: string;
  surface: AttachmentSurface;
};

export type UploadedTaskAttachment = {
  assetId: string;
  url: string;
  filename: string;
  contentType: string;
  size: number;
  kind: TaskAttachmentKind;
  surface: AttachmentSurface;
  markdown: string;
  note: string;
};

const IMAGE_MIME_TYPES = new Set([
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

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export function normalizeContentType(contentType: string) {
  return (contentType.split(";")[0] ?? "").trim().toLowerCase();
}

export function isImageContentType(contentType: string) {
  return IMAGE_MIME_TYPES.has(normalizeContentType(contentType));
}

function uploadContentType(contentType: string) {
  return isImageContentType(contentType)
    ? normalizeContentType(contentType)
    : contentType;
}

export function decodeBase64Payload(contentBase64: string): Buffer {
  const payload = contentBase64.replace(/\s+/g, "");
  if (!payload || !BASE64_PATTERN.test(payload) || payload.length % 4 !== 0) {
    throw new Error("contentBase64 is not valid base64.");
  }
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length === 0) {
    throw new Error(
      "contentBase64 did not decode to any bytes. Check the encoding.",
    );
  }
  return bytes;
}

export function escapeMarkdownText(value: string) {
  return value.replace(/[\\[\]]/g, (character) => `\\${character}`);
}

export function formatAttachmentMarkdown(
  filename: string,
  contentType: string,
  url: string,
) {
  const label = escapeMarkdownText(filename);
  return isImageContentType(contentType)
    ? `![${label}](${url})`
    : `[${label}](${url})`;
}

export async function uploadTaskAttachment(
  client: AttachmentClient,
  input: UploadTaskAttachmentInput,
): Promise<UploadedTaskAttachment> {
  const bytes = decodeBase64Payload(input.contentBase64);
  const contentType = uploadContentType(input.contentType);
  const uploadPath = `/api/task/image-upload/${encodeURIComponent(input.taskId)}`;

  const staged = await client.json<{
    key: string;
    uploadUrl: string;
    headers?: Record<string, string>;
  }>(uploadPath, {
    method: "PUT",
    body: JSON.stringify({
      filename: input.filename,
      contentType,
      size: bytes.length,
      surface: input.surface,
    }),
  });

  const uploadHeaders = new Headers(staged.headers);
  if (!uploadHeaders.has("content-type")) {
    uploadHeaders.set("content-type", contentType);
  }
  const upload = await fetch(staged.uploadUrl, {
    method: "PUT",
    body: new Uint8Array(bytes),
    headers: uploadHeaders,
    signal: AbortSignal.timeout(60_000),
  });
  if (!upload.ok) {
    throw new Error(
      `Uploading to object storage failed with status ${upload.status}.`,
    );
  }

  const finalized = await client.json<{ id: string; url: string }>(
    `${uploadPath}/finalize`,
    {
      method: "POST",
      body: JSON.stringify({
        key: staged.key,
        filename: input.filename,
        contentType,
        size: bytes.length,
        surface: input.surface,
      }),
    },
  );

  const kind: TaskAttachmentKind = isImageContentType(contentType)
    ? "image"
    : "attachment";
  return {
    assetId: finalized.id,
    url: finalized.url,
    filename: input.filename,
    contentType,
    size: bytes.length,
    kind,
    surface: input.surface,
    markdown: formatAttachmentMarkdown(
      input.filename,
      contentType,
      finalized.url,
    ),
    note:
      kind === "image"
        ? "The image is attached to the task. Add the markdown to the task description or a comment to show it inline."
        : "The file is attached to the task. Add the markdown to the task description or a comment to link to it.",
  };
}
