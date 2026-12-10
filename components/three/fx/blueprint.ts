import { Color, Vector3, type MeshStandardMaterial } from "three";

/**
 * "Morph" shader layer for MeshStandard / MeshPhysical materials.
 *
 * A material joins a channel: a band along the world x axis between two
 * fronts. Inside the band the surface is drawn as a glowing blueprint (dark
 * fill, cyan edges, fresnel rim, slow scanlines); outside it renders
 * normally. Where a front crosses a surface it leaves a bright seam (HDR, so
 * bloom catches it): the moment the blueprint "morphs" into the real thing.
 *
 * - MEP systems (Sprinkler, Hangers, Electrical): elements appear as
 *   blueprint, then the trailing front sweeps along the building and turns
 *   them into metal (lead stays far ahead, only `trail` moves).
 * - X-ray (scroll story): both fronts sweep through the building; in between
 *   the facade turns into a see-through wireframe (fill discarded), showing
 *   the services inside.
 *
 * Optional flow: bright pulses running along a material (current in the
 * wires, water in the sprinkler pipes).
 *
 * Everything is set up when the material is created (defines, uniforms), so
 * the stage precompile builds these programs before the first frame. The
 * fronts are plain uniforms: moving them costs nothing.
 */

/** Far beyond the building: a front parked here affects nothing. */
export const FRONT_OFF = 1e4;

export interface MorphChannel {
  /** Blueprint where x < lead … */
  lead: { value: number };
  /** … and x > trail. Both parked at FRONT_OFF / -FRONT_OFF = solid everywhere. */
  trail: { value: number };
  /** Blueprint line colour (HDR). */
  line: { value: Color };
  /** Seam glow where a front crosses a surface (HDR). */
  seam: { value: Color };
}

const hdr = (hex: string, k: number) => new Color(hex).multiplyScalar(k);

export function createChannel(line: string, seam: string, lineGain = 1.5, seamGain = 3): MorphChannel {
  return {
    lead: { value: FRONT_OFF },
    trail: { value: FRONT_OFF },
    line: { value: hdr(line, lineGain) },
    seam: { value: hdr(seam, seamGain) },
  };
}

/** Shared clock for scanlines and flow pulses (frozen with reduced motion, see MorphClock). */
export const MORPH_TIME = { value: 0 };
/** 1 normally, 0 with reduced motion: flow pulses are motion, so they switch off. */
export const MORPH_MOTION = { value: 1 };

export interface FlowOptions {
  /** 0..1, fades the pulses in (e.g. once the system is powered). */
  amount: { value: number };
  color: string;
  /** Peak brightness of a pulse (HDR). */
  gain?: number;
  /** World direction the pulses travel along (dot product, need not be unit length). */
  dir?: readonly [number, number, number];
  /**
   * Sprinkler layout: distance runs along the main (x) and then out along each
   * branch (|z - mainZ|), so water flows main → branches. Overrides `dir`.
   */
  branchFromZ?: number;
  /** Metres between pulses and their speed (m/s). */
  spacing?: number;
  speed?: number;
}

interface MorphOptions {
  /** Discard the fill inside the band (see-through wireframe). */
  xray?: boolean;
  /** Alpha multiplier inside the band, so faint glass still shows its edges. */
  alphaBoost?: number;
  flow?: FlowOptions;
}

const VERTEX_HEAD = /* glsl */ `
varying vec3 vMphW;
varying vec2 vMphUv;
`;

const VERTEX_BODY = /* glsl */ `
{
  vec4 mphP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    mphP = instanceMatrix * mphP;
  #endif
  vMphW = ( modelMatrix * mphP ).xyz;
  vMphUv = uv;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vMphW;
varying vec2 vMphUv;
uniform float uMphLead;
uniform float uMphTrail;
uniform vec3 uMphLine;
uniform vec3 uMphSeam;
uniform float uMphTime;
uniform float uMphAlpha;
#ifdef MPH_FLOW
  uniform float uFlowAmount;
  uniform float uMphMotion;
  uniform vec3 uFlowColor;
  uniform vec3 uFlowDir;
  uniform float uFlowZ;
  uniform float uFlowSpacing;
  uniform float uFlowSpeed;
#endif
`;

