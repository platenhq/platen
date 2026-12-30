"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { LiveObject } from "@liveblocks/client";
import { useMutation, useSelf, useStorage } from "@liveblocks/react/suspense";
import {
  DEFAULT_PAGE_SETUP,
  MARGIN_SPECS,
  PAGE_SIZE_SPECS,
  type MarginPreset,
  type PageSetup,
  type PageSizePreset,
} from "@/lib/page-setup";

export {
  DEFAULT_PAGE_SETUP,
  MARGIN_SPECS,
  PAGE_SIZE_SPECS,
  type MarginPreset,
  type PageSetup,
  type PageSizePreset,
  type PaperSize,
} from "@/lib/page-setup";

export type DocumentViewMode = "pages" | "pageless" | "paged-engine";
export type ZoomPreset = "fit" | 50 | 75 | 90 | 100 | 125 | 150 | 200;

export interface PageLayoutConfig {
  pageSize: PageSizePreset;
  margins: MarginPreset;
  zoom: ZoomPreset;
  zoomFactor: number; // 0.5, 1.0, 1.5, etc.
  width: number; // in pixels
  minHeight: number; // in pixels
  /** Width between the margins of the document's paper, the same in every view. */
  contentWidth: number; // in pixels
  paddingX: number; // in pixels
  paddingY: number; // in pixels
  isPageless: boolean;
  viewMode: DocumentViewMode;
  isPagedEngine: boolean;
}

export const ZOOM_PRESETS: { label: string; value: ZoomPreset }[] = [
  { label: "Fit", value: "fit" },
  { label: "50%", value: 50 },
  { label: "75%", value: 75 },
  { label: "90%", value: 90 },
  { label: "100%", value: 100 },
  { label: "125%", value: 125 },
  { label: "150%", value: 150 },
  { label: "200%", value: 200 },
];

interface DocumentLayoutContextValue {
  layout: PageLayoutConfig;
  setPageSize: (size: PageSizePreset) => void;
  setMargins: (margin: MarginPreset) => void;
  setZoom: (zoom: ZoomPreset) => void;
  setViewMode: (mode: DocumentViewMode) => void;
  /** Whether the current user may change the document's paper size and margins. */
  canEditPageSetup: boolean;
  /** Each viewer's own sidebar preferences, saved with view mode and zoom. */
  showOutline: boolean;
  setShowOutline: (show: boolean) => void;
  showComments: boolean;
  setShowComments: (show: boolean) => void;
  /** Labels page breaks in the "Pages" view; the other views always label them. */
  showPageBreaks: boolean;
  setShowPageBreaks: (show: boolean) => void;
  enginePageCount: number;
  setEnginePageCount: (count: number) => void;
}

const DocumentLayoutContext = createContext<DocumentLayoutContextValue | undefined>(undefined);

