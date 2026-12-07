"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import {
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type InstancedMesh,
} from "three";
import { seeded } from "./textures";

/** [x, z] positions around the site. The first entries are kept on mobile. */
const POSITIONS: [number, number][] = [
  [-19, 12], [19, 13], [-21, 3], [21, 2], [-19, -9], [19, -10],
  [-9, -16], [9, -17], [-12, 17], [12, 17], [-24, -16], [25, -15],
  [-27, 9], [27, 8], [0, 21], [-4, -20],
];

const trunkGeo = new CylinderGeometry(0.12, 0.2, 1.6, 6).translate(0, 0.8, 0);
const canopyGeo = new IcosahedronGeometry(1.5, 0).translate(0, 2.6, 0);
const crownGeo = new IcosahedronGeometry(0.95, 0).translate(0, 3.7, 0);

export function Trees({ count = POSITIONS.length }: { count?: number }) {
  const trunks = useRef<InstancedMesh>(null);
  const canopies = useRef<InstancedMesh>(null);
  const crowns = useRef<InstancedMesh>(null);
  const n = Math.min(count, POSITIONS.length);

  const mats = useMemo(
    () => ({
      trunk: new MeshStandardMaterial({ color: "#2c2622", roughness: 1 }),
      leaf: new MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true, envMapIntensity: 0.4 }),
    }),
    [],
  );

  useLayoutEffect(() => {
    const rnd = seeded(11);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const [x, z] = POSITIONS[i];
      const s = 0.75 + rnd() * 0.55;
      q.setFromAxisAngle(up, rnd() * Math.PI * 2);
      m.compose(new Vector3(x, 0.16, z), q, new Vector3(s, s * (0.9 + rnd() * 0.3), s));
      trunks.current?.setMatrixAt(i, m);
      canopies.current?.setMatrixAt(i, m);
      crowns.current?.setMatrixAt(i, m);
      // Night foliage: deep blue-greens, slightly varied.
      c.setHSL(0.4 + rnd() * 0.07, 0.42, 0.075 + rnd() * 0.04);
      canopies.current?.setColorAt(i, c);
      crowns.current?.setColorAt(i, c.offsetHSL(0, 0, 0.03));
    }
    for (const mesh of [trunks.current, canopies.current, crowns.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [n]);

  return (
    <group name="trees">
      <instancedMesh ref={trunks} args={[trunkGeo, mats.trunk, n]} castShadow />
      <instancedMesh ref={canopies} args={[canopyGeo, mats.leaf, n]} castShadow receiveShadow />
      <instancedMesh ref={crowns} args={[crownGeo, mats.leaf, n]} castShadow receiveShadow />
    </group>
  );
}