/* After emissivemap_fragment: normal, diffuseColor, metalness / roughness and the emissive sum all exist. */
const FRAGMENT_BODY = /* glsl */ `
{
  // Derivatives first: they are undefined inside non-uniform branches.
  vec2 mphFw = max( fwidth( vMphUv ), vec2( 1e-4 ) );
  // Horizontal faces have no height change across the pixel: no scanlines there
  // (a whole roof would light up whenever a line passed its height).
  float mphWall = step( 1e-4, fwidth( vMphW.y ) );
  float mphS = 0.22;
  float mphA = vMphW.x - uMphTrail;
  float mphB = uMphLead - vMphW.x;
  float mphBp = smoothstep( -mphS, mphS, mphA ) * smoothstep( -mphS, mphS, mphB );
  float mphSeam = exp( -mphA * mphA * 5.0 ) + exp( -mphB * mphB * 5.0 );

  if ( mphBp > 0.0 ) {
    // Face edges from the uv border (boxes, tubes, cylinder ends), about 1.5 px wide.
    vec2 mphE = min( vMphUv, 1.0 - vMphUv ) / mphFw;
    float mphEdge = 1.0 - clamp( min( mphE.x, mphE.y ) - 0.75, 0.0, 1.0 );
    float mphFres = pow( 1.0 - clamp( abs( dot( normal, normalize( vViewPosition ) ) ), 0.0, 1.0 ), 3.0 );
    float mphScan = smoothstep( 0.92, 1.0, fract( vMphW.y * 2.0 - uMphTime * 0.35 ) ) * mphWall;
    float mphGlow = max( mphEdge, mphFres * 0.75 ) + mphScan * 0.22;
    #ifdef MPH_XRAY
      // Only real edges and scanlines survive: the fresnel rim would keep whole
      // flat faces (roofs, slabs) seen at a shallow angle.
      if ( mphBp > 0.5 && max( mphEdge, mphScan ) < 0.14 ) discard;
    #endif
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.006, 0.02, 0.03 ), mphBp );
    diffuseColor.a = mix( diffuseColor.a, min( 1.0, diffuseColor.a * uMphAlpha ), mphBp );
    metalnessFactor = mix( metalnessFactor, 0.0, mphBp );
    roughnessFactor = mix( roughnessFactor, 1.0, mphBp );
    totalEmissiveRadiance = mix( totalEmissiveRadiance, uMphLine * ( 0.05 + mphGlow ), mphBp );
  }
  totalEmissiveRadiance += uMphSeam * mphSeam;

  #ifdef MPH_FLOW
    #ifdef MPH_FLOW_BRANCH
      float mphRun = vMphW.x + abs( vMphW.z - uFlowZ );
    #else
      float mphRun = dot( vMphW, uFlowDir );
    #endif
    float mphPulse = 1.0 - abs( fract( ( mphRun - uMphTime * uFlowSpeed ) / uFlowSpacing ) * 2.0 - 1.0 );
    totalEmissiveRadiance += uFlowColor * pow( mphPulse, 10.0 ) * uFlowAmount * uMphMotion * ( 1.0 - mphBp );
  #endif
}
`;

/**
 * Adds the morph layer to a material (call once, at creation). Returns the
 * material for chaining. All materials share one program source, so three
 * compiles each variant (plain / xray / flow) only once.
 */
export function morphable<T extends MeshStandardMaterial>(
  material: T,
  channel: MorphChannel,
  options: MorphOptions = {},
): T {
  const { xray = false, alphaBoost = 1, flow } = options;
  const defines: Record<string, unknown> = { ...(material.defines ?? {}) };
  if (xray) defines.MPH_XRAY = "";
  if (flow) {
    defines.MPH_FLOW = "";
    if (flow.branchFromZ !== undefined) defines.MPH_FLOW_BRANCH = "";
  }
  material.defines = defines;

  const alpha = { value: alphaBoost };
  const flowUniforms = flow && {
    uFlowAmount: flow.amount,
    uMphMotion: MORPH_MOTION,
    uFlowColor: { value: hdr(flow.color, flow.gain ?? 2.5) },
    uFlowDir: { value: new Vector3(...(flow.dir ?? [1, 0, 0])) },
    uFlowZ: { value: flow.branchFromZ ?? 0 },
    uFlowSpacing: { value: flow.spacing ?? 1.6 },
    uFlowSpeed: { value: flow.speed ?? 2.4 },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uMphLead: channel.lead,
      uMphTrail: channel.trail,
      uMphLine: channel.line,
      uMphSeam: channel.seam,
      uMphTime: MORPH_TIME,
      uMphAlpha: alpha,
      ...flowUniforms,
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${FRAGMENT_BODY}`);
  };
  // Same source for every morph material: programs are shared, uniforms stay per material.
  material.customProgramCacheKey = () => "morph-v1";
  return material;
}

/* ---------- Channels ---------- */

const BLUEPRINT = "#1BA3E0";

/** One channel per built system plus the building X-ray. */
export const MORPH_CHANNELS = {
  design: createChannel(BLUEPRINT, "#9BE4FF"),
  sprinkler: createChannel(BLUEPRINT, "#FF6A5E"),
  hangers: createChannel(BLUEPRINT, "#CFE3F0"),
  electrical: createChannel(BLUEPRINT, "#FFC56E"),
  xray: createChannel(BLUEPRINT, "#6FE3FF", 1.1, 3.2),
};

/**
 * Puts a building material set on the X-ray channel (see-through wireframe
 * inside the scanner band). `boost` raises faint glass so its edges still read.
 */
export function withXray<T extends Record<string, MeshStandardMaterial>>(
  mats: T,
  boost?: Partial<Record<keyof T, number>>,
): T {
  for (const [key, m] of Object.entries(mats)) {
    morphable(m, MORPH_CHANNELS.xray, { xray: true, alphaBoost: boost?.[key as keyof T] ?? 1 });
  }
  return mats;
}

/**
 * MEP sweep: the blueprint covers the whole system until `start`, then the
 * trailing front crosses x0 → x1 by the end of the build (p = 1, all solid).
 */
export function setSweep(channel: MorphChannel, p: number, start: number, x0: number, x1: number) {
  channel.lead.value = FRONT_OFF;
  if (p >= 1 || p <= 0) {
    channel.trail.value = FRONT_OFF;
    return;
  }
  const t = Math.min(1, Math.max(0, (p - start) / (1 - start)));
  channel.trail.value = x0 + (x1 - x0) * t;
}