export function DocumentLayoutProvider({
  children,
  initialZoom = 100,
}: {
  children: React.ReactNode;
  initialZoom?: ZoomPreset;
}): React.JSX.Element {
  const STORAGE_KEY = "platen_document_layout_prefs";

  // Paper size and margins come from the document. A read-only viewer cannot add a missing
  // setup to an older document, so fall back to the default until an editor opens it.
  const pageSetup = useStorage((root) => root.pageSetup) ?? DEFAULT_PAGE_SETUP;
  const canEditPageSetup = useSelf((me) => me.canWrite);
  const updatePageSetup = useMutation(({ storage }, changes: Partial<PageSetup>) => {
    const current = storage.get("pageSetup");
    if (current) {
      current.update(changes);
    } else {
      storage.set("pageSetup", new LiveObject({ ...DEFAULT_PAGE_SETUP, ...changes }));
    }
  }, []);

  // View mode, zoom and sidebars are each viewer's own preference
  const [viewMode, setViewModeState] = useState<DocumentViewMode>("paged-engine");
  const [enginePageCount, setEnginePageCount] = useState<number>(1);
  const [zoom, setZoomState] = useState<ZoomPreset>(initialZoom);
  const [showOutline, setShowOutline] = useState<boolean>(false);
  const [showComments, setShowComments] = useState<boolean>(true);
  const [showPageBreaks, setShowPageBreaks] = useState<boolean>(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1200,
  );

  // Hydrate preferences from localStorage on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : {};
      // The outline starts open on wide screens until the viewer chooses otherwise
      setShowOutline(
        typeof parsed.showOutline === "boolean"
          ? parsed.showOutline
          : window.matchMedia("(min-width: 1024px)").matches,
      );
      if (typeof parsed.showComments === "boolean") setShowComments(parsed.showComments);
      if (typeof parsed.showPageBreaks === "boolean") setShowPageBreaks(parsed.showPageBreaks);
      if (saved) {
        if (parsed.viewMode) {
          // Version 2 migration: if saved has no version or version < 2, upgrade legacy "pages" to "paged-engine"
          if ((!parsed.version || parsed.version < 2) && parsed.viewMode === "pages") {
            setViewModeState("paged-engine");
          } else {
            setViewModeState(parsed.viewMode);
          }
        }
        // Page size and margins saved before version 3 are ignored: they now belong to the document
        if (parsed.zoom !== undefined) setZoomState(parsed.zoom);
      }
    } catch {
      // Ignore localStorage parse errors
    }
  }, []);

  // Save preferences to localStorage whenever they change (version 3)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 3,
          viewMode,
          zoom,
          showOutline,
          showComments,
          showPageBreaks,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [viewMode, zoom, showOutline, showComments, showPageBreaks]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };

    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const setPageSize = (size: PageSizePreset) => {
    if (size === "pageless") {
      setViewModeState("pageless");
      return;
    }
    if (canEditPageSetup) updatePageSetup({ pageSize: size });
    if (viewMode === "pageless") setViewModeState("paged-engine");
  };

  const setViewMode = (mode: DocumentViewMode) => {
    setViewModeState(mode);
  };

  const setMargins = (m: MarginPreset) => {
    if (canEditPageSetup) updatePageSetup({ margins: m });
  };

  const setZoom = (z: ZoomPreset) => {
    setZoomState(z);
  };

  const { margins } = pageSetup;
  // The page layout menu shows Pageless as the active size while the viewer is in that view
  const pageSize: PageSizePreset = viewMode === "pageless" ? "pageless" : pageSetup.pageSize;

  const zoomFactor = useMemo<number>(() => {
    if (typeof zoom === "number") {
      return zoom / 100;
    }
    // Dynamic "Fit" calculation matching Google Docs (fills viewport width with balanced gutters)
    const sizeSpec = PAGE_SIZE_SPECS[pageSize];
    if (sizeSpec.isPageless) return 1.0;

    const availableWidth = Math.max(320, viewportWidth - 96);
    const factor = availableWidth / sizeSpec.width;
    return Math.min(2.0, Math.max(0.5, Math.round(factor * 100) / 100));
  }, [zoom, pageSize, viewportWidth]);

  const layout = useMemo<PageLayoutConfig>(() => {
    const sizeSpec = PAGE_SIZE_SPECS[pageSize];
    const marginSpec = MARGIN_SPECS[margins];
    const isPageless = viewMode === "pageless";
    const isPagedEngine = viewMode === "paged-engine";

    return {
      pageSize,
      margins,
      zoom,
      zoomFactor,
      width: sizeSpec.width,
      minHeight: sizeSpec.height,
      contentWidth: PAGE_SIZE_SPECS[pageSetup.pageSize].width - marginSpec.padX * 2,
      paddingX: isPageless ? 48 : marginSpec.padX,
      paddingY: isPageless ? 32 : marginSpec.padY,
      isPageless,
      viewMode,
      isPagedEngine,
    };
  }, [pageSize, pageSetup.pageSize, margins, zoom, zoomFactor, viewMode]);

  // Keep CSS Variables on :root synchronized
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty(
        "--page-width",
        layout.isPageless ? "100%" : `${layout.width}px`,
      );
      document.documentElement.style.setProperty(
        "--page-height",
        layout.isPageless ? "auto" : `${layout.minHeight}px`,
      );
      document.documentElement.style.setProperty("--page-padding-x", `${layout.paddingX}px`);
      document.documentElement.style.setProperty("--page-padding-y", `${layout.paddingY}px`);
      document.documentElement.style.setProperty("--page-zoom", `${layout.zoomFactor}`);
    }
  }, [layout]);

  return (
    <DocumentLayoutContext.Provider
      value={{
        layout,
        setPageSize,
        setMargins,
        setZoom,
        setViewMode,
        canEditPageSetup,
        showOutline,
        setShowOutline,
        showComments,
        setShowComments,
        showPageBreaks,
        setShowPageBreaks,
        enginePageCount,
        setEnginePageCount,
      }}
    >
      {children}
    </DocumentLayoutContext.Provider>
  );
}

export function useDocumentLayout(): DocumentLayoutContextValue {
  const context = useContext(DocumentLayoutContext);
  if (!context) {
    throw new Error("useDocumentLayout must be used within a DocumentLayoutProvider");
  }
  return context;
}
