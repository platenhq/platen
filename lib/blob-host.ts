/**
 * The address this app's uploaded images are served from, read from the storage token, or null
 * when uploads are not configured. Only this store's images may be resized, so nobody else's can
 * use up the app's image quota. Also used by next.config.ts.
 */
export function blobHost(): string | null {
  const storeId = process.env.BLOB_READ_WRITE_TOKEN?.match(/^vercel_blob_rw_([A-Za-z0-9]+)_/)?.[1];
  return storeId ? `${storeId.toLowerCase()}.public.blob.vercel-storage.com` : null;
}
