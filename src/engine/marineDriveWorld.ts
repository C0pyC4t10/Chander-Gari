import * as THREE from 'three';
import type { LightingPresetId } from '../types/vehicle';
import {
  getTerrainHeightAndSurface,
  LOOP_HALF_STRAIGHT,
  LOOP_RADIUS,
  ROAD_HALF_WIDTH,
  WATER_LEVEL,
} from './terrain';

export interface MarineDriveWorld {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  update: (elapsed: number, vehiclePos: THREE.Vector3) => void;
  setLightingPreset: (preset: LightingPresetId, scene: THREE.Scene) => void;
  dispose: () => void;
}

interface LightingRigPreset {
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  oceanColor: number;
}

const LIGHTING_PRESETS: Record<LightingPresetId, LightingRigPreset> = {
  'golden-hour': {
    skyTop: 0x26547c,
    skyHorizon: 0xf4a261,
    fogColor: 0xe6a876,
    fogDensity: 0.0046,
    sunColor: 0xffc87c,
    sunIntensity: 2.55,
    sunPosition: [-85, 34, 42],
    hemiSky: 0x89c2e8,
    hemiGround: 0x6b4c32,
    hemiIntensity: 0.82,
    rimColor: 0x76b4db,
    rimIntensity: 0.55,
    oceanColor: 0x0d5c6c,
  },
  'tropical-noon': {
    skyTop: 0x1d70b8,
    skyHorizon: 0xb7dff5,
    fogColor: 0xb7dcf0,
    fogDensity: 0.0036,
    sunColor: 0xfff7e2,
    sunIntensity: 2.85,
    sunPosition: [-40, 88, 35],
    hemiSky: 0x99d6ff,
    hemiGround: 0x7a6949,
    hemiIntensity: 0.95,
    rimColor: 0x9bd2f2,
    rimIntensity: 0.4,
    oceanColor: 0x0a7788,
  },
  'coastal-dusk': {
    skyTop: 0x0b1629,
    skyHorizon: 0x3b3556,
    fogColor: 0x20283d,
    fogDensity: 0.0062,
    sunColor: 0x9ab4e8,
    sunIntensity: 0.85,
    sunPosition: [-75, 22, -30],
    hemiSky: 0x3f5482,
    hemiGround: 0x1a1e26,
    hemiIntensity: 0.52,
    rimColor: 0xff9f59,
    rimIntensity: 0.45,
    oceanColor: 0x092434,
  },
};

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Creates a smooth sky dome gradient texture that updates cleanly per lighting preset.
 */
