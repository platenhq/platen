"use client";

import { useEffect, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import Loader from "@/components/shared/Loader";
import { cn } from "@/lib/utils";

/**
 * Holds Clerk's sign-in and sign-up cards. Clerk draws nothing while it loads, so the logo shows
 * whenever its card is missing. Once a session exists the card is hidden too: Clerk leaves its
 * form on screen while the next page loads. Hidden rather than removed, because the card is what
 * sends on someone who opens this page already signed in.
 */
const AuthFrame = ({ children }: { children: React.ReactNode }) => {
  const clerk = useClerk();
  const [hasSession, setHasSession] = useState(false);

  useEffect(
    () =>
      clerk.addListener(({ client }) =>
        setHasSession(!!client?.sessions.some((session) => session.status === "active")),
      ),
    [clerk],
  );

  return (
    <main className="group relative flex h-screen w-full flex-col items-center justify-center">
      <div className={hasSession ? "hidden" : "contents"}>{children}</div>
      <Loader className={cn("absolute inset-0", !hasSession && "group-has-[.cl-card]:hidden")} />
    </main>
  );
};

export default AuthFrame;
