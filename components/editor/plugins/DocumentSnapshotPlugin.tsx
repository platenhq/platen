"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useStorage } from "@liveblocks/react/suspense";
import { $generateHtmlFromNodes } from "@lexical/html";
import { $isHeadingNode } from "@lexical/rich-text";
import { mergeRegister } from "@lexical/utils";
import {
  $getRoot,
  COMMAND_PRIORITY_EDITOR,
  createCommand,
  type LexicalCommand,
  type LexicalEditor,
} from "lexical";
import { saveDocumentSnapshot } from "@/lib/actions/room.actions";
import { DEFAULT_PAGE_SETUP } from "@/lib/page-setup";
import { refreshDashboard } from "@/lib/refresh-dashboard";
import { retrySignedIn } from "@/lib/retry-signed-in";
import { localImagePreviews } from "@/components/editor/nodes/ImageNode";

/**
 * Asks for a snapshot after a change that is not a local edit, such as an upload pointing its
 * image at the stored file (that change comes through the shared document, like a
 * collaborator's).
 */
export const REQUEST_DOCUMENT_SNAPSHOT_COMMAND: LexicalCommand<void> = createCommand(
  "REQUEST_DOCUMENT_SNAPSHOT_COMMAND",
);

// Save after typing pauses, but never more often than the minimum interval
const IDLE_DELAY_MS = 3_000;
const MIN_INTERVAL_MS = 30_000;
// Read a little more than the server keeps, so it can cut at a word boundary
const EXCERPT_READ_LENGTH = 300;
// Stay under the server action body limit (next.config.ts). Pasted images are stored inline in
// the document, so a few large ones can exceed it; the preview is still saved in that case.
const MAX_CONTENT_BYTES = 4 * 1024 * 1024;
// The thumbnail shows the first page, so only the opening blocks are sent for it. These limits
// fill a page with room to spare; the thumbnail crops whatever does not fit.
const PREVIEW_MAX_BLOCKS = 60;
const PREVIEW_MAX_TEXT = 4_000;

/**
 * Remembers in this browser that a document has edits its snapshot does not, until a save is
 * confirmed. A save that never got through is then sent the next time the document is opened,
 * instead of waiting for another edit.
 */
const unsavedMark = {
  key: (roomId: string) => `platen:unsaved-snapshot:${roomId}`,
  has(roomId: string) {
    try {
      return localStorage.getItem(this.key(roomId)) !== null;
    } catch {
      return false;
    }
  },
  set(roomId: string, unsaved: boolean) {
    try {
      if (unsaved) localStorage.setItem(this.key(roomId), "1");
      else localStorage.removeItem(this.key(roomId));
    } catch {
      // Storage is blocked: a lost save waits for the next edit
    }
  },
};

interface Snapshot {
  heading: string;
  excerpt: string;
  json: string;
  text: string;
  html: string;
  previewHtml: string;
}

/** The HTML of the document's opening top-level blocks: about one page's worth, or up to a break. */
function openingBlocksHtml(html: string): string {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  let preview = "";
  let blocks = 0;
  let textLength = 0;
  for (const block of Array.from(body.children)) {
    if (blocks >= PREVIEW_MAX_BLOCKS || textLength >= PREVIEW_MAX_TEXT) break;
    // The first page ends at a page break; a document that starts with one has a blank first page
    if (block.hasAttribute("data-lexical-page-break")) return preview || "<p><br></p>";
    preview += block.outerHTML;
    blocks += 1;
    textLength += block.textContent?.length ?? 0;
  }
  return preview;
}

