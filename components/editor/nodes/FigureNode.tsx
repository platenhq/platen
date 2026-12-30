"use client";

import {
  $applyNodeReplacement,
  $createParagraphNode,
  DOMConversionMap,
  DOMExportOutput,
  EditorConfig,
  ElementNode,
  LexicalEditor,
  LexicalNode,
  ParagraphNode,
  RangeSelection,
  SerializedElementNode,
} from "lexical";
import { $isImageNode } from "./ImageNode";

/**
 * A figure is one block holding exactly one image and the caption under it, so the two always
 * move, paginate and delete together. Both are ordinary document nodes (no nested editor), so a
 * caption saves, syncs and merges like any other text. FigurePlugin keeps the structure valid.
 */
export class FigureNode extends ElementNode {
  static getType(): string {
    return "figure";
  }

  static clone(node: FigureNode): FigureNode {
    return new FigureNode(node.__key);
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const dom = document.createElement("figure");
    dom.className = "editor-figure";
    return dom;
  }

  updateDOM(): boolean {
    return false;
  }

  // A figure whose image has not finished uploading is left out of saved and copied HTML, caption
  // included, rather than saved without its image
  exportDOM(editor: LexicalEditor): DOMExportOutput {
    const image = this.getChildren().find($isImageNode);
    if (image?.getSrc().startsWith("blob:")) return { element: null };
    return super.exportDOM(editor);
  }

  static importDOM(): DOMConversionMap | null {
    return {
      figure: () => ({ conversion: () => ({ node: $createFigureNode() }), priority: 1 }),
    };
  }

  static importJSON(serializedNode: SerializedElementNode): FigureNode {
    return $createFigureNode().updateFromJSON(serializedNode);
  }

  exportJSON(): SerializedElementNode {
    return { ...super.exportJSON(), type: "figure", version: 1 };
  }

  canBeEmpty(): false {
    return false;
  }

  canIndent(): false {
    return false;
  }

  getCaption(): FigureCaptionNode | null {
    return this.getChildren().find($isFigureCaptionNode) ?? null;
  }
}

export class FigureCaptionNode extends ElementNode {
  static getType(): string {
    return "figure-caption";
  }

  static clone(node: FigureCaptionNode): FigureCaptionNode {
    return new FigureCaptionNode(node.__key);
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const dom = document.createElement("figcaption");
    dom.className = "editor-figure-caption";
    return dom;
  }

  updateDOM(): boolean {
    return false;
  }

  static importDOM(): DOMConversionMap | null {
    return {
      figcaption: () => ({
        conversion: () => ({ node: $createFigureCaptionNode() }),
        priority: 1,
      }),
    };
  }

  // An empty caption is left out of saved and copied HTML
  exportDOM(): DOMExportOutput {
    if (this.isEmpty()) return { element: null };
    const element = document.createElement("figcaption");
    element.className = "editor-figure-caption";
    return { element };
  }

  static importJSON(serializedNode: SerializedElementNode): FigureCaptionNode {
    return $createFigureCaptionNode().updateFromJSON(serializedNode);
  }

  exportJSON(): SerializedElementNode {
    return { ...super.exportJSON(), type: "figure-caption", version: 1 };
  }

  canIndent(): false {
    return false;
  }

  // Enter in a caption continues in a new paragraph after the figure
  insertNewAfter(_selection: RangeSelection, restoreSelection = true): ParagraphNode {
    const paragraph = $createParagraphNode();
    (this.getParent() ?? this).insertAfter(paragraph, restoreSelection);
    return paragraph;
  }

  // Backspace at the start of a caption never merges it into the image
  collapseAtStart(): true {
    return true;
  }
}

export function $createFigureNode(): FigureNode {
  return $applyNodeReplacement(new FigureNode());
}

export function $isFigureNode(node: LexicalNode | null | undefined): node is FigureNode {
  return node instanceof FigureNode;
}

export function $createFigureCaptionNode(): FigureCaptionNode {
  return $applyNodeReplacement(new FigureCaptionNode());
}

export function $isFigureCaptionNode(
  node: LexicalNode | null | undefined,
): node is FigureCaptionNode {
  return node instanceof FigureCaptionNode;
}
