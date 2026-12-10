import type { CanvasTexture } from "three";
import { canvasTexture } from "../scene/textures";

/**
 * Lit signage of the illustrative hospital, drawn on a canvas (zero bytes to
 * download, works offline on the kiosk). Generic wording only: the project's
 * name is not public yet (TODO(client) in lib/content.ts).
 */

export type SignKind = "hospital" | "emergency" | "entrance";

const FONT = "'Arial Black', 'Helvetica Neue', Arial, sans-serif";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** Text centred in a box, shrunk until it fits. */
function fitText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, size: number, spacing: number) {
  let s = size;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (;;) {
    ctx.font = `900 ${s}px ${FONT}`;
    ctx.letterSpacing = `${Math.round(s * spacing)}px`;
    if (ctx.measureText(text).width <= maxW || s < 20) break;
    s -= 4;
  }
  ctx.fillText(text, cx, cy);
}

function draw(kind: SignKind): CanvasTexture {
  switch (kind) {
    case "hospital":
      // Rooftop sign: the blue "H" road-sign square and HOSPITAL in white.
      return canvasTexture(1280, 224, (ctx) => {
        ctx.fillStyle = "#0b1620";
        roundRect(ctx, 0, 0, 1280, 224, 18);
        ctx.fillStyle = "#0a5fb4";
        roundRect(ctx, 22, 22, 180, 180, 22);
        ctx.fillStyle = "#ffffff";
        // The H, drawn (no font needed).
        ctx.fillRect(62, 52, 30, 120);
        ctx.fillRect(132, 52, 30, 120);
        ctx.fillRect(62, 97, 100, 30);
        fitText(ctx, "HOSPITAL", 740, 118, 980, 150, 0.12);
      });
    case "emergency":
      return canvasTexture(1024, 144, (ctx) => {
        ctx.fillStyle = "#c81d1d";
        ctx.fillRect(0, 0, 1024, 144);
        ctx.fillStyle = "#ffffff";
        fitText(ctx, "EMERGENCY", 512, 76, 900, 96, 0.14);
      });
    case "entrance":
      return canvasTexture(1024, 112, (ctx) => {
        ctx.fillStyle = "#0b1620";
        ctx.fillRect(0, 0, 1024, 112);
        ctx.fillStyle = "#ffffff";
        fitText(ctx, "MAIN ENTRANCE", 512, 60, 860, 64, 0.16);
      });
  }
}

const cache = new Map<SignKind, CanvasTexture>();

/** Shared texture per sign (uploaded once, kept for the session). */
export function signTexture(kind: SignKind): CanvasTexture {
  let tex = cache.get(kind);
  if (!tex) {
    tex = draw(kind);
    cache.set(kind, tex);
  }
  return tex;
}
