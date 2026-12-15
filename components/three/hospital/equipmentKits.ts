import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Kit } from "@/lib/hospitalEquipment";

/**
 * The illustrative medical equipment, modelled from primitives (lib/hospitalEquipment.ts has the
 * kinds and footprints). Each kit is up to four geometries: painted body (colour, roughness and
 * metalness per vertex), glowing parts (lamps, LEDs), screens (one shared, animated display
 * texture) and clear parts (incubator hoods). Local frame: x across, -z head, +z foot, y up from
 * the floor; wall kits start at the wall face, ceiling kits at the ceiling (y down is negative).
 */

type V3 = readonly [number, number, number];
export interface KitGeometry {
  body: BufferGeometry | null;
  glow: BufferGeometry | null;
  screen: BufferGeometry | null;
  clear: BufferGeometry | null;
}

interface Paint {
  color: string;
  rough?: number;
  metal?: number;
}

// The display texture: two cells side by side. Left, a patient monitor (traces scroll in the
// shader, uv.x < TRACE_END); right, an ultrasound image.
export const SCREEN_MONITOR: readonly [number, number, number, number] = [0, 0, 0.5, 1];
export const SCREEN_SCAN: readonly [number, number, number, number] = [0.5, 0, 1, 1];
/** Where the monitor's scrolling traces end, in the texture's u. */
export const TRACE_END = 0.33;

const m4 = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const s3 = new Vector3();
const p3 = new Vector3();
const col = new Color();

class KitBuilder {
  private parts: Record<keyof KitGeometry, BufferGeometry[]> = { body: [], glow: [], screen: [], clear: [] };

  private add(kind: keyof KitGeometry, g: BufferGeometry, at: V3, rot: V3 = [0, 0, 0], paint?: Paint, glow = 1) {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    m4.compose(p3.set(...at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), s3.set(1, 1, 1));
    geo.applyMatrix4(m4);
    if (kind !== "screen") geo.deleteAttribute("uv");
    const n = geo.getAttribute("position").count;
    if (kind === "body" || kind === "glow" || kind === "clear") {
      col.set(paint?.color ?? "#ffffff").multiplyScalar(glow);
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3);
      geo.setAttribute("color", new BufferAttribute(c, 3));
    }
    if (kind === "body") {
      const rm = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) rm.set([paint?.rough ?? 0.55, paint?.metal ?? 0], i * 2);
      geo.setAttribute("aRM", new BufferAttribute(rm, 2));
    }
    geo = geo.index ? geo.toNonIndexed() : geo;
    this.parts[kind].push(geo);
  }

  box(size: V3, at: V3, paint: Paint, radius = 0, rot?: V3) {
    const r = Math.min(radius, Math.min(...size) / 2 - 1e-4);
    const g = r > 0.004 ? new RoundedBoxGeometry(size[0], size[1], size[2], 2, r) : new RoundedBoxGeometry(size[0], size[1], size[2], 1, 0.0005);
    this.add("body", g, at, rot, paint);
  }
  /** A cylinder along y (rot turns it), tapering from rTop to rBottom. */
  cyl(rTop: number, rBottom: number, h: number, at: V3, paint: Paint, rot?: V3, seg = 18, open = false) {
    this.add("body", new CylinderGeometry(rTop, rBottom, h, seg, 1, open), at, rot, paint);
  }
  /** A cylinder lying across x: a wheel or a caster. */
  wheel(r: number, w: number, at: V3, paint: Paint) {
    this.cyl(r, r, w, at, paint, [0, 0, Math.PI / 2], 16);
  }
  torus(R: number, r: number, at: V3, paint: Paint, rot?: V3, arc = Math.PI * 2) {
    this.add("body", new TorusGeometry(R, r, 8, 28, arc), at, rot, paint);
  }
  ring(rIn: number, rOut: number, at: V3, paint: Paint, rot?: V3) {
    this.add("body", new RingGeometry(rIn, rOut, 40, 1), at, rot, paint);
  }
  sphere(r: number, at: V3, paint: Paint) {
    this.add("body", new SphereGeometry(r, 12, 8), at, undefined, paint);
  }
  glowBox(size: V3, at: V3, color: string, strength = 2, rot?: V3) {
    this.add("glow", new RoundedBoxGeometry(size[0], size[1], size[2], 1, 0.0005), at, rot, { color }, strength);
  }
  glowDisc(r: number, at: V3, color: string, strength = 2.5, rot?: V3) {
    this.add("glow", new CylinderGeometry(r, r, 0.006, 28), at, rot, { color }, strength);
  }
  clearBox(size: V3, at: V3, radius = 0.03) {
    this.add("clear", new RoundedBoxGeometry(size[0], size[1], size[2], 2, radius), at, undefined, { color: "#cfe9f3" });
  }
  /** A display facing +z (rot turns it), showing one cell of the display texture. */
  screen(w: number, h: number, at: V3, cell: readonly [number, number, number, number], rot?: V3) {
    const g = new PlaneGeometry(w, h);
    const uv = g.getAttribute("uv") as BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, cell[0] + uv.getX(i) * (cell[2] - cell[0]), cell[1] + uv.getY(i) * (cell[3] - cell[1]));
    this.add("screen", g, at, rot);
  }

  build(): KitGeometry {
    const merge = (list: BufferGeometry[]) => {
      if (!list.length) return null;
      const g = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      g?.computeBoundingSphere();
      return g;
    };
    return { body: merge(this.parts.body), glow: merge(this.parts.glow), screen: merge(this.parts.screen), clear: merge(this.parts.clear) };
  }
}

