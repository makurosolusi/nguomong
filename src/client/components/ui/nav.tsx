import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Fragment, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cn";
import { pageWindow } from "./pagination.logic";
import { useUiT } from "./ui.strings";

export interface BreadcrumbEntry {
  label: string;
  /** Omit on the current page. Pass `render` to use your router's link. */
  href?: string;
  render?: (label: string) => ReactNode;
}

/** Trail of ancestors; the last entry is the current page (aria-current). */
export function Breadcrumb({ items, className }: { items: BreadcrumbEntry[]; className?: string }) {
  const tr = useUiT();
  return (
    <nav aria-label={tr("breadcrumb")} className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <Fragment key={`${i}-${item.label}`}>
              <li className="inline-flex items-center">
                {last ? (
                  <span aria-current="page" className="font-medium text-foreground">
                    {item.label}
                  </span>
                ) : (
                  (item.render?.(item.label) ?? (
                    <a href={item.href} className="rounded-md transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                      {item.label}
                    </a>
                  ))
                )}
              </li>
              {!last && <ChevronRight className="size-3.5" aria-hidden="true" />}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

const pageBtn =
  "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40";

interface PaginationProps extends Omit<ComponentProps<"nav">, "onChange"> {
  /** 1-based current page. */
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

/** Previous / numbered / next controls; the current page is marked aria-current. */
export function Pagination({ page, pageCount, onPageChange, className, ...props }: PaginationProps) {
  const tr = useUiT();
  return (
    <nav aria-label={tr("pagination")} className={cn("flex items-center gap-1", className)} {...props}>
      <button type="button" className={pageBtn} disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label={tr("previousPage")}>
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      {pageWindow(page, pageCount).map((item, i) =>
        item === "gap" ? (
          <span key={`gap-${i}`} className="grid h-9 min-w-9 place-items-center text-muted-foreground">
            <MoreHorizontal className="size-4" aria-hidden="true" />
            <span className="sr-only">{tr("moreItems")}</span>
          </span>
        ) : (
          <button
            key={item}
            type="button"
            aria-label={tr("page", { page: item })}
            aria-current={item === page ? "page" : undefined}
            onClick={() => onPageChange(item)}
            className={cn(pageBtn, "hidden sm:inline-flex", item === page && "inline-flex bg-secondary text-foreground ring-1 ring-ring/60")}
          >
            {item}
          </button>
        ),
      )}
      <button type="button" className={pageBtn} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)} aria-label={tr("nextPage")}>
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
