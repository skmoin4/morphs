/**
 * Camera poses as an orbit around a target (spherical coords). Both camera
 * rigs (scroll journey, explore mode) blend between poses this way, so moves
 * arc around the building instead of cutting through it.
 */
import { MathUtils, Spherical, Vector3, type Camera } from "three";
import { framedPosition, type CameraPreset } from "./camera";

export interface Pose {
  target: Vector3;
  radius: number;
  phi: number;
  theta: number;
}

export const makePose = (): Pose => ({ target: new Vector3(), radius: 1, phi: 1, theta: 0 });

const offset = new Vector3();
const sph = new Spherical();

function setFromOffset(out: Pose): Pose {
  sph.setFromVector3(offset);
  out.radius = sph.radius;
  out.phi = sph.phi;
  out.theta = sph.theta;
  return out;
}

/** Pose of a preset after the aspect-based distance factor. */
export function poseFromPreset(preset: CameraPreset, aspect: number, out: Pose): Pose {
  out.target.set(...preset.target);
  offset.set(...framedPosition(preset, aspect)).sub(out.target);
  return setFromOffset(out);
}

/** Pose of a camera at `position` looking at `target`. */
export function poseFromPoints(position: Vector3, target: Vector3, out: Pose): Pose {
  out.target.copy(target);
  offset.copy(position).sub(target);
  return setFromOffset(out);
}

/** Shortest signed angle from a to b. */
export const angleDelta = (a: number, b: number) => {
  const d = (b - a) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Blend a → b at f (0..1) into out (out must be a third pose). */
export function lerpPose(a: Pose, b: Pose, f: number, out: Pose): Pose {
  out.target.lerpVectors(a.target, b.target, f);
  out.radius = MathUtils.lerp(a.radius, b.radius, f);
  out.phi = MathUtils.lerp(a.phi, b.phi, f);
  out.theta = a.theta + angleDelta(a.theta, b.theta) * f;
  return out;
}

export function copyPose(from: Pose, out: Pose): Pose {
  out.target.copy(from.target);
  out.radius = from.radius;
  out.phi = from.phi;
  out.theta = from.theta;
  return out;
}

/** Place the camera on the pose (plus optional orbit nudges) and aim it at the target. */
export function applyPose(camera: Camera, radius: number, phi: number, theta: number, target: Vector3) {
  camera.position.setFromSphericalCoords(radius, phi, theta).add(target);
  camera.lookAt(target);
}
