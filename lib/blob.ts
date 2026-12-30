import "server-only";
import { del, list } from "@vercel/blob";
import { imageUploadFolder } from "@/lib/uploads";

/**
 * Deletes every stored image of a document, once the document itself is gone. Best-effort, like
 * the database writes: a failure is logged and never fails the user's action. Skipped when Blob
 * storage is not configured.
 */
export async function deleteDocumentImages(roomId: string): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: imageUploadFolder(roomId), cursor });
      if (page.blobs.length > 0) await del(page.blobs.map((blob) => blob.url));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  } catch (error) {
    console.error("[blob] deleting a document's images failed:", error);
  }
}
