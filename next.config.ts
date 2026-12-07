import type { NextConfig } from "next";

/**
 * `npm run build:kiosk` sets KIOSK_EXPORT=1: a static export (out/) that the
 * exhibition stand PC serves from disk, offline (see README "Exhibition kiosk").
 * next/image cannot optimise without a server there, so images ship as-is.
 */
const kioskExport = process.env.KIOSK_EXPORT === "1";

const nextConfig: NextConfig = {
  // cacheComponents / partialPrefetching are left off on purpose: the site is
  // fully static and the exhibition kiosk needs `output: 'export'`, which does
  // not support Cache Components (see node_modules/next/dist/docs/app/guides/static-exports.md).
  ...(kioskExport && {
    output: "export",
    // /kiosk → out/kiosk/index.html, which any static server resolves.
    trailingSlash: true,
    images: { unoptimized: true },
  }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
