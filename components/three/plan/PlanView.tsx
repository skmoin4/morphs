"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, Vector3, type Object3D, type PerspectiveCamera } from "three";
import { annotationTags, planView } from "@/lib/content";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { CHAPTER_ORDER, clamp01 } from "@/lib/journey";
import { ELECTRICAL } from "@/lib/mep";
import {
  dropStart,
  ELECTRICAL_TRAY,
  fixtureOnStart,
  fixtureWindow,
  FIXTURE_SWITCH,
  MESSY_POP,
  messyStart,
  TAG_MOVE,
  tagPlaced,
  tagStart,
  wireStart,
} from "@/lib/mepSchedule";
import { isPlanPlugin, PLAN_CIRCUITS, PLAN_RAILS, PLAN_TAGS, PLAN_Y, SHEET } from "@/lib/plan";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { backOut, easeInOut, easeOut, seg, visibleScale } from "../mep/progress";
import { planSvgMarkup, PLAN_PX, SHEET_H, SHEET_W } from "./planSvg";

/**
 * Level 1's floor-local frame (set by MepLevel): the drawing lies in it, so
 * it follows the building through the intro assembly.
 */
export const planAnchor: { current: Object3D | null } = { current: null };

/** Camera angle from straight down (rad) where the drawing starts / finishes replacing the 3D. */
const TILT = [0.5, 0.12] as const;
/** Journey position of the electrical chapter (lib/journey.ts: plugin presets start at j = 4). */
const J_ELECTRICAL = 4 + CHAPTER_ORDER.indexOf("electrical");
const [Z_NEAR, Z_MID, Z_FAR] = ELECTRICAL.fixtureZs;
const QC_AT = tagPlaced(PLAN_TAGS.length - 1) + 0.03;

/** Build windows of each circuit's home run and two wire arcs (the 3D build's timing). */
const WIRE_WINDOWS = PLAN_CIRCUITS.map((_, c) => [
  [wireStart(c), dropStart(c, Z_NEAR)],
  [dropStart(c, Z_NEAR), dropStart(c, Z_MID)],
  [dropStart(c, Z_MID), dropStart(c, Z_FAR)],
]);

interface Label {
  wrap: HTMLDivElement;
  tag: HTMLDivElement;
  x: number;
  z: number;
}

interface Dom {
  layer: HTMLDivElement;
  svg: SVGSVGElement;
  layers: Record<string, SVGGElement>;
  tray: SVGPathElement[];
  fixtures: { g: SVGGElement; lens: SVGElement; glow: SVGElement; x: number; z: number }[];
  wires: SVGPathElement[][];
  wireLength: number[][];
  arrows: SVGElement[];
  ticks: SVGElement[][];
  phaseTags: SVGElement[];
  pens: SVGCircleElement[];
  leaders: SVGPathElement[];
  dots: { el: SVGElement; x: string; z: string }[];
  qcBefore: SVGElement;
  qcAfter: SVGElement;
  tagLayer: HTMLDivElement;
  circuitLayer: HTMLDivElement;
  tagLabels: Label[];
  circuitLabels: Label[];
}

function makeLabel(parent: HTMLElement, title: string, detail: string, x: number, z: number, side: string): Label {
  const wrap = document.createElement("div");
  wrap.dataset.side = side;
  const tag = document.createElement("div");
  const b = document.createElement("b");
  const span = document.createElement("span");
  tag.className = "plan-tag";
  tag.dataset.on = "false";
  b.textContent = title;
  span.textContent = detail;
  tag.append(b, span);
  wrap.append(tag);
  parent.append(wrap);
  return { wrap, tag, x, z };
}

