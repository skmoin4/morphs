import {
  BoxGeometry,
  Color,
  DoubleSide,
  EdgesGeometry,
  Matrix4,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Plane,
  RepeatWrapping,
  Vector3,
  type BufferGeometry,
  type CanvasTexture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BAY, hasOpenRoof, levelIndex, SLAB, type Level, type Zone } from "@/lib/hospital";
import { canvasTexture, seeded } from "../scene/textures";

/**
 * One storey of the illustrative hospital, built like the MorphLab office
 * building on the home page (real depth, not a painted box): a slab whose
 * edge band stands proud of the glass, a curtain wall set back behind it,
 * vertical fins, and a lit interior "light box" with rooms behind the glass.
 *
 * The plate (size, position, storey height) is the structural model's; the
 * skin is ours, since the structural model has no facade. The real slabs,
 * columns and cores show inside (StructureModel.tsx).
 */

/** How far the slab edge band stands out beyond the glass, m. */
export const OVERHANG = 0.45;
/** Interior light box inset behind the glass, m. */
const INSET = 1.1;
/** One repeat of the interior texture covers this many metres of facade. */
const TEX_SPAN = 38.4;
const BAND_THICKNESS = 0.35;

export interface ZoneStyle {
  /** Height of the edge band (slab cladding + upstand), m. */
  band: number;
  bandColor: string;
  finColor: string;
  /** Fin depth (out from the glass), width, spacing, m. */
  fin: { depth: number; width: number; every: number };
}

export const ZONE_STYLE: Record<Exclude<Zone, "basement">, ZoneStyle> = {
  // Podium: warm stone bands, slim dark frames.
  podium: { band: 1.15, bandColor: "#d8d1c5", finColor: "#283035", fin: { depth: 0.22, width: 0.1, every: BAY } },
  // Tower: a ward block, white spandrels and wide piers, so each patient room
  // reads as its own punched window rather than an office curtain wall.
  tower: { band: 1.35, bandColor: "#f1f3f3", finColor: "#e8ecec", fin: { depth: 0.42, width: 0.6, every: BAY * 2 } },
};

/* ------------------------------------------------------------------ */
/* Interior texture                                                   */
/* ------------------------------------------------------------------ */

const CLINICAL = "232,244,255";
const WARM = ["255,214,168", "255,226,190"];
const SCREEN = "120,220,230";

/**
 * Emissive map for a storey's interior: 12 bays of rooms seen through the
 * glass. Mostly lit (a hospital never sleeps), clinical white or warm, with
 * beds, curtains and the odd monitor glow as silhouettes.
 */
