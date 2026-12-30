import type { LiveObject } from "@liveblocks/client";
import type { PageSetup } from "@/context/DocumentLayoutContext";

// Define Liveblocks types for your application
// https://liveblocks.io/docs/api-reference/liveblocks-react#Typing-your-data
declare global {
  interface Liveblocks {
    // Each user's Presence, for useMyPresence, useOthers, etc.
    Presence: {
      cursor: { x: number; y: number } | null;
      // Local previews of the images this user is uploading, so others can tell an upload in
      // progress from one that never finished
      uploadingImages: string[];
    };

    // The Storage tree for the room, for useMutation, useStorage, etc.
    Storage: {
      // Paper size and margins belong to the document, so every collaborator sees the same pages
      pageSetup: LiveObject<PageSetup>;
    };

    // Custom user info set when authenticating with a secret key
    UserMeta: {
      id: string;
      info: {
        id: string;
        name: string;
        email: string;
        avatar: string;
        color: string;
      };
    };

    // Custom events, for useBroadcastEvent, useEventListener
    RoomEvent: Record<string, never>;

    // Custom metadata set on threads, for useThreads, useCreateThread, etc.
    ThreadMetadata: Record<string, never>;

    // Custom room info set with resolveRoomsInfo, for useRoomInfo
    RoomInfo: Record<string, never>;
  }
}

export {};
