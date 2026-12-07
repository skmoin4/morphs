"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { LEVEL } from "@/lib/mep";
import { stageFrame } from "@/lib/stage";
import { Ceiling } from "../scene/Ceiling";
import { planAnchor } from "../plan/PlanView";
import { Annotation } from "./Annotation";
import { Ducts } from "./Ducts";
import { Electrical } from "./Electrical";
import { Hangers } from "./Hangers";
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
      <Ceiling />
      <Services />
    </group>
  );
}
