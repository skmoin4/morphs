/**
 * Zero-dependency static server for the kiosk export (out/), for the stand PC.
 * Works fully offline. Listens on 127.0.0.1 only, so the stand network never
 * sees it.
 *
 *   node scripts/serve-kiosk.mjs            → http://127.0.0.1:4173/kiosk/
 *   PORT=8080 node scripts/serve-kiosk.mjs  (or `set PORT=8080` on Windows)
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../out", import.meta.url)));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || "127.0.0.1";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".ktx2": "image/ktx2",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** URL path → file in out/: exact file, folder index.html, or route.html. */
async function resolveFile(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath)).replace(/^[/\\]+/, "");
  const base = join(ROOT, clean);
  // Never serve anything outside out/.
  if (base !== ROOT && !base.startsWith(ROOT + sep)) return null;
  for (const candidate of [base, join(base, "index.html"), `${base}.html`]) {
    if (await isFile(candidate)) return candidate;
  }
  return null;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    let file = await resolveFile(url.pathname);
    let status = 200;
    if (!file) {
      file = (await resolveFile("/404.html")) ?? null;
      status = 404;
    }
    if (!file) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    const ext = extname(file).toLowerCase();
    res.writeHead(status, {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      // Hashed build assets never change; pages always revalidate.
      "Cache-Control": url.pathname.startsWith("/_next/static/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(400).end();
  }
});

server.listen(PORT, HOST, async () => {
  if (!(await isFile(join(ROOT, "kiosk", "index.html")))) {
    console.warn("out/kiosk/index.html is missing: run `npm run build:kiosk` first.");
  }
  console.log(`MorphLab kiosk: http://${HOST}:${PORT}/kiosk/  (Ctrl+C to stop)`);
});
