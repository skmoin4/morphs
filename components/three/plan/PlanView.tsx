"use client";

import { useCallback, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MathUtils, Vector3, type Object3D, type PerspectiveCamera } from "three";
import { planView } from "@/lib/content";
import { matches, REDUCED_MOTION_QUERY } from "@/lib/hooks";
import { CHAPTER_ORDER, clamp01 } from "@/lib/journey";
import { useLevel1 } from "@/lib/level1";
import type { Level1 } from "@/lib/mep";
import {
  electricalSchedule,
  ELECTRICAL_TRAY,
  fixtureOnStart,
  fixtureWindow,
  FIXTURE_SWITCH,
  MESSY_POP,
  messyStart,
  TAG_MOVE,
  tagPlaced,
  tagStart,
} from "@/lib/mepSchedule";
import {
  isPlanPlugin,
  planCircuits,
  planTagAnchors,
  PLAN_RAILS,
  PLAN_TAGS,
  PLAN_Y,
  SHEET,
  tagTexts,
} from "@/lib/plan";
import { targetById } from "@/lib/properties";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { backOut, easeInOut, easeOut, seg, visibleScale } from "../mep/progress";
import { dash, quadMatrix, setAttr, setOpacity, useDeferredDom, type DeferredDom } from "../fx/domQuad";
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
const QC_AT = tagPlaced(PLAN_TAGS.length - 1) + 0.03;

interface Label {
  wrap: HTMLDivElement;
  tag: HTMLDivElement;
  x: number;
  z: number;
}

interface Dom {
  /** The layout this drawing was built for. */
  L: Level1;
  /** Build windows of each circuit's home run and wire arcs (the 3D build's timing). */
  wireWindows: (readonly [number, number])[][];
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
  anchors: readonly (readonly [number, number])[];
  dots: { el: SVGElement; x: string; z: string }[];
  pick: SVGGElement;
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

function buildDom(host: HTMLElement, L: Level1): Dom {
  const layer = document.createElement("div");
  layer.className = "plan-layer";
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = planSvgMarkup(L);
  const circuits = planCircuits(L);
  const texts = tagTexts(L);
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
  const wires = circuits.map((c, ci) =>
    [0, ...c.arcs.map((_, k) => k + 1)].map((k) => svg.querySelector(`[data-wire="${ci}-${k}"]`) as SVGPathElement),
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
    const label = makeLabel(tagLayer, texts[i].title, texts[i].detail, t.messy[0], t.messy[1], "messy");
    if (lifted.has(i)) label.wrap.dataset.lift = "";
    return label;
  });
  const circuitLabels = circuits.map((c) => {
    const label = makeLabel(circuitLayer, planView.circuit(c.number), planView.phase(c.phase), c.tagAt[0], c.tagAt[1], "circuit");
    label.tag.dataset.phase = c.phase;
    return label;
  });
  layer.append(circuitLayer, tagLayer);
  host.append(layer);

  return {
    L,
    wireWindows: electricalSchedule(L).circuits.map((c) => c.runs.map((r) => [r.t0, r.t1] as const)),
    layer,
    svg,
    layers,
    tray: all<SVGPathElement>("[data-tray]"),
    fixtures,
    wires,
    wireLength: wires.map((ws) => ws.map((w) => w.getTotalLength())),
    arrows: all<SVGElement>("[data-arrow]"),
    ticks: circuits.map((c, ci) => c.arcs.map((_, k) => svg.querySelector(`[data-ticks="${ci}-${k}"]`) as SVGElement)),
    phaseTags: all<SVGElement>("[data-phase]"),
    pens: all<SVGCircleElement>("[data-pen]"),
    leaders: all<SVGPathElement>("[data-leader]"),
    anchors: planTagAnchors(L),
    dots: all<SVGElement>("[data-tagdot]").map((el) => ({ el, x: el.dataset.x ?? "0", z: el.dataset.z ?? "0" })),
    pick: svg.querySelector('[data-layer="pick"]') as SVGGElement,
    qcBefore: svg.querySelector('[data-qc="before"]') as SVGElement,
    qcAfter: svg.querySelector('[data-qc="after"]') as SVGElement,
    tagLayer,
    circuitLayer,
    tagLabels,
    circuitLabels,
  };
}

