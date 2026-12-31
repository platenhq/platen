import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

/**
 * Reloads the dashboard's documents when it is the page on screen. A document's last changes are
 * still being saved when someone leaves it for the dashboard, which would otherwise keep showing
 * the old title and thumbnail until a refresh.
 */
export function refreshDashboard(router: AppRouterInstance): void {
  if (window.location.pathname === "/") router.refresh();
}