// ---------------------------------------------------------------- palette

const WHITE: Paint = { color: "#eef0f1", rough: 0.42 };
const SHELL: Paint = { color: "#dfe3e6", rough: 0.4 };
const GREY: Paint = { color: "#b9c0c6", rough: 0.45, metal: 0.2 };
const DARK: Paint = { color: "#33383e", rough: 0.5, metal: 0.1 };
const RUBBER: Paint = { color: "#1f2226", rough: 0.85 };
const CHROME: Paint = { color: "#e2e6e9", rough: 0.22, metal: 0.95 };
const STEEL: Paint = { color: "#c9cfd4", rough: 0.32, metal: 0.85 };
const MATTRESS: Paint = { color: "#7da3bd", rough: 0.75 };
const PAD: Paint = { color: "#2d4c63", rough: 0.6 };
const VINYL: Paint = { color: "#3b7ea8", rough: 0.55 };
const LINEN: Paint = { color: "#f4f4f0", rough: 0.9 };
const BLANKET: Paint = { color: "#9fc6d3", rough: 0.92 };
const ACCENT: Paint = { color: "#2f6f9a", rough: 0.45 };
const BEZEL: Paint = { color: "#24292e", rough: 0.35 };

function casters(b: KitBuilder, xs: readonly number[], zs: readonly number[], r = 0.045) {
  for (const x of xs) for (const z of zs) {
    b.wheel(r, 0.03, [x, r, z], RUBBER);
    b.box([0.035, 0.05, 0.05], [x, r * 2 + 0.02, z], STEEL, 0.008);
  }
}

/** Five-legged rolling base (drip stand, stool, ultrasound). */
function starBase(b: KitBuilder, reach: number, y = 0.07) {
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    b.box([0.035, 0.03, reach], [Math.sin(a) * reach * 0.5, y, Math.cos(a) * reach * 0.5], GREY, 0.01, [0, a, 0]);
    b.wheel(0.03, 0.025, [Math.sin(a) * reach, 0.03, Math.cos(a) * reach], RUBBER);
  }
  b.cyl(0.045, 0.05, 0.06, [0, y + 0.01, 0], GREY);
}

function monitorHead(b: KitBuilder, at: V3, w: number, h: number, tilt: number, cell = SCREEN_MONITOR) {
  b.box([w, h, 0.07], at, BEZEL, 0.02, [tilt, 0, 0]);
  // The display sits just proud of the bezel's face.
  const dz = 0.036 * Math.cos(tilt);
  const dy = 0.036 * Math.sin(tilt);
  b.screen(w - 0.05, h - 0.06, [at[0], at[1] + dy + 0.008, at[2] + dz], cell, [tilt, 0, 0]);
  b.glowBox([0.03, 0.01, 0.01], [at[0] + w / 2 - 0.05, at[1] - h / 2 + 0.018, at[2] + dz + 0.002], "#5dff9a", 2.2);
}

// ---------------------------------------------------------------- kits

