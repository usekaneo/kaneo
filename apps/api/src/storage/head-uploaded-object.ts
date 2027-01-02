import {
  HeadObjectCommand,
  type HeadObjectCommandOutput,
  type S3Client,
} from "@aws-sdk/client-s3";
import { describeStorageError } from "./describe-storage-error";

export const UPLOAD_VISIBILITY_RETRY_DELAYS_MS = [250, 500, 1000, 2000, 4000];

export function isMissingObjectError(error: unknown) {
  const { name, status, code } = describeStorageError(error);
  return (
    name === "NotFound" ||
    name === "NoSuchKey" ||
    status === 404 ||
    code === "ENOENT"
  );
}

export async function headUploadedObject(
  client: Pick<S3Client, "send">,
  bucket: string,
  key: string,
  abortSignal?: AbortSignal,
): Promise<HeadObjectCommandOutput> {
  const head = () =>
    client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), {
      abortSignal,
    });
  for (const delay of UPLOAD_VISIBILITY_RETRY_DELAYS_MS) {
    try {
      return await head();
    } catch (error) {
      if (describeStorageError(error).status !== 403 || abortSignal?.aborted)
        throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return head();
}
