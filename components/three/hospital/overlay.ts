/**
 * Screen areas the scene's DOM labels (department pins, journey stops) must
 * never sit under: panels, cards, rails, the nav. Read every few frames.
 */

const BLOCKERS = ".hospital .glass, .hospital nav, .hospital [data-label-blocker]";
/** Re-read the overlay rects this often (frames); panels animate in. */
const RECT_EVERY = 10;
/** Keep labels this far (px) from a panel edge. */
const PAD = 10;

type Rect = { l: number; t: number; r: number; b: number };
const rects: Rect[] = [];
let rectAge = RECT_EVERY;

/** Call once a frame while labels show; re-reads the rects every few frames. */
export function tickBlockers() {
  if (++rectAge < RECT_EVERY) return;
  rectAge = 0;
  rects.length = 0;
  for (const el of document.querySelectorAll<HTMLElement>(BLOCKERS)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    rects.push({ l: r.left - PAD, t: r.top - PAD, r: r.right + PAD, b: r.bottom + PAD });
  }
}

/** Labels just came up: the next tick reads the rects at once. */
export function forceBlockers() {
  rectAge = RECT_EVERY;
}

export function isBlocked(x: number, y: number) {
  for (const r of rects) if (x > r.l && x < r.r && y > r.t && y < r.b) return true;
  return false;
}

/** The current blocker rects (read by tickBlockers), for layouts that steer around them. */
export function blockerRects(): readonly Rect[] {
  return rects;
}
