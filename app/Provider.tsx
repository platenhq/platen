"use client";
import { LiveblocksProvider } from "@liveblocks/react";
import { ClientSideSuspense } from "@liveblocks/react/suspense";
import Loader from "@/components/shared/Loader";
import { getClerkUsers, getDocumentUsers } from "@/lib/actions/user.actions";
import { useAuth, useUser } from "@clerk/nextjs";
import { useEffect, useState } from "react";

const Provider = ({ children }: { children: React.ReactNode }) => {
  const { user: clerkUser } = useUser();
  const { getToken } = useAuth();

  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  if (!isClient) {
    return <Loader />;
  }

  return (
    <LiveblocksProvider
      // Clerk's session cookie lasts about a minute and is renewed in the background, which can't
      // happen offline. Renewing it before each sign-in means coming back online signs straight in;
      // "not signed in" (401) is retried rather than treated as final, so the room never gives up
      // while the cookie catches up. Only "no access" (403) stops it.
      authEndpoint={async (room) => {
        await getToken().catch(() => null);
        const response = await fetch("/api/liveblocks-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room }),
        });
        if (response.status === 403) {
          return { error: "forbidden" as const, reason: await response.text() };
        }
        if (!response.ok) {
          throw new Error(`Liveblocks sign-in failed (${response.status}); retrying`);
        }
        return response.json();
      }}
      // Closing or refreshing the tab asks first while edits are still being saved
      preventUnsavedChanges
      resolveUsers={async ({ userIds }) => {
        // Return an empty array as a fallback during SSR
        if (!userIds) return [];
        const users = await getClerkUsers({ userIds });
        return users;
      }}
      resolveMentionSuggestions={async ({ text, roomId }) => {
        if (!roomId || !text) return [];
        const roomUsers = await getDocumentUsers({
          roomId,
          currentUser: clerkUser ? clerkUser.emailAddresses[0].emailAddress : "",
          text,
        });
        return roomUsers;
      }}
    >
      <ClientSideSuspense fallback={<Loader />}>{children}</ClientSideSuspense>
    </LiveblocksProvider>
  );
};

export default Provider;
