import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import {
  ContainerClient,
  StorageSharedKeyCredential,
} from "../../apps/api/node_modules/@azure/storage-blob";
import { azureStore } from "../../apps/api/src/storage/azure-store";
import { isMissingObjectError } from "../../apps/api/src/storage/head-uploaded-object";

const account = "localtest";
const accountKey = Buffer.from("local-test-secret-only").toString("base64");
const url = `http://127.0.0.1:59040/${account}/kaneo-${Date.now()}`;
const container = new ContainerClient(
  url,
  new StorageSharedKeyCredential(account, accountKey),
);
const store = azureStore(url, async () => container);
const upload = {
  key: "workspace/w/a b.png",
  contentType: "image/png",
  size: 10,
};
const body = () => Readable.from([Buffer.from("0123456789")]);

beforeAll(() => container.create());
afterAll(() => container.delete());

it("stores, reads, protects and deletes blobs", async () => {
  await store.probe(AbortSignal.timeout(5000));
  await store.write(upload, body());

  expect(await store.head(upload.key)).toMatchObject({
    size: 10,
    contentType: "image/png",
  });
  expect(await text(await store.open(upload.key))).toBe("0123456789");
  expect(await text(await store.open(upload.key, { start: 2, end: 4 }))).toBe(
    "234",
  );
  await expect(store.write(upload, body())).rejects.toMatchObject({
    statusCode: 409,
  });

  await container.getBlobClient(upload.key).createSnapshot();
  await store.remove(upload.key);
  await store.remove(upload.key);

  const error = await store.head(upload.key).catch((reason: unknown) => reason);
  expect(isMissingObjectError(error)).toBe(true);
});

it("stores nothing when the source fails", async () => {
  const body = new Readable({ read() {} });
  body.on("error", () => {});
  body.push("01234");
  body.destroy(new Error("connection lost"));

  await expect(
    store.write({ ...upload, key: "broken" }, body),
  ).rejects.toThrow();
  await expect(store.head("broken")).rejects.toMatchObject({ statusCode: 404 });
});
