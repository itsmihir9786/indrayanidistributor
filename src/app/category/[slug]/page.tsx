import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CatalogClient } from "@/components/buyer/CatalogClient";
import {
  getCategoryMeta,
  isOfficialCategory,
  resolveCategoryBySlug,
} from "@/lib/categories/constants";
import { getPublicCategoryCounts } from "@/lib/categories/counts";

export const dynamic = "force-dynamic";

function resolveSlugOrName(rawSlug: string) {
  const decoded = decodeURIComponent(rawSlug || "").trim();
  const bySlug = resolveCategoryBySlug(decoded);
  if (bySlug) return bySlug;
  if (isOfficialCategory(decoded)) return getCategoryMeta(decoded)!.name;
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const categoryName = resolveSlugOrName(slug);
  if (!categoryName) {
    return { title: "Product Catalogue" };
  }
  return {
    title: `${categoryName} — Product Catalogue`,
    description: `Browse wholesale ${categoryName} products from Indrayani Distributor.`,
    alternates: {
      canonical: `/category/${slug}`,
    },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ slug }, categoryTiles] = await Promise.all([
    params,
    getPublicCategoryCounts(),
  ]);
  const categoryName = resolveSlugOrName(slug);
  if (!categoryName) {
    redirect("/catalog");
  }
  return (
    <CatalogClient
      key={categoryName}
      initialCategory={categoryName}
      categoryTiles={categoryTiles}
    />
  );
}
