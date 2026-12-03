import type { TerrainSurface } from '../types/vehicle';

export interface TerrainSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  surface: TerrainSurface;
  roadSignedDist: number;
}

/**
 * Stadium / coastal loop geometry for Cox's Bazar Marine Drive:
 * - West straight (x = -46, z in [-85, 85]): Paved Marine Drive coastal highway
 *   overlooking the sandy Cox's Bazar beach and Bay of Bengal to the west (x < -54).
 * - North & South sweeping bends (radius = 46 around z = ±85): Smooth coastal transition curves.
 * - East straight (x = +46, z in [-85, 85]): Teknaf / Himchari red-earth hill track
 *   with elevation crest and staggered 4x4 articulation moguls.
 */
export const LOOP_HALF_STRAIGHT = 88;
export const LOOP_RADIUS = 46;
export const ROAD_HALF_WIDTH = 5.8;
export const WATER_LEVEL = 0.0;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Signed distance to the centerline of the stadium loop (0 on centerline).
 * Also returns normalized position info for asphalt vs dirt vs bridge zones.
 */
function loopDistance(x: number, z: number): { dist: number; isWest: boolean; isEast: boolean; absZ: number } {
  const az = Math.abs(z);
  let dist: number;
  if (az <= LOOP_HALF_STRAIGHT) {
    dist = Math.abs(Math.abs(x) - LOOP_RADIUS);
  } else {
    const dz = az - LOOP_HALF_STRAIGHT;
    const r = Math.hypot(x, dz);
    dist = Math.abs(r - LOOP_RADIUS);
  }
  return {
    dist,
    isWest: x < -8,
    isEast: x > 8,
    absZ: az,
  };
}

/**
 * Deterministic elevation + surface query used by both the 3D terrain mesh generator
 * and the 120Hz 4-corner leaf-spring vehicle physics solver.
 */
