import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { requireRoomAccess } from "@/lib/auth/room-access";
import { IMAGE_UPLOAD_TYPES, MAX_IMAGE_UPLOAD_BYTES, imageUploadFolder } from "@/lib/uploads";

/**
 * Issues short-lived tokens for uploading document images straight from the browser to Vercel
 * Blob, so files never pass through this function. Only collaborators with write access to the
 * room get a token, and only for images under that room's folder.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Image uploads are not configured" }, { status: 503 });
  }

  try {
    const body = (await request.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const { roomId } = JSON.parse(clientPayload ?? "{}") as { roomId?: string };
        if (!roomId) throw new Error("Missing document");
        await requireRoomAccess(roomId, "write");
        if (!pathname.startsWith(imageUploadFolder(roomId))) {
          throw new Error("Uploads must go to the document's folder");
        }
        return {
          allowedContentTypes: [...IMAGE_UPLOAD_TYPES],
          maximumSizeInBytes: MAX_IMAGE_UPLOAD_BYTES,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error(`Error authorizing an image upload: ${error}`);
    return NextResponse.json({ error: "This image could not be uploaded" }, { status: 400 });
  }
}
