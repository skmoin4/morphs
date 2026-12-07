import { Color, MeshBasicMaterial, MeshStandardMaterial } from "three";
import { phases } from "@/lib/content";
import { SPRINKLER, type PhaseId } from "@/lib/mep";
import { MORPH_CHANNELS as CH, morphable } from "../fx/blueprint";

/**
 * Flow pulses (0..1): water charging the sprinkler pipes, current in the wires.
 * Written by the systems from their build progress.
 */
export const FLOW = {
  sprinkler: { value: 0 },
  electrical: { value: 0 },
};

/**
 * Shared MEP materials (one set for the whole app: Level 1 is built once and
 * lives as long as the canvas). Emissive values above 1 cross the bloom threshold.
 */
const em = (color: string, intensity: number, extra: Partial<MeshStandardMaterial> = {}) =>
  new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.42, metalness: 0.25, ...extra });

export const MEP_MATERIALS = {
  /** Galvanised sheet metal, picks up the environment reflections. */
  // Kept moderately metallic: the night environment is dark, so a fully
  // metallic duct would read as navy instead of galvanised steel.
  duct: new MeshStandardMaterial({ color: "#c4ced5", roughness: 0.42, metalness: 0.45, envMapIntensity: 1.2 }),
  ductSeam: new MeshStandardMaterial({ color: "#8d99a1", roughness: 0.5, metalness: 0.45 }),
  diffuser: new MeshStandardMaterial({ color: "#e9eef1", roughness: 0.6 }),
  /** Water runs main → branches once every head is on (FLOW.sprinkler). */
  sprinklerPipe: morphable(em("#e0483f", 0.28, { roughness: 0.38, metalness: 0.3 }), CH.sprinkler, {
    flow: { amount: FLOW.sprinkler, color: "#4FC8FF", gain: 1.4, branchFromZ: SPRINKLER.main.z, spacing: 2.4, speed: 3 },
  }),
  chrome: morphable(
    new MeshStandardMaterial({ color: "#d9e1e6", roughness: 0.25, metalness: 0.55, envMapIntensity: 1.3 }),
    CH.sprinkler,
  ),
  /** Glass bulb of the sprinkler head: HDR red so each head glints as it lands. */
  bulb: morphable(em("#ff4d4d", 2.2, { roughness: 0.1, metalness: 0 }), CH.sprinkler),
  steel: morphable(new MeshStandardMaterial({ color: "#9aa8b3", roughness: 0.4, metalness: 0.5 }), CH.hangers),
  tray: morphable(em("#e8a53a", 0.22, { metalness: 0.45, roughness: 0.4 }), CH.electrical),
  fixtureFrame: morphable(
    new MeshStandardMaterial({ color: "#c9d2d8", roughness: 0.5, metalness: 0.3 }),
    CH.electrical,
  ),
  /** Unlit; per-instance colour goes from dark to HDR warm white when powered. */
  fixtureLens: new MeshBasicMaterial({ color: "#ffffff" }),
  spark: new MeshBasicMaterial({ color: new Color("#ffffff").multiplyScalar(4) }),
  tagDot: new MeshBasicMaterial({ color: new Color("#6FE3FF").multiplyScalar(1.25) }),
};

/** Phase wires: current pulses run out of the tray, along the run and down each drop (-y, -z). */
export const WIRE_MATERIALS = Object.fromEntries(
  phases.map((p) => [
    p.id,
    morphable(em(p.hex, 1.8, { roughness: 0.35, metalness: 0.1 }), CH.electrical, {
      flow: { amount: FLOW.electrical, color: p.hex, gain: 4, dir: [0, -1, -1], spacing: 1.4, speed: 2.6 },
    }),
  ]),
) as Record<PhaseId, MeshStandardMaterial>;

/** Fixture lens colours: unpowered (dim diffuser) → powered (HDR, blooms). */
export const FIXTURE_OFF = new Color("#39434a");
export const FIXTURE_ON = new Color("#fff1c8").multiplyScalar(3.2);
