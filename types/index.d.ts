declare type UserType = "creator" | "editor" | "viewer";

declare type Editorprops = {
  roomId: string;
  currentUserType: UserType;
};

declare type HeaderProps = {
  children: React.ReactNode;
  className?: string;
};

declare type CreateDocumentParams = {
  userId: string;
  email: string;
};

declare type AccessType = ["room:write"] | ["room:read", "room:presence:write"];

declare type RoomAccesses = Record<string, AccessType>;

declare type RoomMetadata = {
  creatorId: string;
  email: string;
  title: string;
  /** First heading of the document, for its dashboard card. */
  previewHeading?: string;
  /** Opening body text of the document, for its dashboard card. */
  preview?: string;
};

/** A document as the dashboard shows it: the room joined with its saved snapshot, if any. */
declare type DashboardDocument = {
  id: string;
  title: string;
  previewHeading?: string;
  preview?: string;
  isOwner: boolean;
  /** Whether anyone besides the owner has access. */
  isShared: boolean;
  createdAt: string;
  /** When an editor last saved a snapshot, else when the room was last opened. */
  modifiedAt: string;
  /** Sanitized HTML of the opening blocks, rendered as the card thumbnail. */
  thumbnailHtml: string | null;
  pageSize: string | null;
  pageMargins: string | null;
};

declare type CollaboratorProps = {
  roomId: string;
  email: string;
  creatorId: string;
  collaborator: User;
  user: User;
};

declare type CollaborativeRoomProps = {
  roomId: string;
  /** Still loading when the page is sent; null when there is no document the user can open. */
  detailsPromise: Promise<DocumentDetails | null>;
};

declare type DocumentDetails = {
  metadata: RoomMetadata;
  currentUserType: UserType;
  usersPromise: Promise<User[]>;
};

declare type User = {
  id: string;
  name: string;
  email: string;
  avatar: string;
  color: string;
  userType?: UserType;
};

declare type ShareDocumentParams = {
  roomId: string;
  email: string;
  userType: UserType;
  updatedBy: User;
};

declare type UserTypeSelectorParams = {
  userType: string;
  setUserType: React.Dispatch<React.SetStateAction<UserType>>;
  onClickHandler?: (value: string) => void;
};

declare type ShareDocumentDialogProps = {
  roomId: string;
  collaboratorsPromise: Promise<User[]>;
  creatorId: string;
  currentUserType: UserType;
};

declare module "*.css";
