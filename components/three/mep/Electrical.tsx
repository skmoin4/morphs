"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CurvePath,
  LineCurve3,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type Group,
  type InstancedMesh,
  type Mesh,
} from "three";
import { useLevel1 } from "@/lib/level1";
import { ELECTRICAL, LEVEL, wireOffset, type Level1 } from "@/lib/mep";
import {
  DROP_DURATION,
  ELECTRICAL_TRAY as TRAY,
  electricalSchedule,
  FIXTURE_SWITCH,
  dropStart,
  fixtureOnStart,
  fixtureWindow,
} from "@/lib/mepSchedule";
import { radialGlowTexture } from "../scene/textures";
import { MORPH_CHANNELS, setSweep } from "../fx/blueprint";
import { FIXTURE_OFF, FIXTURE_ON, FLOW, MEP_MATERIALS as M, WIRE_MATERIALS } from "./materials";
import { MorphSweep } from "./MorphSweep";
import { backOut, easeInOut, readProgress, seg, visibleScale } from "./progress";
import type { MepBuildProps } from "./types";

const { tray, fixture, wireY, wireStartZ } = ELECTRICAL;
const TRAY_LENGTH = tray.x1 - tray.x0;
const WIRE_RADIUS = 0.034;
const RADIAL = 6;
const FIXTURE_TOP = fixture.y + 0.03;
/** Warm light pool on the ceiling tiles around each powered fixture. */
const HALO_Y = LEVEL.ceilingY + 0.006;

// Tray: perforated-look base plate and two side rails, origin at the start so it extends along +X.
const trayBaseGeo = new BoxGeometry(TRAY_LENGTH, 0.015, tray.width).translate(TRAY_LENGTH / 2, 0, 0);
const trayRailGeo = new BoxGeometry(TRAY_LENGTH, tray.height, 0.02).translate(TRAY_LENGTH / 2, tray.height / 2, 0);
const fixtureFrameGeo = new BoxGeometry(fixture.width, 0.06, fixture.depth);
const fixtureLensGeo = new BoxGeometry(fixture.width - 0.08, 0.062, fixture.depth - 0.08);
const haloGeo = new PlaneGeometry(fixture.width * 3.4, fixture.depth * 2.6).rotateX(-Math.PI / 2);
const sparkGeo = new SphereGeometry(0.05, 10, 8);

interface Wire {
  geometry: TubeGeometry;
  segments: number;
  path: CurvePath<Vector3>;
}

function polyline(points: Vector3[]): CurvePath<Vector3> {
  const path = new CurvePath<Vector3>();
  for (let i = 1; i < points.length; i++) path.add(new LineCurve3(points[i - 1], points[i]));
  return path;
}

function tube(points: Vector3[]): Wire {
  const path = polyline(points);
  const segments = Math.max(2, Math.ceil(path.getLength() * 8));
  return { geometry: new TubeGeometry(path, segments, WIRE_RADIUS, RADIAL, false), segments, path };
}

/** Reveal the first `t` of a tube by draw range (TubeGeometry indexes run along the path). */
function reveal(wire: Wire, t: number) {
  wire.geometry.setDrawRange(0, Math.floor(t * wire.segments) * RADIAL * 6);
}

/**
 * Every wire run of the layout, in build order per circuit: the home run
 * (down out of the tray, then along under the ceiling to the first fixture),
 * then fixture to fixture. Plus one drop per fixture.
 * Build timeline: lib/mepSchedule.ts (electricalSchedule).
 */
function wiresOf(L: Level1) {
  return electricalSchedule(L).circuits.map((c, ci) => {
    const off = wireOffset(ci);
    const at = (i: number) => new Vector3(L.fixtures[i].x + off, wireY, L.fixtures[i].z + off);
    return {
      phase: L.circuits[ci].phase,
      runs: c.runs.map((r) => {
        const to = at(r.to);
        const points =
          r.from < 0
            ? [new Vector3(to.x, tray.y, wireStartZ), new Vector3(to.x, wireY, wireStartZ), to]
            : [at(r.from), to];
        return { ...r, wire: tube(points) };
      }),
    };
  });
}

/** Blueprint → metal: the front follows the circuits along x, each one just after its wire is drawn. */
const SWEEP = { start: 0.7, x0: -11.6, x1: 11.6 } as const;
/** Current pulses start flowing as the Smart Loop wiring begins. */
const CURRENT = [0.45, 0.6] as const;

/**
 * Electrical Automation: the cable tray extends, fixtures are placed, then
 * "Smart Loop" wires each circuit in its phase colour (R, Y, B). Each wire
 * draws itself out of the tray, and every fixture switches on (bloom) the
 * moment its drop is connected.
 */
export function Electrical({ progress }: MepBuildProps) {
  const L = useLevel1();
  return <ElectricalBuild key={L.keys.electrical} L={L} progress={progress} />;
}

