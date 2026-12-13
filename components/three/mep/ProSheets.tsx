"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, SpriteMaterial, Vector3, type Group, type Sprite } from "three";
import { BUILDING } from "@/lib/building";
import { PLUGIN_CAMERA } from "@/lib/camera";
import { publishView } from "@/lib/content";
import { useLevel1 } from "@/lib/level1";
import type { Level1 } from "@/lib/mep";
import {
  openWarnings,
  SHEET_SIZE,
  SHEET_SOURCES,
  sheetFly,
  sheetStamp,
  WARNING_CARD,
  warningPop,
  warningResolve,
  WARNINGS,
} from "@/lib/publish";
import { stageFrame } from "@/lib/stage";
import {
  useLazyDomLayer,
  facingCorners,
  flatCorners,
  makeCorners,
  mapQuad,
  setAttr,
  setOpacity,
  setVisible,
} from "../fx/domQuad";
import { planAnchor } from "../plan/PlanView";
import { canvasTexture } from "../scene/textures";
import { cardMarkup, CARD_SVG, sheetMarkup, SHEET_SVG } from "../publish/publishSvg";
import { PlacementGlow, type GlowItem } from "./PlacementGlow";
import { backOut, easeInOut, easeOut, readProgress, seg } from "./progress";
import type { MepBuildProps } from "./types";

const LEVEL_Y = BUILDING.floorHeight * BUILDING.targetFloor;
const CAMERA_LOCAL = new Vector3(...PLUGIN_CAMERA.productivity.position).sub(new Vector3(0, LEVEL_Y, 0));

/** The set floats above Level 1 in a 3 × 2 grid facing the chapter camera (floor-local). */
const GRID_CENTER = new Vector3(0.5, 11, -3.5);
const NORMAL = CAMERA_LOCAL.clone().sub(GRID_CENTER);
const RIGHT = new Vector3(0, 1, 0).cross(NORMAL).normalize();
const UP = NORMAL.clone().normalize().cross(RIGHT).normalize();
const GAP = { x: SHEET_SIZE.w + 0.7, y: SHEET_SIZE.h + 0.75 };
const TARGETS = publishView.sheets.map((_, i) => {
  const center = GRID_CENTER.clone()
    .addScaledVector(RIGHT, ((i % 3) - 1) * GAP.x)
    .addScaledVector(UP, (i < 3 ? 0.5 : -0.5) * GAP.y);
  return facingCorners(center, NORMAL, SHEET_SIZE.w, SHEET_SIZE.h, makeCorners());
});
const SOURCES = SHEET_SOURCES.map((p) => flatCorners(new Vector3(...p), SHEET_SIZE.w, SHEET_SIZE.h, makeCorners()));

/** Warning Manager card, left of the set, rising as the first warnings appear. */
const CARD = { w: 7, h: 4.2, center: new Vector3(-9.5, 8.6, -2.5) } as const;
const CARD_CORNERS = facingCorners(CARD.center, CAMERA_LOCAL.clone().sub(CARD.center), CARD.w, CARD.h, makeCorners());
const CARD_RISE = 1.6;
const CARD_OUT = [0.42, 0.48] as const;

/** Markers hover above the element they flag. */
const MARKER_LIFT = 0.55;
const MARKER_SIZE = 0.95;

/** Revit-style warning triangle, and the resolved tick. */
function warningTexture() {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#FFB547";
    ctx.beginPath();
    ctx.moveTo(64, 10);
    ctx.lineTo(122, 112);
    ctx.lineTo(6, 112);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#05090c";
    ctx.font = "bold 72px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("!", 64, 102);
  });
}
function resolvedTexture() {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#5FE3B0";
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#05090c";
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(36, 66);
    ctx.lineTo(56, 86);
    ctx.lineTo(94, 44);
    ctx.stroke();
  });
}

const GLOWS: readonly GlowItem[] = WARNINGS.map((w, i) => ({ position: w.at, at: warningResolve(i)[0] + 0.02 }));

interface Dom {
  card: SVGSVGElement;
  count: SVGTextElement;
  frame: SVGElement;
  types: SVGTextElement[];
  bar: SVGElement;
  sheets: { svg: SVGSVGElement; stamp: SVGElement }[];
}

/** The card and the six sheets, drawn from the current layout (design rules change the drawings). */
const markupFor = (L: Level1) => cardMarkup() + publishView.sheets.map((_, i) => sheetMarkup(i, L)).join("");

function readDom(layer: HTMLElement): Dom {
  const svgs = [...layer.querySelectorAll<SVGSVGElement>(":scope > svg")];
  const [card, ...sheets] = svgs;
  for (const svg of svgs) setVisible(svg, false);
  return {
    card,
    count: card.querySelector("[data-count]") as SVGTextElement,
    frame: card.querySelector("[data-frame]") as SVGElement,
    types: [...card.querySelectorAll<SVGTextElement>("[data-type]")],
    bar: card.querySelector("[data-bar]") as SVGElement,
    sheets: sheets.map((svg) => ({ svg, stamp: svg.querySelector("[data-stamp]") as SVGElement })),
  };
}

/**
 * Productivity: Warning Manager flags the model's warnings (amber markers on
 * Level 1, the card counting them) and resolves them one by one; then
 * ProSheets lifts the sheet set off the ceiling, lines it up facing the
 * camera and stamps each sheet PDF and DWG as it exports. Timeline in
 * lib/publish.ts; shown while the chapter is present (stageFrame.presence.productivity).
 */
