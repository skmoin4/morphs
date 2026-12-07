/**
 * Small isometric illustrations for "How it works" (CLAUDE.md §5.5), drawn as
 * SVG from box primitives so they share one projection and palette with the
 * building. Decorative: the step text carries the meaning.
 */

type Kind = "install" | "rules" | "run";

const UNIT = 17;
const COS = Math.cos(Math.PI / 6);
const ORIGIN = { x: 70, y: 58 };

const project = (x: number, y: number, z: number) =>
  `${(ORIGIN.x + (x - y) * COS * UNIT).toFixed(1)},${(ORIGIN.y + ((x + y) * 0.5 - z) * UNIT).toFixed(1)}`;

interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tone?: "brand" | "pale" | "accent";
}

const TONES = {
  brand: { top: "#BFE3F5", left: "#4FA9D6", right: "#006898" },
  pale: { top: "#F2F7FA", left: "#D6E4EC", right: "#B5CAD6" },
  accent: { top: "#C9F4FF", left: "#6FE3FF", right: "#1BA3E0" },
} as const;

function BoxShape({ x, y, z, w, d, h, tone = "brand" }: Box) {
  const c = TONES[tone];
  const top = [project(x, y, z + h), project(x + w, y, z + h), project(x + w, y + d, z + h), project(x, y + d, z + h)];
  const right = [project(x + w, y, z), project(x + w, y + d, z), project(x + w, y + d, z + h), project(x + w, y, z + h)];
  const left = [project(x, y + d, z), project(x + w, y + d, z), project(x + w, y + d, z + h), project(x, y + d, z + h)];
  return (
    <g stroke="#04090D" strokeOpacity="0.14" strokeWidth="0.75" strokeLinejoin="round">
      <polygon points={right.join(" ")} fill={c.right} />
      <polygon points={left.join(" ")} fill={c.left} />
      <polygon points={top.join(" ")} fill={c.top} />
    </g>
  );
}

/** Painter's order: far boxes first. */
const sorted = (boxes: Box[]) => [...boxes].sort((a, b) => a.x + a.y + a.z - (b.x + b.y + b.z));

const SCENES: Record<Kind, Box[]> = {
  // One package, the ribbon tab lifted above it.
  install: [
    { x: -1.6, y: -1.6, z: 0, w: 3.2, d: 3.2, h: 0.25, tone: "pale" },
    { x: -1, y: -1, z: 0.25, w: 2, d: 2, h: 1.5 },
    { x: -0.25, y: -1, z: 1.75, w: 0.5, d: 2, h: 0.08, tone: "accent" },
  ],
  // Setup sliders on a plate: spacing, phase, tag style.
  rules: [
    { x: -1.8, y: -1.6, z: 0, w: 3.6, d: 3.2, h: 0.25, tone: "pale" },
    { x: -1.2, y: -0.2, z: 0.25, w: 0.5, d: 0.5, h: 1.1 },
    { x: -0.25, y: -0.2, z: 0.25, w: 0.5, d: 0.5, h: 2.1, tone: "accent" },
    { x: 0.7, y: -0.2, z: 0.25, w: 0.5, d: 0.5, h: 1.5 },
  ],
  // Elements placed on a grid, one being checked.
  run: [
    { x: -1.8, y: -1.8, z: 0, w: 3.6, d: 3.6, h: 0.25, tone: "pale" },
    ...[-1.2, 0, 1.2].flatMap((x) =>
      [-1.2, 0, 1.2].map((y) => ({
        x: x - 0.3,
        y: y - 0.3,
        z: 0.25,
        w: 0.6,
        d: 0.6,
        h: x === 1.2 && y === 1.2 ? 0.9 : 0.6,
        tone: x === 1.2 && y === 1.2 ? ("accent" as const) : ("brand" as const),
      })),
    ),
  ],
};

export function IsoIcon({ kind, className = "" }: { kind: Kind; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 140 112" className={className}>
      {/* Soft contact shadow */}
      <ellipse cx={ORIGIN.x} cy={ORIGIN.y + 42} rx="58" ry="12" fill="#006898" opacity="0.08" />
      {sorted(SCENES[kind]).map((b, i) => (
        <BoxShape key={i} {...b} />
      ))}
      {kind === "install" && (
        <path
          d="M70 2v13m-6-6 6 6 6-6"
          stroke="#1BA3E0"
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {kind === "run" && (
        <g transform="translate(120 14)">
          <circle r="11" fill="#006898" />
          <path d="M-4.5 0.5l3 3 6-6.5" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}
