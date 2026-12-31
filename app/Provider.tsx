"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LiveblocksProvider } from "@liveblocks/react";
import Loader from "@/components/shared/Loader";
import { getClerkUsers, getDocumentUsers } from "@/lib/actions/user.actions";
import { useAuth, useUser } from "@clerk/nextjs";

// How long the move to the sign-in page may take before the browser loads it instead
const SIGN_OUT_TIMEOUT_MS = 6_000;

/**
 * Renders its children on the server too, so pages arrive with their content. Components that wait
 * for Liveblocks need their own ClientSideSuspense, so only they show a placeholder.
 */
const Provider = ({ children }: { children: React.ReactNode }) => {
  const { user: clerkUser } = useUser();
  const { getToken, isSignedIn } = useAuth();

  const router = useRouter();
  const pathname = usePathname();
  const onAuthPage = pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up");

  // After signing out (here or in another tab) the page has nothing left to show, and Clerk does
  // not reliably leave it. The logo stays up while the sign-in page opens in place: a full load
  // would race Clerk's own move there and flash a white screen.
  const [wasSignedIn, setWasSignedIn] = useState(false);
  const [signOuts, setSignOuts] = useState(0);
  const [leaving, setLeaving] = useState(false);
  if (isSignedIn && !wasSignedIn) setWasSignedIn(true);
  if (isSignedIn === false && wasSignedIn) {
    setWasSignedIn(false);
    setSignOuts(signOuts + 1);
    setLeaving(true);
  }
  // Only until the sign-in page is reached: signing in again moves on before Clerk reports it
  if (leaving && (onAuthPage || isSignedIn)) setLeaving(false);

  useEffect(() => {
    if (!leaving) return;
    router.replace("/sign-in");
    // Forgets the pages already visited, so the back button cannot show a document again
    router.refresh();
    const timer = setTimeout(() => window.location.replace("/sign-in"), SIGN_OUT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [leaving, router]);

  if (leaving) return <Loader className="h-screen" />;

  return (
    <LiveblocksProvider
      // A new client after each sign-out, so nothing of the last account's rooms is kept
      key={signOuts}
      // Clerk's session cookie lasts about a minute and is renewed in the background, which can't
      // happen offline. A page that just loaded has a fresh one, so the first try goes out without
      // waiting for Clerk to load; when it is refused (401) the cookie is renewed and sent again.
      // A second refusal is retried rather than treated as final, so the room never gives up while
      // the cookie catches up. Only "no access" (403) stops it.
      authEndpoint={async (room) => {
        const signIn = () =>
          fetch("/api/liveblocks-auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ room }),
          });
        let response = await signIn();
        if (response.status === 401) {
          await getToken().catch(() => null);
          response = await signIn();
        }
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
      {children}
    </LiveblocksProvider>
  );
};

export default Provider;
