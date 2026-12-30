"use client";

import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $findMatchingParent,
  $getNearestBlockElementAncestorOrThrow,
  mergeRegister,
} from "@lexical/utils";
import {
  $createNodeSelection,
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $hasUpdateTag,
  $isElementNode,
  $isLineBreakNode,
  $isParagraphNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isTextNode,
  $setSelection,
  COLLABORATION_TAG,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  DRAGOVER_COMMAND,
  DROP_COMMAND,
  ElementNode,
  HISTORIC_TAG,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  LexicalEditor,
  LexicalNode,
  PASTE_COMMAND,
  ParagraphNode,
  RangeSelection,
} from "lexical";
import { $isImageNode, IMAGE_DRAG_TYPE, ImageNode } from "@/components/editor/nodes/ImageNode";
import {
  $createFigureCaptionNode,
  $createFigureNode,
  $isFigureCaptionNode,
  $isFigureNode,
  FigureCaptionNode,
  FigureNode,
} from "@/components/editor/nodes/FigureNode";
import { blockDropTarget, createDropLine } from "@/lib/editor/block-drop";

// ── STRUCTURE ────────────────────────────────────────────────────────────────

/**
 * Splits a paragraph holding images (pasted content, or an older image being edited) into one
 * figure per image. The text after each image, up to the next image, becomes that image's caption; the
 * text before the first image stays in the paragraph.
 */
function $splitImageParagraph(paragraph: ParagraphNode): void {
  let insertAfter: LexicalNode = paragraph;
  let caption: FigureCaptionNode | null = null;

  for (const child of paragraph.getChildren()) {
    if ($isImageNode(child)) {
      caption = $createFigureCaptionNode();
      const figure = $createFigureNode().append(child, caption);
      insertAfter.insertAfter(figure);
      insertAfter = figure;
    } else if (caption) {
      // Line breaks between an image and its caption are layout, not caption text
      if ($isLineBreakNode(child) && caption.isEmpty()) child.remove();
      else caption.append(child);
    }
  }

  const trailing = caption?.getLastChild();
  if ($isLineBreakNode(trailing)) trailing.remove();
  if (paragraph.getTextContent().trim() === "") paragraph.remove();
}

/** Puts an image that is not in a figure into one. */
function $normalizeImage(image: ImageNode): void {
  const parent = image.getParent();
  if (!parent || $isFigureNode(parent)) return;

  if ($isParagraphNode(parent)) {
    $splitImageParagraph(parent);
    return;
  }

  const figure = $createFigureNode();
  if ($isRootOrShadowRoot(parent)) {
    image.replace(figure);
  } else {
    // An image inside a heading, list or link moves to a figure after that block
    const block = $findMatchingParent(parent, (node) => $isRootOrShadowRoot(node.getParent()));
    (block ?? parent).insertAfter(figure);
  }
  figure.append(image, $createFigureCaptionNode());
}

/**
 * Keeps a figure to one image followed by one caption. A figure that lost its image becomes a
 * paragraph holding its caption text, so no text is lost.
 */
function $normalizeFigure(figure: FigureNode): void {
  const children = figure.getChildren();
  const image = children.find($isImageNode);

  if (!image) {
    const paragraph = $createParagraphNode();
    for (const child of children) {
      if ($isFigureCaptionNode(child)) paragraph.append(...child.getChildren());
      else if (child.isInline()) paragraph.append(child);
      else figure.insertBefore(child);
    }
    if (paragraph.getTextContent().trim() === "") figure.remove();
    else figure.replace(paragraph);
    return;
  }

  let caption = children.find($isFigureCaptionNode);
  if (!caption) caption = $createFigureCaptionNode();
  if (!figure.getFirstChild()?.is(image)) figure.getFirstChildOrThrow().insertBefore(image);
  if (!image.getNextSibling()?.is(caption)) image.insertAfter(caption);

  // Anything else is moved out: inline content into the caption, blocks after the figure
  let insertAfter: LexicalNode = figure;
  for (const child of figure.getChildren()) {
    if (child.is(image) || child.is(caption)) continue;
    if (child.isInline()) {
      caption.append(child);
    } else {
      insertAfter.insertAfter(child);
      insertAfter = child;
    }
  }

  // A line between two figures and after the last block, so the caret can always reach the space
  // beside a figure (a figure moved to the next page leaves the rest of its page empty)
  const next = figure.getNextSibling();
  if (!next || $isFigureNode(next)) figure.insertAfter($createParagraphNode());
  if ($isFigureNode(figure.getPreviousSibling())) figure.insertBefore($createParagraphNode());
}