export function ProSheets({ progress }: MepBuildProps) {
  const group = useRef<Group>(null);
  const warns = useRef<(Sprite | null)[]>([]);
  const oks = useRef<(Sprite | null)[]>([]);
  const state = useRef({ p: -1, presence: -1, open: -1, corners: makeCorners(), dom: null as unknown });

  const { warnMaterial, okMaterial } = useMemo(
    () => ({
      // Slightly over 1, so bloom gives each marker a soft halo.
      warnMaterial: new SpriteMaterial({ map: warningTexture(), color: new Color(1.4, 1.4, 1.4), depthTest: false }),
      okMaterial: new SpriteMaterial({ map: resolvedTexture(), color: new Color(1.4, 1.4, 1.4), depthTest: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const m of [warnMaterial, okMaterial]) {
        m.map?.dispose();
        m.dispose();
      }
    },
    [warnMaterial, okMaterial],
  );

  const L = useLevel1();
  const markup = useCallback(() => markupFor(L), [L]);
  const getDom = useLazyDomLayer(markup, readDom, L.keys.all);

  useFrame(({ camera, size }) => {
    const p = readProgress(progress);
    const presence = stageFrame.presence.productivity;
    const s = state.current;
    const g = group.current;
    const anchor = planAnchor.current;
    if (!g || !anchor) return;
    const live = presence > 0.001 && p > 0;
    g.visible = live;
    const d = getDom(live);
    if (!d) return;
    if (d !== s.dom) {
      // Redrawn for new rules: paint everything again.
      s.dom = d;
      s.p = -1;
    }
    if (!live) {
      setVisible(d.card, false);
      for (const sh of d.sheets) setVisible(sh.svg, false);
      return;
    }
    camera.updateMatrixWorld();
    anchor.updateWorldMatrix(true, false);
    const frame = anchor.matrixWorld;

    // Warning Manager card.
    const cardIn = easeOut(seg(p, ...WARNING_CARD));
    const cardOut = seg(p, ...CARD_OUT);
    const cardShown = cardIn > 0 && cardOut < 1;
    if (cardShown) {
      s.corners.forEach((c, i) => c.copy(CARD_CORNERS[i]).setY(CARD_CORNERS[i].y - CARD_RISE * (1 - cardIn)));
      setVisible(d.card, mapQuad(d.card, CARD_SVG.w, CARD_SVG.h, s.corners, frame, camera, size));
      setOpacity(d.card, presence * cardIn * (1 - cardOut));
    } else {
      setVisible(d.card, false);
    }

    // Sheets: lift off the ceiling, line up facing the camera.
    d.sheets.forEach((sh, i) => {
      const [a] = sheetFly(i);
      const t = easeInOut(seg(p, ...sheetFly(i)));
      if (p <= a) {
        setVisible(sh.svg, false);
        return;
      }
      s.corners.forEach((c, k) => c.lerpVectors(SOURCES[i][k], TARGETS[i][k], t));
      setVisible(sh.svg, mapQuad(sh.svg, SHEET_SVG.w, SHEET_SVG.h, s.corners, frame, camera, size));
      setOpacity(sh.svg, presence * seg(p, a, a + 0.03));
    });

    if (p === s.p && presence === s.presence) return;
    s.p = p;
    s.presence = presence;

    // Markers: pop in, then each resolves (triangle out, tick in and away).
    WARNINGS.forEach((w, i) => {
      const [r0, r1] = warningResolve(i);
      const pop = backOut(seg(p, ...warningPop(i)));
      const resolve = seg(p, r0, r1);
      const warn = warns.current[i];
      const ok = oks.current[i];
      const kw = Math.max(1e-4, MARKER_SIZE * pop * (1 - easeOut(seg(resolve, 0, 0.5))));
      if (warn) {
        warn.scale.setScalar(kw);
        warn.visible = kw > 0.01;
      }
      const tick = seg(resolve, 0.3, 0.7);
      const fade = seg(p, r1, r1 + 0.08);
      const ko = Math.max(1e-4, MARKER_SIZE * backOut(tick) * (1 - fade));
      if (ok) {
        ok.scale.setScalar(ko);
        ok.visible = ko > 0.01;
      }
    });

    // Card count, per type, resolved share.
    const open = openWarnings(p);
    if (open !== s.open) {
      s.open = open;
      d.count.textContent = publishView.warningCount(open);
      setAttr(d.count, "fill", open === 0 ? "#5FE3B0" : "#FFB547");
      setAttr(d.frame, "stroke", open === 0 ? "rgba(95,227,176,0.6)" : "rgba(255,181,71,0.6)");
      d.types.forEach((el, t) => {
        const left = WARNINGS.filter((w, i) => w.type === t && p < warningResolve(i)[0] + 0.02).length;
        el.textContent = left === 0 ? "✓" : String(left);
        setAttr(el, "fill", left === 0 ? "#5FE3B0" : "#FFB547");
      });
      setAttr(d.bar, "width", (((CARD_SVG.w - 112) * (WARNINGS.length - open)) / WARNINGS.length).toFixed(1));
    }

    // Export stamps.
    d.sheets.forEach((sh, i) => setAttr(sh.stamp, "opacity", easeOut(seg(p, ...sheetStamp(i))).toFixed(3)));
  });

  return (
    <group ref={group} name="productivity" visible={false}>
      {WARNINGS.map((w, i) => (
        <group key={i} position={[w.at[0], w.at[1] + MARKER_LIFT, w.at[2]]}>
          <sprite
            ref={(el) => {
              warns.current[i] = el;
            }}
            material={warnMaterial}
            renderOrder={6}
            visible={false}
          />
          <sprite
            ref={(el) => {
              oks.current[i] = el;
            }}
            material={okMaterial}
            renderOrder={6}
            visible={false}
          />
        </group>
      ))}
      <PlacementGlow items={GLOWS} progress={progress} rgb="95,227,176" size={1.6} />
    </group>
  );
}
