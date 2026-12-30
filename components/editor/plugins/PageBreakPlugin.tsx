"use client";

import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $findMatchingParent,
  $getNearestBlockElementAncestorOrThrow,
  $insertNodeToNearestRoot,
  mergeRegister,
} from "@lexical/utils";
import {
  $createParagraphNode,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isRootNode,
  $isRootOrShadowRoot,
  $isTextNode,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_LOW,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  KEY_ENTER_COMMAND,
  type LexicalNode,
} from "lexical";
import { useEffect } from "react";
import {
  $createPageBreakNode,
  $isPageBreakNode,
  INSERT_PAGE_BREAK_COMMAND,
} from "../nodes/PageBreakNode";
import { $isFigureNode } from "../nodes/FigureNode";

/**
 * Moves a caret inside a line past the spaces after it, so they stay at the end of the text before
 * a break. A page starting with a space would leave that space, and the caret, on the page before.
 */
function $moveCaretPastSpaces(): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;
  let node: LexicalNode | null = selection.anchor.getNode();
  let { offset } = selection.anchor;
  if (!$isTextNode(node) || (offset === 0 && !node.getPreviousSibling())) return;
  while ($isTextNode(node)) {
    const text: string = node.getTextContent().slice(offset);
    const spaces = text.length - text.trimStart().length;
    if (spaces > 0) node.select(offset + spaces, offset + spaces);
    if (spaces < text.length) return;
    node = node.getNextSibling();
    offset = 0;
  }
}

/**
 * Inserts a page break at the caret, splitting the paragraph there. Inside a figure or a table the
 * break goes after the whole block instead: a page never ends inside a caption or a cell.
 */
function $insertPageBreak(): void {
  const pageBreak = $createPageBreakNode();
  const selected = $getSelection()?.getNodes()[0];
  const nested =
    selected &&
    $findMatchingParent(
      selected,
      (node) => $isFigureNode(node) || ($isRootOrShadowRoot(node) && !$isRootNode(node)),
    );
  if (!nested) {
    $moveCaretPastSpaces();
    $insertNodeToNearestRoot(pageBreak);
    return;
  }

  let block: LexicalNode = nested;
  for (let parent = block.getParent(); parent && !$isRootNode(parent); parent = block.getParent()) {
    block = parent;
  }
  block.insertAfter(pageBreak);
  // The caret moves on to the new page
  let next = pageBreak.getNextSibling();
  if (!$isParagraphNode(next)) {
    next = $createParagraphNode();
    pageBreak.insertAfter(next);
  }
  next.selectStart();
}

/**
 * The page break beside a collapsed caret: before the caret's block when the caret is at its
 * start, after it when at its end.
 */
function $adjacentPageBreak(direction: "before" | "after") {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  const { offset } = selection.anchor;
  const node = selection.anchor.getNode();
  const block = $getNearestBlockElementAncestorOrThrow(node);

  if (direction === "before") {
    const atStart = offset === 0 && (node.is(block) || node.is(block.getFirstDescendant()));
    const previous = block.getPreviousSibling();
    return atStart && $isPageBreakNode(previous) ? previous : null;
  }
  const size = $isTextNode(node) ? node.getTextContentSize() : block.getChildrenSize();
  const atEnd = offset === size && (node.is(block) || node.is(block.getLastDescendant()));
  const next = block.getNextSibling();
  return atEnd && $isPageBreakNode(next) ? next : null;
}

export function PageBreakPlugin(): null {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    // Backspace after a page break, or Delete before one, removes it in one press
    const removeAdjacent = (direction: "before" | "after") => (event: KeyboardEvent | null) => {
      const pageBreak = $adjacentPageBreak(direction);
      if (!pageBreak) return false;
      event?.preventDefault();
      pageBreak.remove();
      return true;
    };

    return mergeRegister(
      editor.registerCommand(
        INSERT_PAGE_BREAK_COMMAND,
        () => {
          editor.update($insertPageBreak);
          return true;
        },
        COMMAND_PRIORITY_EDITOR,
      ),
      // Ctrl+Enter (Cmd+Enter on macOS) starts a new page, as in Word and Google Docs
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event: KeyboardEvent | null) => {
          if (!event || !(event.ctrlKey || event.metaKey)) return false;
          event.preventDefault();
          return editor.dispatchCommand(INSERT_PAGE_BREAK_COMMAND, undefined);
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(KEY_BACKSPACE_COMMAND, removeAdjacent("before"), COMMAND_PRIORITY_LOW),
      editor.registerCommand(KEY_DELETE_COMMAND, removeAdjacent("after"), COMMAND_PRIORITY_LOW),
    );
  }, [editor]);

  return null;
}