/** The plan's DOM, shown only while the stage is (useDeferredDom builds it after start-up). */
function createPlanDom(host: HTMLElement, L: Level1): DeferredDom<Dom> {
  const d = buildDom(host, L);
  const hide = () => {
    d.layer.hidden = !useAppStore.getState().stageVisible;
  };
  hide();
  const unsubscribe = useAppStore.subscribe(hide);
  return {
    value: d,
    dispose: () => {
      unsubscribe();
      d.layer.remove();
    },
  };
}

/** Selection and hover outlines on the drawing (the 3D has its own, SelectionBoxes). */
function paintPick(d: Dom, s: { pickKey: string }) {
  const { selected, hovered } = useAppStore.getState();
  const key = `${selected}|${hovered}`;
  if (key === s.pickKey) return;
  s.pickKey = key;
  const outline = (pick: string | null, cls: string) => {
    const t = pick ? targetById(d.L, pick) : undefined;
    if (!t?.plan) return "";
    const pad = 0.08;
    return t.boxes
      .map(
        (b) =>
          `<rect class="${cls}" x="${(b[0] - pad).toFixed(3)}" y="${(b[2] - pad).toFixed(3)}" width="${(b[3] - b[0] + 2 * pad).toFixed(3)}" height="${(b[5] - b[2] + 2 * pad).toFixed(3)}" rx="0.08"/>`,
      )
      .join("");
  };
  d.pick.innerHTML = outline(hovered !== selected ? hovered : null, "pl-pick-hover") + outline(selected, "pl-pick");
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
  const state = useRef({
    e: 0,
    a: 0,
    pE: -1,
    pA: -1,
    dom: null as Dom | null,
    pickKey: "",
    v: new Vector3(),
    dir: new Vector3(),
    quad: [0, 0, 0, 0, 0, 0, 0, 0],
  });

  // The drawing is rebuilt when a design rule changes the sprinklers or the circuits.
  const L = useLevel1();
  const create = useCallback((host: HTMLElement) => createPlanDom(host, L), [L]);
  const getDom = useDeferredDom(create, `${L.keys.sprinkler}|${L.keys.electrical}`);

  useFrame(({ camera, size }, rawDelta) => {
    const anchor = planAnchor.current;
    if (!anchor) return;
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
    const d = getDom(shown);
    if (!d) return;
    if (d !== s.dom) {
      // A fresh drawing: paint both builds and the selection again.
      s.dom = d;
      s.pE = -1;
      s.pA = -1;
      s.pickKey = "";
    }
    paintPick(d, s);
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
        const on = seg(pE, fixtureOnStart(d.L, i), fixtureOnStart(d.L, i) + FIXTURE_SWITCH);
        setAttr(f.lens, "opacity", on.toFixed(3));
        setAttr(f.glow, "opacity", on.toFixed(3));
      });
      d.wireWindows.forEach((windows, c) => {
        let pen = -1;
        windows.forEach(([w0, w1], k) => {
          const t = seg(pE, w0, w1);
          dash(d.wires[c][k], t);
          if (t > 0 && t < 1) pen = k;
          if (k > 0) setAttr(d.ticks[c][k - 1], "opacity", seg(pE, w1, w1 + 0.03).toFixed(3));
        });
        const homeRun = seg(pE, windows[0][1], windows[0][1] + 0.02);
        setAttr(d.arrows[c], "opacity", homeRun.toFixed(3));
        const end = windows[windows.length - 1][1];
        setAttr(d.phaseTags[c], "opacity", seg(pE, end, end + 0.04).toFixed(3));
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
        const [ax, az] = d.anchors[i];
        setAttr(leader, "d", `M${ax} ${az}L${lx.toFixed(3)} ${MathUtils.lerp(mz, end, move).toFixed(3)}`);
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
