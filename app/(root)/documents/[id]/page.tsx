import DocumentClient from "@/components/shared/DocumentClient";
import { getDocument } from "@/lib/actions/room.actions";
import { getClerkUsers } from "@/lib/actions/user.actions";
import { getSessionUser } from "@/lib/auth/session";

interface DocumentPageProps {
  params: Promise<{ id: string }>;
}

/**
 * What the page needs to know about a document, or null when it does not exist or the user has no
 * access. Rejects when Liveblocks is unreachable, which the route's error screen handles with a
 * retry.
 */
async function loadDocumentDetails(roomId: string): Promise<DocumentDetails | null> {
  const user = await getSessionUser();
  // Signed-out visitors never get here (middleware.ts), so this is a failed lookup
  if (!user) throw new Error("Could not read the signed-in user");

  const room = await getDocument({ roomId, userId: user.email });
  if (!room) return null;

  const typeOf = (email: string): UserType =>
    room.usersAccesses[email]?.includes("room:write") ? "editor" : "viewer";

  return {
    metadata: room.metadata,
    currentUserType: typeOf(user.email),
    // Not awaited: only the share dialog needs people's names, and it waits for them itself
    usersPromise: getClerkUsers({ userIds: Object.keys(room.usersAccesses) }).then(
      (users: User[]) => users.map((person) => ({ ...person, userType: typeOf(person.email) })),
    ),
  };
}

const Document = async ({ params }: DocumentPageProps) => {
  const { id } = await params;
  // Not awaited: the editor's code loads and the room connects while the document is looked up.
  // Nothing of it is shown before then, and Liveblocks checks access to the room on its own.
  return <DocumentClient roomId={id} detailsPromise={loadDocumentDetails(id)} />;
};

export default Document;
