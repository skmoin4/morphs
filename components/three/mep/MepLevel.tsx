"use client";

import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { MathUtils, type BoxGeometry, type Group, type Mesh, type Object3D } from "three";
import { BUILDING } from "@/lib/building";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { LEVEL } from "@/lib/mep";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { ElementPicker, SelectionBoxes } from "../explore/ElementPicker";
import { Ceiling } from "../scene/Ceiling";
import { planAnchor } from "../plan/PlanView";
import { Annotation } from "./Annotation";
import { Ducts } from "./Ducts";
import { Electrical } from "./Electrical";
import { Hangers } from "./Hangers";
import { IsoExport } from "./IsoExport";
import { ProSheets } from "./ProSheets";
import { SmartDesign } from "./SmartDesign";
import { Sprinkler } from "./Sprinkler";

/** How flat the services get under the plan drawing (share of their height kept). */
const FLAT = 0.02;
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * The services above the ceiling. As the plan view takes over
 * (stageFrame.plan.sheet), they flatten onto the ceiling, the 3D folding
 * into the drawing, and stop drawing once it covers them.
 */
function Services() {
  const ref = useRef<Group>(null);
  const { sprinkler, hangers, electrical, annotation } = stageFrame.mep;
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const sheet = stageFrame.plan.sheet;
    const k = 1 - (1 - FLAT) * smooth(sheet);
    g.visible = sheet < 0.999;
    if (g.scale.y === k) return;
    g.scale.y = k;
    // Flatten about the ceiling: y' = ceiling + (y - ceiling) · k.
    g.position.y = LEVEL.ceilingY * (1 - k);
  });
  return (
    <group ref={ref} name="services">
      <Ducts />
      <Sprinkler progress={sprinkler} />
      <Hangers progress={hangers} sprinkler={sprinkler} electrical={electrical} />
      <Electrical progress={electrical} />
      <Annotation progress={annotation} />
      <SelectionBoxes />
    </group>
  );
}

/** The ceiling and services roll back to the east wall when Level 1 opens for SmartDesign. */
const ROLL_PIVOT = BUILDING.width / 2 - 0.15;
/** Explore: how fast a staged scene comes and goes as its plugin is entered / left (damping). */
const PRESENCE_DAMPING = 2.6;
const PRESENCE_KEYS = Object.keys(stageFrame.presence) as (keyof typeof stageFrame.presence)[];

/**
 * Explore mode: each staged scene (stageFrame.presence) eases in while its
 * plugin is the one shown, and out otherwise. Scroll and dev write it themselves.
 */
function Presence() {
  useFrame((_, delta) => {
    if (stageFrame.cameraMode !== "explore") return;
    const s = useAppStore.getState();
    const snap = matches(REDUCED_MOTION_QUERY);
    for (const key of PRESENCE_KEYS) {
      const from = stageFrame.presence[key];
      const target = s.exploreState === "system" && s.currentPlugin === key ? 1 : 0;
      stageFrame.presence[key] =
        snap || Math.abs(from - target) < 1e-3
          ? target
          : MathUtils.damp(from, target, PRESENCE_DAMPING, Math.min(delta, 0.1));
    }
  });
  return null;
}

/**
 * Opens Level 1 for SmartDesign (stageFrame.presence.smartdesign): the
 * ceiling and services above it roll back to the east wall like a cover
 * pulled off, and the lit interior volume (Floor "interior") sinks into the
 * slab, leaving the bare floor for the CAD plan.
 */
function Overhead({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null);
  const cache = useRef<{ interior: Mesh<BoxGeometry> | null; height: number; bottom: number } | null>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const open = stageFrame.presence.smartdesign;
    const t = open * open * (3 - 2 * open);
    const k = Math.max(1e-3, 1 - t);
    g.visible = t < 0.999;
    if (g.scale.x !== k) {
      g.scale.x = k;
      g.position.x = ROLL_PIVOT * (1 - k);
    }

    // The interior light box is the Floor's own mesh: found once, next to this level.
    if (!cache.current) {
      let floor: Object3D | null = g.parent;
      while (floor?.parent && !floor.getObjectByName("interior")) floor = floor.parent;
      const interior = (floor?.getObjectByName("interior") as Mesh<BoxGeometry> | undefined) ?? null;
      const height = interior ? interior.geometry.parameters.height : 1;
      cache.current = { interior, height, bottom: interior ? interior.position.y - height / 2 : 0 };
    }
    const { interior, height, bottom } = cache.current;
    if (interior && interior.scale.y !== k) {
      interior.scale.y = k;
      interior.position.y = bottom + (height * k) / 2;
      interior.visible = t < 0.999;
    }
  });
  return (
    <group ref={ref} name="overhead">
      {children}
    </group>
  );
}

/**
 * Level 1 above the ceiling, floor-local (rendered inside the Level 1 floor
 * group, so it follows the intro assembly). Each system reads its build
 * progress from stageFrame.mep every frame: scroll chapters and explore mode
 * write those values, nothing here re-renders. Electrical and Smart
 * Annotation also show as a plan drawing (components/three/plan).
 */
export function MepLevel() {
  return (
    <group name="level-1-services">
      <group
        name="plan-anchor"
        ref={(el) => {
          planAnchor.current = el;
          return () => {
            if (planAnchor.current === el) planAnchor.current = null;
          };
        }}
      />
      <Overhead>
        <Ceiling />
        <Services />
      </Overhead>
      <SmartDesign progress={stageFrame.mep.smartdesign} />
      <IsoExport progress={stageFrame.mep.isometric} />
      <ProSheets progress={stageFrame.mep.productivity} />
      <Presence />
      <ElementPicker />
    </group>
  );
}