function createSkyTexture(topHex: number, horizonHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const top = new THREE.Color(topHex);
  const horizon = new THREE.Color(horizonHex);
  const deep = horizon.clone().multiplyScalar(0.55);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, `#${top.getHexString()}`);
  grad.addColorStop(0.46, `#${top.clone().lerp(horizon, 0.55).getHexString()}`);
  grad.addColorStop(0.54, `#${horizon.getHexString()}`);
  grad.addColorStop(1.0, `#${deep.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a traditional Bangladeshi Sampan wooden coastal fishing boat (composite multi-part group).
 */
function createSampanBoat(accentColor: number): THREE.Group {
  const boat = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x26201c, roughness: 0.85, metalness: 0.05 });
  const trimMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55, metalness: 0.08 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xb89662, roughness: 0.92, metalness: 0.02 });

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.6, 0.52);
  hullShape.quadraticCurveTo(-1.4, -0.05, 0, -0.05);
  hullShape.quadraticCurveTo(1.5, -0.05, 2.75, 0.72);
  hullShape.lineTo(2.45, 0.82);
  hullShape.quadraticCurveTo(1.2, 0.25, 0, 0.25);
  hullShape.quadraticCurveTo(-1.3, 0.25, -2.35, 0.62);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.28,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  hullGeo.center();
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.36;
  hull.castShadow = true;
  hull.receiveShadow = true;
  boat.add(hull);

  // Colorful traditional Sampan bow stripe
  const bowStripe = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 1.44), trimMat);
  bowStripe.position.set(1.55, 0.56, 0);
  bowStripe.rotation.z = 0.22;
  boat.add(bowStripe);

  // Curved bamboo shelter canopy
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.68, 1.55, 12, 1, true, 0, Math.PI),
    canopyMat,
  );
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.y = Math.PI / 2;
  canopy.position.set(-0.25, 0.62, 0);
  canopy.castShadow = true;
  boat.add(canopy);

  return boat;
}

/**
 * Builds a coastal bamboo tea stall ("Cha Dokan") beside Marine Drive.
 */
function createRoadsideTeaStall(): THREE.Group {
  const stall = new THREE.Group();
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x8f7245, roughness: 0.88, metalness: 0.04 });
  const tinMat = new THREE.MeshStandardMaterial({ color: 0x6c7a80, roughness: 0.48, metalness: 0.65 });
  const signMat = new THREE.MeshStandardMaterial({ color: 0x0e766b, roughness: 0.45, metalness: 0.1 });

  // 4 bamboo corner posts
  for (const [px, pz] of [
    [-1.7, -1.1],
    [1.7, -1.1],
    [-1.7, 1.1],
    [1.7, 1.1],
  ]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 2.5, 8), bambooMat);
    post.position.set(px, 1.25, pz);
    post.castShadow = true;
    stall.add(post);
  }

  // Slanted corrugated tin roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.08, 2.9), tinMat);
  roof.position.set(0, 2.52, 0);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  roof.receiveShadow = true;
  stall.add(roof);

  // Counter & seating bench
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 0.68), bambooMat);
  counter.position.set(0, 0.46, 0.72);
  counter.castShadow = true;
  counter.receiveShadow = true;
  stall.add(counter);

  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 0.42), bambooMat);
  bench.position.set(0, 0.225, 1.65);
  bench.castShadow = true;
  stall.add(bench);

  // Teal signboard
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 0.06), signMat);
  board.position.set(0, 2.25, 1.18);
  stall.add(board);

  return stall;
}

export function buildMarineDriveWorld(
  scene: THREE.Scene,
  initialLighting: LightingPresetId,
  isSoftwareGl: boolean,
): MarineDriveWorld {
  const group = new THREE.Group();
  group.name = 'MarineDrive_World';
  scene.add(group);

  // =========================================================================
  // 1. LIGHTING RIG (Warm Sun Key + Cool Hemisphere Fill + Subtle Rim)
  // =========================================================================
  const sunLight = new THREE.DirectionalLight(0xffc87c, 2.5);
  sunLight.position.set(-85, 34, 42);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 220;
  const shadowSpan = 32;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x89c2e8, 0x6b4c32, 0.8);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0x76b4db, 0.55);
  rimLight.position.set(70, 24, -55);
  scene.add(rimLight);

  // Sky dome
  let skyTex = createSkyTexture(
    LIGHTING_PRESETS[initialLighting].skyTop,
    LIGHTING_PRESETS[initialLighting].skyHorizon,
  );
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 16), skyMat);
  skyDome.name = 'Sky_Dome';
  group.add(skyDome);

  // =========================================================================
  // 2. COX'S BAZAR COASTAL TERRAIN MESH (Exact match to getTerrainHeightAndSurface)
  // =========================================================================
  const terrainW = 290; // x from -135 to +155
  const terrainD = 400; // z from -200 to +200
  const segX = 165;
  const segZ = 215;

  const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(10, 0, 0); // center x at +10 => [-135, 155]

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const cAsphalt = new THREE.Color(0x2d3236);
  const cAsphaltEdge = new THREE.Color(0xe6e8e4);
  const cYellowDash = new THREE.Color(0xe8b923);
  const cSandDry = new THREE.Color(0xdcc292);
  const cSandWet = new THREE.Color(0x9b8259);
  const cRedDirt = new THREE.Color(0x9d5e37);
  const cGrass = new THREE.Color(0x3f6938);
  const cHillGrass = new THREE.Color(0x2d5129);
  const cBridge = new THREE.Color(0x6e4f32);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const sample = getTerrainHeightAndSurface(vx, vz);
    posAttr.setY(i, sample.height);

    const n = Math.sin(vx * 0.31 + vz * 0.27) * 0.5 + 0.5;

    if (sample.surface === 'bridge') {
      tmpColor.copy(cBridge).multiplyScalar(0.92 + 0.14 * n);
    } else if (sample.surface === 'asphalt') {
      tmpColor.copy(cAsphalt).multiplyScalar(0.92 + 0.12 * n);
      // Crisp yellow dashed center line along Marine Drive
      if (sample.roadDist < 0.34 && Math.sin(vz * 0.42 + vx * 0.25) > 0.05) {
        tmpColor.lerp(cYellowDash, 0.88);
      } else if (Math.abs(sample.roadDist - (ROAD_HALF_WIDTH - 0.55)) < 0.28) {
        tmpColor.lerp(cAsphaltEdge, 0.72);
      }
    } else if (sample.surface === 'sand') {
      const wetFactor = THREE.MathUtils.clamp((0.72 - sample.height) / 0.85, 0, 1);
      tmpColor.copy(cSandDry).lerp(cSandWet, wetFactor);
      tmpColor.multiplyScalar(0.95 + 0.08 * n);
    } else {
      // Inland Teknaf red-earth hill track vs lush coastal grass
      if (sample.roadDist <= ROAD_HALF_WIDTH + 0.8) {
        tmpColor.copy(cRedDirt).multiplyScalar(0.88 + 0.2 * n);
      } else {
        const altFactor = THREE.MathUtils.clamp((sample.height - 2.0) / 14.0, 0, 1);
        tmpColor.copy(cGrass).lerp(cHillGrass, altFactor);
        tmpColor.multiplyScalar(0.9 + 0.18 * n);
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'Coastal_Terrain';
  group.add(terrainMesh);

  // =========================================================================
  // 3. ANIMATED BAY OF BENGAL OCEAN (MeshStandardMaterial + onBeforeCompile waves)
  // =========================================================================
  const oceanUniforms = { uTime: { value: 0 } };
  const oceanGeo = new THREE.PlaneGeometry(520, 720, 64, 80);
  oceanGeo.rotateX(-Math.PI / 2);

  const oceanMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(LIGHTING_PRESETS[initialLighting].oceanColor),
    roughness: 0.16,
    metalness: 0.32,
    transparent: true,
    opacity: 0.9,
  });

  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         varying float vWaveHeight;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float w1 = sin(transformed.x * 0.11 + uTime * 1.45) * 0.16;
         float w2 = cos(transformed.z * 0.08 - uTime * 1.1) * 0.12;
         float w3 = sin((transformed.x + transformed.z) * 0.18 + uTime * 2.1) * 0.06;
         transformed.y += w1 + w2 + w3;
         vWaveHeight = w1 + w2 + w3;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vWaveHeight;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float crest = smoothstep(0.14, 0.34, vWaveHeight);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.93, 0.95), crest * 0.42);`,
      );
  };

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(-285, WATER_LEVEL, 0);
  oceanMesh.receiveShadow = true;
  oceanMesh.name = 'BayOfBengal_Ocean';
  group.add(oceanMesh);

  // =========================================================================
  // 4. WOODEN COASTAL TEST BRIDGE RAILINGS (z = -36 on West Marine Drive)
  // =========================================================================
  const bridgeWoodMat = new THREE.MeshStandardMaterial({
    color: 0x6e4e31,
    roughness: 0.88,
    metalness: 0.04,
  });
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'MarineDrive_TimberBridge';
  for (const side of [-1, 1]) {
    const bx = -LOOP_RADIUS + side * (ROAD_HALF_WIDTH + 0.35);
    for (let bz = -47; bz <= -25; bz += 3.1) {
      const h = getTerrainHeightAndSurface(bx, bz).height;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.05, 0.2), bridgeWoodMat);
      post.position.set(bx, h + 0.48, bz);
      post.castShadow = true;
      bridgeGroup.add(post);
    }
    // Top timber handrail segments
    for (let bz = -47; bz < -26; bz += 3.1) {
      const h0 = getTerrainHeightAndSurface(bx, bz).height + 0.86;
      const h1 = getTerrainHeightAndSurface(bx, bz + 3.1).height + 0.86;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 3.2), bridgeWoodMat);
      rail.position.set(bx, (h0 + h1) * 0.5, bz + 1.55);
      rail.rotation.x = Math.atan2(h0 - h1, 3.1);
      bridgeGroup.add(rail);
    }
  }
  group.add(bridgeGroup);

  // =========================================================================
  // 5. INSTANCED COCONUT PALMS, HILL ROCKS & KILOMETER MARKERS (Bottom-Center Grounded)
  // =========================================================================
  const rng = seededRandom(20261130);
  const palmPositions: { x: number; y: number; z: number; scale: number; yaw: number; lean: number }[] = [];

  for (let i = 0; i < 165; i++) {
    let px: number;
    let pz: number;
    if (i < 60) {
      // Palm corridor lining the beachside & inland edges of Marine Drive
      const side = i % 2 === 0 ? -1 : 1;
      px = -LOOP_RADIUS + side * (ROAD_HALF_WIDTH + 4.8 + rng() * 6.5);
      pz = -125 + rng() * 250;
    } else if (i < 115) {
      // Interior coastal grove
      px = -26 + rng() * 54;
      pz = -105 + rng() * 210;
    } else {
      // Teknaf coastal hillside
      px = 58 + rng() * 55;
      pz = -140 + rng() * 280;
    }

    const sample = getTerrainHeightAndSurface(px, pz);
    if (sample.roadDist < ROAD_HALF_WIDTH + 3.2 || sample.height < 0.55) continue;
    palmPositions.push({
      x: px,
      y: sample.height - 0.1,
      z: pz,
      scale: 0.85 + rng() * 0.45,
      yaw: rng() * Math.PI * 2,
      lean: (rng() - 0.5) * 0.16,
    });
  }

  // Instanced Palm Trunks (bottom-center pivoted)
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.24, 7.6, 8);
  trunkGeo.translate(0, 3.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f573d, roughness: 0.92, metalness: 0.02 });
  const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
  palmTrunks.castShadow = !isSoftwareGl;
  palmTrunks.receiveShadow = true;

  // Instanced Palm Canopies (multi-frond starburst)
  const frondGeo = new THREE.ConeGeometry(2.65, 1.35, 7);
  frondGeo.translate(0, 7.55, 0);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x2d6e35, roughness: 0.84, metalness: 0.02 });
  const palmCrowns = new THREE.InstancedMesh(frondGeo, frondMat, palmPositions.length);
  palmCrowns.castShadow = !isSoftwareGl;

  // Second lower crown tier for richer silhouette
  const frondLowerGeo = new THREE.ConeGeometry(3.2, 0.95, 7);
  frondLowerGeo.rotateY(0.45);
  frondLowerGeo.translate(0, 6.9, 0);
  const palmCrownsLow = new THREE.InstancedMesh(frondLowerGeo, frondMat, palmPositions.length);

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();
  palmPositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.lean, p.yaw, p.lean * 0.7);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);
    palmCrowns.setMatrixAt(idx, dummy.matrix);
    palmCrownsLow.setMatrixAt(idx, dummy.matrix);

    tintColor.setHSL(0.32 + (rng() - 0.5) * 0.05, 0.44, 0.28 + (rng() - 0.5) * 0.08);
    palmCrowns.setColorAt(idx, tintColor);
    palmCrownsLow.setColorAt(idx, tintColor.clone().multiplyScalar(0.88));
  });
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmCrowns.instanceMatrix.needsUpdate = true;
  palmCrownsLow.instanceMatrix.needsUpdate = true;
  if (palmCrowns.instanceColor) palmCrowns.instanceColor.needsUpdate = true;
  if (palmCrownsLow.instanceColor) palmCrownsLow.instanceColor.needsUpdate = true;
  palmTrunks.computeBoundingSphere();
  palmCrowns.computeBoundingSphere();
  palmCrownsLow.computeBoundingSphere();
  group.add(palmTrunks, palmCrowns, palmCrownsLow);

  // Instanced Coastal & Hill Rocks
  const rockPositions: { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number }[] = [];
  for (let i = 0; i < 85; i++) {
    const rx = i < 45 ? 54 + rng() * 52 : -32 + rng() * 68;
    const rz = -135 + rng() * 270;
    const sample = getTerrainHeightAndSurface(rx, rz);
    if (sample.roadDist < ROAD_HALF_WIDTH + 2.4 || sample.height < 0.4) continue;
    rockPositions.push({
      x: rx,
      y: sample.height + 0.15,
      z: rz,
      sx: 0.7 + rng() * 1.8,
      sy: 0.5 + rng() * 1.1,
      sz: 0.7 + rng() * 1.8,
      yaw: rng() * Math.PI * 2,
    });
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b675f, roughness: 0.94, metalness: 0.04 });
  const rocksInstanced = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
  rocksInstanced.receiveShadow = true;
  rockPositions.forEach((r, idx) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(rng() * 0.4, r.yaw, rng() * 0.4);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rocksInstanced.setMatrixAt(idx, dummy.matrix);
    tintColor.setHSL(0.08, 0.1, 0.36 + rng() * 0.14);
    rocksInstanced.setColorAt(idx, tintColor);
  });
  rocksInstanced.instanceMatrix.needsUpdate = true;
  if (rocksInstanced.instanceColor) rocksInstanced.instanceColor.needsUpdate = true;
  rocksInstanced.computeBoundingSphere();
  group.add(rocksInstanced);

  // Bangladeshi Concrete Roadside Bollard Posts (White + Black stripes along Marine Drive)
  const markerPositions: { x: number; y: number; z: number }[] = [];
  for (let z = -LOOP_HALF_STRAIGHT; z <= LOOP_HALF_STRAIGHT; z += 14) {
    for (const side of [-1, 1]) {
      const mx = -LOOP_RADIUS + side * (ROAD_HALF_WIDTH + 1.05);
      if (Math.abs(z + 36) < 13) continue; // skip bridge span
      const s = getTerrainHeightAndSurface(mx, z);
      markerPositions.push({ x: mx, y: s.height, z });
    }
  }
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.92, 8);
  postGeo.translate(0, 0.46, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xe6e3d8, roughness: 0.85, metalness: 0.04 });
  const markerInstanced = new THREE.InstancedMesh(postGeo, postMat, markerPositions.length);
  markerPositions.forEach((m, idx) => {
    dummy.position.set(m.x, m.y, m.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    markerInstanced.setMatrixAt(idx, dummy.matrix);
  });
  markerInstanced.instanceMatrix.needsUpdate = true;
  markerInstanced.computeBoundingSphere();
  group.add(markerInstanced);

  // =========================================================================
  // 6. TRADITIONAL SAMPAN FISHING BOATS ON BEACH & ROADSIDE CHA DOKAN
  // =========================================================================
  const sampanSpecs: [number, number, number, number][] = [
    [-69, -12, 0.42, 0xe0442b],
    [-71, 24, -0.25, 0xf3c623],
    [-68, -62, 0.15, 0x0e766b],
    [-70, 68, -0.5, 0xe0442b],
  ];
  for (const [bx, bz, yaw, accent] of sampanSpecs) {
    const boat = createSampanBoat(accent);
    const s = getTerrainHeightAndSurface(bx, bz);
    boat.position.set(bx, s.height - 0.05, bz);
    boat.rotation.y = yaw;
    group.add(boat);
  }

  // Roadside Cha Dokan tea stall on the inland side of the starting straight
  const teaStall = createRoadsideTeaStall();
  const stallSample = getTerrainHeightAndSurface(-35.5, 11);
  teaStall.position.set(-35.5, stallSample.height, 11);
  teaStall.rotation.y = -Math.PI / 2;
  group.add(teaStall);

  // =========================================================================
  // LIGHTING SWITCHER & PER-FRAME UPDATE
  // =========================================================================
  let currentPreset = LIGHTING_PRESETS[initialLighting];

  const setLightingPreset = (presetId: LightingPresetId, targetScene: THREE.Scene) => {
    const p = LIGHTING_PRESETS[presetId];
    currentPreset = p;

    sunLight.color.setHex(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;
    rimLight.color.setHex(p.rimColor);
    rimLight.intensity = p.rimIntensity;
    oceanMat.color.setHex(p.oceanColor);

    targetScene.background = new THREE.Color(p.fogColor);
    targetScene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);

    const nextSky = createSkyTexture(p.skyTop, p.skyHorizon);
    skyMat.map = nextSky;
    skyMat.needsUpdate = true;
    skyTex.dispose();
    skyTex = nextSky;
  };

  setLightingPreset(initialLighting, scene);

  const update = (elapsed: number, vehiclePos: THREE.Vector3) => {
    oceanUniforms.uTime.value = elapsed;
    // Keep shadow frustum centered tightly around the Chander Gari for razor-sharp shadows
    sunLight.position.set(
      vehiclePos.x + currentPreset.sunPosition[0],
      vehiclePos.y + currentPreset.sunPosition[1],
      vehiclePos.z + currentPreset.sunPosition[2],
    );
    sunLight.target.position.copy(vehiclePos);
    skyDome.position.set(vehiclePos.x, 0, vehiclePos.z);
  };

  const dispose = () => {
    skyTex.dispose();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  };

  return {
    group,
    sunLight,
    hemiLight,
    rimLight,
    update,
    setLightingPreset,
    dispose,
  };
}
