"use client";

import dynamic from "next/dynamic";
import { Bell } from "lucide-react";
import { ClientSideSuspense, useUnreadInboxNotificationsCount } from "@liveblocks/react/suspense";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import NotificationsErrorBoundary from "./NotificationsErrorBoundary";

/** Placeholder rows in the shape of notifications, while the list downloads and then loads. */
const NotificationsSkeleton = () => (
  <div role="status" aria-label="Loading notifications" className="flex flex-col gap-2">
    {[0, 1, 2].map((row) => (
      <div
        key={row}
        className="border-border flex animate-pulse items-center gap-3 rounded border p-3 motion-reduce:animate-none"
      >
        <div className="bg-surface-secondary size-9 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="bg-surface-secondary h-3.5 w-4/5 rounded" />
          <div className="bg-surface-secondary h-3 w-1/3 rounded" />
        </div>
      </div>
    ))}
  </div>
);

const loadPanel = () => import("./NotificationsPanel");

// `loading` also covers the panel's own wait for Liveblocks, not only its download
const NotificationsPanel = dynamic(loadPanel, { ssr: false, loading: NotificationsSkeleton });

const NotificationsPopover = () => {
  const { count } = useUnreadInboxNotificationsCount();

  return (
    <Popover>
      <PopoverTrigger
        aria-label="Notifications"
        // Starts the download before the click, so the list is often ready when it opens
        onPointerEnter={() => void loadPanel()}
        className="text-foreground hover:bg-surface-hover relative flex size-10 items-center justify-center rounded-lg transition-colors"
      >
        <Bell className="size-5" />

        {count > 0 && (
          <div className="bg-primary absolute top-2 right-2 z-20 size-2 rounded-full"></div>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="border-border bg-surface ml-3 flex w-87.5 max-w-[calc(100vw-1.5rem)] flex-col gap-2 shadow-lg sm:w-115"
      >
        <NotificationsPanel />
      </PopoverContent>
    </Popover>
  );
};

/** The notifications bell. Waits for Liveblocks on its own, so the rest of the page does not. */
const Notifications = () => (
  <NotificationsErrorBoundary>
    <ClientSideSuspense
      fallback={
        <div className="text-muted flex size-10 items-center justify-center">
          <Bell className="size-5" />
        </div>
      }
    >
      <NotificationsPopover />
    </ClientSideSuspense>
  </NotificationsErrorBoundary>
);

export default Notifications;
