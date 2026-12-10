import { CanvasTexture, SRGBColorSpace } from "three";

/**
 * Procedural textures drawn on a canvas at runtime: zero bytes to download,
 * works offline on the kiosk (CLAUDE.md §7 asset budget).
 */

/** Deterministic PRNG so every visit shows the same lit windows. */
export function seeded(seed: number): () => number {
  let s = (seed * 9301 + 49297) % 233280;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

export function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  // A CPU canvas, not Chrome's GPU-accelerated one: three uploads it once as a
  // texture, and reading back a GPU canvas makes the main thread wait for the
  // GPU process, which at start-up is busy compiling the stage's shaders
  // (~350 ms frozen). Same pixels either way.
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable");
  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const WARM = ["255,206,150", "255,222,178", "255,233,205"];
const COOL = "214,230,255";

/**
 * Emissive map for one floor's interior "light box": 11 window bays, most lit
 * warm (some cooler), a few dim with screen glow. Each bay gets a bright ceiling
 * strip, depth gradient and dark furniture silhouettes so it reads as a room.
 */
export function windowBaysTexture(seed: number, bays = 11): CanvasTexture {
  const rnd = seeded(seed);
  return canvasTexture(1024, 256, (ctx) => {
    const W = 1024;
    const H = 256;
    const bw = W / bays;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < bays; i++) {
      const x = i * bw + 5;
      const w = bw - 10;
      const lit = rnd() > 0.22;
      const tint = lit ? (rnd() < 0.12 ? COOL : WARM[Math.floor(rnd() * WARM.length)]) : "110,150,190";
      const v = lit ? 0.62 + rnd() * 0.38 : 0.08 + rnd() * 0.12;

      // Room depth: bright under the ceiling, falling off toward the floor.
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(${tint},${v})`);
      g.addColorStop(0.55, `rgba(${tint},${v * 0.7})`);
      g.addColorStop(1, `rgba(${tint},${v * 0.42})`);
      ctx.fillStyle = g;
      ctx.fillRect(x, H * 0.06, w, H * 0.9);

      if (lit) {
        // Linear ceiling light.
        ctx.fillStyle = `rgba(255,248,235,${Math.min(1, v + 0.15)})`;
        ctx.fillRect(x + w * 0.12, H * 0.08, w * 0.76, H * 0.035);
        // Desks / partitions / people as dark silhouettes.
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        const items = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < items; k++) {
          const iw = w * (0.18 + rnd() * 0.3);
          const ix = x + rnd() * (w - iw);
          const ih = H * (0.14 + rnd() * 0.22);
          ctx.fillRect(ix, H * 0.96 - ih, iw, ih);
        }
      }
    }
  });
}

/** Soft radial glow (light pools, halos). `rgb` like "255,190,120". */
export function radialGlowTexture(rgb: string, size = 256): CanvasTexture {
  return canvasTexture(size, size, (ctx) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.45, `rgba(${rgb},0.35)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });
}

/**
 * Baked contact shadow / ambient occlusion under a rectangular footprint.
 * Uses canvas shadowBlur (wider support than ctx.filter).
 */
export function footprintAOTexture(aspect: number): CanvasTexture {
  const W = 512;
  const H = Math.round(W / aspect);
  return canvasTexture(W, H, (ctx) => {
    const pad = W * 0.16;
    ctx.shadowColor = "rgba(0,0,0,0.95)";
    ctx.shadowBlur = W * 0.06;
    // Draw the rect off-canvas and keep only its blurred shadow on-canvas.
    ctx.shadowOffsetX = W * 2;
    ctx.fillStyle = "#000";
    ctx.fillRect(pad - W * 2, pad, W - pad * 2, H - pad * 2);
  });
}
