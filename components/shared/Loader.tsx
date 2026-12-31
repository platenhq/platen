import Logo from "@/components/shared/Logo";
import { cn } from "@/lib/utils";

/** The branded loading mark: the logo over a moving line. Fills and centres in its container. */
const Loader = ({ className }: { className?: string }) => (
  <div
    role="status"
    aria-label="Loading"
    className={cn("flex size-full flex-col items-center justify-center gap-5", className)}
  >
    <Logo withName className="text-foreground h-11" />
    <div className="bg-border h-0.75 w-28 overflow-hidden rounded-full">
      <div className="loader-line bg-primary h-full w-2/5 rounded-full" />
    </div>
  </div>
);

export default Loader;
