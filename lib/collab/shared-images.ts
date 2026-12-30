import { useRoom } from "@liveblocks/react/suspense";
import { getYjsProviderForRoom } from "@liveblocks/yjs";

/**
 * Changes to images made straight in the shared (Yjs) document instead of through the editor.
 * Lexical's collaboration undo history only records changes made through the editor, so these
 * are not undo steps: an upload swapping its preview for the stored file, or an older image
 * getting its size, should never be undone on its own. They reach this tab and every
 * collaborator like a collaborator's change.
 *
 * In the shared document an element node is a Yjs XmlText holding its children as embeds, and a
 * decorator node (an image) is an XmlElement whose attributes are the node's properties (`__src`,
 * `__width`, ...). The Yjs types are used through their own methods, so the app needs no direct
 * Yjs dependency, and no second copy of it is loaded.
 */

/** The origin of these changes; anything but the editor's own binding is left out of undo. */
const SHARED_IMAGE_ORIGIN = "platen-image-update";

interface SharedDoc {
  share: Map<string, unknown>;
  transact(fn: () => void, origin?: unknown): void;
}

interface SharedText {
  toDelta(): { insert?: unknown }[];
}

interface SharedElement {
  getAttribute(name: string): unknown;
  setAttribute(name: string, value: unknown): void;
}

const isSharedText = (value: unknown): value is SharedText =>
  typeof (value as SharedText | null)?.toDelta === "function";

const isSharedElement = (value: unknown): value is SharedElement =>
  typeof (value as SharedElement | null)?.setAttribute === "function" && !isSharedText(value);

/** What a match sees of an image: its address and its stored width. */
export interface SharedImage {
  src: unknown;
  width: unknown;
}

function collectImages(text: SharedText, images: SharedElement[]): void {
  for (const { insert } of text.toDelta()) {
    if (isSharedText(insert)) collectImages(insert, images);
    else if (isSharedElement(insert) && insert.getAttribute("__type") === "image") {
      images.push(insert);
    }
  }
}

/**
 * Sets attributes on every image the match accepts, in one change outside the undo history.
 * Returns how many images changed.
 */
export function updateSharedImages(
  doc: unknown,
  match: (image: SharedImage) => boolean,
  attributes: Record<string, unknown>,
): number {
  const root = (doc as SharedDoc | undefined)?.share?.get("root");
  if (!isSharedText(root)) return 0;

  const images: SharedElement[] = [];
  collectImages(root, images);
  const matched = images.filter((image) =>
    match({ src: image.getAttribute("__src"), width: image.getAttribute("__width") }),
  );
  if (matched.length === 0) return 0;

  (doc as SharedDoc).transact(() => {
    for (const image of matched) {
      for (const [name, value] of Object.entries(attributes)) image.setAttribute(name, value);
    }
  }, SHARED_IMAGE_ORIGIN);
  return matched.length;
}

export type SharedImageUpdater = (
  match: (image: SharedImage) => boolean,
  attributes: Record<string, unknown>,
) => number;

/**
 * `updateSharedImages` bound to this room's shared document. The document comes from Liveblocks:
 * Lexical's own registry of documents (`yjsDocMap`) loses it when the collaboration effect
 * restarts. It is looked up on each call, since the editor replaces it when it mounts.
 */
export function useSharedImageUpdater(): SharedImageUpdater {
  const room = useRoom();
  return (match, attributes) =>
    updateSharedImages(getYjsProviderForRoom(room).getYDoc(), match, attributes);
}