function wardBaysTexture(seed: number, bays = 12): CanvasTexture {
  const rnd = seeded(seed);
  const tex = canvasTexture(1024, 256, (ctx) => {
    const W = 1024;
    const H = 256;
    const bw = W / bays;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < bays; i++) {
      const x = i * bw + 4;
      const w = bw - 8;
      const lit = rnd() > 0.16;
      const roll = rnd();
      const tint = roll < 0.48 ? CLINICAL : roll < 0.93 ? WARM[Math.floor(rnd() * WARM.length)] : SCREEN;
      const v = lit ? 0.6 + rnd() * 0.4 : 0.06 + rnd() * 0.1;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(${tint},${v})`);
      g.addColorStop(0.6, `rgba(${tint},${v * 0.68})`);
      g.addColorStop(1, `rgba(${tint},${v * 0.4})`);
      ctx.fillStyle = g;
      ctx.fillRect(x, H * 0.05, w, H * 0.91);
      if (!lit) continue;
      // Ceiling light panels.
      ctx.fillStyle = `rgba(255,252,245,${Math.min(1, v + 0.2)})`;
      ctx.fillRect(x + w * 0.15, H * 0.07, w * 0.28, H * 0.03);
      ctx.fillRect(x + w * 0.57, H * 0.07, w * 0.28, H * 0.03);
      // Curtain at one side of the bay.
      ctx.fillStyle = `rgba(${tint},${v * 0.35})`;
      ctx.fillRect(rnd() < 0.5 ? x : x + w * 0.82, H * 0.12, w * 0.18, H * 0.8);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      if (rnd() < 0.7) {
        // A bed: mattress, raised head end, and an IV pole.
        const bx = x + w * (0.18 + rnd() * 0.25);
        const bwid = w * 0.5;
        ctx.fillRect(bx, H * 0.78, bwid, H * 0.1);
        ctx.fillRect(bx, H * 0.66, bwid * 0.14, H * 0.22);
        ctx.fillRect(bx + bwid + w * 0.06, H * 0.42, 2, H * 0.46);
      } else {
        // Desk, chair, a person.
        ctx.fillRect(x + w * 0.2, H * 0.74, w * 0.45, H * 0.05);
        ctx.fillRect(x + w * 0.6, H * 0.6, w * 0.08, H * 0.32);
      }
      if (rnd() < 0.3) {
        // Monitor glow.
        ctx.fillStyle = `rgba(${SCREEN},0.9)`;
        ctx.fillRect(x + w * 0.7, H * 0.5, w * 0.1, H * 0.07);
      }
    }
  });
  tex.wrapS = RepeatWrapping;
  return tex;
}

/** A few interior textures, shared by every storey (each picks one and slides it). */
let interiorTextures: CanvasTexture[] | null = null;
function interiorTexture(index: number): CanvasTexture {
  interiorTextures ??= [11, 23, 37, 51].map((s) => wardBaysTexture(s));
  const base = interiorTextures[index % interiorTextures.length];
  // Same image (uploaded once), its own slide so neighbouring storeys differ.
  const tex = base.clone();
  tex.offset.x = seeded(index * 7 + 3)();
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Materials                                                          */
/* ------------------------------------------------------------------ */

export const GLASS_NIGHT = new Color("#3f6f88");
export const GLASS_DAY = new Color("#86a6b9");

/** A plane constant far enough away to clip nothing. */
export const NO_CUT = 1e6;
/** Cut faces of the opened storey read as solid: back faces drawn flat in this colour. */
export const CUT_COLOR = new Color("#1f272c");

export interface StoreyMaterials {
  slab: MeshStandardMaterial;
  /** Open roof deck (hidden while the storey is the one opened). */
  roof: MeshStandardMaterial;
  /** Edge band (basements: the walls). Glows with the storey's highlight. */
  band: MeshStandardMaterial;
  glass: MeshPhysicalMaterial;
  fin: MeshStandardMaterial;
  interior: MeshStandardMaterial;
  /** The real envelope (facade.glb): its solid parts, in the model's own colours. */
  skin: MeshStandardMaterial;
  /** The real envelope's glazing (tinted by the model's colours). */
  skinGlass: MeshPhysicalMaterial;
  /** Cuts the envelope at the opened floor's plan height (keeps y below it; far away otherwise). */
  cut: Plane;
  /** How much the envelope's cut faces take the cut colour, 0..1 (its own uniform). */
  capMix: { value: number };
}

/**
 * Back faces (seen only through a cut) drawn flat in the cut colour, by
 * `capMix`. Every storey's material shares one program; the uniform is its own.
 */
export function withCap<T extends MeshStandardMaterial>(m: T, capMix: { value: number }, key: string): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCut = { value: CUT_COLOR };
    shader.uniforms.uCapMix = capMix;
    shader.fragmentShader =
      "uniform vec3 uCut;\nuniform float uCapMix;\n" +
      shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        "#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor.rgb = mix(gl_FragColor.rgb, uCut, uCapMix);",
      );
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/**
 * One set per storey, so storeys fade, lift and glow on their own. All
 * transparent from the start (at full opacity): switching it later would
 * swap shader programs mid-animation.
 */
export function createStoreyMaterials(level: Level, index: number): StoreyMaterials {
  const zone = level.zone;
  const basement = zone === "basement";
  const style = zone === "basement" ? null : ZONE_STYLE[zone];
  const cut = new Plane(new Vector3(0, -1, 0), NO_CUT);
  const capMix = { value: 0 };
  return {
    slab: new MeshStandardMaterial({ color: "#8a9398", roughness: 0.8, transparent: true }),
    roof: new MeshStandardMaterial({ color: "#a7adac", roughness: 0.9, transparent: true }),
    band: new MeshStandardMaterial({
      color: style?.bandColor ?? "#5d6366",
      roughness: basement ? 0.9 : 0.5,
      metalness: 0.04,
      emissive: "#000000",
      transparent: true,
    }),
    glass: new MeshPhysicalMaterial({
      color: GLASS_NIGHT,
      roughness: 0.05,
      metalness: 0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      envMapIntensity: 1.2,
      clearcoat: 0.7,
      clearcoatRoughness: 0.05,
      ior: 1.5,
      emissive: "#000000",
    }),
    fin: new MeshStandardMaterial({
      color: style?.finColor ?? "#5d6366",
      roughness: 0.4,
      metalness: level.zone === "podium" ? 0.7 : 0.1,
      transparent: true,
    }),
    interior: new MeshStandardMaterial({
      color: "#05090c",
      emissive: "#ffffff",
      emissiveMap: basement ? null : interiorTexture(index),
      emissiveIntensity: 1.4,
      roughness: 0.9,
      transparent: true,
    }),
    // Opaque until it fades (HospitalBuilding switches transparency only while it does):
    // half a million triangles drawn once, not twice.
    skin: withCap(
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.12,
        emissive: "#000000",
        side: DoubleSide,
        clippingPlanes: [cut],
        clipShadows: true,
      }),
      capMix,
      "morph-skin",
    ),
    skinGlass: withCap(
      new MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.06,
        metalness: 0,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        side: DoubleSide,
        forceSinglePass: true,
        envMapIntensity: 1.3,
        clearcoat: 0.6,
        clearcoatRoughness: 0.06,
        ior: 1.5,
        emissive: "#000000",
        clippingPlanes: [cut],
      }),
      capMix,
      "morph-skin-glass",
    ),
    cut,
    capMix,
  };
}

export function disposeStoreyMaterials(m: StoreyMaterials) {
  m.interior.emissiveMap?.dispose();
  [m.slab, m.roof, m.band, m.glass, m.fin, m.interior, m.skin, m.skinGlass].forEach((mat) => mat.dispose());
}

/* ------------------------------------------------------------------ */
/* Geometry (shared by every storey of the same zone and height)      */
/* ------------------------------------------------------------------ */

export interface StoreyGeometry {
  slab: BufferGeometry;
  /** Roof deck over the parts of the plate the storey above does not cover (null when it covers all). */
  roof: BufferGeometry | null;
  band: BufferGeometry;
  glass: BufferGeometry | null;
  interior: BufferGeometry | null;
  /** Fin placements (unit box scaled), local to the storey. */
  fins: Matrix4[];
  /** Invisible pick volume. */
  hit: BufferGeometry;
  /** Outline for the MEP x-ray. */
  edges: BufferGeometry;
  /** Where the glass starts (top of the band), m. */
  glassBottom: number;
}

/** Four boxes around a rectangle (outer size w × d), merged. */
function ring(w: number, d: number, thickness: number, height: number, y: number): BufferGeometry {
  const parts = [
    new BoxGeometry(w, height, thickness).translate(0, y, d / 2 - thickness / 2),
    new BoxGeometry(w, height, thickness).translate(0, y, -d / 2 + thickness / 2),
    new BoxGeometry(thickness, height, d - thickness * 2).translate(w / 2 - thickness / 2, y, 0),
    new BoxGeometry(thickness, height, d - thickness * 2).translate(-w / 2 + thickness / 2, y, 0),
  ];
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Interior light box with UVs in metres (TEX_SPAN per repeat), so rooms keep
 * their size on every face; top and bottom map to the texture's black margin.
 */
function interiorBox(w: number, h: number, d: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  const uv = g.getAttribute("uv");
  // BoxGeometry faces, 4 vertices each: +x, -x, +y, -y, +z, -z.
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      if (face === 2 || face === 3) {
        uv.setXY(i, 0.002, 0.01);
        continue;
      }
      const span = face < 2 ? d : w;
      uv.setX(i, uv.getX(i) * (span / TEX_SPAN));
    }
  }
  uv.needsUpdate = true;
  return g;
}

function finPlacements(w: number, d: number, style: ZoneStyle, height: number, y: number): Matrix4[] {
  const { depth, width, every } = style.fin;
  const out: Matrix4[] = [];
  const nx = Math.round(w / every);
  const nz = Math.round(d / every);
  const off = depth / 2 - 0.02;
  for (let i = 0; i <= nx; i++) {
    const x = -w / 2 + (i * w) / nx;
    out.push(new Matrix4().makeScale(width, height, depth).setPosition(x, y, d / 2 + off));
    out.push(new Matrix4().makeScale(width, height, depth).setPosition(x, y, -d / 2 - off));
  }
  for (let i = 1; i < nz; i++) {
    const z = -d / 2 + (i * d) / nz;
    out.push(new Matrix4().makeScale(depth, height, width).setPosition(w / 2 + off, y, z));
    out.push(new Matrix4().makeScale(depth, height, width).setPosition(-w / 2 - off, y, z));
  }
  return out;
}

const geometryCache = new Map<string, StoreyGeometry>();

/** Storey geometry, local to the storey (floor level at y = 0, centred on its plate). */
export function storeyGeometry(level: Level): StoreyGeometry {
  const fp = level.fp;
  const openRoof = level.zone !== "basement" && hasOpenRoof(levelIndex(level.id));
  const key = `${level.zone}|${level.height}|${fp.width.toFixed(2)}|${fp.depth.toFixed(2)}|${openRoof}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;
  const H = level.height;
  const w = fp.width;
  const d = fp.depth;
  const outline = new BoxGeometry(w, H, d).translate(0, H / 2, 0);
  let geo: StoreyGeometry;
  if (level.zone === "basement") {
    geo = {
      slab: new BoxGeometry(w + 0.4, SLAB, d + 0.4).translate(0, SLAB / 2, 0),
      roof: null,
      band: ring(w, d, 0.5, H - SLAB, SLAB + (H - SLAB) / 2),
      glass: null,
      interior: null,
      fins: [],
      hit: outline.clone(),
      edges: new EdgesGeometry(outline),
      glassBottom: H,
    };
  } else {
    const style = ZONE_STYLE[level.zone];
    const gh = H - style.band;
    const ih = H - SLAB - 0.25;
    geo = {
      slab: new BoxGeometry(w + OVERHANG * 2 - 0.1, SLAB, d + OVERHANG * 2 - 0.1).translate(0, SLAB / 2, 0),
      // Just under the next storey's slab, so the two never fight where they overlap.
      roof: openRoof ? new BoxGeometry(w + OVERHANG * 2 - 0.1, 0.35, d + OVERHANG * 2 - 0.1).translate(0, H - 0.2, 0) : null,
      band: ring(w + OVERHANG * 2, d + OVERHANG * 2, BAND_THICKNESS, style.band, style.band / 2),
      glass: ring(w, d, 0.05, gh, style.band + gh / 2),
      interior: interiorBox(w - INSET * 2, ih, d - INSET * 2).translate(0, SLAB + ih / 2, 0),
      fins: finPlacements(w, d, style, gh, style.band + gh / 2),
      hit: outline.clone(),
      edges: new EdgesGeometry(outline),
      glassBottom: style.band,
    };
  }
  outline.dispose();
  geometryCache.set(key, geo);
  return geo;
}

/** Unit box shared by every fin instance. */
export const unitBox = new BoxGeometry(1, 1, 1);
