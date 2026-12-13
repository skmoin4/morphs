import { useCallback, useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { Vector3, type Camera, type Matrix4 } from "three";
import { useAppStore } from "@/lib/store";

/**
 * DOM drawings placed on planes in the 3D scene (the plan view, the
 * isometric sheet, the published sheets). An SVG is mapped onto four
 * projected corners with a CSS homography, so it stays crisp at any size and
 * sits exactly where the 3D says, including the camera's view offset (which
 * drei's <Html transform> would not follow).
 */

/**
 * Homography taking the box (w × h px) onto four screen points, as a CSS
 * matrix3d (square-to-quad, Heckbert). Corners: top-left, top-right,
 * bottom-right, bottom-left.
 */
export function quadMatrix(w: number, h: number, q: readonly number[]): string {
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

/**
 * Full-screen layer over the canvas for one drawing set, hidden whenever the
 * stage is off screen. Returns the layer and a cleanup.
 */
export function createDomLayer(host: HTMLElement, html: string, className = "plan-layer") {
  const layer = document.createElement("div");
  layer.className = className;
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = html;
  host.append(layer);
  const hide = () => {
    layer.hidden = !useAppStore.getState().stageVisible;
  };
  hide();
  const unsubscribe = useAppStore.subscribe(hide);
  return {
    layer,
    dispose: () => {
      unsubscribe();
      layer.remove();
    },
  };
}

/** How long after the intro hands over before deferred drawings are built (the hero copy reveal plays first). */
const PREBUILD_DELAY = 1500;
const onIdle = (fn: () => void): (() => void) => {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 0);
  return () => window.clearTimeout(id);
};

export interface DeferredDom<T> {
  value: T;
  dispose: () => void;
}

/**
 * A chapter's DOM drawing, kept out of page start-up (where it would add to
 * the main-thread work while the 3D compiles) and built either when the
 * browser is idle after the intro, or on first use, whichever comes first.
 * The returned getter builds when `build` is true and only peeks otherwise.
 * `create` must be stable (module-level or memoised). When `version` changes
 * (the drawing's content changed, e.g. a design rule), the old DOM is
 * dropped and the next build makes it afresh.
 */
export function useDeferredDom<T>(create: (host: HTMLElement) => DeferredDom<T>, version: string = "") {
  const gl = useThree((s) => s.gl);
  const introDone = useAppStore((s) => s.introDone);
  const built = useRef<DeferredDom<T> | null>(null);
  const builtVersion = useRef(version);
  const wanted = useRef(version);
  useEffect(() => {
    wanted.current = version;
  }, [version]);
  useEffect(() => {
    const ref = built;
    return () => {
      ref.current?.dispose();
      ref.current = null;
    };
  }, [gl]);
  const get = useCallback(
    (build: boolean): T | null => {
      if (built.current && builtVersion.current !== wanted.current) {
        built.current.dispose();
        built.current = null;
      }
      if (built.current) return built.current.value;
      const host = gl.domElement.parentElement;
      if (!build || !host) return null;
      built.current = create(host);
      builtVersion.current = wanted.current;
      return built.current.value;
    },
    [gl, create],
  );
  useEffect(() => {
    if (!introDone) return;
    let cancelIdle = () => {};
    const timer = window.setTimeout(() => {
      cancelIdle = onIdle(() => get(true));
    }, PREBUILD_DELAY);
    return () => {
      window.clearTimeout(timer);
      cancelIdle();
    };
  }, [introDone, get]);
  return get;
}

/**
 * useDeferredDom for an SVG drawing layer: `markup` is its HTML, `read` picks
 * out the parts the component animates. Both must be stable (module-level).
 */
export function useLazyDomLayer<T>(markup: () => string, read: (layer: HTMLElement) => T, version = "") {
  const create = useCallback(
    (host: HTMLElement): DeferredDom<T> => {
      const { layer, dispose } = createDomLayer(host, markup());
      return { value: read(layer), dispose };
    },
    [markup, read],
  );
  return useDeferredDom(create, version);
}

const v = new Vector3();
const quad = [0, 0, 0, 0, 0, 0, 0, 0];

/**
 * Maps `el` (w × h px, transform-origin 0 0) onto four local-space corners
 * (top-left, top-right, bottom-right, bottom-left) under `frame`. Returns false,
 * leaving `el` as it was, when a corner is behind the camera.
 */
export function mapQuad(
  el: HTMLElement | SVGElement,
  w: number,
  h: number,
  corners: readonly Vector3[],
  frame: Matrix4,
  camera: Camera,
  size: { width: number; height: number },
): boolean {
  for (let i = 0; i < 4; i++) {
    v.copy(corners[i]).applyMatrix4(frame).project(camera);
    if (v.z > 1 || v.z < -1) return false;
    quad[i * 2] = ((v.x + 1) / 2) * size.width;
    quad[i * 2 + 1] = ((1 - v.y) / 2) * size.height;
  }
  el.style.transform = quadMatrix(w, h, quad);
  return true;
}

/** Write an attribute / style only when it changes (the DOM is touched every frame). */
export const setAttr = (el: Element, name: string, value: string) => {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};
export const setOpacity = (el: HTMLElement | SVGElement, value: number) => {
  const s = value >= 0.999 ? "" : value <= 0.001 ? "0" : value.toFixed(3);
  if (el.style.opacity !== s) el.style.opacity = s;
};
export const setVisible = (el: HTMLElement | SVGElement, shown: boolean) => {
  const s = shown ? "" : "hidden";
  if (el.style.visibility !== s) el.style.visibility = s;
};
/** Stroke draw-in for paths with pathLength="1" and stroke-dasharray="1". */
export const dash = (el: Element, t: number) => setAttr(el, "stroke-dashoffset", (1 - t).toFixed(4));

/**
 * A sheet's four corners (top-left, top-right, bottom-right, bottom-left)
 * around `center`, facing `normal` and upright (its top edge level), w × h metres.
 */
export function facingCorners(center: Vector3, normal: Vector3, w: number, h: number, out: Vector3[]): Vector3[] {
  const n = normal.clone().normalize();
  const right = new Vector3(0, 1, 0).cross(n).normalize();
  const up = n.clone().cross(right).normalize();
  const hw = right.multiplyScalar(w / 2);
  const hh = up.multiplyScalar(h / 2);
  out[0].copy(center).sub(hw).add(hh);
  out[1].copy(center).add(hw).add(hh);
  out[2].copy(center).add(hw).sub(hh);
  out[3].copy(center).sub(hw).sub(hh);
  return out;
}

/** A sheet lying flat (on the ceiling), north up as seen from above: corners as facingCorners. */
export function flatCorners(center: Vector3, w: number, h: number, out: Vector3[]): Vector3[] {
  out[0].set(center.x - w / 2, center.y, center.z - h / 2);
  out[1].set(center.x + w / 2, center.y, center.z - h / 2);
  out[2].set(center.x + w / 2, center.y, center.z + h / 2);
  out[3].set(center.x - w / 2, center.y, center.z + h / 2);
  return out;
}

export const makeCorners = () => [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