const BUILD: Record<Kit, (b: KitBuilder) => void> = {
  bed(b) {
    casters(b, [-0.38, 0.38], [-0.86, 0.86], 0.055);
    b.box([0.82, 0.08, 1.84], [0, 0.17, 0], { color: "#3d4248", rough: 0.5, metal: 0.4 }, 0.025);
    b.box([0.2, 0.3, 0.16], [0, 0.35, -0.5], SHELL, 0.03);
    b.box([0.2, 0.3, 0.16], [0, 0.35, 0.5], SHELL, 0.03);
    b.box([0.95, 0.07, 2.02], [0, 0.5, 0], SHELL, 0.03);
    // Mattress: the foot flat, the back raised.
    b.box([0.88, 0.15, 1.28], [0, 0.61, 0.33], MATTRESS, 0.06);
    b.box([0.88, 0.15, 0.72], [0, 0.78, -0.63], MATTRESS, 0.06, [0.5, 0, 0]);
    b.box([0.6, 0.12, 0.36], [0, 0.97, -0.73], LINEN, 0.05, [0.5, 0, 0]);
    // Blanket over the foot, its turned-down sheet.
    b.box([0.92, 0.05, 1.1], [0, 0.705, 0.42], BLANKET, 0.024);
    b.box([0.92, 0.06, 0.16], [0, 0.712, -0.17], LINEN, 0.025);
    // Head and foot boards, the foot's control strip.
    b.box([0.98, 0.44, 0.05], [0, 0.74, -1.06], WHITE, 0.022);
    b.box([0.98, 0.36, 0.05], [0, 0.69, 1.06], WHITE, 0.022);
    b.box([0.62, 0.07, 0.02], [0, 0.79, 1.087], ACCENT, 0.008);
    b.glowBox([0.12, 0.03, 0.006], [0.2, 0.79, 1.1], "#7fe3ff", 1.6);
    // Side rails.
    for (const x of [-0.49, 0.49]) {
      b.box([0.035, 0.22, 0.6], [x, 0.84, -0.55], { color: "#e4e7ea", rough: 0.35 }, 0.015, [0.25, 0, 0]);
      b.box([0.035, 0.18, 0.55], [x, 0.74, 0.45], { color: "#e4e7ea", rough: 0.35 }, 0.015);
    }
  },

  headwall(b) {
    b.box([2.1, 0.32, 0.09], [0, 1.45, 0.045], WHITE, 0.02);
    b.box([2.1, 0.04, 0.095], [0, 1.31, 0.048], ACCENT, 0.01);
    // Uplight along the top and a reading light under it.
    b.glowBox([2.0, 0.012, 0.06], [0, 1.616, 0.05], "#ffe2bd", 2.4);
    b.glowBox([0.55, 0.01, 0.05], [-0.62, 1.284, 0.05], "#fff1dc", 2.2);
    // Medical gas outlets and sockets.
    ["#2ea05a", "#e9e9e9", "#f2c230", "#2ea05a"].forEach((c, k) => {
      b.cyl(0.026, 0.026, 0.03, [0.32 + k * 0.12, 1.46, 0.1], { color: c, rough: 0.4 }, [Math.PI / 2, 0, 0]);
      b.cyl(0.012, 0.012, 0.035, [0.32 + k * 0.12, 1.46, 0.11], DARK, [Math.PI / 2, 0, 0], 10);
    });
    for (const x of [-0.22, -0.34, -0.46]) b.box([0.08, 0.08, 0.02], [x, 1.46, 0.1], { color: "#f6f6f4", rough: 0.4 }, 0.01);
    b.box([0.07, 0.07, 0.02], [0.82, 1.46, 0.1], DARK, 0.01);
    b.cyl(0.018, 0.018, 0.02, [0.82, 1.46, 0.115], { color: "#d23a3a", rough: 0.4 }, [Math.PI / 2, 0, 0], 12);
  },

  monitorArm(b) {
    b.box([0.12, 0.22, 0.06], [0, 1.75, 0.03], GREY, 0.015);
    b.box([0.06, 0.05, 0.44], [0, 1.8, 0.27], GREY, 0.02);
    b.cyl(0.03, 0.03, 0.1, [0, 1.78, 0.48], GREY);
    monitorHead(b, [0, 1.74, 0.52], 0.42, 0.32, -0.14);
  },

  ivPole(b) {
    starBase(b, 0.24);
    b.cyl(0.013, 0.013, 1.86, [0, 1.0, 0], CHROME, undefined, 10);
    b.box([0.32, 0.016, 0.016], [0, 1.92, 0], CHROME, 0.006);
    for (const x of [-0.13, 0.13]) {
      b.box([0.11, 0.2, 0.035], [x, 1.78, 0], { color: "#e9f3f6", rough: 0.25 }, 0.015);
      b.box([0.08, 0.06, 0.036], [x, 1.76, 0], { color: "#d9edf3", rough: 0.25 }, 0.01);
      b.cyl(0.004, 0.004, 0.45, [x * 0.6, 1.47, 0.03], { color: "#d7e9ee", rough: 0.3 }, undefined, 6);
    }
    for (const y of [1.18, 1.02]) {
      b.box([0.18, 0.13, 0.13], [0, y, 0.08], WHITE, 0.02);
      b.box([0.18, 0.025, 0.132], [0, y - 0.05, 0.08], ACCENT, 0.008);
      b.glowBox([0.08, 0.035, 0.004], [-0.025, y + 0.02, 0.147], "#7fe3ff", 1.6);
      b.glowBox([0.012, 0.012, 0.004], [0.06, y + 0.02, 0.147], "#5dff9a", 2);
    }
  },

  ventilator(b) {
    casters(b, [-0.2, 0.2], [-0.22, 0.22]);
    b.box([0.5, 0.06, 0.56], [0, 0.13, 0], SHELL, 0.02);
    b.box([0.12, 0.6, 0.12], [0, 0.46, -0.08], GREY, 0.02);
    b.box([0.42, 0.42, 0.36], [0, 0.98, -0.04], WHITE, 0.05);
    b.box([0.42, 0.06, 0.362], [0, 0.82, -0.04], ACCENT, 0.02);
    b.box([0.04, 0.3, 0.04], [0, 1.27, -0.12], GREY, 0.01);
    monitorHead(b, [0, 1.45, -0.06], 0.36, 0.27, -0.35);
    // Breathing circuit out to the bed.
    b.torus(0.28, 0.018, [0.1, 0.92, 0.32], { color: "#a9d3ea", rough: 0.35 }, [Math.PI / 2, 0, -0.3], Math.PI * 0.8);
    b.torus(0.3, 0.018, [-0.06, 0.88, 0.34], { color: "#a9d3ea", rough: 0.35 }, [Math.PI / 2, 0, 0.2], Math.PI * 0.75);
  },

  overbed(b) {
    casters(b, [-0.17, 0.17], [-0.2, 0.2], 0.03);
    for (const x of [-0.17, 0.17]) b.box([0.04, 0.03, 0.46], [x, 0.075, 0], GREY, 0.01);
    b.box([0.38, 0.03, 0.05], [0, 0.075, -0.2], GREY, 0.01);
    b.box([0.06, 0.78, 0.06], [0.16, 0.46, -0.2], GREY, 0.015);
    b.box([0.82, 0.03, 0.4], [-0.16, 0.87, -0.05], { color: "#d8c4a2", rough: 0.6 }, 0.012);
    b.box([0.26, 0.012, 0.18], [-0.32, 0.892, -0.05], { color: "#f2f2ef", rough: 0.7 }, 0.004);
  },

  orTable(b) {
    b.box([0.6, 0.06, 0.95], [0, 0.03, 0.3], SHELL, 0.02);
    b.box([0.34, 0.6, 0.3], [0, 0.39, 0.25], WHITE, 0.05);
    b.box([0.2, 0.08, 0.2], [0, 0.71, 0.25], STEEL, 0.02);
    b.box([0.56, 0.06, 2.0], [0, 0.76, 0], STEEL, 0.015);
    b.box([0.54, 0.08, 1.4], [0, 0.83, 0.28], PAD, 0.035);
    b.box([0.54, 0.08, 0.5], [0, 0.83, -0.68], PAD, 0.035);
    b.box([0.3, 0.06, 0.22], [0, 0.84, -1.08], PAD, 0.03);
    for (const x of [-0.29, 0.29]) b.box([0.012, 0.025, 1.9], [x, 0.76, 0], CHROME, 0.006);
    for (const x of [-0.56, 0.56]) {
      b.box([0.5, 0.025, 0.04], [x * 0.75, 0.8, -0.42], STEEL, 0.008);
      b.box([0.48, 0.05, 0.16], [x, 0.82, -0.42], PAD, 0.02);
    }
    b.box([0.56, 0.01, 0.9], [0, 0.875, 0.45], { color: "#4f9cc9", rough: 0.9 }, 0.004);
  },

  surgicalLight(b) {
    b.cyl(0.2, 0.2, 0.06, [0, -0.03, 0], WHITE, undefined, 24);
    b.cyl(0.045, 0.045, 0.5, [0, -0.3, 0], SHELL, undefined, 14);
    const heads: [number, number, number][] = [
      [0.42, 0.25, 0.25],
      [-0.4, -0.22, -0.2],
    ];
    heads.forEach(([x, z, tilt], k) => {
      const len = Math.hypot(x, z);
      const ang = Math.atan2(x, z);
      b.box([0.06, 0.05, len], [x / 2, -0.58 - k * 0.08, z / 2], SHELL, 0.02, [0, ang, 0]);
      b.cyl(0.025, 0.025, 0.42, [x, -0.82 - k * 0.08, z], SHELL, undefined, 10);
      const y = -1.12 - k * 0.06;
      const rot: V3 = [tilt * Math.sign(z), 0, -tilt * Math.sign(x)];
      // Yoke over the head, the dome, its grey rim, then the lamp face: a ring of LED cells round a
      // brighter middle, and the sterile handle.
      b.box([0.05, 0.05, 0.5], [x, y + 0.13, z], SHELL, 0.02, [0, Math.atan2(x, z) + Math.PI / 2, 0]);
      b.cyl(0.13, 0.34, 0.13, [x, y, z], WHITE, rot, 32);
      b.torus(0.34, 0.022, [x, y - 0.062, z], { color: "#9aa4ad", rough: 0.35, metal: 0.3 }, [Math.PI / 2 + rot[0], 0, rot[2]]);
      b.glowDisc(0.32, [x, y - 0.066, z], "#d9dcd6", 1.1, rot);
      for (let c = 0; c < 9; c++) {
        const a = (c / 9) * Math.PI * 2;
        const cx = Math.sin(a) * 0.2;
        const cz = Math.cos(a) * 0.2;
        b.glowDisc(0.055, [x + cx, y - 0.07 - cz * Math.sin(rot[0]) + cx * Math.sin(rot[2]), z + cz], "#fffaf0", 3.4, rot);
      }
      b.glowDisc(0.07, [x, y - 0.072, z], "#fffaf0", 3.6, rot);
      b.cyl(0.032, 0.032, 0.12, [x, y - 0.13, z], { color: "#3d8fd1", rough: 0.4 }, undefined, 12);
    });
  },

  pendant(b) {
    b.cyl(0.14, 0.14, 0.05, [0, -0.025, 0], WHITE, undefined, 20);
    b.cyl(0.06, 0.06, 0.45, [0, -0.27, 0], SHELL, undefined, 14);
    b.box([0.1, 0.1, 0.8], [0, -0.52, 0.38], SHELL, 0.03);
    b.box([0.34, 0.95, 0.34], [0, -1.12, 0.78], WHITE, 0.05);
    b.box([0.345, 0.04, 0.345], [0, -0.7, 0.78], ACCENT, 0.015);
    // Two shelves: the monitor stands on the top one, an electrosurgery unit on the lower.
    for (const y of [-1.38, -1.0]) b.box([0.55, 0.03, 0.42], [0, y, 0.92], { color: "#c3cad0", rough: 0.35, metal: 0.25 }, 0.01);
    b.box([0.44, 0.13, 0.32], [0, -1.3, 0.94], { color: "#e9ecee", rough: 0.4 }, 0.02);
    b.box([0.18, 0.05, 0.005], [-0.08, -1.29, 1.1], BEZEL, 0.004);
    b.glowBox([0.15, 0.03, 0.004], [-0.08, -1.29, 1.104], "#7fe3ff", 1.6);
    for (const k of [0, 1, 2]) b.cyl(0.014, 0.014, 0.01, [0.07 + k * 0.045, -1.29, 1.103], { color: ["#2f6f9a", "#e9b23a", "#c8323a"][k], rough: 0.4 }, [Math.PI / 2, 0, 0], 10);
    ["#2ea05a", "#e9e9e9", "#f2c230"].forEach((c, k) => b.cyl(0.022, 0.022, 0.03, [0.172, -0.9 - k * 0.09, 0.78], { color: c }, [0, 0, Math.PI / 2], 12));
    monitorHead(b, [0, -0.82, 0.98], 0.4, 0.28, 0);
  },

  anaesthesia(b) {
    casters(b, [-0.3, 0.3], [-0.24, 0.24]);
    b.box([0.7, 0.82, 0.58], [0, 0.52, 0], WHITE, 0.04);
    for (const y of [0.32, 0.5, 0.68]) b.box([0.6, 0.006, 0.006], [0, y, 0.292], DARK);
    b.box([0.74, 0.03, 0.62], [0, 0.95, 0.02], STEEL, 0.01);
    b.box([0.62, 0.45, 0.24], [0, 1.2, -0.18], SHELL, 0.03);
    b.cyl(0.07, 0.07, 0.22, [0.22, 1.08, 0.12], { color: "#9fd0ea", rough: 0.15 }, undefined, 16);
    b.cyl(0.04, 0.04, 0.16, [-0.38, 1.06, -0.05], { color: "#7a5bb5", rough: 0.4 }, undefined, 12);
    b.cyl(0.04, 0.04, 0.16, [-0.38, 1.06, 0.07], { color: "#e2b93b", rough: 0.4 }, undefined, 12);
    b.box([0.05, 0.25, 0.05], [0, 1.52, -0.18], GREY, 0.01);
    monitorHead(b, [0, 1.72, -0.15], 0.42, 0.3, -0.12);
  },

  trolley(b) {
    for (const x of [-0.24, 0.24]) for (const z of [-0.44, 0.44]) {
      b.cyl(0.012, 0.012, 0.86, [x, 0.47, z], CHROME, undefined, 8);
      b.wheel(0.03, 0.022, [x, 0.03, z], RUBBER);
    }
    b.box([0.55, 0.025, 0.95], [0, 0.9, 0], STEEL, 0.008);
    b.box([0.52, 0.02, 0.9], [0, 0.3, 0], STEEL, 0.006);
    b.box([0.5, 0.008, 0.62], [0, 0.916, 0.1], { color: "#3b7fb0", rough: 0.9 }, 0.003);
    for (let k = 0; k < 6; k++) b.box([0.018, 0.008, 0.16], [-0.16 + k * 0.064, 0.925, 0.1], CHROME, 0.003);
  },

  couch(b) {
    for (const z of [-0.68, 0.68]) b.box([0.6, 0.5, 0.08], [0, 0.31, z], SHELL, 0.03);
    b.box([0.66, 0.08, 1.85], [0, 0.6, 0], GREY, 0.02);
    b.box([0.64, 0.08, 1.32], [0, 0.68, 0.26], VINYL, 0.035);
    b.box([0.64, 0.08, 0.56], [0, 0.83, -0.62], VINYL, 0.035, [0.55, 0, 0]);
    b.box([0.5, 0.004, 1.3], [0, 0.723, 0.26], LINEN, 0.002);
    b.cyl(0.06, 0.06, 0.6, [0, 1.02, -0.9], LINEN, [0, 0, Math.PI / 2], 16);
  },

  stool(b) {
    starBase(b, 0.2);
    b.cyl(0.025, 0.025, 0.42, [0, 0.3, 0], CHROME, undefined, 10);
    b.cyl(0.19, 0.18, 0.07, [0, 0.55, 0], { color: "#2f3439", rough: 0.6 }, undefined, 24);
  },

  ultrasound(b) {
    starBase(b, 0.24);
    b.box([0.14, 0.62, 0.14], [0, 0.42, 0], GREY, 0.03);
    b.box([0.5, 0.16, 0.44], [0, 0.82, 0.02], WHITE, 0.04);
    b.box([0.42, 0.01, 0.26], [0, 0.905, 0.06], { color: "#2a2f35", rough: 0.4 }, 0.01);
    b.glowBox([0.16, 0.006, 0.1], [0.08, 0.912, 0.08], "#7fe3ff", 1.3);
    b.cyl(0.02, 0.02, 0.14, [0.27, 0.86, 0.12], { color: "#d9dde0", rough: 0.4 }, undefined, 10);
    b.box([0.05, 0.28, 0.05], [0, 1.03, -0.15], GREY, 0.01);
    monitorHead(b, [0, 1.28, -0.12], 0.46, 0.34, -0.1, SCREEN_SCAN);
  },

  ct(b) {
    // Gantry: a ring with its bore, on a plinth, then the patient table running into it.
    const gz = -1.15;
    const gy = 1.05;
    b.box([1.6, 0.35, 0.8], [0, 0.2, gz], SHELL, 0.05);
    b.cyl(0.97, 0.97, 0.78, [0, gy, gz], WHITE, [Math.PI / 2, 0, 0], 48, true);
    b.cyl(0.36, 0.36, 0.8, [0, gy, gz], { color: "#c9cfd4", rough: 0.4 }, [Math.PI / 2, 0, 0], 40, true);
    b.ring(0.36, 0.97, [0, gy, gz + 0.39], WHITE);
    b.ring(0.36, 0.97, [0, gy, gz - 0.39], WHITE, [0, Math.PI, 0]);
    b.torus(0.62, 0.03, [0, gy, gz + 0.395], ACCENT);
    b.glowBox([0.18, 0.04, 0.01], [0, gy + 0.78, gz + 0.395], "#7fe3ff", 1.8);
    b.box([0.46, 0.55, 1.2], [0, 0.3, 0.9], SHELL, 0.05);
    b.box([0.52, 0.07, 2.5], [0, 0.72, 0.15], WHITE, 0.03);
    b.box([0.46, 0.06, 2.2], [0, 0.78, 0.3], PAD, 0.03);
  },

  xray(b) {
    b.box([0.6, 0.6, 1.2], [0, 0.32, 0], SHELL, 0.05);
    b.box([0.82, 0.07, 2.12], [0, 0.69, 0], WHITE, 0.03);
    b.box([0.6, 0.05, 1.9], [0, 0.75, 0], PAD, 0.025);
    // Tube stand at the head, its arm reaching over the table.
    b.box([0.16, 2.0, 0.16], [0.32, 1.0, -0.98], GREY, 0.03);
    b.box([0.12, 0.12, 0.9], [0.32, 1.95, -0.55], GREY, 0.03);
    b.box([0.4, 0.24, 0.3], [0.1, 1.72, -0.15], WHITE, 0.06);
    b.box([0.24, 0.12, 0.24], [0.1, 1.54, -0.15], DARK, 0.03);
    b.glowBox([0.16, 0.006, 0.16], [0.1, 1.477, -0.15], "#fff4d6", 1.4);
  },

  crashCart(b) {
    casters(b, [-0.25, 0.25], [-0.18, 0.18]);
    b.box([0.6, 0.95, 0.48], [0, 0.57, 0], { color: "#c8323a", rough: 0.4 }, 0.03);
    for (let k = 0; k < 5; k++) {
      const y = 0.25 + k * 0.17;
      b.box([0.56, 0.008, 0.01], [0, y, 0.242], { color: "#6e1a1f", rough: 0.5 });
      b.box([0.18, 0.025, 0.02], [0, y + 0.08, 0.25], STEEL, 0.008);
    }
    b.box([0.62, 0.04, 0.5], [0, 1.06, 0], GREY, 0.012);
    b.box([0.34, 0.2, 0.26], [-0.08, 1.18, 0], { color: "#efb52c", rough: 0.45 }, 0.03);
    b.screen(0.14, 0.1, [-0.14, 1.2, 0.131], SCREEN_MONITOR);
    b.box([0.03, 0.03, 0.5], [0.33, 0.95, 0], CHROME, 0.01);
  },

  wheelchair(b) {
    for (const x of [-0.3, 0.3]) {
      b.torus(0.29, 0.022, [x, 0.31, 0.05], RUBBER, [0, Math.PI / 2, 0]);
      b.torus(0.26, 0.007, [x * 1.08, 0.31, 0.05], CHROME, [0, Math.PI / 2, 0]);
      b.cyl(0.015, 0.015, 0.5, [x, 0.31, 0.05], STEEL, [Math.PI / 2, 0, 0], 6);
      b.wheel(0.045, 0.025, [x * 0.8, 0.045, 0.42], RUBBER);
      b.box([0.02, 0.5, 0.02], [x * 0.78, 0.72, -0.2], CHROME, 0.008, [-0.12, 0, 0]);
      b.box([0.02, 0.02, 0.5], [x * 0.78, 0.5, 0.15], CHROME, 0.008);
    }
    b.box([0.46, 0.04, 0.44], [0, 0.5, 0.08], { color: "#2c3035", rough: 0.7 }, 0.015);
    b.box([0.46, 0.38, 0.03], [0, 0.76, -0.2], { color: "#2c3035", rough: 0.7 }, 0.012, [-0.12, 0, 0]);
    b.box([0.4, 0.015, 0.14], [0, 0.12, 0.46], STEEL, 0.006);
  },

  stretcher(b) {
    casters(b, [-0.26, 0.26], [-0.8, 0.8], 0.06);
    b.box([0.6, 0.08, 1.7], [0, 0.2, 0], { color: "#3d4248", rough: 0.5, metal: 0.4 }, 0.025);
    b.box([0.22, 0.5, 0.3], [0, 0.48, 0], SHELL, 0.04);
    b.box([0.7, 0.06, 1.95], [0, 0.76, 0], SHELL, 0.025);
    b.box([0.64, 0.09, 1.6], [0, 0.835, 0.15], MATTRESS, 0.04);
    b.box([0.64, 0.09, 0.42], [0, 0.95, -0.75], MATTRESS, 0.04, [0.45, 0, 0]);
    b.box([0.66, 0.01, 1.4], [0, 0.885, 0.2], LINEN, 0.004);
    for (const x of [-0.37, 0.37]) b.box([0.03, 0.18, 1.0], [x, 0.9, 0.1], { color: "#e4e7ea", rough: 0.35 }, 0.012);
  },

  incubator(b) {
    casters(b, [-0.24, 0.24], [-0.46, 0.46]);
    b.box([0.6, 0.62, 1.05], [0, 0.42, 0], WHITE, 0.04);
    b.box([0.6, 0.05, 1.05], [0, 0.72, 0], ACCENT, 0.015);
    b.box([0.54, 0.05, 0.9], [0, 0.78, 0], { color: "#e7e9e6", rough: 0.8 }, 0.02);
    b.clearBox([0.58, 0.36, 0.95], [0, 0.98, 0], 0.06);
    for (const z of [-0.2, 0.2]) b.torus(0.07, 0.012, [0.29, 0.97, z], SHELL, [0, Math.PI / 2, 0]);
    b.box([0.04, 0.6, 0.04], [-0.26, 1.05, -0.5], GREY, 0.01);
    monitorHead(b, [-0.26, 1.42, -0.45], 0.26, 0.2, -0.1);
  },

  warmer(b) {
    casters(b, [-0.3, 0.3], [-0.36, 0.36]);
    b.box([0.68, 0.72, 0.8], [0, 0.46, 0.05], WHITE, 0.04);
    b.box([0.66, 0.08, 0.82], [0, 0.88, 0.05], { color: "#e7e9e6", rough: 0.8 }, 0.03);
    b.clearBox([0.66, 0.16, 0.82], [0, 1.0, 0.05], 0.01);
    b.box([0.12, 1.15, 0.12], [0, 1.5, -0.38], SHELL, 0.03);
    b.box([0.52, 0.12, 0.42], [0, 2.02, -0.12], WHITE, 0.04);
    b.glowBox([0.44, 0.008, 0.32], [0, 1.955, -0.12], "#ff8a4a", 1.8);
  },
};

