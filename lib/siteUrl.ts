import { site } from "./content";

/**
 * Absolute origin for metadata, sitemap and robots. The client's domain once
 * known (content.ts site.url); until then the Vercel production URL, or local.
 */
export const SITE_URL: string =
  site.url ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");
