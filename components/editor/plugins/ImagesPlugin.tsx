"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $dfs, $findMatchingParent, $insertNodeToNearestRoot, mergeRegister } from "@lexical/utils";
import { useRoom, useUpdateMyPresence } from "@liveblocks/react/suspense";
import { upload } from "@vercel/blob/client";
import {
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $isParagraphNode,
  $isRangeSelection,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_HIGH,
  DRAGOVER_COMMAND,
  DROP_COMMAND,
  EditorState,
  LexicalCommand,
  LexicalEditor,
  NodeKey,
  PASTE_COMMAND,
  createCommand,
} from "lexical";
import { AlertCircle, X } from "lucide-react";
import {
  $createImageNode,
  $isImageNode,
  IMAGE_DRAG_TYPE,
  ImageNode,
  INSERT_IMAGE_COMMAND,
  InsertImagePayload,
  fitImageSize,
  getUploadStatus,
  localImagePreviews,
  measureImageBounds,
  pendingPastedImages,
  refusedPastedImages,
  setUploadStatus,
  storedImageUrls,
} from "@/components/editor/nodes/ImageNode";
import {
  $createFigureCaptionNode,
  $createFigureNode,
  $isFigureNode,
  type FigureNode,
} from "@/components/editor/nodes/FigureNode";
import { REQUEST_DOCUMENT_SNAPSHOT_COMMAND } from "@/components/editor/plugins/DocumentSnapshotPlugin";
import { blockDropTarget, createDropLine } from "@/lib/editor/block-drop";
import { type SharedImageUpdater, useSharedImageUpdater } from "@/lib/collab/shared-images";
import { imageUploadFolder, imageUploadProblem } from "@/lib/uploads";

/** Uploads image files to storage and inserts each one as a figure. */
export const INSERT_IMAGE_FILES_COMMAND: LexicalCommand<File[]> = createCommand(
  "INSERT_IMAGE_FILES_COMMAND",
);

const NOTICE_DURATION_MS = 6000;
// A finished upload keeps its preview a little longer, until the image shows the stored file, so
// it never flashes as a broken image or an unfinished upload
const PREVIEW_RELEASE_DELAY_MS = 2000;

/** Where dropped files go: beside a top-level block, by its key. */
interface DropPlacement {
  key: NodeKey;
  before: boolean;
}

/**
 * Inserts an image in a new figure beside the block it was dropped at, or else after the block
 * holding the caret or in place of an empty paragraph, then puts the caret after the figure so
 * typing does not go into the caption.
 */
function $insertFigure(image: ImageNode, placement?: DropPlacement | null): FigureNode {
  const figure = $createFigureNode().append(image, $createFigureCaptionNode());
  const target = placement ? $getNodeByKey(placement.key) : null;
  if (placement && target?.isAttached()) {
    if (placement.before) target.insertBefore(figure);
    else target.insertAfter(figure);
    $selectAfterFigure(figure);
    return figure;
  }

  const selection = $getSelection();
  const anchor = $isRangeSelection(selection)
    ? selection.anchor.getNode()
    : $isNodeSelection(selection)
      ? (selection.getNodes()[0] ?? null)
      : null;
  const currentFigure = anchor && $findMatchingParent(anchor, $isFigureNode);
  const emptyParagraph =
    $isRangeSelection(selection) && selection.isCollapsed() && $isParagraphNode(anchor)
      ? anchor.isEmpty() && anchor
      : null;

  if (currentFigure) {
    currentFigure.insertAfter(figure);
  } else if (emptyParagraph) {
    emptyParagraph.replace(figure);
  } else if ($isRangeSelection(selection)) {
    $insertNodeToNearestRoot(figure);
  } else {
    $getRoot().append(figure);
  }
  $selectAfterFigure(figure);
  return figure;
}

function $selectAfterFigure(figure: FigureNode): void {
  const next = figure.getNextSibling();
  if ($isParagraphNode(next)) {
    next.selectStart();
  } else {
    const paragraph = $createParagraphNode();
    figure.insertAfter(paragraph);
    paragraph.select();
  }
}

function $imagesWithSrc(src: string): ImageNode[] {
  return $dfs()
    .map(({ node }) => node)
    .filter((node): node is ImageNode => $isImageNode(node) && node.getSrc() === src);
}

function loadImageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = src;
  });
}

const STORED_COPY_ATTEMPTS = 5;
const STORED_COPY_RETRY_MS = 3000;

/**
 * Waits until the stored copy of an upload loads, so the image never swaps to a file it cannot
 * show yet. Offline, it waits for the connection to come back before trying again.
 */
