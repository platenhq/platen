import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPrivatePage = createRouteMatcher(["/", "/documents(.*)"]);

export default clerkMiddleware(async (auth, request) => {
  // Redirecting here, before the page starts, means its loading screen never shows to someone
  // signed out. Pages and actions still check access themselves.
  if (request.method !== "GET" || !isPrivatePage(request)) return;
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn({ returnBackUrl: request.url });
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
