"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping,
  type Mesh,
} from "three";
import { BUILDING } from "@/lib/building";
import { stageFrame } from "@/lib/stage";
import { FRONT_OFF, MORPH_CHANNELS } from "../fx/blueprint";
import { canvasTexture } from "./textures";

/** The scanner crosses the whole building (roof parapet and entrance included), +x → -x. */
const FROM = 14.5;
const TO = -14.5;
const DEPTH = BUILDING.depth + 4;
/** Scanner height: the closed building, plus the gaps of the exploded view. */
const BASE_HEIGHT = BUILDING.floors * BUILDING.floorHeight + 2;
const EXPLODED_EXTRA = 11;
/** Grid cell in metres: the mullion module, the same grid as the logo's "o". */
const CELL = BUILDING.mullionSpacing;

const planeGeo = new PlaneGeometry(DEPTH, 1).rotateY(Math.PI / 2).translate(0, 0.5, 0);

/** One grid cell: thin outline and a faint inset square, like the squares in the logo. */
function cellTexture() {
  const t = canvasTexture(128, 128, (ctx) => {
    ctx.strokeStyle = "rgba(111,227,255,0.9)";
    ctx.lineWidth = 8;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(27,163,224,0.2)";
    ctx.fillRect(16, 16, 96, 96);
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Soft edges for the whole sheet (alpha, linear). */
function edgeTexture() {
  const t = canvasTexture(64, 64, (ctx) => {
    const img = ctx.createImageData(64, 64);
    const ramp = (v: number) => Math.min(1, v / 0.22);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const u = (x + 0.5) / 64;
        const v = (y + 0.5) / 64;
        const a = ramp(Math.min(u, 1 - u)) * ramp(Math.min(v, 1 - v)) * 255;
        const i = (y * 64 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = a;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  t.colorSpace = NoColorSpace;
  return t;
}

/** Front position for a sweep value 0..1, or null while that front is parked. */
const frontAt = (v: number) => (v <= 0 || v >= 1 ? null : FROM + (TO - FROM) * v);

/**
 * X-ray pass of the scroll story (feature of the "inside the building"
 * moment): a scanner sheet sweeps through the building and turns the facade
 * into a see-through blueprint wireframe, then a second sweep restores it.
 * Writes the building materials' morph channel (see fx/blueprint.ts) from
 * stageFrame.xray; only the scroll journey sets that, so explore and the
 * kiosk always see a solid building.
 */
export function XRay() {
  const enterRef = useRef<Mesh>(null);
  const exitRef = useRef<Mesh>(null);
  const applied = useRef({ enter: -1, exit: -1, explode: -1 });

  const materials = useMemo(() => {
    const edge = edgeTexture();
    const make = () =>
      new MeshBasicMaterial({
        map: cellTexture(),
        alphaMap: edge,
        // Slightly HDR: the grid lines catch the bloom.
        color: new Color(2, 2, 2),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        // Additive: draw order is irrelevant, so skip three's two-pass DoubleSide (a program re-check per frame).
        forceSinglePass: true,
      });
    return { enter: make(), exit: make(), edge };
  }, []);
  useEffect(
    () => () => {
      materials.enter.map?.dispose();
      materials.exit.map?.dispose();
      materials.edge.dispose();
      materials.enter.dispose();
      materials.exit.dispose();
    },
    [materials],
  );

  useFrame(() => {
    const scroll = stageFrame.cameraMode === "scroll";
    const enter = scroll ? stageFrame.xray.enter : 0;
    const exit = scroll ? stageFrame.xray.exit : 0;
    const { explode } = stageFrame;
    const last = applied.current;
    if (enter === last.enter && exit === last.exit && explode === last.explode) return;
    last.enter = enter;
    last.exit = exit;
    last.explode = explode;

    const ch = MORPH_CHANNELS.xray;
    const done = enter <= 0 || exit >= 1;
    ch.trail.value = done ? FRONT_OFF : enter >= 1 ? -FRONT_OFF : FROM + (TO - FROM) * enter;
    ch.lead.value = done || exit <= 0 ? FRONT_OFF : FROM + (TO - FROM) * exit;

    const height = BASE_HEIGHT + explode * EXPLODED_EXTRA;
    const place = (mesh: Mesh | null, material: MeshBasicMaterial, v: number) => {
      if (!mesh) return;
      const x = frontAt(v);
      mesh.visible = x !== null;
      if (x === null) return;
      mesh.position.x = x;
      mesh.scale.y = height;
      material.map?.repeat.set(DEPTH / CELL, height / CELL);
      // Fades in as it reaches the building and out as it leaves.
      material.opacity = Math.min(1, v / 0.12, (1 - v) / 0.12);
    };
    place(enterRef.current, materials.enter, enter);
    place(exitRef.current, materials.exit, exit);
  });

  return (
    <group name="xray">
      {(["enter", "exit"] as const).map((k) => (
        <mesh
          key={k}
          ref={k === "enter" ? enterRef : exitRef}
          geometry={planeGeo}
          material={materials[k]}
          position={[0, -0.5, 0]}
          visible={false}
          frustumCulled={false}
          renderOrder={6}
          raycast={() => null}
        />
      ))}
    </group>
  );
}
