import DocumentClient from "@/components/shared/DocumentClient";
import { getDocument } from "@/lib/actions/room.actions";
import { getClerkUsers } from "@/lib/actions/user.actions";
import { getSessionUser } from "@/lib/auth/session";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

interface DocumentPageProps {
  params: Promise<{ id: string }>;
}

// Shared by the page and its title, so Liveblocks is asked once per request
const loadDocument = cache((roomId: string, userId: string) => getDocument({ roomId, userId }));

export async function generateMetadata({ params }: DocumentPageProps): Promise<Metadata> {
  const { id } = await params;
  const user = await getSessionUser();
  // The page itself handles a failed load; the tab then keeps the app's name
  const room = user && (await loadDocument(id, user.email).catch(() => null));
  return room ? { title: `${room.metadata.title} | Platen` } : {};
}

const Document = async ({ params }: DocumentPageProps) => {
  const { id } = await params;

  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    redirect("/sign-in");
  }

  // Null for a missing document or no access; throws when Liveblocks is unreachable, which the
  // route's error screen handles with a retry
  const room = await loadDocument(id, sessionUser.email);

  if (!room) {
    redirect("/");
  }

  // TODO: Access permissions of users to access the document
  // Not awaited: only the share dialog needs people's names, and it waits for them itself
  const usersPromise: Promise<User[]> = getClerkUsers({
    userIds: Object.keys(room.usersAccesses),
  }).then((users: User[]) =>
    users.map((user) => ({
      ...user,
      userType: room.usersAccesses[user.email]?.includes("room:write") ? "editor" : "viewer",
    })),
  );

  const currentUserType = room.usersAccesses[sessionUser.email]?.includes("room:write")
    ? "editor"
    : "viewer";

  return (
    <DocumentClient
      roomId={id}
      roomMetadata={room.metadata}
      usersPromise={usersPromise}
      currentUserType={currentUserType}
    />
  );
};

export default Document;