function ElectricalBuild({ L, progress }: MepBuildProps & { L: Level1 }) {
  const FIXTURES = L.fixtures;
  const group = useRef<Group>(null);
  const trayGroup = useRef<Group>(null);
  const frames = useRef<InstancedMesh>(null);
  const lenses = useRef<InstancedMesh>(null);
  const halos = useRef<InstancedMesh>(null);
  const sparks = useRef<(Mesh | null)[]>([]);
  const state = useRef({ applied: -1, m: new Matrix4(), c: new Color(), p: new Vector3() });

  const wires = useMemo(() => wiresOf(L), [L]);
  const drops = useMemo(
    () =>
      FIXTURES.map((f) => {
        const off = wireOffset(f.circuit);
        return tube([new Vector3(f.x + off, wireY, f.z + off), new Vector3(f.x + off, FIXTURE_TOP, f.z + off)]);
      }),
    [FIXTURES],
  );
  const haloMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        map: radialGlowTexture("255,214,150"),
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      wires.forEach((c) => c.runs.forEach((r) => r.wire.geometry.dispose()));
      drops.forEach((d) => d.geometry.dispose());
    },
    [wires, drops],
  );
  useEffect(
    () => () => {
      haloMaterial.map?.dispose();
      haloMaterial.dispose();
    },
    [haloMaterial],
  );

  useFrame(() => {
    const p = readProgress(progress);
    const s = state.current;
    if (p === s.applied || !group.current) return;
    s.applied = p;
    group.current.visible = p > 0;
    setSweep(MORPH_CHANNELS.electrical, p, SWEEP.start, SWEEP.x0, SWEEP.x1);
    FLOW.electrical.value = seg(p, ...CURRENT);
    if (p <= 0) return;

    if (trayGroup.current) trayGroup.current.scale.x = visibleScale(easeInOut(seg(p, ...TRAY)));

    const { m, c } = s;
    FIXTURES.forEach(({ x, z }, i) => {
      const k = visibleScale(backOut(seg(p, ...fixtureWindow(i))));
      m.makeScale(k, k, k).setPosition(x, fixture.y, z);
      frames.current?.setMatrixAt(i, m);
      lenses.current?.setMatrixAt(i, m);
      const on = seg(p, fixtureOnStart(L, i), fixtureOnStart(L, i) + FIXTURE_SWITCH);
      lenses.current?.setColorAt(i, c.lerpColors(FIXTURE_OFF, FIXTURE_ON, on));
      const h = visibleScale(on);
      halos.current?.setMatrixAt(i, m.makeScale(h, 1, h).setPosition(x, HALO_Y, z));
      halos.current?.setColorAt(i, c.setScalar(0.55 * on));
      reveal(drops[i], seg(p, dropStart(L, i), dropStart(L, i) + DROP_DURATION));
    });

    wires.forEach((w, ci) => {
      // Bright tip travelling with the wire while it is being drawn.
      let tip = false;
      for (const r of w.runs) {
        const t = seg(p, r.t0, r.t1);
        reveal(r.wire, t);
        if (t > 0 && t < 1) {
          tip = true;
          sparks.current[ci]?.position.copy(r.wire.path.getPointAt(t, s.p));
        }
      }
      const spark = sparks.current[ci];
      if (spark) spark.visible = tip;
    });

    for (const mesh of [frames.current, lenses.current, halos.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group ref={group} name="electrical" visible={false}>
      <group ref={trayGroup} position={[tray.x0, tray.y, tray.z]}>
        <mesh geometry={trayBaseGeo} material={M.tray} />
        <mesh geometry={trayRailGeo} material={M.tray} position={[0, 0, -tray.width / 2]} />
        <mesh geometry={trayRailGeo} material={M.tray} position={[0, 0, tray.width / 2]} />
      </group>

      <instancedMesh ref={frames} args={[fixtureFrameGeo, M.fixtureFrame, FIXTURES.length]} frustumCulled={false} />
      <instancedMesh ref={lenses} args={[fixtureLensGeo, M.fixtureLens, FIXTURES.length]} frustumCulled={false} />
      <instancedMesh
        ref={halos}
        args={[haloGeo, haloMaterial, FIXTURES.length]}
        frustumCulled={false}
        renderOrder={3}
      />

      <MorphSweep channel={MORPH_CHANNELS.electrical} progress={progress} color="255,197,110" />

      {drops.map((d, i) => (
        <mesh
          key={i}
          geometry={d.geometry}
          material={WIRE_MATERIALS[L.circuits[FIXTURES[i].circuit].phase]}
          frustumCulled={false}
        />
      ))}
      {wires.map((w, ci) => (
        <group key={ci}>
          {w.runs.map((r, k) => (
            <mesh key={k} geometry={r.wire.geometry} material={WIRE_MATERIALS[w.phase]} frustumCulled={false} />
          ))}
          <mesh
            ref={(el) => {
              sparks.current[ci] = el;
            }}
            geometry={sparkGeo}
            material={M.spark}
            visible={false}
          />
        </group>
      ))}
    </group>
  );
}
