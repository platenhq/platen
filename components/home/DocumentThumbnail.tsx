"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  DEFAULT_PAGE_SETUP,
  MARGIN_SPECS,
  PAGE_SIZE_SPECS,
  isMarginPreset,
  isPaperSize,
} from "@/lib/page-setup";

interface DocumentThumbnailProps {
  /** Sanitized HTML of the document's opening blocks, saved by the server. */
  html: string | null;
  pageSize: string | null;
  margins: string | null;
  /** Shown on the page when there is no saved HTML yet. */
  children?: React.ReactNode;
}

// Blocks the editor moves to the next page whole when they don't fit; text flows line by line
const UNBREAKABLE =
  "figure, table, pre, iframe, .editor-callout, .editor-thumbnail-image, .editor-thumbnail-embed";

/**
 * Saved HTML loses the last line of a block that ends in a line break: the editor draws an empty
 * line there, a browser does not. Adds those lines back, so text sits where it does in the editor.
 */
function restoreBlankLines(content: HTMLElement): void {
  for (const block of content.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, blockquote")) {
    const last = block.lastChild;
    if (!(last instanceof HTMLBRElement) || last.dataset.blankLine) continue;
    if (block.childNodes.length < 2) continue;
    const line = document.createElement("br");
    line.dataset.blankLine = "true";
    block.append(line);
  }
}

/**
 * Loads the original of an image whose small copy failed, as when the server could not fetch it in
 * time. Originals are left alone, so an image that is gone is tried only once more.
 */
function loadOriginal(image: HTMLImageElement): void {
  const { pathname, searchParams } = new URL(image.src, window.location.href);
  const original = pathname === "/_next/image" ? searchParams.get("url") : null;
  if (original) image.src = original;
}

/**
 * Hides what belongs to the next page: a block kept whole that crosses the bottom of the page, the
 * lines of text that don't fit, and everything after them.
 */
function hideNextPage(content: HTMLElement): void {
  let pageEnded = false;
  for (const block of Array.from(content.children)) {
    if (!(block instanceof HTMLElement)) continue;
    block.style.visibility = pageEnded ? "hidden" : "";
    block.style.clipPath = "";
    if (pageEnded) continue;

    const room = content.clientHeight - block.offsetTop;
    if (block.offsetHeight <= room) continue;
    pageEnded = true;
    if (block.matches(UNBREAKABLE) || block.querySelector("img, table, iframe")) {
      // A block at the top of the page is taller than the page, so it stays and is cropped
      if (block.previousElementSibling) block.style.visibility = "hidden";
    } else if (block.matches("p, h1, h2, h3, h4, h5, h6")) {
      const lineHeight = parseFloat(getComputedStyle(block).lineHeight);
      if (!lineHeight) continue;
      const shown = Math.max(0, Math.floor(room / lineHeight)) * lineHeight;
      if (shown > 0) block.style.clipPath = `inset(0 0 ${block.offsetHeight - shown}px 0)`;
      else block.style.visibility = "hidden";
    }
  }
}

/**
 * The document's first page in miniature: its opening blocks laid out at the real paper size and
 * margins with the editor's own styles, scaled down to the card and cropped to one page.
 */
export const DocumentThumbnail = ({
  html,
  pageSize,
  margins,
  children,
}: DocumentThumbnailProps) => {
  const page = PAGE_SIZE_SPECS[isPaperSize(pageSize) ? pageSize : DEFAULT_PAGE_SETUP.pageSize];
  const margin = MARGIN_SPECS[isMarginPreset(margins) ? margins : DEFAULT_PAGE_SETUP.margins];
  const frameRef = useRef<HTMLDivElement>(null);
  // Zero until the card is measured, so the full-size page never shows
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / page.width),
    );
    observer.observe(frame);
    return () => observer.disconnect();
  }, [page.width]);

  // Images change the layout as they load; their load event doesn't bubble, so it is captured
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    restoreBlankLines(content);
    const update = () => hideNextPage(content);
    update();
    const onError = ({ target }: Event) => {
      if (target instanceof HTMLImageElement) loadOriginal(target);
    };
    content.addEventListener("load", update, true);
    content.addEventListener("error", onError, true);
    // Images that failed before this ran
    for (const image of content.querySelectorAll("img")) {
      if (image.complete && image.naturalWidth === 0) loadOriginal(image);
    }
    return () => {
      content.removeEventListener("load", update, true);
      content.removeEventListener("error", onError, true);
    };
  }, [html, page, margin]);

  return (
    <div
      ref={frameRef}
      aria-hidden
      className="document-thumbnail bg-page pointer-events-none relative w-full overflow-hidden select-none"
      style={{ aspectRatio: `${page.width} / ${page.height}` }}
    >
      <div
        className="text-foreground absolute top-0 left-0 origin-top-left text-left text-base leading-5"
        style={{
          width: page.width,
          height: page.height,
          padding: `${margin.padY}px ${margin.padX}px`,
          transform: `scale(${scale})`,
          visibility: scale ? "visible" : "hidden",
        }}
      >
        {/* Content past the bottom margin belongs to the next page */}
        {html ? (
          <div
            ref={contentRef}
            className="relative h-full overflow-hidden"
            // Sanitized on the server before it was stored (lib/html/sanitize.ts)
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <div className="h-full overflow-hidden">{children}</div>
        )}
      </div>
    </div>
  );
};

export default DocumentThumbnail;
