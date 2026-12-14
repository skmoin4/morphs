import {
  Color,
  DataTexture,
  FloatType,
  MeshStandardMaterial,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  type IUniform,
} from "three";
import { LEVELS } from "@/lib/hospital";
import { MEP_GROUPS } from "@/lib/hospitalMep";

/** Groups and levels (LEVELS, then the roof) the shaders index. */
export const MEP_NG = MEP_GROUPS.length;
export const MEP_NL = LEVELS.length + 1;
/** Width of a level's element texture (one texel per element). */
export const ELEMENT_TEX_WIDTH = 256;

/**
 * Uniforms shared by every MEP material and its pick twin, written once a
 * frame by MepModel: which groups are on, how far each level's services have
 * grown, each level's lift, the hovered element and the picked system.
 */
export const mepUniforms = {
  uGroupOn: { value: new Float32Array(MEP_NG).fill(1) },
  uGroupColor: { value: MEP_GROUPS.map((g) => new Color(g.color)) },
  uLevelLift: { value: new Float32Array(MEP_NL) },
  /** Reveal front per level, in reveal order (0..1); below 0 hides the level. */
  uLevelReveal: { value: new Float32Array(MEP_NL).fill(-1) },
  /** Hovered element: index in its level's table, and the level (-1: none). */
  uHover: { value: -1 },
  uHoverLevel: { value: -1 },
  /** Picked system (global index, -1: none): it glows, the rest dims by uDim. */
  uHiInst: { value: -1 },
  uDim: { value: 0 },
  uTime: { value: 0 },
  /** Bright bands travelling along the services (MEP tab). */
  uFlow: { value: 0 },
  /** Base self-illumination in each group's colour (more at night, inside). */
  uGlow: { value: 0.22 },
} satisfies Record<string, IUniform>;

/** Per-element data from a texture (level meshes) or instance attributes (runs). */
const HEAD_COMMON = /* glsl */ `
uniform float uGroupOn[${MEP_NG}];
uniform vec3 uGroupColor[${MEP_NG}];
uniform float uLevelLift[${MEP_NL}];
uniform float uLevelReveal[${MEP_NL}];
uniform float uHover;
uniform float uHoverLevel;
uniform float uHiInst;
uniform float uDim;
`;

const HEAD_RUNS = /* glsl */ `
attribute vec4 aMeta;
attribute float aLevel;
`;

const HEAD_MESH = /* glsl */ `
attribute float _element;
uniform sampler2D uElements;
uniform float uLevel;
`;

/** Sets mepMeta (group, order, system, element) and mepLevel. */
const META_RUNS = /* glsl */ `
vec4 mepMeta = aMeta;
float mepLevel = aLevel;
`;

const META_MESH = /* glsl */ `
int mepE = int(_element + 0.5);
vec4 mepTex = texelFetch(uElements, ivec2(mepE % ${ELEMENT_TEX_WIDTH}, mepE / ${ELEMENT_TEX_WIDTH}), 0);
vec4 mepMeta = vec4(mepTex.xyz, _element);
float mepLevel = uLevel;
`;

/** Hidden pieces collapse to a point; everything rides with its level's lift. */
const VISIBILITY = /* glsl */ `
int mepG = int(mepMeta.x + 0.5);
int mepL = int(mepLevel + 0.5);
float mepReveal = uLevelReveal[mepL];
float mepOn = uGroupOn[mepG] * step(mepMeta.y, mepReveal);
transformed *= mepOn;
float mepLift = uLevelLift[mepL];
`;

const PROJECT = /* glsl */ `
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition.y += mepLift;
vMepWorld = (modelMatrix * mvPosition).xyz;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

function patchVertex(source: string, runs: boolean, extra: string): string {
  return source
    .replace("#include <common>", `#include <common>\n${HEAD_COMMON}${runs ? HEAD_RUNS : HEAD_MESH}\nvarying vec3 vMepWorld;\n${extra}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${runs ? META_RUNS : META_MESH}\n${VISIBILITY}`)
    .replace("#include <project_vertex>", PROJECT);
}

export type MepMaterial = MeshStandardMaterial & { userData: { elements?: IUniform<DataTexture | null>; level?: IUniform<number> } };

/**
 * Lit material for the services: each piece in its group's colour, a soft
 * glow, a bright front where they are growing in, travelling flow bands in
 * the MEP tab, the hovered piece lit and the picked system standing out.
 */
