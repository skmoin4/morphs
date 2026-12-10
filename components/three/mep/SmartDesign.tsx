"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Group,
  type InstancedMesh,
  type Mesh,
  Vector3,
} from "three";
import { BUILDING } from "@/lib/building";
import { designView, planView } from "@/lib/content";
import {
  AHU_ZONES,
  CAD_DRAW,
  CAD_FADE,
  DESIGN_DOORS,
  DESIGN_SWEEP,
  DESIGN_WALLS,
  doorStart,
  OPENING_POP,
  WALL,
  WALL_PIECES,
  wallWindow,
  WINDOWS,
  windowStart,
  zoneWindow,
} from "@/lib/design";
import { DOOR_WIDTH, OPEN_OFFICE_LABEL, PLAN_GRID, ROOMS } from "@/lib/plan";
import { stageFrame } from "@/lib/stage";
import { FRONT_OFF, MORPH_CHANNELS, morphable } from "../fx/blueprint";
import { canvasTexture } from "../scene/textures";
import { MorphSweep } from "./MorphSweep";
import { PlacementGlow, type GlowItem } from "./PlacementGlow";
import { backOut, easeInOut, easeOut, readProgress, seg, visibleScale } from "./progress";
import type { MepBuildProps } from "./types";

const { width: BW, depth: BD } = BUILDING;
/** CAD sheet: the building footprint, lying just on the slab. */
const SHEET_Y = WALL.base + 0.012;
const ZONE_Y = WALL.base + 0.02;
const PX = 2048 / BW;

/* ---------- Textures (drawn once, offline-safe) ---------- */

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
/** Floor-local metres → canvas pixels (canvas top = north, z = -BD/2). */
const cx = (x: number) => (x + BW / 2) * PX;
const cz = (z: number) => (z + BD / 2) * PX;

