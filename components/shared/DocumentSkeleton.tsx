import Header from "@/components/shared/Header";
import Loader from "@/components/shared/Loader";

/**
 * What a document looks like before it is ready: the header, the bars and an empty page, in the
 * places the real ones take. Shown while the page, the room and the text load, so opening a
 * document is one steady screen.
 */
const DocumentSkeleton = ({ title }: { title?: string }) => (
  <div className="flex h-screen w-full flex-1 flex-col overflow-hidden">
    <Header>
      <div className="flex min-w-0 flex-1 items-center px-2 sm:pl-8">
        {title && <span className="text-foreground truncate text-sm font-semibold">{title}</span>}
      </div>
    </Header>
    {/* Menu bar, toolbar and ruler */}
    <div className="border-border/60 bg-surface h-8.25 shrink-0 border-b" />
    <div className="border-border bg-surface h-12.25 shrink-0 border-b" />
    <div className="border-border bg-surface-canvas hidden h-7.25 shrink-0 border-b md:block" />
    <div className="bg-surface-canvas relative flex flex-1 justify-center overflow-hidden px-4 pt-16">
      <div className="border-border bg-page h-(--page-height) w-(--page-width) max-w-full shrink-0 border shadow-md" />
      <Loader className="absolute inset-0" />
    </div>
  </div>
);

export default DocumentSkeleton;
