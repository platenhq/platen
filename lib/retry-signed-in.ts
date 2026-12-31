import type { useClerk } from "@clerk/nextjs";

/**
 * Runs a server action that returns something truthy when it worked, and tries once more after
 * renewing the session when it did not. Clerk's session cookie lasts about a minute and is renewed
 * in the background, which browsers delay in tabs that are not in use, so an action sent just
 * after coming back to one can be refused as signed out.
 */
export async function retrySignedIn<T>(
  clerk: ReturnType<typeof useClerk>,
  run: () => Promise<T>,
): Promise<T | undefined> {
  const attempt = () => run().catch(() => undefined);
  const result = await attempt();
  if (result) return result;
  await clerk.session?.getToken({ skipCache: true }).catch(() => null);
  return attempt();
}
