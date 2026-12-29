import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** For a button that is working; page loads use skeletons. */
function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden="true" className={cn("h-4 w-4 shrink-0 animate-spin", className)} />;
}

export { Spinner };
