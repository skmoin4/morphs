/**
 * Bakes the stage's night environment map (image-based lighting) into
 * public/env/night-pmrem.png. Run it again after changing the panels in
 * scripts/bake-env/index.html.
 *
 *   npm run bake:env   → open the printed URL in Chrome; the page renders the
 *                        environment with three, saves the PNG and this exits.
 *
 * Zero dependencies beyond the project's own three. Listens on 127.0.0.1 only.
 */
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = (path) => resolve(fileURLToPath(new URL(path, import.meta.url)));
const PAGE = here("./bake-env/index.html");
const THREE_BUILD = here("../node_modules/three/build");
const OUT_DIR = here("../public/env");
const OUT_FILE = join(OUT_DIR, "night-pmrem.png");
const PORT = Number(process.env.PORT) || 4180;
const HOST = "127.0.0.1";
const MAX_BYTES = 8 * 1024 * 1024;

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** /three/<file> → node_modules/three/build/<file>, never outside it. */
async function threeFile(urlPath) {
  const file = join(THREE_BUILD, normalize(decodeURIComponent(urlPath.slice("/three/".length))));
  if (!file.startsWith(THREE_BUILD + sep) || !(await isFile(file))) return null;
  return file;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "POST" && url.pathname === "/save") {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BYTES) throw new Error("too large");
        chunks.push(chunk);
      }
      const png = Buffer.concat(chunks);
      if (png.subarray(1, 4).toString() !== "PNG") throw new Error("not a PNG");
      await mkdir(OUT_DIR, { recursive: true });
      await writeFile(OUT_FILE, png);
      res.writeHead(204).end();
      console.log(`Saved ${OUT_FILE} (${Math.round(png.length / 1024)} KB)`);
      server.close();
      return;
    }

    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      createReadStream(PAGE).pipe(res);
      return;
    }
    const file = url.pathname.startsWith("/three/") ? await threeFile(url.pathname) : null;
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(400).end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Open http://${HOST}:${PORT}/ in Chrome to bake the environment (Ctrl+C to cancel).`);
});
