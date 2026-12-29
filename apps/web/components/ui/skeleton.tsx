import * as React from "react";
import { cn } from "@/lib/utils";

/** A grey block standing where content will appear. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-gray-200", className)} {...props} />;
}

export { Skeleton };
