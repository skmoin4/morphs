import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteUrl";

// Built once at build time (also required by the kiosk's static export).
export const dynamic = "force-static";

/** One public page; the kiosk (/kiosk) is for the exhibition stand only. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 1 }];
}
