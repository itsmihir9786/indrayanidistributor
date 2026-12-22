import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProductDetailClient } from "@/components/buyer/ProductDetailClient";
import { UNCATEGORISED_CATEGORY } from "@/lib/categories/constants";
import { isSupabaseConfigured } from "@/lib/env";
import { getLocalStore } from "@/lib/local-store";
import { getPublicAppSettings } from "@/lib/settings/public";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PublicProduct } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

async function fetchPublicProductById(
  id: string,
  showMrp: boolean
): Promise<PublicProduct | null> {
  if (!isSupabaseConfigured()) {
    const row = getLocalStore().products.find((p) => p.id === id && p.active);
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      company: row.company,
      category:
        row.category && row.category.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
          ? row.category
          : null,
      pack: row.pack,
      hsn: row.hsn,
      mrp: showMrp ? row.mrp : null,
      stock_status: row.stock_status,
      image_url: row.image_url ?? null,
      image_thumb_url: row.image_thumb_url ?? null,
    };
  }

  const supabase = createAdminClient();
  const baseCols = showMrp
    ? "id, name, company, category, pack, hsn, mrp, stock_status"
    : "id, name, company, category, pack, hsn, stock_status";

  let res = await supabase
    .from("products")
    .select(`${baseCols}, image_url, image_thumb_url`)
    .eq("id", id)
    .eq("active", true)
    .maybeSingle();

  if (res.error && /column .* does not exist/i.test(res.error.message)) {
    res = await supabase
      .from("products")
      .select(baseCols)
      .eq("id", id)
      .eq("active", true)
      .maybeSingle();
  }

  if (res.error || !res.data) return null;
  const r = (res.data as unknown) as Record<string, unknown>;

  return {
    id: String(r.id),
    name: String(r.name),
    company: r.company ? String(r.company) : null,
    category:
      r.category && String(r.category).toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
        ? String(r.category)
        : null,
    pack: r.pack ? String(r.pack) : null,
    hsn: r.hsn ? String(r.hsn) : null,
    mrp: showMrp && r.mrp !== null && r.mrp !== undefined ? Number(r.mrp) : null,
    stock_status: r.stock_status as PublicProduct["stock_status"],
    image_url: r.image_url ? String(r.image_url) : null,
    image_thumb_url: r.image_thumb_url ? String(r.image_thumb_url) : null,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = await fetchPublicProductById(id, false);
  if (!product) {
    return { title: "Product — Indrayani Distributor" };
  }
  return {
    title: `${product.name} — Indrayani Distributor`,
    description: `${product.name}${product.company ? ` by ${product.company}` : ""}${product.pack ? ` (${product.pack})` : ""} wholesale supply.`,
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const settings = await getPublicAppSettings();
  const product = await fetchPublicProductById(id, settings.showMrp);

  if (!product) {
    redirect("/catalog");
  }

  return <ProductDetailClient product={product} showMrp={settings.showMrp} />;
}