export function getTerrainHeightAndSurface(x: number, z: number): {
  height: number;
  surface: TerrainSurface;
  roadDist: number;
} {
  const loop = loopDistance(x, z);
  const roadDist = loop.dist;

  // Base coastal gradient: ocean on West (x < -82), beach (-82..-55), Marine Drive (-46),
  // inland rolling plateau (-32..32), Teknaf hill track (+46), steep hills (> 62).
  let baseHeight = 2.0;

  // Western slope down to golden beach and Bay of Bengal
  if (x < -52) {
    const beachT = smoothstep(-52, -74, x);
    const waterT = smoothstep(-72, -104, x);
    baseHeight = 2.0 - beachT * 1.45 - waterT * 2.4;
    // Soft coastal sand dunes / beach berms
    baseHeight += Math.sin(z * 0.08) * 0.14 * beachT * (1 - waterT);
    baseHeight += Math.cos(x * 0.22 + z * 0.05) * 0.08 * beachT * (1 - waterT);
  } else if (x > 55) {
    // Teknaf / Himchari hills rising dramatically on the East side
    const hillT = smoothstep(55, 130, x);
    const ridge =
      Math.sin(z * 0.032) * 3.8 +
      Math.cos(z * 0.071 + x * 0.04) * 2.2 +
      Math.sin(x * 0.06 - z * 0.02) * 1.6;
    baseHeight = 2.0 + hillT * (18.5 + ridge);
  } else {
    // Interior gentle coastal terrain between West Marine Drive and East Hill Track
    const centerRoll =
      Math.sin(x * 0.065) * Math.cos(z * 0.045) * 1.15 +
      Math.sin(z * 0.09 + x * 0.05) * 0.45;
    baseHeight = 2.0 + centerRoll;
  }

  // East Hill-Track scenic climb (smooth elevation swell along east straight)
  const eastHillProfile =
    smoothstep(10, 44, x) *
    (1 - smoothstep(54, 70, x)) *
    (1 - smoothstep(68, 108, Math.abs(z)));
  const eastCrest = eastHillProfile * (3.6 * Math.cos(z * 0.032) + 2.2);

  // Staggered off-road articulation moguls on the East hill track (tests leaf-spring flex!)
  const inMogulZone =
    smoothstep(38, 42, x) *
    (1 - smoothstep(50, 54, x)) *
    smoothstep(-58, -48, z) *
    (1 - smoothstep(42, 54, z));
  const mogulWave =
    inMogulZone *
    (Math.sin(z * 0.42 + (x - 46) * 0.62) * 0.34 +
      Math.cos(z * 0.23 - (x - 46) * 0.35) * 0.2);

  // Coastal highway elevation along the West straight (Marine Drive)
  const roadBlend = 1 - smoothstep(ROAD_HALF_WIDTH - 1.2, ROAD_HALF_WIDTH + 4.5, roadDist);

  // Target road height along the loop
  let roadElevation = 2.05 + Math.sin(z * 0.025) * 0.28;

  // East hill climb raises the east half of the loop smoothly
  const eastFactor = smoothstep(-6, 36, x);
  roadElevation += eastFactor * (2.6 + 2.2 * Math.cos(clamp(z / 78, -1, 1) * Math.PI * 0.5));

  // Wooden coastal test bridge / culvert crest on Marine Drive straight (around z = -34)
  const onWestStraight = x < -34 && x > -58;
  const bridgeDist = Math.abs(z + 36);
  const isBridgeZone = onWestStraight && roadDist < ROAD_HALF_WIDTH + 0.6 && bridgeDist < 12;
  const bridgeArch =
    onWestStraight && bridgeDist < 14
      ? Math.pow(Math.cos(clamp(bridgeDist / 14, 0, 1) * Math.PI * 0.5), 1.6) * 1.15
      : 0;

  // Subtle coastal speed-bump triplets near z = +34 on Marine Drive to feel leaf-spring bounce on asphalt
  let speedBump = 0;
  if (onWestStraight && roadDist < ROAD_HALF_WIDTH) {
    for (const bz of [28, 34, 40]) {
      const d = Math.abs(z - bz);
      if (d < 1.35) {
        speedBump += Math.cos((d / 1.35) * Math.PI * 0.5) * 0.14;
      }
    }
  }

  // Blend natural terrain with road bed + moguls + bridge
  let height = baseHeight + eastCrest;
  height = height * (1 - roadBlend) + (roadElevation + bridgeArch + speedBump) * roadBlend;
  height += mogulWave;

  // North/South sandy beach access ramp so players can cruise straight off Marine Drive onto the beach
  const beachRamp =
    smoothstep(-56, -50, x) *
    (1 - smoothstep(-50, -44, x)) *
    (1 - smoothstep(55, 80, Math.abs(z)));
  height -= beachRamp * 0.08;

  // Determine physical surface type for tire grip, dust/sand particles & Web Audio tire grit
  let surface: TerrainSurface = 'dirt';

  if (isBridgeZone) {
    surface = 'bridge';
  } else if (roadDist <= ROAD_HALF_WIDTH && x < 16) {
    // West straight and coastal curves are paved Marine Drive asphalt
    surface = 'asphalt';
  } else if (x < -51.5) {
    // Golden Cox's Bazar sandy beach
    surface = 'sand';
  } else {
    // Inland Teknaf red-earth hill track & grassy shoulders
    surface = 'dirt';
  }

  return { height, surface, roadDist };
}

/**
 * Full terrain sample including surface normal computed via central finite differences.
 */
export function getTerrainSample(x: number, z: number): TerrainSample {
  const eps = 0.25;
  const center = getTerrainHeightAndSurface(x, z);
  const hL = getTerrainHeightAndSurface(x - eps, z).height;
  const hR = getTerrainHeightAndSurface(x + eps, z).height;
  const hD = getTerrainHeightAndSurface(x, z - eps).height;
  const hU = getTerrainHeightAndSurface(x, z + eps).height;

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const invLen = 1 / Math.hypot(nx, ny, nz);

  return {
    height: center.height,
    normalX: nx * invLen,
    normalY: ny * invLen,
    normalZ: nz * invLen,
    surface: center.surface,
    roadSignedDist: center.roadDist,
  };
}

/**
 * Soft boundary clamp for keeping the vehicle out of deep ocean or vertical hill walls.
 */
export function clampVehicleBounds(x: number, z: number): { x: number; z: number; hitBoundary: boolean } {
  let cx = x;
  let cz = z;
  let hitBoundary = false;

  // Do not let the Chander Gari drive into deep water past the wet shoreline
  if (cx < -78) {
    cx = -78;
    hitBoundary = true;
  }
  // Steep Teknaf cliff wall on East
  if (cx > 76) {
    cx = 76;
    hitBoundary = true;
  }
  if (cz < -152) {
    cz = -152;
    hitBoundary = true;
  }
  if (cz > 152) {
    cz = 152;
    hitBoundary = true;
  }

  return { x: cx, z: cz, hitBoundary };
}