/** Keeps a caption inside a figure, holding text only. */
function $normalizeCaption(caption: FigureCaptionNode): void {
  const figure = caption.getParent();
  if (!$isFigureNode(figure)) {
    caption.replace($createParagraphNode(), true);
    return;
  }
  for (const child of caption.getChildren()) {
    if (child.isInline()) continue;
    if ($isElementNode(child)) {
      // Pasted paragraphs are flattened into the caption
      for (const grandchild of child.getChildren()) child.insertBefore(grandchild);
      child.remove();
    } else {
      figure.insertAfter(child);
    }
  }
}

function $normalize(node: LexicalNode | null): void {
  if (!node?.isAttached()) return;
  if ($isImageNode(node)) $normalizeImage(node);
  else if ($isFigureNode(node)) $normalizeFigure(node);
  else if ($isFigureCaptionNode(node)) $normalizeCaption(node);
}

/**
 * Normalizes figures as part of the user's own edits, so a change and its cleanup are one undo
 * step. Changes from collaborators, the initial load and undo are left alone: whoever made them
 * already normalized them, and an update tagged collaboration or historic is never synced back.
 *
 * Registering a transform also runs it over every image already in the document. That run is
 * skipped too: opening a document must not change it, and several editors opening one with images
 * from before figures would each convert them, which merges into duplicates. Those images stay
 * inline and display as they are.
 */
function registerNormalization(editor: LexicalEditor): () => void {
  let registering = true;
  const transform = (node: LexicalNode) => {
    if (registering || $hasUpdateTag(HISTORIC_TAG) || $hasUpdateTag(COLLABORATION_TAG)) return;
    $normalize(node);
  };

  const unregister = mergeRegister(
    editor.registerNodeTransform(ImageNode, transform),
    editor.registerNodeTransform(FigureNode, transform),
    editor.registerNodeTransform(FigureCaptionNode, transform),
  );
  // That run is committed in a microtask queued during registration, and other updates made before
  // it would run the transforms over the same images again
  queueMicrotask(() => {
    registering = false;
  });
  return unregister;
}

// ── KEYBOARD ─────────────────────────────────────────────────────────────────

function $selectImage(figure: FigureNode): void {
  const image = figure.getChildren().find($isImageNode);
  if (!image) return;
  const selection = $createNodeSelection();
  selection.add(image.getKey());
  $setSelection(selection);
}

/** The block holding a collapsed caret, if the caret is at its start or end. */
function $caretBlock(selection: RangeSelection, edge: "start" | "end"): ElementNode | null {
  if (!selection.isCollapsed()) return null;
  const { offset } = selection.anchor;
  const node = selection.anchor.getNode();
  const block = $getNearestBlockElementAncestorOrThrow(node);

  if (edge === "start") {
    if (offset !== 0) return null;
    return node.is(block) || node.is(block.getFirstDescendant()) ? block : null;
  }
  if (node.is(block)) return offset === block.getChildrenSize() ? block : null;
  const last = block.getLastDescendant();
  const size = $isTextNode(node) ? node.getTextContentSize() : 0;
  return node.is(last) && offset === size ? block : null;
}

const isEmptyParagraph = (node: LexicalNode | null): node is ParagraphNode =>
  $isParagraphNode(node) && node.isEmpty();

