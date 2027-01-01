"use client";

import CollaborativeRoom from "@/components/collaborators/CollaborativeRoom";

const DocumentClient = (props: CollaborativeRoomProps) => (
  <main className="flex h-screen w-full flex-col items-center overflow-hidden">
    <CollaborativeRoom {...props} />
  </main>
);

export default DocumentClient;
