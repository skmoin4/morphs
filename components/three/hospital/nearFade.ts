import type { MeshStandardMaterial } from "three";

/** Materials that give way at the eye while the visitor walks a floor (InteriorModel, Equipment). */

/**
 * Walking: closer than the first a piece is gone, further than the second it is whole, m (from
 * the eye). Glass goes softly; a door leaf just before the eye reaches it; furniture (dithered,
 * grainy while it fades) only right at the eye.
 */
export const NEAR_FADE = { glass: [0.5, 1.6], door: [0.2, 0.75], furniture: [0.12, 0.45], equipment: [0.15, 0.5] } as const;
/**
 * 0..1, how far the visitor is into a walk: the glass clears to this share of its opacity. The
 * plan's blue tint reads glazing from above; face to face, panes stacked behind panes would
 * turn the view blue.
 */
export const clearGlass = { value: 0 };
const CLEAR_GLASS = 0.45;

/**
 * Dissolves a material right at the eye, so a walk through a doorway passes its open leaf (or a
 * chair) instead of filling the view with it. Opaque ones dither (alpha hash), so they keep
 * their depth and draw order; glass simply fades. Nothing changes further than a metre away.
 */
export function withNearFade<T extends MeshStandardMaterial>(m: T, key: keyof typeof NEAR_FADE): T {
  const [near, far] = NEAR_FADE[key];
  const before = m.onBeforeCompile.bind(m);
  const glass = key === "glass";
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    if (glass) shader.uniforms.uClearGlass = clearGlass;
    const clear = glass ? ` * mix(1.0, ${CLEAR_GLASS.toFixed(2)}, uClearGlass)` : "";
    shader.fragmentShader =
      (glass ? "uniform float uClearGlass;\n" : "") +
      shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `diffuseColor.a *= smoothstep(${near.toFixed(2)}, ${far.toFixed(2)}, length(vViewPosition))${clear};\n#include <alphatest_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `${key}-near`;
  if (!m.transparent) m.alphaHash = true;
  return m;
}
