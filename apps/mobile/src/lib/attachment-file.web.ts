const downloads = new Set<string>();

function release(url: string) {
  if (downloads.delete(url)) URL.revokeObjectURL(url);
}

export function clearAttachmentCache() {
  for (const url of downloads) release(url);
}

export async function deliverAttachment(
  response: Response,
  filename: string,
  current: () => boolean,
) {
  const blob = await response.blob();
  if (!current()) return;
  if (!blob.size) throw new Error("Empty attachment");

  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  downloads.add(url);
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to start saving the file before revoking its URL.
    setTimeout(() => release(url), 60_000);
  }
}
