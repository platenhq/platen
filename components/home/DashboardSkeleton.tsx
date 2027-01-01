import Header from "@/components/shared/Header";
import { cn } from "@/lib/utils";

const Block = ({ className }: { className: string }) => (
  <div
    className={cn(
      "bg-surface-secondary animate-pulse rounded-md motion-reduce:animate-none",
      className,
    )}
  />
);

/** The document cards' places while the list loads. */
export const DocumentGridSkeleton = () => (
  <section aria-busy aria-label="Loading your documents" className="bg-surface w-full flex-1 py-6">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <div className="border-border/70 flex h-12.5 items-start gap-4 border-b">
        <Block className="h-5 w-12" />
        <Block className="h-5 w-24" />
        <Block className="h-5 w-28" />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index} className="border-border overflow-hidden rounded-xl border">
            <div className="border-border/60 bg-surface-canvas border-b px-4 pt-4">
              <div className="bg-page border-border/80 aspect-[1/1.1] rounded-t-sm border border-b-0" />
            </div>
            <div className="flex flex-col gap-2.5 p-3.5">
              <Block className="h-4 w-3/4" />
              <Block className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

/** The dashboard's layout while the page itself loads, so everything arrives in its place. */
const DashboardSkeleton = () => (
  <main className="bg-background text-foreground flex min-h-screen w-full flex-col">
    <Header>
      <div className="mx-2 max-w-xl flex-1">
        <Block className="h-10 rounded-full" />
      </div>
      <Block className="size-9 rounded-full" />
    </Header>
    <section className="border-border bg-surface-canvas w-full border-b py-6">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-foreground font-medium">Start a new document</h2>
        <div className="border-border bg-surface mt-3 h-40 w-32 rounded-lg border" />
        <div className="mt-2 h-4" />
      </div>
    </section>
    <DocumentGridSkeleton />
  </main>
);

export default DashboardSkeleton;
