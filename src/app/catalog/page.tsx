import type { Metadata } from "next";
import { CatalogClient } from "@/components/buyer/CatalogClient";
import {
  getCategoryMeta,
  isOfficialCategory,
  resolveCategoryBySlug,
  UNCATEGORISED_CATEGORY,
} from "@/lib/categories/constants";
import { getPublicCategoryCounts } from "@/lib/categories/counts";

export const dynamic = "force-dynamic";

function resolveCategoryParam(rawCategory: string): string {
  const trimmed = rawCategory.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase() === UNCATEGORISED_CATEGORY.toLowerCase()) return "";
  const bySlug = resolveCategoryBySlug(trimmed);
  if (bySlug) return bySlug;
  if (isOfficialCategory(trimmed)) {
    return getCategoryMeta(trimmed)?.name ?? "";
  }
  return "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; all?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const resolvedCategory = resolveCategoryParam(
    typeof sp?.category === "string" ? sp.category : ""
  );
  if (resolvedCategory) {
    return {
      title: `${resolvedCategory} — Product Catalogue`,
      description: `Browse wholesale ${resolvedCategory} products from Indrayani Distributor.`,
      alternates: { canonical: `/catalog?category=${getCategoryMeta(resolvedCategory)?.slug || ""}` },
    };
  }
  return {
    title: "Product Catalogue",
    description:
      "Choose a category or search medicines, injections, salts, and surgical consumables from Indrayani Distributor.",
    alternates: {
      canonical: "/catalog",
    },
  };
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; all?: string }>;
}) {
  const [sp, categoryTiles] = await Promise.all([
    searchParams,
    getPublicCategoryCounts(),
  ]);

  const initialQuery = typeof sp?.q === "string" ? sp.q : "";
  const initialCategory = resolveCategoryParam(
    typeof sp?.category === "string" ? sp.category : ""
  );
  const initialShowAll = sp?.all === "1" || sp?.all === "true";

  return (
    <CatalogClient
      key={`${initialCategory}|${initialQuery}|${initialShowAll ? "all" : "cats"}`}
      initialQuery={initialQuery}
      initialCategory={initialCategory}
      initialShowAll={initialShowAll}
      categoryTiles={categoryTiles}
    />
  );
}