export function makeMepMaterial(runs: boolean): MepMaterial {
  const material = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.42, metalness: 0.35 }) as MepMaterial;
  const elements: IUniform<DataTexture | null> = { value: null };
  const level: IUniform<number> = { value: 0 };
  material.userData.elements = elements;
  material.userData.level = level;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mepUniforms);
    if (!runs) {
      shader.uniforms.uElements = elements;
      shader.uniforms.uLevel = level;
    }
    shader.vertexShader = patchVertex(
      shader.vertexShader,
      runs,
      "varying vec3 vMepColor;\nvarying float vMepGlow;\nvarying float vMepDim;\nvarying float vMepFront;",
    );
    shader.vertexShader = shader.vertexShader.replace(
      "float mepLift = uLevelLift[mepL];",
      /* glsl */ `float mepLift = uLevelLift[mepL];
      vMepColor = uGroupColor[mepG];
      float mepHi = (uHiInst >= 0.0 && abs(mepMeta.z - uHiInst) < 0.5) ? 1.0 : 0.0;
      float mepHov = (abs(mepLevel - uHoverLevel) < 0.5 && abs(mepMeta.w - uHover) < 0.5) ? 1.0 : 0.0;
      vMepGlow = max(mepHov, mepHi * 0.5);
      vMepDim = uDim * (1.0 - mepHi);
      vMepFront = 1.0 - smoothstep(0.0, 0.06, mepReveal - mepMeta.y);`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform float uTime;
        uniform float uFlow;
        uniform float uGlow;
        varying vec3 vMepWorld;
        varying vec3 vMepColor;
        varying float vMepGlow;
        varying float vMepDim;
        varying float vMepFront;`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= vMepColor;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.07, 0.09), vMepDim * 0.88);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        float mepS = fract((vMepWorld.x * 0.6 + vMepWorld.y + vMepWorld.z * 0.6) * 0.12 - uTime * 0.45);
        float mepBand = smoothstep(0.0, 0.08, mepS) * (1.0 - smoothstep(0.16, 0.3, mepS));
        float mepKeep = 1.0 - vMepDim * 0.92;
        totalEmissiveRadiance += vMepColor * (uGlow + uFlow * 1.15 * mepBand) * mepKeep;
        totalEmissiveRadiance += vMepColor * vMepFront * 1.8 * mepKeep + vec3(0.7, 0.92, 1.0) * vMepGlow * 0.9;`,
      );
  };
  material.customProgramCacheKey = () => (runs ? "mep-runs" : "mep-mesh");
  return material;
}

/**
 * Pick twin: the same visibility and lift, flat colour encoding the element
 * (index + 1 in red and green) and its level (blue), for GPU picking.
 */
export function makeMepPickMaterial(runs: boolean, mesh?: MepMaterial): ShaderMaterial {
  const uniforms: Record<string, IUniform> = { ...mepUniforms };
  if (!runs && mesh) {
    uniforms.uElements = mesh.userData.elements!;
    uniforms.uLevel = mesh.userData.level!;
  }
  return new ShaderMaterial({
    uniforms,
    vertexShader: patchVertex(
      /* glsl */ `#include <common>
      varying float vMepId;
      varying float vMepLevel;
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        vMepId = mepMeta.w + 1.0;
        vMepLevel = mepLevel + 1.0;
      }`,
      runs,
      "",
    ),
    fragmentShader: /* glsl */ `
      varying float vMepId;
      varying float vMepLevel;
      void main() {
        float id = floor(vMepId + 0.5);
        gl_FragColor = vec4(mod(id, 256.0) / 255.0, floor(id / 256.0) / 255.0, floor(vMepLevel + 0.5) / 255.0, 1.0);
      }`,
  });
}

/** One texel per element of a level: group, reveal order 0..1, system (-1 none). */
export function makeElementTexture(group: readonly number[], order: readonly number[], inst: readonly number[]): DataTexture {
  const n = group.length;
  const h = Math.max(1, Math.ceil(n / ELEMENT_TEX_WIDTH));
  const data = new Float32Array(ELEMENT_TEX_WIDTH * h * 4);
  for (let i = 0; i < n; i++) {
    data[i * 4] = group[i];
    data[i * 4 + 1] = order[i] / 1000;
    data[i * 4 + 2] = inst[i];
  }
  const tex = new DataTexture(data, ELEMENT_TEX_WIDTH, h, RGBAFormat, FloatType);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.needsUpdate = true;
  return tex;
}
