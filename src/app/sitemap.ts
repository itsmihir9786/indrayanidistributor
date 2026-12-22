import type { MetadataRoute } from "next";
import { CATEGORY_METADATA } from "@/lib/categories/constants";
import { getSiteUrl } from "@/lib/public-env";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const staticRoutes = [
    "",
    "/catalog",
    "/about",
    "/contact",
    "/privacy-policy",
    "/refund-policy",
    "/terms",
  ];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: now,
    changeFrequency: route === "" || route === "/catalog" ? "daily" : "monthly",
    priority: route === "" ? 1.0 : route === "/catalog" ? 0.9 : 0.6,
  }));

  for (const cat of CATEGORY_METADATA) {
    entries.push({
      url: `${siteUrl}/category/${cat.slug}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8,
    });
  }

  return entries;
}