function buildDom(host: HTMLElement): Dom {
  const layer = document.createElement("div");
  layer.className = "plan-layer";
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = planSvgMarkup();
  const svg = layer.querySelector("svg") as SVGSVGElement;
  const all = <T extends Element>(sel: string) => [...svg.querySelectorAll<T>(sel)];
  const layers: Record<string, SVGGElement> = {};
  for (const g of all<SVGGElement>("[data-layer]")) layers[g.dataset.layer ?? ""] = g;

  const glows = all<SVGElement>("[data-glow]");
  const fixtures = all<SVGGElement>("[data-fixture]").map((g, i) => ({
    g,
    lens: g.querySelector("[data-lens]") as SVGElement,
    glow: glows[i],
    x: Number(g.dataset.x),
    z: Number(g.dataset.z),
  }));
  const wires = PLAN_CIRCUITS.map((_, c) =>
    [0, 1, 2].map((k) => svg.querySelector(`[data-wire="${c}-${k}"]`) as SVGPathElement),
  );

  const tagLayer = document.createElement("div");
  tagLayer.className = "plan-labels";
  const circuitLayer = document.createElement("div");
  circuitLayer.className = "plan-labels";
  // Alternate labels along each rail can step out on narrow screens (CSS data-lift).
  const lifted = new Set(
    (["north", "south"] as const).flatMap((r) =>
      PLAN_TAGS.map((t, i) => ({ ...t, i }))
        .filter((t) => t.rail === r)
        .sort((a, b) => a.slot - b.slot)
        .filter((_, k) => k % 2 === 1)
        .map((t) => t.i),
    ),
  );
  const tagLabels = PLAN_TAGS.map((t, i) => {
    // Starts where a person would have dropped it by hand (the "before").
    const label = makeLabel(tagLayer, annotationTags[i].title, annotationTags[i].detail, t.messy[0], t.messy[1], "messy");
    if (lifted.has(i)) label.wrap.dataset.lift = "";
    return label;
  });
  const circuitLabels = PLAN_CIRCUITS.map((c) => {
    const label = makeLabel(circuitLayer, planView.circuit(c.number), planView.phase(c.phase), c.tagAt[0], c.tagAt[1], "circuit");
    label.tag.dataset.phase = c.phase;
    return label;
  });
  layer.append(circuitLayer, tagLayer);
  host.append(layer);

  return {
    layer,
    svg,
    layers,
    tray: all<SVGPathElement>("[data-tray]"),
    fixtures,
    wires,
    wireLength: wires.map((ws) => ws.map((w) => w.getTotalLength())),
    arrows: all<SVGElement>("[data-arrow]"),
    ticks: PLAN_CIRCUITS.map((_, c) => [0, 1].map((k) => svg.querySelector(`[data-ticks="${c}-${k}"]`) as SVGElement)),
    phaseTags: all<SVGElement>("[data-phase]"),
    pens: all<SVGCircleElement>("[data-pen]"),
    leaders: all<SVGPathElement>("[data-leader]"),
    dots: all<SVGElement>("[data-tagdot]").map((el) => ({ el, x: el.dataset.x ?? "0", z: el.dataset.z ?? "0" })),
    qcBefore: svg.querySelector('[data-qc="before"]') as SVGElement,
    qcAfter: svg.querySelector('[data-qc="after"]') as SVGElement,
    tagLayer,
    circuitLayer,
    tagLabels,
    circuitLabels,
  };
}

/** Write an attribute / style only when it changes (the DOM is touched every frame). */
const setAttr = (el: Element, name: string, value: string) => {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};
const setOpacity = (el: HTMLElement | SVGElement, v: number) => {
  const value = v >= 0.999 ? "" : v <= 0.001 ? "0" : v.toFixed(3);
  if (el.style.opacity !== value) el.style.opacity = value;
};
const dash = (el: SVGPathElement, t: number) => setAttr(el, "stroke-dashoffset", (1 - t).toFixed(4));

/**
 * Homography taking the SVG box (w × h px) onto four screen points, as a CSS
 * matrix3d (square-to-quad, Heckbert). Corners: top-left, top-right,
 * bottom-right, bottom-left.
 */