/** The imported DWG: dark model space, grid, wall / door / glazing layers, room names. */
function cadTexture() {
  return canvasTexture(2048, Math.round(BD * PX), (ctx) => {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    ctx.fillStyle = "rgb(5,14,21)";
    ctx.fillRect(0, 0, W, H);
    // Model space grid, 1 m.
    ctx.strokeStyle = "rgba(27,163,224,0.09)";
    ctx.lineWidth = 1;
    for (let x = -BW / 2; x <= BW / 2; x += 1) {
      ctx.beginPath();
      ctx.moveTo(cx(x), 0);
      ctx.lineTo(cx(x), H);
      ctx.stroke();
    }
    for (let z = -BD / 2; z <= BD / 2; z += 1) {
      ctx.beginPath();
      ctx.moveTo(0, cz(z));
      ctx.lineTo(W, cz(z));
      ctx.stroke();
    }

    // S-GRID: dash-dot structural grid with bubbles.
    ctx.strokeStyle = "rgba(255,96,96,0.8)";
    ctx.lineWidth = 2;
    ctx.setLineDash([26, 9, 5, 9]);
    for (const x of PLAN_GRID.xs) {
      ctx.beginPath();
      ctx.moveTo(cx(x), cz(-BD / 2 + 1.1));
      ctx.lineTo(cx(x), H);
      ctx.stroke();
    }
    for (const z of PLAN_GRID.zs) {
      ctx.beginPath();
      ctx.moveTo(cx(-BW / 2 + 1.1), cz(z));
      ctx.lineTo(W, cz(z));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.font = `600 26px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bubble = (x: number, y: number, label: string) => {
      ctx.fillStyle = "rgb(5,14,21)";
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,140,140,0.95)";
      ctx.fillText(label, x, y + 1);
    };
    PLAN_GRID.xs.forEach((x, i) => {
      if (Math.abs(x) < BW / 2) bubble(cx(x), cz(-BD / 2 + 0.6), PLAN_GRID.numbers[i]);
    });
    PLAN_GRID.zs.forEach((z, i) => {
      if (Math.abs(z) < BD / 2) bubble(cx(-BW / 2 + 0.6), cz(z), PLAN_GRID.letters[i]);
    });

    // A-WALL: every piece that stands on the slab is cut by the plan.
    ctx.strokeStyle = "rgba(232,244,255,0.95)";
    ctx.fillStyle = "rgba(232,244,255,0.16)";
    ctx.lineWidth = 2.5;
    for (const p of WALL_PIECES) {
      if (p.y0 > WALL.base) continue;
      const x = cx(p.x - p.sx / 2);
      const y = cz(p.z - p.sz / 2);
      ctx.fillRect(x, y, p.sx * PX, p.sz * PX);
      ctx.strokeRect(x, y, p.sx * PX, p.sz * PX);
    }
    // A-GLAZ: glass line through each window.
    ctx.strokeStyle = "rgba(111,227,255,0.95)";
    ctx.lineWidth = 2;
    for (const w of WINDOWS) {
      const z = DESIGN_WALLS[0].at;
      ctx.beginPath();
      ctx.moveTo(cx(w.x0), cz(z));
      ctx.lineTo(cx(w.x1), cz(z));
      ctx.stroke();
    }
    // A-DOOR: leaf open into the room and its swing.
    ctx.strokeStyle = "rgba(255,210,122,0.95)";
    for (const d of DESIGN_DOORS) {
      const z = DESIGN_WALLS[0].at;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx(d.hinge), cz(z));
      ctx.lineTo(cx(d.hinge), cz(z - DOOR_WIDTH));
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      // From the open leaf's tip back to the closed position.
      const a0 = -Math.PI / 2;
      const a1 = d.dir === 1 ? 0 : -Math.PI;
      ctx.arc(cx(d.hinge), cz(z), DOOR_WIDTH * PX, Math.min(a0, a1), Math.max(a0, a1));
      ctx.stroke();
    }

    // Room names.
    ctx.fillStyle = "rgba(159,200,222,0.9)";
    for (const r of ROOMS) {
      const small = r.key === "lift" || r.key === "elec";
      ctx.font = `500 ${small ? 17 : 24}px ${MONO}`;
      ctx.fillText(planView.rooms[r.key], cx(r.lx ?? (r.x0 + r.x1) / 2), cz((r.z0 + r.z1) / 2));
    }
    ctx.font = `500 24px ${MONO}`;
    ctx.fillText(planView.rooms.office, cx(OPEN_OFFICE_LABEL.x), cz(OPEN_OFFICE_LABEL.z - 2));

    // Title block, bottom left (the camera looks in from the south-east).
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(232,244,255,0.95)";
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText(designView.cadTitle, cx(-BW / 2 + 1.4), H - 92);
    ctx.fillStyle = "rgba(159,179,193,0.9)";
    ctx.font = `500 21px ${MONO}`;
    ctx.fillText(designView.layers, cx(-BW / 2 + 1.4), H - 56);
  });
}

/** AHU zone colour fill (Revit colour scheme style): tint, outline and name. */
function zoneTexture(zone: (typeof AHU_ZONES)[number]) {
  const w = Math.round((zone.x1 - zone.x0) * 48);
  const h = Math.round((zone.z1 - zone.z0) * 48);
  return canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = `rgba(${zone.rgb},0.32)`;
    ctx.fillRect(0, 0, w, h);
    // Diagonal hatch, like a colour fill legend.
    ctx.strokeStyle = `rgba(${zone.rgb},0.35)`;
    ctx.lineWidth = 2;
    for (let d = -h; d < w; d += 22) {
      ctx.beginPath();
      ctx.moveTo(d, h);
      ctx.lineTo(d + h, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(${zone.rgb},1)`;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    const size = Math.min(30, h * 0.24);
    ctx.font = `700 ${size}px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(4,9,13,0.78)";
    const label = designView.zone(zone.name);
    const tw = ctx.measureText(label).width + size;
    ctx.fillRect(w / 2 - tw / 2, h / 2 - size * 0.8, tw, size * 1.6);
    ctx.fillStyle = `rgba(${zone.rgb},1)`;
    ctx.fillText(label, w / 2, h / 2 + 2);
  });
}

/* ---------- Geometry and materials (shared, Level 1 lives as long as the canvas) ---------- */

const unitBox = new BoxGeometry(1, 1, 1);
const LEAF_W = DOOR_WIDTH - 0.04;
const LEAF_H = WALL.head - WALL.base - 0.02;
/** Door leaf with its hinge edge at the origin, standing on the slab. */
const leafGeo = new BoxGeometry(LEAF_W, LEAF_H, 0.045).translate(LEAF_W / 2, LEAF_H / 2, 0);
const sheetGeo = new PlaneGeometry(BW, BD).rotateX(-Math.PI / 2);
const scanGeo = new PlaneGeometry(0.09, BD).rotateX(-Math.PI / 2);

const CH = MORPH_CHANNELS.design;
const MATERIALS = {
  /** Painted plasterboard partitions. */
  wall: morphable(new MeshStandardMaterial({ color: "#e3e9ec", roughness: 0.86, metalness: 0 }), CH),
  door: morphable(new MeshStandardMaterial({ color: "#4b5b66", roughness: 0.5, metalness: 0.2 }), CH),
  frame: morphable(new MeshStandardMaterial({ color: "#2a333a", roughness: 0.35, metalness: 0.7 }), CH),
  glass: new MeshPhysicalMaterial({
    color: "#8fd3f0",
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    envMapIntensity: 1.2,
  }),
  scan: new MeshBasicMaterial({
    color: new Color("#6FE3FF").multiplyScalar(3),
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  }),
};

/* ---------- Placement glows ---------- */

const NORTH_Z = DESIGN_WALLS[0].at;
const GLOWS: readonly GlowItem[] = [
  ...DESIGN_WALLS.map((w, i) => ({
    position: (w.axis === "x" ? [(w.a + w.b) / 2, WALL.top, w.at] : [w.at, WALL.top, (w.a + w.b) / 2]) as GlowItem["position"],
    at: wallWindow(i)[1],
  })),
  ...DESIGN_DOORS.map((d, i) => ({
    position: [(d.x0 + d.x1) / 2, 1.4, NORTH_Z] as const,
    at: doorStart(i) + OPENING_POP / 2,
  })),
  ...WINDOWS.map((w, i) => ({
    position: [(w.x0 + w.x1) / 2, (WALL.sill + WALL.head) / 2, NORTH_Z] as const,
    at: windowStart(i) + OPENING_POP / 2,
  })),
];

/** Window frame bars per window: sill, head, two jambs. */
const FRAME = 0.05;
const VEC = new Vector3();

/**
 * SmartDesign (CAD2BIM, then AHU Zoning) on the opened Level 1: the CAD plan
 * wipes in on the slab, the walls rise out of it as blueprint, doors and
 * windows drop into their openings, the morph front turns everything into
 * the real model, then the spaces fill with their AHU zones. Timeline in
 * lib/design.ts. Visible only while Level 1 is opened for it (MepLevel).
 */
export function SmartDesign({ progress }: MepBuildProps) {
  const group = useRef<Group>(null);
  const sheet = useRef<Mesh>(null);
  const scan = useRef<Mesh>(null);
  const walls = useRef<InstancedMesh>(null);
  const leaves = useRef<InstancedMesh>(null);
  const glass = useRef<InstancedMesh>(null);
  const frames = useRef<InstancedMesh>(null);
  const zones = useRef<(Mesh | null)[]>([]);
  const state = useRef({ applied: -1, open: -1, m: new Matrix4(), r: new Matrix4() });

  const { cadMaterial, zoneMaterials } = useMemo(() => {
    const map = cadTexture();
    const cadMaterial = new MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      // Slightly above 1: the linework catches the bloom, the dark sheet stays dark.
      color: new Color(1.5, 1.5, 1.5),
    });
    const zoneMaterials = AHU_ZONES.map(
      (z) => new MeshBasicMaterial({ map: zoneTexture(z), transparent: true, opacity: 0, depthWrite: false }),
    );
    return { cadMaterial, zoneMaterials };
  }, []);
  useEffect(
    () => () => {
      for (const m of [cadMaterial, ...zoneMaterials]) {
        m.map?.dispose();
        m.dispose();
      }
    },
    [cadMaterial, zoneMaterials],
  );

  useFrame(() => {
    const p = readProgress(progress);
    const open = stageFrame.presence.smartdesign;
    const s = state.current;
    const g = group.current;
    if (!g || (p === s.applied && open === s.open)) return;
    s.applied = p;
    s.open = open;
    g.visible = open > 0.001 && p > 0;
    // The morph front: blueprint until the sweep starts, solid behind it, all solid once built.
    CH.lead.value = FRONT_OFF;
    CH.trail.value =
      p <= 0 || p >= 1
        ? FRONT_OFF
        : DESIGN_SWEEP.x0 + (DESIGN_SWEEP.x1 - DESIGN_SWEEP.x0) * seg(p, DESIGN_SWEEP.from, DESIGN_SWEEP.to);
    if (!g.visible) return;

    // CAD sheet: wipes in west → east (texture cropped with the plane), fades as the model takes over.
    const draw = easeInOut(seg(p, ...CAD_DRAW));
    const sh = sheet.current;
    if (sh) {
      sh.visible = draw > 0 && p < CAD_FADE[1];
      sh.scale.x = visibleScale(draw);
      sh.position.x = -BW / 2 + (BW * draw) / 2;
      // Through the mesh (the memoised material is the hook's value, not mutated directly).
      const mat = sh.material as MeshBasicMaterial;
      if (mat.map) mat.map.repeat.x = Math.max(draw, 1e-3);
      mat.opacity = 1 - seg(p, ...CAD_FADE);
    }
    const sc = scan.current;
    if (sc) {
      sc.visible = draw > 0 && draw < 1;
      sc.position.x = -BW / 2 + BW * draw;
    }

    const m = s.m;
    // Walls: each rises to its full height; lintels and sills appear as the top passes them.
    WALL_PIECES.forEach((piece, i) => {
      const k = easeOut(seg(p, ...wallWindow(piece.wall)));
      const top = WALL.base + (WALL.top - WALL.base) * k;
      const h = Math.min(piece.y1, top) - piece.y0;
      if (h <= 0.002) m.makeScale(1e-4, 1e-4, 1e-4).setPosition(piece.x, piece.y0, piece.z);
      else m.makeScale(piece.sx, h, piece.sz).setPosition(piece.x, piece.y0 + h / 2, piece.z);
      walls.current?.setMatrixAt(i, m);
    });

    // Doors: pop in closed, then swing open into the room (as the plan shows them).
    DESIGN_DOORS.forEach((d, i) => {
      const t0 = doorStart(i);
      const k = visibleScale(backOut(seg(p, t0, t0 + OPENING_POP)));
      const swing = easeInOut(seg(p, t0 + OPENING_POP, t0 + OPENING_POP * 2.2));
      const closed = d.dir === 1 ? 0 : Math.PI;
      const angle = closed + (Math.PI / 2 - closed) * swing;
      m.makeRotationY(angle).scale(VEC.set(1, k, 1)).setPosition(d.hinge, WALL.base, NORTH_Z);
      leaves.current?.setMatrixAt(i, m);
    });

    // Windows: glass and frame grow up from the sill.
    WINDOWS.forEach((w, i) => {
      const t0 = windowStart(i);
      const k = Math.max(0, backOut(seg(p, t0, t0 + OPENING_POP)));
      const h = (WALL.head - WALL.sill) * k;
      const len = w.x1 - w.x0;
      const mid = (w.x0 + w.x1) / 2;
      const hide = h < 0.002;
      const box = (j: number, sx: number, sy: number, sz: number, x: number, y: number) => {
        if (hide) m.makeScale(1e-4, 1e-4, 1e-4).setPosition(x, WALL.sill, NORTH_Z);
        else m.makeScale(sx, sy, sz).setPosition(x, y, NORTH_Z);
        frames.current?.setMatrixAt(i * 4 + j, m);
      };
      box(0, len, FRAME, 0.16, mid, WALL.sill + FRAME / 2);
      box(1, len, FRAME, 0.16, mid, WALL.sill + h - FRAME / 2);
      box(2, FRAME, h, 0.16, w.x0 + FRAME / 2, WALL.sill + h / 2);
      box(3, FRAME, h, 0.16, w.x1 - FRAME / 2, WALL.sill + h / 2);
      if (hide) m.makeScale(1e-4, 1e-4, 1e-4).setPosition(mid, WALL.sill, NORTH_Z);
      else m.makeScale(len - FRAME, h, 0.03).setPosition(mid, WALL.sill + h / 2, NORTH_Z);
      glass.current?.setMatrixAt(i, m);
    });

    for (const mesh of [walls.current, leaves.current, glass.current, frames.current]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }

    // AHU zones fill in one after another.
    AHU_ZONES.forEach((_, i) => {
      const t = easeOut(seg(p, ...zoneWindow(i)));
      const z = zones.current[i];
      if (z) {
        (z.material as MeshBasicMaterial).opacity = t;
        z.visible = t > 0;
        z.scale.setScalar(0.94 + 0.06 * t);
      }
    });
  });

  return (
    <group ref={group} name="smartdesign" visible={false}>
      <mesh ref={sheet} geometry={sheetGeo} material={cadMaterial} position={[0, SHEET_Y, 0]} renderOrder={1} />
      <mesh ref={scan} geometry={scanGeo} material={MATERIALS.scan} position={[0, SHEET_Y + 0.01, 0]} renderOrder={3} />
      {AHU_ZONES.map((z, i) => (
        <mesh
          key={z.name}
          ref={(el) => {
            zones.current[i] = el;
          }}
          material={zoneMaterials[i]}
          position={[(z.x0 + z.x1) / 2, ZONE_Y, (z.z0 + z.z1) / 2]}
          rotation-x={-Math.PI / 2}
          renderOrder={2}
          visible={false}
        >
          <planeGeometry args={[z.x1 - z.x0 - 0.1, z.z1 - z.z0 - 0.1]} />
        </mesh>
      ))}
      <instancedMesh
        ref={walls}
        args={[unitBox, MATERIALS.wall, WALL_PIECES.length]}
        frustumCulled={false}
        castShadow={false}
        receiveShadow
      />
      <instancedMesh ref={leaves} args={[leafGeo, MATERIALS.door, DESIGN_DOORS.length]} frustumCulled={false} />
      <instancedMesh ref={frames} args={[unitBox, MATERIALS.frame, WINDOWS.length * 4]} frustumCulled={false} />
      <instancedMesh
        ref={glass}
        args={[unitBox, MATERIALS.glass, WINDOWS.length]}
        frustumCulled={false}
        renderOrder={2}
      />
      <PlacementGlow items={GLOWS} progress={progress} rgb="111,210,255" size={1.4} />
      <MorphSweep
        channel={CH}
        progress={progress}
        color="120,215,255"
        bottom={WALL.base}
        top={WALL.top + 0.1}
      />
    </group>
  );
}
