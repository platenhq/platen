import { cookies } from "next/headers";
import { getDocuments } from "@/lib/actions/room.actions";
import { getDocumentPreviews } from "@/lib/db/documents";
import { withSmallImages } from "@/lib/html/thumbnail-images";
import { getSessionUser } from "@/lib/auth/session";
import { VIEW_MODE_COOKIE } from "@/lib/utils";
import HomeDashboard from "@/components/home/HomeDashboard";

type MetadataValue = string | string[] | undefined;

const firstValue = (value: MetadataValue) => (Array.isArray(value) ? value[0] : value);

/** Rejects when Liveblocks is unreachable; the route's error screen offers a retry. */
async function loadDocuments(): Promise<DashboardDocument[]> {
  const user = await getSessionUser();
  // Signed-out visitors never get here (middleware.ts), so this is a failed lookup
  if (!user) throw new Error("Could not read the signed-in user");

  const rooms = await getDocuments(user.email);
  // Thumbnails come from the database; without it, cards keep the text preview
  const previews = await getDocumentPreviews(rooms.map((room) => room.id));

  return rooms.map(({ id, metadata, usersAccesses, createdAt, lastConnectionAt }) => {
    const preview = previews[id];
    return {
      id,
      title: firstValue(metadata.title) ?? "",
      previewHeading: firstValue(metadata.previewHeading),
      preview: firstValue(metadata.preview),
      isOwner: firstValue(metadata.email) === user.email,
      isShared: Object.keys(usersAccesses).length > 1,
      createdAt: String(createdAt),
      modifiedAt: preview?.contentSavedAt ?? String(lastConnectionAt ?? createdAt),
      thumbnailHtml: preview?.previewHtml ? withSmallImages(preview.previewHtml) : null,
      pageSize: preview?.pageSize ?? null,
      pageMargins: preview?.pageMargins ?? null,
    };
  });
}

const Home = async () => {
  const savedView = (await cookies()).get(VIEW_MODE_COOKIE)?.value;

  return (
    <HomeDashboard
      // Not awaited: the header, search and new-document button show and work in the meantime
      documentsPromise={loadDocuments()}
      viewMode={savedView === "grid" || savedView === "list" ? savedView : undefined}
    />
  );
};

export default Home;