/** An empty line that two figures would touch without; it is kept, never removed by a key. */
const isFigureSpacer = (node: LexicalNode | null): boolean =>
  isEmptyParagraph(node) &&
  $isFigureNode(node.getPreviousSibling()) &&
  (node.getNextSibling() === null || $isFigureNode(node.getNextSibling()));

/**
 * Backspace and Delete treat a figure as one block: they never merge text into a caption or an
 * image into a paragraph. Next to a figure, an empty line is removed, so the figure moves up,
 * unless it is the only line between two figures (or after the last one); otherwise the image is
 * selected first, and the next press deletes it.
 */
function registerFigureKeys(editor: LexicalEditor): () => void {
  const onBackspace = (event: KeyboardEvent | null) => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return false;
    const block = $caretBlock(selection, "start");
    if (!block) return false;

    if ($isFigureCaptionNode(block)) {
      event?.preventDefault();
      $selectImage(block.getParentOrThrow() as FigureNode);
      return true;
    }

    const previous = block.getPreviousSibling();
    if (!$isFigureNode(previous)) return false;
    event?.preventDefault();
    if (isEmptyParagraph(block)) {
      if (!isFigureSpacer(block)) block.remove();
      previous.getCaption()?.selectEnd();
    } else {
      $selectImage(previous);
    }
    return true;
  };

  const onDelete = (event: KeyboardEvent | null) => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return false;
    const block = $caretBlock(selection, "end");
    if (!block) return false;

    if ($isFigureCaptionNode(block)) {
      event?.preventDefault();
      const next = block.getParentOrThrow().getNextSibling();
      if (isEmptyParagraph(next) && !isFigureSpacer(next)) next.remove();
      return true;
    }

    const next = block.getNextSibling();
    if (!$isFigureNode(next)) return false;
    event?.preventDefault();
    if (isEmptyParagraph(block) && !isFigureSpacer(block)) block.remove();
    $selectImage(next);
    return true;
  };

  // Captions take plain text: pasted paragraphs, lists or tables would break the figure apart
  const onPaste = (event: ClipboardEvent | InputEvent | KeyboardEvent) => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || !("clipboardData" in event)) return false;
    if (!$findMatchingParent(selection.anchor.getNode(), $isFigureCaptionNode)) return false;
    const data = event.clipboardData;
    if (!data || data.files.length > 0) return false;
    const text = data.getData("text/plain");
    if (!text) return false;
    event.preventDefault();
    selection.insertRawText(text.replace(/\s*\n+\s*/g, " "));
    return true;
  };

  return mergeRegister(
    editor.registerCommand(KEY_BACKSPACE_COMMAND, onBackspace, COMMAND_PRIORITY_LOW),
    editor.registerCommand(KEY_DELETE_COMMAND, onDelete, COMMAND_PRIORITY_LOW),
    editor.registerCommand(PASTE_COMMAND, onPaste, COMMAND_PRIORITY_HIGH),
  );
}

// ── ARROW KEYS ───────────────────────────────────────────────────────────────