const cache = new Map<Kit, KitGeometry>();

/** A kit's geometry, made once. */
export function kitGeometry(k: Kit): KitGeometry {
  let g = cache.get(k);
  if (!g) {
    const b = new KitBuilder();
    BUILD[k](b);
    g = b.build();
    cache.set(k, g);
  }
  return g;
}

let screenTexture: CanvasTexture | null = null;

/** The shared display texture: a patient monitor's traces and numbers, and an ultrasound image. */
export function displayTexture(): CanvasTexture {
  if (screenTexture) return screenTexture;
  const W = 1024;
  const H = 256;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  // Monitor: dark glass, faint grid, three traces that repeat across their width (they scroll).
  g.fillStyle = "#031017";
  g.fillRect(0, 0, W / 2, H);
  g.strokeStyle = "rgba(80,140,160,0.12)";
  g.lineWidth = 1;
  for (let x = 0; x < W * TRACE_END; x += 21) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  const traceW = W * TRACE_END;
  const trace = (y0: number, amp: number, color: string, f: (t: number) => number, periods: number) => {
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.shadowColor = color;
    g.shadowBlur = 6;
    g.beginPath();
    for (let x = 0; x <= traceW; x++) {
      const t = ((x / traceW) * periods) % 1;
      const y = y0 - f(t) * amp;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.shadowBlur = 0;
  };
  const ecg = (t: number) => {
    if (t > 0.1 && t < 0.16) return Math.sin(((t - 0.1) / 0.06) * Math.PI) * 0.18;
    if (t > 0.22 && t < 0.24) return -0.25;
    if (t > 0.24 && t < 0.27) return 1;
    if (t > 0.27 && t < 0.3) return -0.4;
    if (t > 0.42 && t < 0.56) return Math.sin(((t - 0.42) / 0.14) * Math.PI) * 0.28;
    return 0;
  };
  const pleth = (t: number) => Math.max(0, Math.sin(t * Math.PI * 2)) ** 1.5 + 0.25 * Math.max(0, Math.sin(t * Math.PI * 4 - 1.2));
  const resp = (t: number) => Math.sin(t * Math.PI * 2) * 0.5 + 0.5;
  trace(70, 46, "#3dff8a", ecg, 3);
  trace(158, 34, "#4fd8ff", pleth, 3);
  trace(232, 26, "#ffd84d", resp, 1);
  g.font = "bold 64px monospace";
  g.textAlign = "right";
  g.fillStyle = "#3dff8a";
  g.fillText("72", W / 2 - 18, 82);
  g.fillStyle = "#4fd8ff";
  g.fillText("98", W / 2 - 18, 162);
  g.font = "bold 36px monospace";
  g.fillStyle = "#ffd84d";
  g.fillText("16", W / 2 - 18, 232);
  g.font = "26px monospace";
  g.fillStyle = "#e8f1f4";
  g.fillText("118/76", W / 2 - 92, 232);
  // Ultrasound: a grey fan of speckle with a dark chamber in it.
  g.fillStyle = "#020304";
  g.fillRect(W / 2, 0, W / 2, H);
  const cx = W / 2 + 180;
  g.save();
  g.beginPath();
  g.moveTo(cx, 8);
  g.arc(cx, 8, 236, Math.PI * 0.27, Math.PI * 0.73);
  g.closePath();
  g.clip();
  for (let i = 0; i < 9000; i++) {
    const a = Math.PI * (0.27 + Math.random() * 0.46);
    const r = Math.random() * 236;
    const v = Math.floor(50 + Math.random() * 120 * (1 - r / 300));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(cx + Math.cos(a) * r, 8 + Math.sin(a) * r, 2, 2);
  }
  g.fillStyle = "rgba(0,0,0,0.85)";
  g.beginPath();
  g.ellipse(cx + 10, 140, 46, 30, 0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.fillStyle = "#7fe3ff";
  for (let k = 0; k < 6; k++) g.fillRect(W - 120, 30 + k * 30, 70 - (k % 3) * 18, 8);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.anisotropy = 4;
  screenTexture = tex;
  return tex;
}
