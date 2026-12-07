import { Color, MeshBasicMaterial, MeshStandardMaterial } from "three";
import { phases } from "@/lib/content";
import type { PhaseId } from "@/lib/mep";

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
  sprinklerPipe: em("#e0483f", 0.28, { roughness: 0.38, metalness: 0.3 }),
  chrome: new MeshStandardMaterial({ color: "#d9e1e6", roughness: 0.25, metalness: 0.55, envMapIntensity: 1.3 }),
  /** Glass bulb of the sprinkler head: HDR red so each head glints as it lands. */
  bulb: em("#ff4d4d", 2.2, { roughness: 0.1, metalness: 0 }),
  steel: new MeshStandardMaterial({ color: "#9aa8b3", roughness: 0.4, metalness: 0.5 }),
  tray: em("#e8a53a", 0.22, { metalness: 0.45, roughness: 0.4 }),
  fixtureFrame: new MeshStandardMaterial({ color: "#c9d2d8", roughness: 0.5, metalness: 0.3 }),
  /** Unlit; per-instance colour goes from dark to HDR warm white when powered. */
  fixtureLens: new MeshBasicMaterial({ color: "#ffffff" }),
  spark: new MeshBasicMaterial({ color: new Color("#ffffff").multiplyScalar(4) }),
  tagDot: new MeshBasicMaterial({ color: new Color("#6FE3FF").multiplyScalar(1.25) }),
};

export const WIRE_MATERIALS = Object.fromEntries(
  phases.map((p) => [p.id, em(p.hex, 1.8, { roughness: 0.35, metalness: 0.1 })]),
) as Record<PhaseId, MeshStandardMaterial>;

/** Fixture lens colours: unpowered (dim diffuser) → powered (HDR, blooms). */
export const FIXTURE_OFF = new Color("#39434a");
export const FIXTURE_ON = new Color("#fff1c8").multiplyScalar(3.2);
