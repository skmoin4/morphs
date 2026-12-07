"use client";

import { useLayoutEffect, useRef } from "react";
import { BoxGeometry, Matrix4, type InstancedMesh } from "three";
import { DUCTS } from "@/lib/mep";
import { MEP_MATERIALS as M } from "./materials";

const { main, branches, diffuser } = DUCTS;
const mainLength = main.x1 - main.x0;
const branchLength = Math.abs(branches.z1 - branches.z0);
const branchCenterZ = (branches.z0 + branches.z1) / 2;

/** Seam flanges every ~1.5 m: [x, y, z, sx, sy, sz]. Gives the sheet-metal runs real scale. */
function seamLayout(): [number, number, number, number, number, number][] {
  const out: [number, number, number, number, number, number][] = [];
  for (let x = main.x0 + 1.5; x < main.x1 - 0.5; x += 1.5) {
    out.push([x, main.y, main.z, 0.05, main.height + 0.05, main.width + 0.05]);
  }
  for (const bx of branches.xs) {
    for (let d = 1.25; d < branchLength - 0.3; d += 1.25) {
      out.push([bx, branches.y, branches.z0 - d, branches.width + 0.05, branches.height + 0.05, 0.05]);
    }
  }
  return out;
}
const SEAMS = seamLayout();
const unitBox = new BoxGeometry(1, 1, 1);

function Seams() {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    SEAMS.forEach(([x, y, z, sx, sy, sz], i) => {
      mesh.setMatrixAt(i, m.makeScale(sx, sy, sz).setPosition(x, y, z));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return <instancedMesh ref={ref} args={[unitBox, M.ductSeam, SEAMS.length]} castShadow />;
}

/**
 * Level 1 supply air: 1000×450 main along X, three 500×350 branches running
 * back to ceiling diffusers. Always present: the other systems are placed
 * around it, the way MEP coordination works on a real model.
 */
export function Ducts() {
  return (
    <group name="ducts">
      <mesh position={[(main.x0 + main.x1) / 2, main.y, main.z]} material={M.duct} castShadow receiveShadow>
        <boxGeometry args={[mainLength, main.height, main.width]} />
      </mesh>
      {branches.xs.map((x) => (
        <group key={x}>
          <mesh position={[x, branches.y, branchCenterZ]} material={M.duct} castShadow receiveShadow>
            <boxGeometry args={[branches.width, branches.height, branchLength]} />
          </mesh>
          {/* Take-off collar where the branch leaves the main */}
          <mesh position={[x, branches.y, branches.z0 + 0.05]} material={M.ductSeam}>
            <boxGeometry args={[branches.width + 0.08, branches.height + 0.08, 0.1]} />
          </mesh>
          {/* Diffuser neck and face, sitting in the ceiling grid */}
          <mesh position={[x, 3.11, diffuser.z]} material={M.duct} castShadow>
            <boxGeometry args={[diffuser.neck, 0.43, diffuser.neck]} />
          </mesh>
          <mesh position={[x, 2.92, diffuser.z]} material={M.diffuser} receiveShadow>
            <boxGeometry args={[diffuser.size, 0.04, diffuser.size]} />
          </mesh>
        </group>
      ))}
      <Seams />
    </group>
  );
}
