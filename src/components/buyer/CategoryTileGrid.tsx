import Link from "next/link";
import { CategoryIcon } from "@/components/buyer/CategoryIcon";
import { UNCATEGORISED_CATEGORY } from "@/lib/categories/constants";
import type { PublicCategoryTile } from "@/lib/categories/counts";
import { cn } from "@/lib/utils";

export function CategoryTileGrid({
  tiles,
  variant = "tinted",
}: {
  tiles: PublicCategoryTile[];
  variant?: "tinted" | "clean";
}) {
  const safeTiles = tiles.filter(
    (tile) => tile.name.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
  );

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
      {safeTiles.map((tile) => (
        <Link
          key={tile.slug}
          href={`/catalog?category=${encodeURIComponent(tile.slug)}`}
          className={cn(
            "group flex min-h-[112px] flex-col justify-between rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 transition hover:-translate-y-0.5 hover:border-teal-400 hover:bg-teal-50/45 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500",
            variant === "tinted" ? "bg-slate-50/70" : "bg-white shadow-xs"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-teal-700 transition group-hover:border-teal-500 group-hover:bg-teal-600 group-hover:text-white">
              <CategoryIcon iconKey={tile.iconKey} className="h-5 w-5" />
            </span>
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 whitespace-nowrap">
              {tile.inStockCount} in stock
            </span>
          </div>

          <div className="mt-3">
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug group-hover:text-teal-800">
              {tile.name}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">{tile.shortHint}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
