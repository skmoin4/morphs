import { Color, DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector4, type MeshStandardMaterial } from "three";
import { inRoom, type ArchRoom } from "@/lib/hospitalArchData";
import { CELL, type WalkGrid } from "@/lib/hospitalWalk";

/**
 * Light in the opened floor's rooms: a warm pool under each light fitting, spread through the
 * floor plan the way light spreads through rooms. Walls and glazed screens stop it, a doorway
 * lets a little through. The fittings are the model's own where it has them (its lights part, on
 * some floors); a room without any is lit as from a ceiling grid (SPACING), a rendering of a lit
 * room, not a claim about its luminaires (none is drawn). One small plan texture per floor, built
 * with its walk grid (Walker.tsx); the interior and equipment materials add it as warm light
 * (withPools), stronger at night (Daylight.tsx sets the strength).
 */

/** Plan cell of the light map: two walk-grid cells, m. */
const STEP = 2;
const POOL_CELL = CELL * STEP;
/** Spreading passes (each one cell further; more = wider, softer pools). */
const PASSES = 16;
/** How much of its light a cell keeps for itself each pass (the rest it shares). */
const KEEP = 0.4;
/** Light map value that reads as a fitting's full pool (it soft-saturates above). */
const FULL = 0.55;
/** A room without fittings in the model: lit from points this far apart, kept this far off its edges, m. */
const SPACING = 2.4;
const INSET = 0.6;

const blank = () => {
  const t = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat, UnsignedByteType);
  t.needsUpdate = true;
  return t;
};

/** Shared by every material that takes the pools (one floor is open at a time). */
export const POOL = {
  map: { value: blank() },
  /** x0, z0, width, depth of the map, site frame, m. */
  box: { value: new Vector4(0, 0, 1, 1) },
  /** Floor level of the map's storey, m (pools fade up the walls from it). */
  floor: { value: 0 },
  /** Irradiance a full pool adds (Daylight.tsx: higher at night, nothing outside a floor). */
  strength: { value: 0 },
  color: { value: new Color(1, 0.8, 0.58) },
  /** Whether the open floor has fittings to light it (Daylight.tsx dims the fill only then). */
  has: false,
};

/** A room's extent: x0, x1, z0, z1. */
function boundsOf(room: ArchRoom): [number, number, number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let k = 0; k + 1 < room.tris.length; k += 2) {
    x0 = Math.min(x0, room.tris[k]);
    x1 = Math.max(x1, room.tris[k]);
    z0 = Math.min(z0, room.tris[k + 1]);
    z1 = Math.max(z1, room.tris[k + 1]);
  }
  return [x0, x1, z0, z1];
}

/** Where a room without fittings is lit from: a grid over it, kept off its edges (else its label point). */
function roomPoints(room: ArchRoom, [x0, x1, z0, z1]: readonly [number, number, number, number]): [number, number][] {
  const out: [number, number][] = [];
  const ni = Math.max(1, Math.round((x1 - x0) / SPACING));
  const nj = Math.max(1, Math.round((z1 - z0) / SPACING));
  for (let j = 0; j < nj; j++) {
    for (let i = 0; i < ni; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / ni;
      const z = z0 + ((j + 0.5) * (z1 - z0)) / nj;
      const clear = [[0, 0], [INSET, 0], [-INSET, 0], [0, INSET], [0, -INSET]].every(([dx, dz]) => inRoom(room, x + dx, z + dz));
      if (clear) out.push([x, z]);
    }
  }
  return out.length ? out : [[room.x, room.z]];
}

/**
 * Builds the floor's light map from its walk grid (walls; `pass` says which of them light goes
 * through, e.g. the illustrative equipment), the corners of its light fittings (x, y, z) and its
 * rooms (those without a fitting get the ceiling grid).
 */
