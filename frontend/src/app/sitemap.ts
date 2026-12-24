import type { MetadataRoute } from "next";

/** Public pages only. Empty until NEXT_PUBLIC_SITE_URL names the real domain. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site) return [];
  return ["", "/doctors", "/articles", "/stories", "/contact", "/join-team", "/body-explorer"].map((path) => ({
    url: `${site}${path}`,
  }));
}
