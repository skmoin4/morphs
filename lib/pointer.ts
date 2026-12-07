/**
 * The stage canvas sits behind the page, and R3F listens on <body>, so a
 * raycast can hit the building through overlying text. 3D hover / click should
 * only count when the DOM element under the pointer is a 3D region
 * (`data-3d-region`) and not content marked `data-no-3d`.
 */
export function isScenePointerTarget(event: Event): boolean {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  return target.closest("[data-3d-region]") !== null && target.closest("[data-no-3d]") === null;
}
