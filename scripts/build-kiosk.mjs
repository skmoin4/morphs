/**
 * Static export for the exhibition kiosk: `next build` with KIOSK_EXPORT=1
 * (next.config.ts), output in out/. Plain Node, so it runs the same on the
 * Windows stand PC and on macOS / Linux without extra packages.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");

const result = spawnSync(process.execPath, [nextBin, "build"], {
  stdio: "inherit",
  env: { ...process.env, KIOSK_EXPORT: "1" },
});

if (result.status === 0) {
  console.log("\nKiosk export ready in out/. Run it offline with: npm run kiosk:serve");
}
process.exit(result.status ?? 1);
