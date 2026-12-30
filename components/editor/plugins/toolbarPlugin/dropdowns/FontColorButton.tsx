"use client";

import React, { useState } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $patchStyleText } from "@lexical/selection";
import { $getSelection, $isRangeSelection } from "lexical";
import { useToolbarState } from "@/context/ToolbarContext";
import CustomToolbarButton from "@/components/ui/custom/CustomToolbarButton";
import {
  CustomPopover,
  CustomPopoverTrigger,
  CustomPopoverContent,
} from "@/components/ui/custom/CustomPopover";
import CustomColorPicker from "@/components/ui/custom/CustomColorPicker";
import CustomColorModal from "@/components/ui/custom/CustomColorModal";

// Black counts as automatic: it is the light theme's text colour, unreadable on the dark page
const isAutomatic = (color: string) =>
  /^(?:|#000|#000000|black|rgb\(0, ?0, ?0\))$/i.test(color.trim());

export default function FontColorButton({
  disabled = false,
}: {
  disabled?: boolean;
}): React.JSX.Element {
  const [editor] = useLexicalComposerContext();
  const { toolbarState } = useToolbarState();
  const [isOpen, setIsOpen] = useState(false);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);

  // Empty when the text has no colour of its own and follows the theme
  const activeColor = isAutomatic(toolbarState.fontColor) ? "" : toolbarState.fontColor;

  const handleSelectColor = (color: string | null) => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $patchStyleText(selection, { color: color && !isAutomatic(color) ? color : null });
      }
    });
    setIsOpen(false);
    setIsCustomModalOpen(false);
  };

  const handleOpenCustomModal = () => {
    setIsOpen(false);
    setIsCustomModalOpen(true);
  };

  return (
    <>
      <CustomPopover open={isOpen} onOpenChange={setIsOpen}>
        <CustomPopoverTrigger asChild>
          <CustomToolbarButton
            disabled={disabled}
            isActive={isOpen}
            tooltip="Text color"
            className="flex-col gap-0"
          >
            <span className="font-serif text-base leading-none font-bold">A</span>
            <span
              className="mt-0.5 h-1 w-4.5 rounded-full border border-black/10"
              style={{ backgroundColor: activeColor || "var(--foreground)" }}
            />
          </CustomToolbarButton>
        </CustomPopoverTrigger>

        <CustomPopoverContent className="border-none bg-transparent p-0 shadow-none" sideOffset={8}>
          <CustomColorPicker
            currentColor={activeColor}
            showNoneOption
            noneLabel="Automatic"
            noneIcon={<span className="border-border bg-foreground size-3.5 rounded-sm border" />}
            onSelectColor={handleSelectColor}
            onClose={() => setIsOpen(false)}
            onOpenCustomModal={handleOpenCustomModal}
          />
        </CustomPopoverContent>
      </CustomPopover>

      <CustomColorModal
        isOpen={isCustomModalOpen}
        onClose={() => setIsCustomModalOpen(false)}
        onSelectColor={handleSelectColor}
        initialColor={activeColor || "#000000"}
      />
    </>
  );
}
