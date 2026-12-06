import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Scrolls horizontally on narrow screens instead of breaking the layout. */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="w-full overflow-x-auto rounded-xl">
      <table className={cn("w-full caption-bottom border-collapse text-sm", className)} {...props} />
    </div>
  );
}
export const TableHeader = ({ className, ...p }: ComponentProps<"thead">) => <thead className={cn("border-b border-border", className)} {...p} />;
export const TableBody = ({ className, ...p }: ComponentProps<"tbody">) => <tbody className={cn("[&_tr:last-child]:border-0", className)} {...p} />;
export const TableRow = ({ className, ...p }: ComponentProps<"tr">) => (
  <tr className={cn("border-b border-border/70 transition-colors duration-150 hover:bg-secondary/60", className)} {...p} />
);
export const TableHead = ({ className, ...p }: ComponentProps<"th">) => (
  <th scope="col" className={cn("h-11 px-4 text-left align-middle text-xs font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase", className)} {...p} />
);
export const TableCell = ({ className, ...p }: ComponentProps<"td">) => <td className={cn("px-4 py-3 align-middle", className)} {...p} />;
export const TableCaption = ({ className, ...p }: ComponentProps<"caption">) => <caption className={cn("mt-3 text-xs text-muted-foreground", className)} {...p} />;