/** Whether the caret is on the first or last line of the block, measured on screen. */
function isCaretOnEdgeLine(
  editor: LexicalEditor,
  block: ElementNode,
  edge: "first" | "last",
): boolean {
  if (block.getTextContentSize() === 0) return true;
  const element = editor.getElementByKey(block.getKey());
  const selection = window.getSelection();
  if (!element || !selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  const caret = range.getClientRects()[0] ?? range.getBoundingClientRect();
  if (caret.height === 0) return false;

  const box = element.getBoundingClientRect();
  // The page may be zoomed, so the line height is scaled to screen pixels like the boxes
  const scale = element.offsetHeight ? box.height / element.offsetHeight : 1;
  const lineHeight = parseFloat(getComputedStyle(element).lineHeight) * scale || caret.height;
  return edge === "first"
    ? caret.top - box.top < lineHeight
    : box.bottom - caret.bottom < lineHeight;
}

/** Where the caret lands when it moves into a block: a figure's caret position is its caption. */
const $caretTarget = (node: LexicalNode | null): ElementNode | null =>
  $isFigureNode(node) ? node.getCaption() : $isElementNode(node) ? node : null;

/**
 * ArrowUp and ArrowDown step over a figure's image: from the line above a figure into its caption,
 * from the caption to the block after it, and back. Clicking the image still selects it.
 */
function registerFigureArrows(editor: LexicalEditor): () => void {
  const onArrow = (direction: "up" | "down") => (event: KeyboardEvent | null) => {
    if (event && (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey)) return false;
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
    const block = $getNearestBlockElementAncestorOrThrow(selection.anchor.getNode());
    const down = direction === "down";

    // From a caption, out past the figure; from beside a figure, into its caption
    const from = $isFigureCaptionNode(block) ? block.getParentOrThrow() : block;
    const sibling = down ? from.getNextSibling() : from.getPreviousSibling();
    if (!$isFigureCaptionNode(block) && !$isFigureNode(sibling)) return false;
    const target = $caretTarget(sibling);
    if (!target || !isCaretOnEdgeLine(editor, block, down ? "last" : "first")) return false;

    event?.preventDefault();
    if (down) target.selectStart();
    else target.selectEnd();
    return true;
  };

  return mergeRegister(
    editor.registerCommand(KEY_ARROW_DOWN_COMMAND, onArrow("down"), COMMAND_PRIORITY_LOW),
    editor.registerCommand(KEY_ARROW_UP_COMMAND, onArrow("up"), COMMAND_PRIORITY_LOW),
  );
}

// ── DRAG TO MOVE ─────────────────────────────────────────────────────────────

/**
 * Dragging an image moves its figure, with the caption, between blocks. A line shows where it
 * will land, and the move is one undo step.
 */
function registerFigureDrag(editor: LexicalEditor): () => void {
  const line = createDropLine();
  const hideLine = line.hide;

  const isImageDrag = (event: DragEvent) =>
    event.dataTransfer?.types.includes(IMAGE_DRAG_TYPE) ?? false;

  const onDragOver = (event: DragEvent) => {
    if (!isImageDrag(event)) return false;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    line.show(blockDropTarget(editor, event.clientY));
    return true;
  };

  const onDrop = (event: DragEvent) => {
    if (!isImageDrag(event)) return false;
    event.preventDefault();
    hideLine();
    const target = blockDropTarget(editor, event.clientY);
    const image = $getNodeByKey(event.dataTransfer?.getData(IMAGE_DRAG_TYPE) ?? "");
    if (!target || !$isImageNode(image)) return true;

    const parent = image.getParent();
    const moving = $isFigureNode(parent) ? parent : image;
    const targetNode = $getNearestNodeFromDOMNode(target.element);
    if (!targetNode || targetNode.is(moving)) return true;
    if (target.before) targetNode.insertBefore(moving);
    else targetNode.insertAfter(moving);

    const selection = $createNodeSelection();
    selection.add(image.getKey());
    $setSelection(selection);
    return true;
  };

  window.addEventListener("dragend", hideLine);
  return mergeRegister(
    editor.registerCommand(DRAGOVER_COMMAND, onDragOver, COMMAND_PRIORITY_HIGH),
    editor.registerCommand(DROP_COMMAND, onDrop, COMMAND_PRIORITY_HIGH),
    () => {
      window.removeEventListener("dragend", hideLine);
      line.remove();
    },
  );
}

/** Figures: one image with its caption, kept whole by editing, pagination and dragging. */
export default function FigurePlugin(): null {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return mergeRegister(
      registerNormalization(editor),
      registerFigureKeys(editor),
      registerFigureArrows(editor),
      registerFigureDrag(editor),
    );
  }, [editor]);

  return null;
}
