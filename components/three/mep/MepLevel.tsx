"use client";

import { stageFrame } from "@/lib/stage";
import { Ceiling } from "../scene/Ceiling";
import { Annotation } from "./Annotation";
import { Ducts } from "./Ducts";
import { Electrical } from "./Electrical";
import { Hangers } from "./Hangers";
import { Sprinkler } from "./Sprinkler";

/**
 * Level 1 above the ceiling, floor-local (rendered inside the Level 1 floor
 * group, so it follows the intro assembly). Each system reads its build
 * progress from stageFrame.mep every frame: scroll chapters and explore mode
 * write those values, nothing here re-renders.
 */
export function MepLevel() {
  const { sprinkler, hangers, electrical, annotation } = stageFrame.mep;
  return (
    <group name="level-1-services">
      <Ceiling />
      <Ducts />
      <Sprinkler progress={sprinkler} />
      <Hangers progress={hangers} sprinkler={sprinkler} electrical={electrical} />
      <Electrical progress={electrical} />
      <Annotation progress={annotation} />
    </group>
  );
}
