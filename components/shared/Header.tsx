import { cn } from "@/lib/utils";
import Logo from "@/components/shared/Logo";
import Link from "next/link";

const Header = ({ children, className }: HeaderProps) => {
  return (
    <header
      className={cn(
        "border-border bg-surface sticky top-0 z-40 flex min-h-16 w-full items-center justify-between gap-4 border-b px-4 py-2.5 transition-colors sm:px-6",
        className,
      )}
    >
      <Link
        href="/"
        className="text-foreground flex shrink-0 items-center transition-opacity hover:opacity-90"
      >
        <Logo className="h-8 sm:hidden" />
        <Logo withName className="hidden h-8 sm:block" />
      </Link>
      {children}
    </header>
  );
};

export default Header;