function quadMatrix(w: number, h: number, q: number[]): string {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = den === 0 ? 0 : (dx3 * dy2 - dx2 * dy3) / den;
  const k = den === 0 ? 0 : (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + k * x3;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + k * y3;
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map((v) => v.toPrecision(8)).join(",")})`;
}

const CORNERS: readonly [number, number][] = [
  [SHEET.x0, SHEET.z0],
  [SHEET.x1, SHEET.z0],
  [SHEET.x1, SHEET.z1],
  [SHEET.x0, SHEET.z1],
];

/**
 * Plan view of Level 1 for the electrical and Smart Annotation demos: as the
 * camera rises to look straight down, the 3D services flatten and a Revit
 * style drawing takes their place (an SVG mapped onto the ceiling plane with
 * a CSS homography, so it stays crisp and sits exactly where the 3D was).
 * On it, Smart Loop draws each lighting circuit as wire arcs in its phase
 * colour, and Smart Annotation places its tags on two clean rails.
 * Labels are HTML (fixed pixel size, readable at any zoom). Both builds follow
 * the same progress as the 3D (stageFrame.mep), so counters stay in step.
 */
export function PlanView() {
  const gl = useThree((s) => s.gl);
  const dom = useRef<Dom | null>(null);
  const state = useRef({
    e: 0,
    a: 0,
    pE: -1,
    pA: -1,
    v: new Vector3(),
    dir: new Vector3(),
    quad: [0, 0, 0, 0, 0, 0, 0, 0],
  });

  useEffect(() => {
    const host = gl.domElement.parentElement;
    if (!host) return;
    const d = buildDom(host);
    dom.current = d;
    const hide = () => {
      d.layer.hidden = !useAppStore.getState().stageVisible;
    };
    hide();
    const unsubscribe = useAppStore.subscribe(hide);
    return () => {
      unsubscribe();
      d.layer.remove();
      dom.current = null;
    };
  }, [gl]);

  useFrame(({ camera, size }, rawDelta) => {
    const d = dom.current;
    const anchor = planAnchor.current;
    if (!d || !anchor) return;
    const s = state.current;
    const dt = Math.min(rawDelta, 0.1);
    const cam = camera as PerspectiveCamera;

    // Which drawing: scroll follows the journey; explore eases to the current plugin.
    let e = 0;
    let a = 0;
    if (stageFrame.cameraMode === "scroll") {
      const j = stageFrame.journey;
      a = clamp01(j - J_ELECTRICAL);
      e = j > J_ELECTRICAL - 1 ? 1 - a : 0;
    } else if (stageFrame.cameraMode === "explore") {
      const { exploreState, currentPlugin, planView } = useAppStore.getState();
      const plan = exploreState === "system" && planView && isPlanPlugin(currentPlugin) ? currentPlugin : null;
      const snap = matches(REDUCED_MOTION_QUERY);
      const ease = (from: number, to: number) => (snap ? to : MathUtils.damp(from, to, 4, dt));
      e = ease(s.e, plan === "electrical" ? 1 : 0);
      a = ease(s.a, plan === "annotation" ? 1 : 0);
    }
    s.e = e;
    s.a = a;

    // How far the drawing has replaced the 3D: follows the camera looking down.
    camera.getWorldDirection(s.dir);
    const tilt = Math.acos(MathUtils.clamp(-s.dir.y, -1, 1));
    const down = MathUtils.smoothstep(-tilt, -TILT[0], -TILT[1]);
    const total = Math.min(1, e + a);
    const sheet = down * total;
    stageFrame.plan.sheet = sheet;
    stageFrame.plan.electrical = e;
    stageFrame.plan.annotation = a;

    const shown = sheet > 0.002;
    if (d.layer.style.visibility !== (shown ? "" : "hidden")) d.layer.style.visibility = shown ? "" : "hidden";
    if (!shown) return;

    // Map the sheet onto its place on the ceiling plane.
    cam.updateMatrixWorld();
    anchor.updateWorldMatrix(true, false);
    const project = (x: number, z: number) => s.v.set(x, PLAN_Y, z).applyMatrix4(anchor.matrixWorld).project(cam);
    let behind = false;
    CORNERS.forEach(([x, z], i) => {
      const v = project(x, z);
      if (v.z > 1 || v.z < -1) behind = true;
      s.quad[i * 2] = ((v.x + 1) / 2) * size.width;
      s.quad[i * 2 + 1] = ((1 - v.y) / 2) * size.height;
    });
    if (behind) {
      d.layer.style.visibility = "hidden";
      return;
    }
    d.svg.style.transform = quadMatrix(SHEET_W * PLAN_PX, SHEET_H * PLAN_PX, s.quad);
    setOpacity(d.svg, sheet);

    // Layers: the electrical drawing shows the other trades in halftone.
    const re = e / total;
    const ra = a / total;
    const L = d.layers;
    const pS = stageFrame.mep.sprinkler.current;
    setOpacity(L.ducts, ra + 0.32 * re);
    setOpacity(L.sprinkler, (ra + 0.32 * re) * Math.min(1, pS * 1.25));
    for (const k of ["devices", "glow", "wiring", "legend", "title-electrical"]) setOpacity(L[k], re);
    setOpacity(L.electrical, re + 0.85 * ra);
    setOpacity(L["title-annotation"], ra);
    setOpacity(L.tags, ra);
    setOpacity(d.circuitLayer, sheet * re);
    setOpacity(d.tagLayer, sheet * ra);

    // Smart Loop build.
    const pE = stageFrame.mep.electrical.current;
    if (pE !== s.pE) {
      s.pE = pE;
      const tray = easeInOut(seg(pE, ...ELECTRICAL_TRAY));
      d.tray.forEach((p) => dash(p, tray));
      d.fixtures.forEach((f, i) => {
        const k = visibleScale(backOut(seg(pE, ...fixtureWindow(i))));
        setAttr(f.g, "transform", `translate(${f.x} ${f.z}) scale(${k.toFixed(3)})`);
        const on = seg(pE, fixtureOnStart(i), fixtureOnStart(i) + FIXTURE_SWITCH);
        setAttr(f.lens, "opacity", on.toFixed(3));
        setAttr(f.glow, "opacity", on.toFixed(3));
      });
      WIRE_WINDOWS.forEach((windows, c) => {
        let pen = -1;
        windows.forEach(([w0, w1], k) => {
          const t = seg(pE, w0, w1);
          dash(d.wires[c][k], t);
          if (t > 0 && t < 1) pen = k;
          if (k > 0) setAttr(d.ticks[c][k - 1], "opacity", seg(pE, w1, w1 + 0.03).toFixed(3));
        });
        const homeRun = seg(pE, windows[0][1], windows[0][1] + 0.02);
        setAttr(d.arrows[c], "opacity", homeRun.toFixed(3));
        setAttr(d.phaseTags[c], "opacity", seg(pE, windows[2][1], windows[2][1] + 0.04).toFixed(3));
        d.circuitLabels[c].tag.dataset.on = String(homeRun >= 1);
        const penEl = d.pens[c];
        setAttr(penEl, "opacity", pen >= 0 ? "1" : "0");
        if (pen >= 0) {
          const [w0, w1] = windows[pen];
          const pt = d.wires[c][pen].getPointAtLength(seg(pE, w0, w1) * d.wireLength[c][pen]);
          setAttr(penEl, "cx", pt.x.toFixed(3));
          setAttr(penEl, "cy", pt.y.toFixed(3));
        }
      });
    }

    // Smart Annotation: before (tags dropped by hand), then each one moves onto its rail.
    const pA = stageFrame.mep.annotation.current;
    if (pA !== s.pA) {
      s.pA = pA;
      PLAN_TAGS.forEach((t, i) => {
        const pop = seg(pA, messyStart(i), messyStart(i) + MESSY_POP);
        const move = easeInOut(seg(pA, tagStart(i), tagStart(i) + TAG_MOVE));
        const dot = d.dots[i];
        const k = visibleScale(pA > 0 ? backOut(pop) : 0);
        setAttr(dot.el, "transform", `translate(${dot.x} ${dot.z}) scale(${k.toFixed(3)})`);

        const rail = PLAN_RAILS[t.rail];
        const end = rail + (t.rail === "north" ? 0.15 : -0.15);
        const [mx, mz] = t.messy;
        const lx = MathUtils.lerp(mx, t.slot, move);
        const leader = d.leaders[i];
        setAttr(
          leader,
          "d",
          `M${t.anchor[0]} ${t.anchor[1]}L${lx.toFixed(3)} ${MathUtils.lerp(mz, end, move).toFixed(3)}`,
        );
        dash(leader, easeOut(pop));
        setAttr(leader, "data-state", move > 0 ? "clean" : "messy");

        const label = d.tagLabels[i];
        label.x = lx;
        label.z = MathUtils.lerp(mz, rail, move);
        const side = move > 0 ? t.rail : "messy";
        if (label.wrap.dataset.side !== side) label.wrap.dataset.side = side;
        label.tag.dataset.state = move > 0 ? "clean" : "messy";
        label.tag.dataset.on = String(pA > 0 && pop >= 0.6);
      });
      setOpacity(d.qcBefore, seg(pA, 0.06, 0.14) * (1 - seg(pA, tagStart(0), tagStart(0) + 0.05)));
      setOpacity(d.qcAfter, seg(pA, QC_AT, QC_AT + 0.03));
    }
    setOpacity(L.qc, ra);

    // Labels follow the drawing.
    const place = (labels: Label[]) => {
      for (const l of labels) {
        const v = project(l.x, l.z);
        l.wrap.style.transform = `translate3d(${(((v.x + 1) / 2) * size.width).toFixed(1)}px, ${(((1 - v.y) / 2) * size.height).toFixed(1)}px, 0)`;
      }
    };
    if (re > 0.001) place(d.circuitLabels);
    if (ra > 0.001) place(d.tagLabels);
  });

  return null;
}