async function waitForStoredCopy(url: string, preview: string): Promise<void> {
  for (let attempt = 1; attempt <= STORED_COPY_ATTEMPTS; attempt++) {
    if (!navigator.onLine) {
      setUploadStatus(preview, { percentage: 100, waitingForConnection: true });
      await new Promise((resolve) => window.addEventListener("online", resolve, { once: true }));
      setUploadStatus(preview, { percentage: 100, waitingForConnection: false });
    }
    try {
      await loadImageSize(url);
      return;
    } catch {
      if (attempt < STORED_COPY_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, STORED_COPY_RETRY_MS));
      }
    }
  }
  // Still failing: swap anyway, the file is stored, and the image retries once back online
}

const fileLabel = (file: File) => file.name || "A pasted image";

interface UploadContext {
  editor: LexicalEditor;
  roomId: string;
  notify: (message: string) => void;
  updateSharedImages: SharedImageUpdater;
  /** Called when this tab's set of running uploads changes, to tell collaborators. */
  onUploadsChange: () => void;
}

function releasePreview(preview: string, context: UploadContext): void {
  localImagePreviews.delete(preview);
  setUploadStatus(preview, null);
  URL.revokeObjectURL(preview);
  context.onUploadsChange();
}

/**
 * Uploads a file, showing its progress on the image. The storage client retries a dropped
 * connection on its own schedule (waits doubling from 1 s, giving up after about 17 minutes),
 * which can leave an upload idle for minutes after the network is back. So if the connection
 * drops, the badge says so, and the upload restarts as soon as the browser is online again.
 * Errors other than that (offline before the upload starts, storage refusing it) are thrown.
 */