function readSnapshot(editor: LexicalEditor): Snapshot {
  return editor.read(() => {
    let heading = "";
    let excerpt = "";
    for (const node of $getRoot().getChildren()) {
      const text = node.getTextContent().replace(/\s+/g, " ").trim();
      if (!text) continue;
      if ($isHeadingNode(node)) {
        if (!heading) heading = text;
        continue;
      }
      if (excerpt.length < EXCERPT_READ_LENGTH) excerpt = excerpt ? `${excerpt} ${text}` : text;
    }
    const html = $generateHtmlFromNodes(editor, null);
    return {
      heading,
      excerpt: excerpt.slice(0, EXCERPT_READ_LENGTH),
      json: JSON.stringify(editor.getEditorState().toJSON()),
      text: $getRoot().getTextContent(),
      html,
      previewHtml: openingBlocksHtml(html),
    };
  });
}

/**
 * Saves a snapshot of the document while an editor works in it: the dashboard preview and the
 * full content for the database. Saves after local edits, throttled, and once more when the
 * editor goes away. Mounted for editors only; remote edits are left to the collaborator who made
 * them.
 */
export default function DocumentSnapshotPlugin({ roomId }: { roomId: string }) {
  const [editor] = useLexicalComposerContext();
  const router = useRouter();
  const clerk = useClerk();
  // Saved with the snapshot so the thumbnail is drawn on the document's own paper; a change to
  // the page setup alone is picked up by the next save
  const pageSetup = useStorage((root) => root.pageSetup) ?? DEFAULT_PAGE_SETUP;
  const pageSetupRef = useRef(pageSetup);
  useEffect(() => {
    pageSetupRef.current = pageSetup;
  }, [pageSetup]);

  useEffect(() => {
    // Opening a document without editing it saves nothing, unless its last save never got through
    const recovering = unsavedMark.has(roomId);
    let lastSavedJson = recovering ? null : readSnapshot(editor).json;
    let edited = false;
    let mounted = true;
    let lastSentAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    let saving: Promise<unknown> | undefined;

    const save = () => {
      clearTimeout(timer);
      // An image still uploading has no stored address yet; the upload asks for a save when done
      if (localImagePreviews.size > 0) return;
      pending = false;
      const { heading, excerpt, json, text, html, previewHtml } = readSnapshot(editor);
      if (json === lastSavedJson) {
        if (!saving) unsavedMark.set(roomId, false);
        return;
      }
      // Opened to send a lost save, but the content has not arrived yet: keep it for next time
      if (!edited && !text.trim()) return;
      lastSavedJson = json;
      lastSentAt = Date.now();

      const { pageSize, margins } = pageSetupRef.current;
      const size = new Blob([json, html, previewHtml]).size;
      const request = retrySignedIn(clerk, () =>
        saveDocumentSnapshot({
          roomId,
          heading,
          excerpt,
          content:
            size <= MAX_CONTENT_BYTES ? { json, text, html, previewHtml, pageSize, margins } : null,
        }),
      ).then((saved) => {
        if (saving === request) saving = undefined;
        // A newer save or edit decides from here
        if (lastSavedJson !== json || pending) return;
        if (saved) {
          unsavedMark.set(roomId, false);
        } else {
          lastSavedJson = null;
          if (mounted) schedule();
        }
      });
      saving = request;
    };

    const schedule = () => {
      pending = true;
      unsavedMark.set(roomId, true);
      clearTimeout(timer);
      const wait = Math.max(IDLE_DELAY_MS, lastSentAt + MIN_INTERVAL_MS - Date.now());
      timer = setTimeout(save, wait);
    };

    const unregister = mergeRegister(
      editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, tags }) => {
        if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
        if (tags.has("collaboration")) return;
        edited = true;
        schedule();
      }),
      editor.registerCommand(
        REQUEST_DOCUMENT_SNAPSHOT_COMMAND,
        () => {
          schedule();
          return true;
        },
        COMMAND_PRIORITY_EDITOR,
      ),
    );

    if (recovering) schedule();

    // Leaving the page or switching tabs saves straight away
    const flush = () => {
      if (pending) save();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      mounted = false;
      clearTimeout(timer);
      unregister();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      flush();
      // The dashboard may already be on screen with the previous thumbnail
      void saving?.then(() => refreshDashboard(router));
    };
  }, [editor, roomId, router, clerk]);

  return null;
}
