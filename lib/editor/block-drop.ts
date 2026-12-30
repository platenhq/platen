import type { LexicalEditor } from "lexical";

/** Where a drop lands: beside a top-level block of the document, above or below it. */
export interface BlockDropTarget {
  element: HTMLElement;
  before: boolean;
}

/**
 * The top-level block a drop at this height lands beside, and on which side. Only the height
 * counts, so a drop in a margin or a gap between pages lands beside the nearest block.
 */
export function blockDropTarget(editor: LexicalEditor, clientY: number): BlockDropTarget | null {
  const root = editor.getRootElement();
  if (!root) return null;
  let target: BlockDropTarget | null = null;
  for (const child of Array.from(root.children) as HTMLElement[]) {
    const rect = child.getBoundingClientRect();
    if (rect.height === 0) continue;
    if (clientY < rect.top + rect.height / 2) return { element: child, before: true };
    target = { element: child, before: false };
  }
  return target;
}

/** The line that shows where a drop will land. */
export function createDropLine(): {
  show: (target: BlockDropTarget | null) => void;
  hide: () => void;
  remove: () => void;
} {
  const line = document.createElement("div");
  line.className = "editor-drop-line";
  line.hidden = true;
  document.body.append(line);

  const hide = () => {
    line.hidden = true;
  };
  const show = (target: BlockDropTarget | null) => {
    if (!target) return hide();
    const rect = target.element.getBoundingClientRect();
    line.style.top = `${(target.before ? rect.top : rect.bottom) - 1}px`;
    line.style.left = `${rect.left}px`;
    line.style.width = `${rect.width}px`;
    line.hidden = false;
  };
  return { show, hide, remove: () => line.remove() };
}
