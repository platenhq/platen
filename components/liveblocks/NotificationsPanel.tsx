"use client";

import React from "react";

import { useInboxNotifications } from "@liveblocks/react/suspense";
import { InboxNotification, InboxNotificationList, LiveblocksUiConfig } from "@liveblocks/react-ui";
import Image from "next/image";

/** The list inside the notifications popover; downloaded when it is first opened. */
const NotificationsPanel = () => {
  const { inboxNotifications } = useInboxNotifications();
  const unreadNotifications = inboxNotifications.filter((notification) => !notification.readAt);

  return (
    <LiveblocksUiConfig
      overrides={{
        INBOX_NOTIFICATION_TEXT_MENTION: (user: React.ReactNode) => <>{user} mentioned you.</>,
      }}
    >
      <InboxNotificationList className="flex flex-col gap-2">
        {unreadNotifications.length === 0 && (
          <p className="text-muted p-2 text-center text-sm">No new notifications</p>
        )}
        {unreadNotifications.length > 0 &&
          unreadNotifications.map((notification) => (
            <InboxNotification
              key={notification.id}
              inboxNotification={notification}
              className="border-border bg-surface-hover text-foreground flex flex-col gap-2 rounded border py-3 sm:flex-row md:gap-3"
              href={`/documents/${notification.roomId}`}
              showActions={false}
              kinds={{
                thread: (props) => (
                  <InboxNotification.Thread {...props} showActions={false} showRoomName={true} />
                ),
                textMention: (props) => (
                  <InboxNotification.TextMention {...props} showRoomName={false} />
                ),
                $documentAccess: (props) => (
                  <InboxNotification.Custom
                    {...props}
                    title={
                      <p className="text-sm">{props.inboxNotification.activities[0].data.title}</p>
                    }
                    aside={
                      <InboxNotification.Icon className="bg-transparent">
                        <Image
                          src={(props.inboxNotification.activities[0].data.avatar as string) || ""}
                          alt="avatar"
                          width={36}
                          height={36}
                          className="rounded-full"
                        />
                      </InboxNotification.Icon>
                    }
                  >
                    {props.children}
                  </InboxNotification.Custom>
                ),
              }}
            />
          ))}
      </InboxNotificationList>
    </LiveblocksUiConfig>
  );
};

export default NotificationsPanel;