export function buildPools(grid: WalkGrid, fittings: Float32Array, rooms: readonly ArchRoom[] | null, floorY: number, pass: (c: number) => boolean) {
  const nx = Math.ceil(grid.nx / STEP);
  const nz = Math.ceil(grid.nz / STEP);
  const n = nx * nz;
  // A plan cell is shut when walls fill two or more of its four grid cells.
  const open = new Uint8Array(n);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let shut = 0;
      for (let dj = 0; dj < STEP; dj++) {
        for (let di = 0; di < STEP; di++) {
          const gi = i * STEP + di;
          const gj = j * STEP + dj;
          if (gi >= grid.nx || gj >= grid.nz) continue;
          const c = gj * grid.nx + gi;
          if (grid.walls[c] && !pass(c)) shut++;
        }
      }
      open[j * nx + i] = shut >= 2 ? 0 : 1;
    }
  }
  // Sources: the cells under a fitting.
  const seed = new Float32Array(n);
  let seeds = 0;
  const light = (x: number, z: number) => {
    const i = Math.floor((x - grid.x0) / POOL_CELL);
    const j = Math.floor((z - grid.z0) / POOL_CELL);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return;
    const c = j * nx + i;
    if (!seed[c] && open[c]) seeds++;
    seed[c] = 1;
  };
  const boxes = (rooms ?? []).map(boundsOf);
  const lit = new Set<number>();
  for (let k = 0; k + 2 < fittings.length; k += 3) {
    const x = fittings[k];
    const z = fittings[k + 2];
    light(x, z);
    // Every ninth corner is enough to tell which rooms the model lights.
    if (!rooms || k % 27 !== 0) continue;
    rooms.forEach((r, ri) => {
      const b = boxes[ri];
      if (!lit.has(ri) && x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3] && inRoom(r, x, z)) lit.add(ri);
    });
  }
  // The rooms the model gives no fitting: a ceiling grid, each point a panel's worth (2 × 2 cells).
  for (const [ri, r] of (rooms ?? []).entries()) {
    if (lit.has(ri) || r.area < 2) continue;
    for (const [x, z] of roomPoints(r, boxes[ri])) {
      for (const [dx, dz] of [[0, 0], [POOL_CELL, 0], [0, POOL_CELL], [POOL_CELL, POOL_CELL]]) light(x + dx - POOL_CELL / 2, z + dz - POOL_CELL / 2);
    }
  }
  POOL.has = seeds > 0;
  if (!seeds) {
    clearPools();
    return;
  }
  // Spread: each pass a cell keeps some of its light and shares the rest with its open
  // neighbours, while the fittings keep shining. Shut cells neither take nor pass it on.
  let a = seed.slice();
  let b = new Float32Array(n);
  for (let p = 0; p < PASSES; p++) {
    b.fill(0);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i;
        const v = a[c];
        if (!v || !open[c]) continue;
        const w = i > 0 && open[c - 1] === 1;
        const e = i < nx - 1 && open[c + 1] === 1;
        const s = j > 0 && open[c - nx] === 1;
        const nn = j < nz - 1 && open[c + nx] === 1;
        const cnt = +w + +e + +s + +nn;
        if (!cnt) {
          b[c] += v;
          continue;
        }
        const share = (v * (1 - KEEP)) / cnt;
        b[c] += v * KEEP;
        if (w) b[c - 1] += share;
        if (e) b[c + 1] += share;
        if (s) b[c - nx] += share;
        if (nn) b[c + nx] += share;
      }
    }
    for (let c = 0; c < n; c++) b[c] += seed[c] * 0.35;
    [a, b] = [b, a];
  }
  // Walls and the pieces standing on the floor take the light of the open cells round them.
  for (let p = 0; p < 2; p++) {
    b.set(a);
    for (let j = 1; j < nz - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const c = j * nx + i;
        if (open[c]) continue;
        let sum = 0;
        let cnt = 0;
        for (const d of [c - 1, c + 1, c - nx, c + nx]) {
          if (a[d] > 0) {
            sum += a[d];
            cnt++;
          }
        }
        if (cnt) b[c] = sum / cnt;
      }
    }
    [a, b] = [b, a];
  }
  const data = new Uint8Array(n);
  for (let c = 0; c < n; c++) data[c] = Math.round(255 * (1 - Math.exp(-a[c] / FULL)));
  const tex = new DataTexture(data, nx, nz, RedFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  POOL.map.value.dispose();
  POOL.map.value = tex;
  POOL.box.value.set(grid.x0, grid.z0, nx * POOL_CELL, nz * POOL_CELL);
  POOL.floor.value = floorY;
}

/** No floor's light (the floor closed). */
export function clearPools() {
  POOL.map.value.dispose();
  POOL.map.value = blank();
  POOL.has = false;
}

/**
 * Adds the pools to a material as warm light from above: most on what faces up (floors, beds,
 * desks), less up the walls, little on what faces down.
 */
export function withPools<T extends MeshStandardMaterial>(m: T): T {
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uPoolMap = POOL.map;
    shader.uniforms.uPoolBox = POOL.box;
    shader.uniforms.uPoolFloor = POOL.floor;
    shader.uniforms.uPoolStrength = POOL.strength;
    shader.uniforms.uPoolColor = POOL.color;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPoolPos;").replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
      vec4 poolP = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        poolP = instanceMatrix * poolP;
      #endif
      vPoolPos = ( modelMatrix * poolP ).xyz;`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vPoolPos;\nuniform sampler2D uPoolMap;\nuniform vec4 uPoolBox;\nuniform float uPoolFloor;\nuniform float uPoolStrength;\nuniform vec3 uPoolColor;",
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
        if ( uPoolStrength > 0.0 ) {
          float pool = texture2D( uPoolMap, ( vPoolPos.xz - uPoolBox.xy ) / uPoolBox.zw ).r;
          vec3 poolN = inverseTransformDirection( geometryNormal, viewMatrix );
          float facing = 0.45 + 0.55 * max( poolN.y, 0.0 ) - 0.3 * max( -poolN.y, 0.0 );
          float lift = 1.0 - 0.45 * smoothstep( 0.6, 2.8, vPoolPos.y - uPoolFloor );
          irradiance += uPoolColor * ( pool * uPoolStrength * facing * lift );
        }`,
      );
  };
  m.customProgramCacheKey = () => `${key()}-pool`;
  return m;
}