async function uploadWithReconnect(
  pathname: string,
  file: File,
  preview: string,
  roomId: string,
): ReturnType<typeof upload> {
  for (;;) {
    const controller = new AbortController();
    let wentOffline = false;
    let restarting = false;
    const onOffline = () => {
      wentOffline = true;
      setUploadStatus(preview, {
        percentage: getUploadStatus(preview)?.percentage ?? 0,
        waitingForConnection: true,
      });
    };
    const onOnline = () => {
      if (!wentOffline) return;
      restarting = true;
      controller.abort();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    setUploadStatus(preview, { percentage: 0, waitingForConnection: false });

    try {
      return await upload(pathname, file, {
        access: "public",
        handleUploadUrl: "/api/uploads",
        clientPayload: JSON.stringify({ roomId }),
        contentType: file.type,
        abortSignal: controller.signal,
        onUploadProgress: ({ percentage }) => {
          if (!wentOffline) setUploadStatus(preview, { percentage, waitingForConnection: false });
        },
      });
    } catch (error) {
      if (!restarting) throw error;
    } finally {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    }
  }
}

/**
 * Points every image showing a preview at its stored file. Never an undo step: the first undo
 * removes the whole image, not just its stored file.
 */
function showStoredFile(
  preview: string,
  url: string,
  updateSharedImages: SharedImageUpdater,
): void {
  updateSharedImages((image) => image.src === preview, { __src: url });
}

/**
 * Undo, redo and paste can bring back a copy of an image from before its upload finished, whose
 * preview is gone. Such a copy is pointed at the stored file as soon as it appears.
 */
function registerPreviewRecovery(
  editor: LexicalEditor,
  updateSharedImages: SharedImageUpdater,
): () => void {
  return editor.registerMutationListener(ImageNode, (mutations) => {
    if (storedImageUrls.size === 0 || !editor.isEditable()) return;
    const previews = editor.getEditorState().read(
      () =>
        new Set(
          [...mutations.keys()].flatMap((key) => {
            const node = $getNodeByKey(key);
            return $isImageNode(node) && storedImageUrls.has(node.getSrc()) ? [node.getSrc()] : [];
          }),
        ),
    );
    if (previews.size === 0) return;
    // After this update has reached the shared document
    setTimeout(() => {
      for (const preview of previews) {
        const url = storedImageUrls.get(preview);
        if (url) showStoredFile(preview, url, updateSharedImages);
      }
    }, 0);
  });
}

/**
 * Uploads the file behind a local preview, then points every image showing that preview at the
 * stored file. A failed upload removes the image again.
 */
function uploadPreview(file: File, preview: string, context: UploadContext): void {
  const { editor, roomId, notify, updateSharedImages } = context;
  const extension = file.type.split("/")[1] ?? "png";
  const fileName = file.name.replace(/[^\w.-]+/g, "-") || `image.${extension}`;

  uploadWithReconnect(`${imageUploadFolder(roomId)}${fileName}`, file, preview, roomId)
    .then(async (blob) => {
      // Swap only once the stored copy has loaded, so the image does not flash or break; the
      // preview shows "Uploading…" until then
      await waitForStoredCopy(blob.url, preview);
      storedImageUrls.set(preview, blob.url);
      showStoredFile(preview, blob.url, updateSharedImages);
      setTimeout(() => {
        releasePreview(preview, context);
        // The swap is not a local edit, so the snapshot is asked for
        editor.dispatchCommand(REQUEST_DOCUMENT_SNAPSHOT_COMMAND, undefined);
      }, PREVIEW_RELEASE_DELAY_MS);
    })
    .catch((error) => {
      console.error("Image upload failed:", error);
      editor.update(() => {
        $imagesWithSrc(preview).forEach((node) => {
          const parent = node.getParent();
          if ($isFigureNode(parent)) parent.remove();
          else node.remove();
        });
      });
      releasePreview(preview, context);
      notify(`${fileLabel(file)} could not be uploaded. Please try again.`);
    });
}

/**
 * Inserts each file at once from a local preview, then uploads it. Dropped files go where they
 * were dropped, in order; others go at the caret.
 */
async function insertImageFiles(
  files: File[],
  context: UploadContext,
  dropPlacement?: DropPlacement | null,
): Promise<void> {
  const { editor, notify } = context;
  let placement = dropPlacement ?? null;
  for (const file of files) {
    const problem = imageUploadProblem(file);
    if (problem) {
      notify(problem);
      continue;
    }

    const preview = URL.createObjectURL(file);
    const natural = await loadImageSize(preview).catch(() => null);
    if (!natural) {
      URL.revokeObjectURL(preview);
      notify(`${fileLabel(file)} could not be read as an image.`);
      continue;
    }

    localImagePreviews.add(preview);
    context.onUploadsChange();
    const root = editor.getRootElement();
    const size = root ? fitImageSize(natural, measureImageBounds(root)) : natural;
    editor.update(() => {
      const figure = $insertFigure(
        $createImageNode({
          src: preview,
          altText: file.name.replace(/\.[^/.]+$/, "") || "Document image",
          width: size.width,
          height: size.height,
          alignment: "center",
        }),
        placement,
      );
      // The next dropped file follows this one
      if (placement) placement = { key: figure.getKey(), before: false };
    });
    uploadPreview(file, preview, context);
  }
}

/**
 * Images pasted as inline data became local previews while the paste was imported: uploads those
 * that made it into the document and lets go of the rest.
 */
function startPastedUploads(editorState: EditorState, context: UploadContext): void {
  if (refusedPastedImages.length > 0) context.notify(refusedPastedImages.splice(0).join(" "));
  if (pendingPastedImages.size === 0) return;

  const inDocument = editorState.read(
    () => new Set($dfs().flatMap(({ node }) => ($isImageNode(node) ? [node.getSrc()] : []))),
  );
  for (const [preview, file] of pendingPastedImages) {
    pendingPastedImages.delete(preview);
    if (inDocument.has(preview)) uploadPreview(file, preview, context);
    else releasePreview(preview, context);
  }
  context.onUploadsChange();
}

const htmlHasText = (html: string) =>
  (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").trim() !== "";

/** A drag carrying files from outside the page, rather than an image moved within it. */
const isFileDrag = (event: DragEvent) => {
  const types = event.dataTransfer?.types ?? [];
  return types.includes("Files") && !types.includes(IMAGE_DRAG_TYPE);
};

function imageFiles(transfer: DataTransfer | null | undefined): File[] {
  // An image moved within the document can carry its file too; FigurePlugin moves it instead
  if (!transfer || transfer.types.includes(IMAGE_DRAG_TYPE)) return [];
  // Content copied from Word, Google Docs or a page can also carry a picture of itself as a file:
  // the content is pasted instead, and its own images are uploaded as it is imported
  const html = transfer.getData("text/html");
  if (html && htmlHasText(html)) return [];
  return Array.from(transfer.files).filter((file) => file.type.startsWith("image/"));
}

export function ImagesPlugin() {
  const [editor] = useLexicalComposerContext();
  const roomId = useRoom().id;
  const updateMyPresence = useUpdateMyPresence();
  const updateSharedImages = useSharedImageUpdater();
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // Closing or refreshing the tab asks first while an upload is running; Liveblocks' own warning
  // only covers edits
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (localImagePreviews.size === 0) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    const context: UploadContext = {
      editor,
      roomId,
      notify: setNotice,
      updateSharedImages,
      onUploadsChange: () => updateMyPresence({ uploadingImages: [...localImagePreviews] }),
    };
    const insertFiles = (files: File[], placement?: DropPlacement | null) => {
      void insertImageFiles(files, context, placement);
    };

    // Dropped files show where they will land, between blocks, and land there
    const line = createDropLine();
    const root = () => editor.getRootElement();
    const isOverDocument = (event: DragEvent) =>
      event.target instanceof Node && !!root()?.closest(".editor-viewport")?.contains(event.target);
    const isInEditor = (event: DragEvent) =>
      event.target instanceof Node && !!root()?.contains(event.target);

    const onFileDragOver = (event: DragEvent) => {
      // Always prevented, so a file dropped anywhere on the page is never opened by the browser
      event.preventDefault();
      const canDrop = editor.isEditable() && isOverDocument(event);
      if (event.dataTransfer) event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
      line.show(canDrop ? blockDropTarget(editor, event.clientY) : null);
    };

    /** Inserts dropped files beside the block under the line; true if the drop was handled. */
    const onFileDrop = (event: DragEvent): boolean => {
      line.hide();
      const transfer = event.dataTransfer;
      // Content dragged from a page can carry a picture of itself: the content is dropped instead
      const html = transfer?.getData("text/html");
      if (html && htmlHasText(html) && isInEditor(event)) return false;
      event.preventDefault();
      if (!editor.isEditable() || !isOverDocument(event)) return true;

      const files = imageFiles(transfer);
      if (files.length === 0) {
        setNotice("Only PNG, JPEG, GIF and WebP images can be added to a document.");
        return true;
      }
      const target = blockDropTarget(editor, event.clientY);
      const placement = target
        ? editor.getEditorState().read(
            () => {
              const node = $getNearestNodeFromDOMNode(target.element);
              return node ? { key: node.getKey(), before: target.before } : null;
            },
            { editor },
          )
        : null;
      insertFiles(files, placement);
      return true;
    };

    // Margins and gaps between pages are outside the editor, so the window handles drops there;
    // a read-only editor passes no drag events to plugins, so for viewers it handles them all
    const isWindowDrag = (event: DragEvent) =>
      isFileDrag(event) && (!editor.isEditable() || !isInEditor(event));
    const onWindowDragOver = (event: DragEvent) => {
      if (isWindowDrag(event)) onFileDragOver(event);
    };
    const onWindowDrop = (event: DragEvent) => {
      if (isWindowDrag(event)) onFileDrop(event);
    };
    const onWindowDragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) line.hide();
    };
    window.addEventListener("dragover", onWindowDragOver);
    window.addEventListener("drop", onWindowDrop);
    window.addEventListener("dragleave", onWindowDragLeave);

    return mergeRegister(
      editor.registerCommand<InsertImagePayload>(
        INSERT_IMAGE_COMMAND,
        (payload) => {
          editor.update(() => $insertFigure($createImageNode(payload)));
          return true;
        },
        COMMAND_PRIORITY_EDITOR,
      ),

      editor.registerCommand(
        INSERT_IMAGE_FILES_COMMAND,
        (files) => {
          insertFiles(files);
          return true;
        },
        COMMAND_PRIORITY_EDITOR,
      ),

      editor.registerCommand(
        PASTE_COMMAND,
        (event: ClipboardEvent) => {
          const files = imageFiles(event.clipboardData);
          if (files.length === 0) return false;
          event.preventDefault();
          insertFiles(files);
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),

      // Over the text and over images alike, including while an image is selected
      editor.registerCommand(
        DRAGOVER_COMMAND,
        (event: DragEvent) => {
          if (!isFileDrag(event)) return false;
          onFileDragOver(event);
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),

      editor.registerCommand(
        DROP_COMMAND,
        (event: DragEvent) => isFileDrag(event) && onFileDrop(event),
        COMMAND_PRIORITY_HIGH,
      ),

      registerPreviewRecovery(editor, updateSharedImages),

      editor.registerUpdateListener(({ editorState }) => startPastedUploads(editorState, context)),

      () => {
        window.removeEventListener("dragover", onWindowDragOver);
        window.removeEventListener("drop", onWindowDrop);
        window.removeEventListener("dragleave", onWindowDragLeave);
        line.remove();
      },
    );
  }, [editor, roomId, updateMyPresence, updateSharedImages]);

  if (!notice) return null;

  return createPortal(
    <div
      role="alert"
      className="border-border bg-surface text-foreground fixed bottom-6 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-lg print:hidden"
    >
      <AlertCircle className="text-destructive size-4 shrink-0" />
      <span>{notice}</span>
      <button
        type="button"
        onClick={() => setNotice(null)}
        className="text-muted hover:text-foreground ml-1 rounded p-0.5"
        aria-label="Dismiss"
      >
        <X className="size-3.5" />
      </button>
    </div>,
    document.body,
  );
}

export default ImagesPlugin;
