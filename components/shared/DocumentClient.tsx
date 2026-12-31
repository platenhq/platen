"use client";

import CollaborativeRoom from "@/components/collaborators/CollaborativeRoom";

interface DocumentClientProps {
  roomId: string;
  roomMetadata: RoomMetadata; // Replace with the actual metadata type
  /** Still loading when the page is sent, so the document does not wait for it. */
  usersPromise: Promise<User[]>;
  currentUserType: UserType;
}

const DocumentClient: React.FC<DocumentClientProps> = ({
  roomId,
  roomMetadata,
  usersPromise,
  currentUserType,
}) => {
  return (
    <main className="flex h-screen w-full flex-col items-center overflow-hidden">
      <CollaborativeRoom
        roomId={roomId}
        roomMetadata={roomMetadata}
        usersPromise={usersPromise}
        currentUserType={currentUserType}
      />
    </main>
  );
};

export default DocumentClient;
