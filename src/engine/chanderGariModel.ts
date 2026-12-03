import * as THREE from 'three';
import {
  LIVERY_SPECS,
  type InspectedPartInfo,
  type LiveryId,
  type PlatePresetId,
} from '../types/vehicle';
import {
  createContactShadowTexture,
  createLiveryTextures,
  createTireTreadTextures,
  type LiveryTextureBundle,
} from './textures';

export interface WheelRig {
  name: string;
  mountPoint: THREE.Vector3;
  steerPivot: THREE.Group;
  spinGroup: THREE.Group;
}

export interface ChanderGariRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  chassisGroup: THREE.Group;
  bodyShellGroup: THREE.Group;
  cageGroup: THREE.Group;
  spareTireGroup: THREE.Group;
  frontAxleGroup: THREE.Group;
  rearAxleGroup: THREE.Group;
  steeringWheelMesh: THREE.Group;
  contactShadow: THREE.Mesh;
  wheels: {
    fl: WheelRig;
    fr: WheelRig;
    rl: WheelRig;
    rr: WheelRig;
  };
  headlightSpots: THREE.SpotLight[];
  headlightBulbs: THREE.MeshStandardMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  exhaustTipLocal: THREE.Vector3;
  inspectableMeshes: THREE.Object3D[];
  applyLivery: (livery: LiveryId, plate: PlatePresetId) => void;
  setAccessories: (spareTire: boolean, roofCargo?: boolean) => void;
  setHeadlights: (on: boolean) => void;
  setBrakeLights: (braking: boolean) => void;
  setExplodedFactor: (t: number) => void;
  dispose: () => void;
}

// =============================================================================
// SHARED STRUCTURAL COORDINATE CONSTANTS (ZERO FLOATING GEOMETRY)
// =============================================================================
export const WHEEL_RADIUS = 0.43;
export const FRONT_AXLE_Z = 1.38;
export const REAR_AXLE_Z = -1.36;
export const HALF_TRACK = 0.84;

const CHASSIS_Y = 0.56; // Center of longitudinal steel ladder rails (top = 0.625)
const FLOOR_H = 0.08;
const FLOOR_Y = CHASSIS_Y + 0.065 + FLOOR_H * 0.5; // 0.665 — sits directly on chassis rails
const FLOOR_TOP_Y = FLOOR_Y + FLOOR_H * 0.5; // 0.705 — flat floorboard surface for seats/pedals/shifter

const BODY_HALF_W = 0.79; // Center X of outer side panels (outer face = 0.84)
const BELTLINE_Y = 1.32; // Top surface of cowl deck & rear tub side walls
const HOOD_TOP_Y = 1.34; // Crown height of boxy front hood

const FIREWALL_Z = 0.8; // Front cabin bulkhead behind engine bay
const DASHBOARD_Z = 0.64; // Dashboard core Z (back = 0.81, front face = 0.47)
const DASH_FACE_Z = 0.47;
const WINDSHIELD_Z = 0.72; // Windshield frame base Z seated flush on cowl deck
const CABIN_BACK_Z = -0.34; // Solid rear partition wall & B-pillar plane
const REAR_TAIL_Z = -2.1; // Rear tailgate edge of open-top tourist passenger bay

const CABIN_ROOF_Y = 2.08; // Enclosed driver cabin roof bottom/center plane
const CAGE_TOP_Y = 2.04; // Open-top rear roll-cage perimeter top rail height

const PART_CATALOG: Record<string, InspectedPartInfo> = {
  chassis: {
    id: 'chassis',
    name: 'Heavy Steel Ladder Chassis & Leaf Springs',
    category: 'Undercarriage',
    description:
      'Riveted C-channel steel frame rails with dual solid axles, curved 7-blade elliptical leaf springs, rear mudflaps, and underbody exhaust.',
    specs: 'Wheelbase 2,740 mm · Clearance 320 mm · Solid Live Axles',
  },
  body: {
    id: 'body',
    name: 'Enclosed Driver Cabin & Folk-Art Coachwork',
    category: 'Coachwork',
    description:
      'Partitioned RHD driver cabin with solid roof overhang, bulkhead grille window, A-pillar looking-glass mirrors, flush split windshield, and Bangladeshi rickshaw art.',
    specs: 'Right-Hand Drive · Partitioned Cabin · 7-Slat Grille',
  },
  cage: {
    id: 'cage',
    name: 'Open-Top Tourist Roll Cage & Side Grab Rails',
    category: 'Superstructure',
    description:
      'Sturdy brushed dark-iron tubular side roll-cage with diagonal X-bracing welded directly into the cabin B-pillars, leaving the rear sky wide open.',
    specs: 'Open-Top Tourist Spec · Welded 38 mm Steel Tubing',
  },
  spareTire: {
    id: 'spareTire',
    name: 'Rear-Mounted Full-Size Off-Road Spare',
    category: 'Recovery Gear',
    description:
      'Bolted rear-left carrier bracket keeping both side folk-art banners ("চাঁদের গাড়ি - MARINE DRIVE") completely unobstructed.',
    specs: '7.50-16 Chunky Lug Tire · Heavy Steel Carrier',
  },
  wheels: {
    id: 'wheels',
    name: 'Chunky 3D-Tread Off-Road 4x4 Wheels',
    category: 'Running Gear',
    description:
      'Sculpted 3D tread lug blocks on matte rubber off-road tires with deep-dish steel rims, painted red/orange accent rings, and 6 hex lug nuts.',
    specs: 'Diameter 860 mm · 3D Circumferential Tread Blocks',
  },
  lighting: {
    id: 'lighting',
    name: 'Caged Halogen Headlamps & Fender Signals',
    category: 'Electrical',
    description:
      'Recessed chrome-bezel round headlamps shielded by black wire mesh stone guards, paired with glowing orange fender-top indicator lamps.',
    specs: '12V Halogen + Wire Stone Guards · Toggle via [L]',
  },
};

function tagPart(obj: THREE.Object3D, key: keyof typeof PART_CATALOG, bucket: THREE.Object3D[]) {
  const info = PART_CATALOG[key];
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.userData.partInfo = info;
      child.castShadow = true;
      child.receiveShadow = true;
      bucket.push(child);
    }
  });
}

/**
 * Helper to place a continuous steel tube strut connecting point A to point B cleanly.
 */
function createTubeStrut(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  radialSegments = 10,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegments);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Creates a chunky 3D off-road tire with visible physical 3D tread lug blocks around the circumference,
 * deep-dish steel rim, painted red/orange accent ring, and 6 central hex lug nuts.
 */
function createChunkyOffroadWheel(
  tireMat: THREE.MeshStandardMaterial,
  treadLugMat: THREE.MeshStandardMaterial,
  rimMat: THREE.MeshStandardMaterial,
  rimAccentMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const wheel = new THREE.Group();

  const rInner = 0.23;
  const rCarcass = WHEEL_RADIUS - 0.024; // 0.406 — 3D tread blocks protrude out to WHEEL_RADIUS (0.43)
  const halfW = 0.14;

  // Contoured matte rubber carcass via LatheGeometry (revolved around Y, rotated onto X axle)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rInner, -halfW * 0.78),
    new THREE.Vector2(rInner + 0.045, -halfW * 0.98),
    new THREE.Vector2(rCarcass - 0.035, -halfW),
    new THREE.Vector2(rCarcass, -halfW * 0.84),
    new THREE.Vector2(rCarcass, halfW * 0.84),
    new THREE.Vector2(rCarcass - 0.035, halfW),
    new THREE.Vector2(rInner + 0.045, halfW * 0.98),
    new THREE.Vector2(rInner, halfW * 0.78),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.name = 'Tire_Carcass';
  wheel.add(tireMesh);

  // Visible 3D chunky off-road tread lug blocks arrayed around full 360° circumference
  const lugCount = 20;
  const shoulderLugGeo = new THREE.BoxGeometry(0.115, 0.032, 0.068);
  const centerLugGeo = new THREE.BoxGeometry(0.09, 0.028, 0.056);

  for (let i = 0; i < lugCount; i++) {
    const angle = (i / lugCount) * Math.PI * 2;
    const halfStep = ((i + 0.5) / lugCount) * Math.PI * 2;

    // Left shoulder aggressive tread block
    const lugL = new THREE.Mesh(shoulderLugGeo, treadLugMat);
    const rLug = rCarcass + 0.011;
    lugL.position.set(0.072, Math.sin(angle) * rLug, Math.cos(angle) * rLug);
    lugL.rotation.x = -angle + Math.PI / 2;
    lugL.rotation.y = 0.22;
    wheel.add(lugL);

    // Staggered right shoulder tread block
    const lugR = new THREE.Mesh(shoulderLugGeo, treadLugMat);
    lugR.position.set(-0.072, Math.sin(halfStep) * rLug, Math.cos(halfStep) * rLug);
    lugR.rotation.x = -halfStep + Math.PI / 2;
    lugR.rotation.y = -0.22;
    wheel.add(lugR);

    // Alternating center traction block
    if (i % 2 === 0) {
      const lugC = new THREE.Mesh(centerLugGeo, treadLugMat);
      const midAngle = angle + Math.PI / lugCount;
      lugC.position.set(0, Math.sin(midAngle) * rLug, Math.cos(midAngle) * rLug);
      lugC.rotation.x = -midAngle + Math.PI / 2;
      wheel.add(lugC);
    }
  }

  // Deep-dish stamped steel rim barrel + recessed center web
  const rimBarrelGeo = new THREE.CylinderGeometry(rInner + 0.012, rInner + 0.012, halfW * 1.38, 22, 1, true);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimBarrel = new THREE.Mesh(rimBarrelGeo, rimMat);
  rimBarrel.name = 'Rim_DeepDish';
  wheel.add(rimBarrel);

  // Recessed steel center plate (set inward for authentic deep-dish look!)
  const rimPlateGeo = new THREE.CylinderGeometry(rInner + 0.006, rInner + 0.006, 0.035, 22);
  rimPlateGeo.rotateZ(Math.PI / 2);
  const rimPlate = new THREE.Mesh(rimPlateGeo, rimMat);
  rimPlate.position.x = 0.025;
  wheel.add(rimPlate);

  // Iconic red/orange painted outer & inner rim accent rings
  const accentRingGeo = new THREE.TorusGeometry(rInner - 0.02, 0.023, 10, 24);
  accentRingGeo.rotateY(Math.PI / 2);
  const outerAccent = new THREE.Mesh(accentRingGeo, rimAccentMat);
  outerAccent.position.x = halfW * 0.66;
  wheel.add(outerAccent);

  const innerAccent = new THREE.Mesh(accentRingGeo, rimAccentMat);
  innerAccent.position.x = -halfW * 0.66;
  wheel.add(innerAccent);

  // Central manual 4x4 locking hub + 6 hex lug nuts seated cleanly on the recessed plate
  const hubGeo = new THREE.CylinderGeometry(0.064, 0.078, halfW * 1.48, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, darkMetalMat);
  hubMesh.position.x = 0.02;
  wheel.add(hubMesh);

  const lugGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.036, 6);
  lugGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const lug = new THREE.Mesh(lugGeo, darkMetalMat);
    lug.position.set(0.056, Math.sin(ang) * 0.115, Math.cos(ang) * 0.115);
    wheel.add(lug);
  }

  return wheel;
}

/**
 * Creates a curved multi-leaf spring pack using ExtrudeGeometry.
 */
function createLeafSpringPack(mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-0.56, 0.09);
  shape.quadraticCurveTo(0, -0.07, 0.56, 0.09);
  shape.lineTo(0.56, 0.02);
  shape.quadraticCurveTo(0, -0.14, -0.56, 0.02);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

/**
 * Builds a single cushioned driver or front passenger seat with steel base pedestal bolted flat onto FLOOR_TOP_Y.
 */
function createFrontSeat(
  xPos: number,
  seatMat: THREE.Material,
  frameMat: THREE.Material,
): THREE.Group {
  const seat = new THREE.Group();
  const seatZ = -0.04;

  // Solid tubular steel seat pedestal frame resting directly on FLOOR_TOP_Y (zero floating!)
  const legHeight = 0.24;
  for (const [lx, lz] of [
    [-0.19, -0.17],
    [0.19, -0.17],
    [-0.19, 0.17],
    [0.19, 0.17],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.032, legHeight, 0.032), frameMat);
    leg.position.set(xPos + lx, FLOOR_TOP_Y + legHeight * 0.5, seatZ + lz);
    seat.add(leg);
  }
  // Base steel cross-runners sitting flat on floorboard
  for (const lx of [-0.19, 0.19]) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.38), frameMat);
    runner.position.set(xPos + lx, FLOOR_TOP_Y + 0.0125, seatZ);
    seat.add(runner);
  }

  // Cushioned seat base resting cleanly on top of the steel legs
  const cushionY = FLOOR_TOP_Y + legHeight + 0.055;
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.11, 0.46), seatMat);
  cushion.position.set(xPos, cushionY, seatZ);
  seat.add(cushion);

  // Side bolsters for realism
  for (const side of [-1, 1]) {
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.44), seatMat);
    bolster.position.set(xPos + side * 0.24, cushionY + 0.015, seatZ);
    seat.add(bolster);
  }

  // Recline steel backrest hinge brackets
  for (const side of [-1, 1]) {
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.05), frameMat);
    hinge.position.set(xPos + side * 0.23, cushionY + 0.08, seatZ - 0.19);
    seat.add(hinge);
  }

  // Contoured padded backrest clearing CABIN_BACK_Z (-0.34) cleanly
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.52, 0.1), seatMat);
  back.position.set(xPos, cushionY + 0.3, seatZ - 0.2);
  back.rotation.x = -0.11;
  seat.add(back);

  // Headrest posts + cushion
  for (const side of [-0.08, 0.08]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 8), frameMat);
    post.position.set(xPos + side, cushionY + 0.58, seatZ - 0.23);
    seat.add(post);
  }
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), seatMat);
  headrest.position.set(xPos, cushionY + 0.66, seatZ - 0.24);
  seat.add(headrest);

  return seat;
}

export function buildChanderGari(
  initialLivery: LiveryId,
  initialPlate: PlatePresetId,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): ChanderGariRig {
  const root = new THREE.Group();
  root.name = 'ChanderGari_Root';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'ChanderGari_SprungBody';
  root.add(bodyPivot);

  const inspectableMeshes: THREE.Object3D[] = [];

  // Procedural Rickshaw Folk-Art & Tire Textures
  let liveryBundle: LiveryTextureBundle = createLiveryTextures(
    initialLivery,
    initialPlate,
    maxAnisotropy,
  );
  const tireTex = createTireTreadTextures(maxAnisotropy);
  const shadowTex = createContactShadowTexture();

  const spec = LIVERY_SPECS[initialLivery];

  // ===========================================================================
  // CALIBRATED PBR MATERIALS
  // ===========================================================================
  // Semi-gloss painted body metal (roughness: 0.35, metalness: 0.25)
  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.bodyHex),
    roughness: 0.35,
    metalness: 0.25,
    clearcoat: 0.5,
    clearcoatRoughness: 0.26,
  });

  const sideFolkMat = new THREE.MeshPhysicalMaterial({
    map: liveryBundle.sidePanelMap,
    roughness: 0.35,
    metalness: 0.25,
    clearcoat: 0.48,
    clearcoatRoughness: 0.28,
  });

  const fenderFolkMat = new THREE.MeshPhysicalMaterial({
    map: liveryBundle.fenderMap,
    roughness: 0.35,
    metalness: 0.25,
    clearcoat: 0.45,
    clearcoatRoughness: 0.28,
  });

  const bumperStripeMat = new THREE.MeshStandardMaterial({
    map: liveryBundle.bumperMap,
    roughness: 0.46,
    metalness: 0.42,
  });

  const headerMat = new THREE.MeshStandardMaterial({
    map: liveryBundle.headerMap,
    roughness: 0.38,
    metalness: 0.2,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: liveryBundle.plateMap,
    roughness: 0.35,
    metalness: 0.15,
  });

  const trimPaintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.trimHex),
    roughness: 0.35,
    metalness: 0.22,
  });

  const accentPaintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentHex),
    roughness: 0.36,
    metalness: 0.2,
  });

  const roofPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.roofHex),
    roughness: 0.38,
    metalness: 0.25,
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
  });

  // Brushed / painted dark iron for chassis, roll cage, and heavy bumpers
  const chassisSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f22,
    roughness: 0.52,
    metalness: 0.68,
  });

  const cageIronMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.cageHex),
    roughness: 0.44,
    metalness: 0.72,
  });

  const darkBumperIronMat = new THREE.MeshStandardMaterial({
    color: 0x181d20,
    roughness: 0.46,
    metalness: 0.72,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe8eff2,
    roughness: 0.12,
    metalness: 0.95,
  });

  // Highly reflective silver looking-glass mirror surface
  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.95,
    roughness: 0.05,
  });

  const exhaustRustMat = new THREE.MeshStandardMaterial({
    color: 0x625147,
    roughness: 0.76,
    metalness: 0.56,
  });

  // Matte off-road rubber (roughness: 0.88)
  const tireMat = new THREE.MeshStandardMaterial({
    map: tireTex.map,
    bumpMap: tireTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.88,
    metalness: 0.04,
  });

  const treadLugMat = new THREE.MeshStandardMaterial({
    color: 0x222628,
    roughness: 0.88,
    metalness: 0.04,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x2c3438,
    roughness: 0.4,
    metalness: 0.68,
  });

  const rimAccentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.rimAccentHex),
    roughness: 0.35,
    metalness: 0.25,
  });

  const seatVinylMat = new THREE.MeshStandardMaterial({
    color: 0x3b261d,
    roughness: 0.76,
    metalness: 0.05,
  });

  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: 0x614228,
    roughness: 0.84,
    metalness: 0.04,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x16181a,
    roughness: 0.9,
    metalness: 0.03,
  });

  // Semi-transparent reflective automotive glass (exact spec!)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.35,
    roughness: 0.05,
    metalness: 0.1,
    reflectivity: 0.9,
    transmission: isSoftwareGl ? 0 : 0.68,
    ior: 1.52,
    thickness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const gaugeFaceMat = new THREE.MeshStandardMaterial({
    color: 0x12181c,
    emissive: 0x2a4540,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.1,
  });

  const headlightBulbs: THREE.MeshStandardMaterial[] = [];
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0x3a0606,
    emissiveIntensity: 0.6,
    roughness: 0.25,
    metalness: 0.1,
  });

  const amberSignalMat = new THREE.MeshStandardMaterial({
    color: 0xff8c1a,
    emissive: 0xb34d00,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.1,
  });

  // =========================================================================
  // 1. UNDERCARRIAGE: LADDER CHASSIS, LEAF SPRINGS, EXHAUST & MUDFLAPS
  // =========================================================================
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'Chassis_LadderFrame';
  bodyPivot.add(chassisGroup);

  const railGeo = new THREE.BoxGeometry(0.11, 0.13, 4.32);
  for (const sx of [-0.46, 0.46]) {
    const rail = new THREE.Mesh(railGeo, chassisSteelMat);
    rail.position.set(sx, CHASSIS_Y, 0.02);
    chassisGroup.add(rail);
  }
  // Structural crossmembers connecting rails
  for (const cz of [-2.08, -1.36, -0.34, 0.64, 1.38, 2.08]) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.09, 0.09), chassisSteelMat);
    cross.position.set(0, CHASSIS_Y, cz);
    chassisGroup.add(cross);
  }

  // Curved multi-leaf spring packs + shackles bolted to frame rails
  for (const sx of [-0.46, 0.46]) {
    for (const cz of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
      const spring = createLeafSpringPack(chassisSteelMat);
      spring.position.set(sx, CHASSIS_Y - 0.1, cz);
      chassisGroup.add(spring);

      for (const dz of [-0.52, 0.52]) {
        const shackle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.07), chassisSteelMat);
        shackle.position.set(sx, CHASSIS_Y - 0.04, cz + dz);
        chassisGroup.add(shackle);
      }
      // Center U-bolt axle clamp saddle
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.12), chassisSteelMat);
      saddle.position.set(sx, CHASSIS_Y - 0.13, cz);
      chassisGroup.add(saddle);
    }
  }

  // Diesel engine oil pan / transmission sump & rear fuel tank
  const sump = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.96), chassisSteelMat);
  sump.position.set(0, CHASSIS_Y - 0.08, 0.95);
  chassisGroup.add(sump);

  const fuelTank = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.62), chassisSteelMat);
  fuelTank.position.set(0, CHASSIS_Y - 0.08, -1.72);
  chassisGroup.add(fuelTank);

  // Underbody metallic exhaust pipe & cylindrical muffler
  const exhaustCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, CHASSIS_Y - 0.04, 0.96),
    new THREE.Vector3(-0.34, CHASSIS_Y - 0.12, 0.24),
    new THREE.Vector3(-0.38, CHASSIS_Y - 0.11, -0.85),
    new THREE.Vector3(-0.44, CHASSIS_Y - 0.1, -1.86),
    new THREE.Vector3(-0.56, CHASSIS_Y - 0.12, -2.16),
  ]);
  const exhaustPipe = new THREE.Mesh(
    new THREE.TubeGeometry(exhaustCurve, 24, 0.032, 10, false),
    exhaustRustMat,
  );
  chassisGroup.add(exhaustPipe);

  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.54, 14), exhaustRustMat);
  muffler.rotation.x = Math.PI / 2;
  muffler.position.set(-0.38, CHASSIS_Y - 0.11, -0.78);
  chassisGroup.add(muffler);

  // Rubber mudflaps bolted solidly well behind both rear wheels so 3D tire treads never clip
  for (const sx of [-HALF_TRACK, HALF_TRACK]) {
    const flapBracket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.08), chassisSteelMat);
    flapBracket.position.set(sx, FLOOR_Y - 0.01, -1.99);
    chassisGroup.add(flapBracket);

    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.026), rubberMat);
    flap.position.set(sx, FLOOR_Y - 0.2, -2.02);
    flap.rotation.x = 0.09;
    chassisGroup.add(flap);
  }

  tagPart(chassisGroup, 'chassis', inspectableMeshes);

  // =========================================================================
  // 2. SOLID FRONT & REAR AXLES (Unsprung — articulate dynamically with wheels)
  // =========================================================================
  const frontAxleGroup = new THREE.Group();
  frontAxleGroup.name = 'Axle_Front';
  frontAxleGroup.position.set(0, WHEEL_RADIUS, FRONT_AXLE_Z);
  root.add(frontAxleGroup);

  const rearAxleGroup = new THREE.Group();
  rearAxleGroup.name = 'Axle_Rear';
  rearAxleGroup.position.set(0, WHEEL_RADIUS, REAR_AXLE_Z);
  root.add(rearAxleGroup);

  const axleTubeGeo = new THREE.CylinderGeometry(0.056, 0.056, HALF_TRACK * 1.94, 12);
  axleTubeGeo.rotateZ(Math.PI / 2);

  for (const [axle, offsetDiff] of [
    [frontAxleGroup, 0.14],
    [rearAxleGroup, -0.06],
  ] as const) {
    const tube = new THREE.Mesh(axleTubeGeo, chassisSteelMat);
    axle.add(tube);

    const diffHousing = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 12), chassisSteelMat);
    diffHousing.position.set(offsetDiff, 0, 0);
    diffHousing.scale.set(0.95, 1.0, 1.15);
    axle.add(diffHousing);

    tagPart(axle, 'chassis', inspectableMeshes);
  }

  // Front steering tie-rod connecting knuckles
  const tieRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, HALF_TRACK * 1.74, 8).rotateZ(Math.PI / 2),
    chassisSteelMat,
  );
  tieRod.position.set(0, -0.04, 0.09);
  frontAxleGroup.add(tieRod);

  // =========================================================================
  // 3. FOUR CHUNKY 3D-TREAD OFF-ROAD WHEELS (FL, FR, RL, RR)
  // =========================================================================
  const makeWheelRig = (name: string, x: number, z: number): WheelRig => {
    const steerPivot = new THREE.Group();
    steerPivot.name = name;
    steerPivot.position.set(x, WHEEL_RADIUS, z);
    root.add(steerPivot);

    const spinGroup = new THREE.Group();
    spinGroup.name = `${name}_Spin`;
    const mesh = createChunkyOffroadWheel(
      tireMat,
      treadLugMat,
      rimMat,
      rimAccentMat,
      chassisSteelMat,
    );
    if (x < 0) mesh.rotation.y = Math.PI;
    spinGroup.add(mesh);
    steerPivot.add(spinGroup);

    tagPart(steerPivot, 'wheels', inspectableMeshes);
    return {
      name,
      mountPoint: new THREE.Vector3(x, WHEEL_RADIUS, z),
      steerPivot,
      spinGroup,
    };
  };

  const wheels = {
    fl: makeWheelRig('Wheel_FL', HALF_TRACK, FRONT_AXLE_Z),
    fr: makeWheelRig('Wheel_FR', -HALF_TRACK, FRONT_AXLE_Z),
    rl: makeWheelRig('Wheel_RL', HALF_TRACK, REAR_AXLE_Z),
    rr: makeWheelRig('Wheel_RR', -HALF_TRACK, REAR_AXLE_Z),
  };

  // =========================================================================
  // 4. BODY SHELL, FRONT END, ENCLOSED DRIVER CABIN & OPEN REAR BED
  // =========================================================================
  const bodyShellGroup = new THREE.Group();
  bodyShellGroup.name = 'Body_Shell';
  bodyPivot.add(bodyShellGroup);

  // 4a. Classic Boxy Jeep Hood & 7-Slat Vertical Front Grille
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(-0.56, 0);
  hoodShape.lineTo(0.56, 0);
  hoodShape.lineTo(0.54, 0.34);
  hoodShape.quadraticCurveTo(0.51, 0.44, 0.36, 0.46);
  hoodShape.lineTo(-0.36, 0.46);
  hoodShape.quadraticCurveTo(-0.51, 0.44, -0.54, 0.34);
  hoodShape.closePath();

  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
    depth: 1.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  const hoodMesh = new THREE.Mesh(hoodGeo, bodyPaintMat);
  hoodMesh.position.set(0, HOOD_TOP_Y - 0.48, FIREWALL_Z - 0.02);
  hoodMesh.name = 'Hood_Bonnet';
  bodyShellGroup.add(hoodMesh);

  // Hood center spine trim + red hood latch + chrome side clasps
  const hoodTrim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 1.14), trimPaintMat);
  hoodTrim.position.set(0, HOOD_TOP_Y + 0.01, 1.38);
  bodyShellGroup.add(hoodTrim);

  const hoodLatch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.06), accentPaintMat);
  hoodLatch.position.set(0, HOOD_TOP_Y - 0.08, 2.02);
  bodyShellGroup.add(hoodLatch);

  for (const sx of [-0.57, 0.57]) {
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.05), chromeMat);
    clasp.position.set(sx, 1.08, 1.82);
    bodyShellGroup.add(clasp);
  }

  // 7-Slat Vertical Front Grille Nose
  const grilleFace = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.64, 0.09), bodyPaintMat);
  grilleFace.position.set(0, 0.99, 1.98);
  grilleFace.name = 'Front_Grille_Surround';
  bodyShellGroup.add(grilleFace);

  const radCore = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.04), chassisSteelMat);
  radCore.position.set(0, 0.99, 2.01);
  bodyShellGroup.add(radCore);

  for (let i = -3; i <= 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.48, 0.06), bodyPaintMat);
    slat.position.set(i * 0.078, 0.99, 2.03);
    bodyShellGroup.add(slat);
  }

  const grilleLowerTrim = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.05), trimPaintMat);
  grilleLowerTrim.position.set(0, 0.68, 2.02);
  bodyShellGroup.add(grilleLowerTrim);

  // 4b. Symmetrical Flat-Top Front Fenders + Glowing Orange Fender Indicator Lights
  // Centered extrusion depth so left (+X) and right (-X) fenders are exact mirror images
  // spanning flush from the hood side (|x| = 0.56) cleanly to the outer front tire edge (|x| = 1.00)
  const fenderShape = new THREE.Shape();
  fenderShape.moveTo(0, 0);
  fenderShape.lineTo(0.86, 0);
  fenderShape.lineTo(1.08, -0.22);
  fenderShape.lineTo(1.08, -0.32);
  fenderShape.lineTo(0.82, -0.09);
  fenderShape.lineTo(0.14, -0.09);
  fenderShape.lineTo(0, -0.44);
  fenderShape.closePath();

  const fenderGeo = new THREE.ExtrudeGeometry(fenderShape, {
    depth: 0.41,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  // Center extrusion depth around local z = 0 before rotating so x spans exactly [-0.22, +0.22] around center
  fenderGeo.translate(0, 0, -0.205);

  for (const side of [-1, 1]) {
    const fender = new THREE.Mesh(fenderGeo, fenderFolkMat);
    fender.rotation.y = -Math.PI / 2;
    fender.position.set(side * 0.78, 1.06, 0.84);
    fender.name = side > 0 ? 'Fender_FL' : 'Fender_FR';
    bodyShellGroup.add(fender);

    const fenderTop = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.024, 0.86), fenderFolkMat);
    fenderTop.position.set(side * 0.78, 1.074, 1.27);
    bodyShellGroup.add(fenderTop);

    const fenderLip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.048, 0.88), trimPaintMat);
    fenderLip.position.set(side * 1.005, 1.045, 1.28);
    bodyShellGroup.add(fenderLip);

    // Small glowing orange indicator pod bolted flush onto top-front of each front fender
    const indBase = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.032, 0.095), darkBumperIronMat);
    indBase.position.set(side * 0.84, 1.096, 1.62);
    bodyShellGroup.add(indBase);

    const indLens = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.078), amberSignalMat);
    indLens.position.set(side * 0.84, 1.121, 1.62);
    bodyShellGroup.add(indLens);
  }

  // 4c. Heavy-Duty Black Steel Front Bumper, Mounting Gussets, Tow Hooks & Bengali Plate
  // Solid gusset arms bolting the front bumper straight into the ladder chassis rails
  for (const sx of [-0.46, 0.46]) {
    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.24), darkBumperIronMat);
    gusset.position.set(sx, CHASSIS_Y + 0.02, 2.11);
    bodyShellGroup.add(gusset);
  }

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.16, 0.15), darkBumperIronMat);
  frontBumper.position.set(0, CHASSIS_Y + 0.04, 2.24);
  frontBumper.name = 'Front_Bumper';
  bodyShellGroup.add(frontBumper);

  // Decorative folk-art accent face plate bolted onto bumper front
  const bumperFolkFace = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.11, 0.02), bumperStripeMat);
  bumperFolkFace.position.set(0, CHASSIS_Y + 0.04, 2.316);
  bodyShellGroup.add(bumperFolkFace);

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.155, 0.024), plateMat);
  frontPlate.position.set(0, CHASSIS_Y + 0.04, 2.332);
  frontPlate.name = 'Front_License_Plate';
  bodyShellGroup.add(frontPlate);

  // Forged heavy-duty front tow hooks bolted onto bumper top/front above the frame rails
  for (const sx of [-0.46, 0.46]) {
    const hookBase = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.11), darkBumperIronMat);
    hookBase.position.set(sx, CHASSIS_Y + 0.13, 2.24);
    bodyShellGroup.add(hookBase);

    const towHook = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.016, 8, 16, Math.PI * 1.45), darkBumperIronMat);
    towHook.rotation.y = Math.PI / 2;
    towHook.rotation.z = -0.35;
    towHook.position.set(sx, CHASSIS_Y + 0.16, 2.28);
    bodyShellGroup.add(towHook);
  }

  // 4d. Continuous Floorpan (notched cleanly inboard between rear wheel wells), Firewall, Cowl & Side Walls
  const ARCH_TOP_Y = 1.03; // Leaves 16.7 cm clean suspension gap above rear 3D tire tread top (0.863 m)
  const ARCH_Z_FRONT_BOT = REAR_AXLE_Z + 0.56; // -0.80 m
  const ARCH_Z_FRONT_TOP = REAR_AXLE_Z + 0.44; // -0.92 m
  const ARCH_Z_REAR_TOP = REAR_AXLE_Z - 0.44; // -1.80 m
  const ARCH_Z_REAR_BOT = REAR_AXLE_Z - 0.56; // -1.92 m
  const WHEEL_WELL_INNER_X = 0.635; // 6 cm lateral inboard clearance from rear tire inner edge (0.695 m)

  // Front + cabin floorboard (full width ahead of rear wheel wells)
  const frontFloorLen = FIREWALL_Z - ARCH_Z_FRONT_BOT; // 1.60 m
  const floorPanFront = new THREE.Mesh(new THREE.BoxGeometry(1.58, FLOOR_H, frontFloorLen), woodDeckMat);
  floorPanFront.position.set(0, FLOOR_Y, (FIREWALL_Z + ARCH_Z_FRONT_BOT) * 0.5);
  floorPanFront.name = 'Floorboard';
  bodyShellGroup.add(floorPanFront);

  // Center aisle floorboard passing cleanly between the recessed rear wheel wells (|x| <= 0.635)
  const midFloorLen = ARCH_Z_FRONT_BOT - ARCH_Z_REAR_BOT; // 1.12 m
  const floorPanMid = new THREE.Mesh(
    new THREE.BoxGeometry(WHEEL_WELL_INNER_X * 2, FLOOR_H, midFloorLen),
    woodDeckMat,
  );
  floorPanMid.position.set(0, FLOOR_Y, (ARCH_Z_FRONT_BOT + ARCH_Z_REAR_BOT) * 0.5);
  bodyShellGroup.add(floorPanMid);

  // Rear tail floorboard behind the rear wheel wells
  const rearFloorLen = ARCH_Z_REAR_BOT - REAR_TAIL_Z; // 0.18 m
  const floorPanRear = new THREE.Mesh(new THREE.BoxGeometry(1.58, FLOOR_H, rearFloorLen), woodDeckMat);
  floorPanRear.position.set(0, FLOOR_Y, (ARCH_Z_REAR_BOT + REAR_TAIL_Z) * 0.5);
  bodyShellGroup.add(floorPanRear);

  // Firewall connecting floorpan cleanly up to cowl deck
  const firewallH = BELTLINE_Y - FLOOR_Y + 0.04;
  const firewall = new THREE.Mesh(new THREE.BoxGeometry(1.6, firewallH, 0.1), bodyPaintMat);
  firewall.position.set(0, FLOOR_Y + firewallH * 0.5 - 0.02, FIREWALL_Z);
  bodyShellGroup.add(firewall);

  // Solid painted cowl top deck bridging hood rear, firewall, dashboard top, and cowl cheeks (zero gap!)
  const cowlDeck = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.08, 0.36), bodyPaintMat);
  cowlDeck.position.set(0, BELTLINE_Y, 0.66);
  cowlDeck.name = 'Cowl_Top_Deck';
  bodyShellGroup.add(cowlDeck);

  // Side walls: front cowl cheeks, cab doorway step sills, and sculpted rear folk-art tub walls with wheel arches
  const wallH = BELTLINE_Y - FLOOR_Y; // 0.655 m
  const wallBotY = FLOOR_Y - 0.02; // 0.645 m
  const wallTopY = BELTLINE_Y + 0.02; // 1.34 m
  const totalWallH = wallTopY - wallBotY;
  const rearWallLen = CABIN_BACK_Z - REAR_TAIL_Z; // 1.76 m

  // Build sculpted rear side wall geometry with authentic trapezoidal wheel arch cutout & planar UVs
  const rearPanelShape = new THREE.Shape();
  rearPanelShape.moveTo(REAR_TAIL_Z, wallBotY);
  rearPanelShape.lineTo(ARCH_Z_REAR_BOT, wallBotY);
  rearPanelShape.lineTo(ARCH_Z_REAR_TOP, ARCH_TOP_Y);
  rearPanelShape.lineTo(ARCH_Z_FRONT_TOP, ARCH_TOP_Y);
  rearPanelShape.lineTo(ARCH_Z_FRONT_BOT, wallBotY);
  rearPanelShape.lineTo(CABIN_BACK_Z, wallBotY);
  rearPanelShape.lineTo(CABIN_BACK_Z, wallTopY);
  rearPanelShape.lineTo(REAR_TAIL_Z, wallTopY);
  rearPanelShape.closePath();

  const createRearPanelGeo = (side: number): THREE.ExtrudeGeometry => {
    const geo = new THREE.ExtrudeGeometry(rearPanelShape, {
      depth: 0.1,
      bevelEnabled: false,
    });
    geo.translate(0, 0, -0.05);

    // Assign crisp planar UVs so "চাঁদের গাড়ি - MARINE DRIVE" reads left-to-right on BOTH sides cleanly
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const zCoord = pos.getX(i);
      const yCoord = pos.getY(i);
      const u =
        side > 0
          ? (CABIN_BACK_Z - zCoord) / rearWallLen
          : (zCoord - REAR_TAIL_Z) / rearWallLen;
      const v = (yCoord - wallBotY) / totalWallH;
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;

    // Map local X -> World +Z, local Y -> World +Y, local Z -> World -X (centered at 0)
    geo.rotateY(-Math.PI / 2);
    return geo;
  };

  for (const side of [-1, 1]) {
    // Front cowl side cheek
    const cowlSide = new THREE.Mesh(new THREE.BoxGeometry(0.09, wallH + 0.03, 0.38), sideFolkMat);
    cowlSide.position.set(side * BODY_HALF_W, FLOOR_Y + wallH * 0.5, 0.64);
    bodyShellGroup.add(cowlSide);

    // Lower doorstep sill threshold beneath the front cabin door
    const doorSill = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.82), bodyPaintMat);
    doorSill.position.set(side * BODY_HALF_W, FLOOR_Y + 0.06, 0.055);
    bodyShellGroup.add(doorSill);

    // =========================================================================
    // SYMMETRICAL FRONT CABIN HALF-DOOR (Fits flush between cowl & B-pillar)
    // =========================================================================
    const doorZFront = 0.445; // Flush against cowl cheek rear edge (0.45) with crisp shut-line
    const doorZRear = -0.335; // Flush against B-pillar / rear panel edge (-0.34)
    const doorLen = doorZFront - doorZRear; // 0.78 m
    const doorCenterZ = (doorZFront + doorZRear) * 0.5; // +0.055 m
    const doorBotY = FLOOR_Y + 0.13; // 0.795 m — overlaps sill threshold cleanly
    const doorTopY = BELTLINE_Y + 0.01; // 1.33 m — flush with cowl & rear tub beltline
    const doorH = doorTopY - doorBotY; // 0.535 m
    const doorCenterY = (doorBotY + doorTopY) * 0.5;

    const cabinDoorGroup = new THREE.Group();
    cabinDoorGroup.name = side > 0 ? 'Cabin_Door_Left' : 'Cabin_Door_Right';
    bodyShellGroup.add(cabinDoorGroup);

    // Main teal painted outer/inner door slab flush with BODY_HALF_W (|x| in [0.755, 0.835], 10.5 cm clear of seats!)
    const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH, doorLen), bodyPaintMat);
    doorSlab.position.set(side * (BODY_HALF_W + 0.005), doorCenterY, doorCenterZ);
    cabinDoorGroup.add(doorSlab);

    // Crisp recessed dark shut-line seam strips framing front, rear & bottom edges of door
    for (const seamZ of [doorZFront + 0.002, doorZRear - 0.002]) {
      const vSeam = new THREE.Mesh(new THREE.BoxGeometry(0.084, doorH, 0.01), darkBumperIronMat);
      vSeam.position.set(side * (BODY_HALF_W + 0.004), doorCenterY, seamZ);
      cabinDoorGroup.add(vSeam);
    }
    const botSeam = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.012, doorLen), darkBumperIronMat);
    botSeam.position.set(side * (BODY_HALF_W + 0.004), doorBotY, doorCenterZ);
    cabinDoorGroup.add(botSeam);

    // Padded black top door sill armrest capping the half-door cleanly
    const doorArmrest = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.028, doorLen + 0.01), rubberMat);
    doorArmrest.position.set(side * (BODY_HALF_W + 0.003), doorTopY + 0.012, doorCenterZ);
    cabinDoorGroup.add(doorArmrest);

    // Yellow decorative beltline & lower trim moldings matching the Chander Gari folk-art livery
    const doorOuterX = side * (BODY_HALF_W + 0.048);
    const doorUpperTrim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.032, doorLen - 0.03), trimPaintMat);
    doorUpperTrim.position.set(doorOuterX, doorTopY - 0.045, doorCenterZ);
    cabinDoorGroup.add(doorUpperTrim);

    const doorLowerTrim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.028, doorLen - 0.03), trimPaintMat);
    doorLowerTrim.position.set(doorOuterX, doorBotY + 0.045, doorCenterZ);
    cabinDoorGroup.add(doorLowerTrim);

    // Accent center pinstripe between upper & lower yellow trims
    const doorAccentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.018, doorLen - 0.08), accentPaintMat);
    doorAccentStripe.position.set(doorOuterX, doorCenterY - 0.01, doorCenterZ);
    cabinDoorGroup.add(doorAccentStripe);

    // Two visible heavy-duty exterior door hinges bolted along the front cowl edge
    for (const hy of [doorBotY + 0.11, doorTopY - 0.11]) {
      const hingeLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.056, 0.085), darkBumperIronMat);
      hingeLeaf.position.set(side * (BODY_HALF_W + 0.052), hy, doorZFront + 0.004);
      cabinDoorGroup.add(hingeLeaf);

      const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.068, 10), chromeMat);
      hingePin.position.set(side * (BODY_HALF_W + 0.062), hy, doorZFront + 0.004);
      cabinDoorGroup.add(hingePin);
    }

    // Black exterior pull door handle + latch keyhole near the rear B-pillar edge
    const handleZ = doorZRear + 0.12;
    const handleY = doorTopY - 0.14;
    const handlePlate = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.042, 0.145), darkBumperIronMat);
    handlePlate.position.set(side * (BODY_HALF_W + 0.05), handleY, handleZ);
    cabinDoorGroup.add(handlePlate);

    const handleGrip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.12), darkBumperIronMat);
    handleGrip.position.set(side * (BODY_HALF_W + 0.072), handleY, handleZ);
    cabinDoorGroup.add(handleGrip);

    for (const dz of [-0.048, 0.048]) {
      const standoff = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.02), darkBumperIronMat);
      standoff.position.set(side * (BODY_HALF_W + 0.061), handleY, handleZ + dz);
      cabinDoorGroup.add(standoff);
    }

    const lockCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 10), chromeMat);
    lockCylinder.rotation.z = Math.PI / 2;
    lockCylinder.position.set(side * (BODY_HALF_W + 0.056), handleY - 0.048, handleZ - 0.015);
    cabinDoorGroup.add(lockCylinder);

    // Interior door grab pull on inner door skin (well clear of seats)
    const innerPull = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.16), darkBumperIronMat);
    innerPull.position.set(side * (BODY_HALF_W - 0.042), doorTopY - 0.15, doorCenterZ + 0.06);
    cabinDoorGroup.add(innerPull);

    // =========================================================================
    // ANCHORED SIDE STEP RUNNING BOARD (Zero Floating Gap — Dual L-Brackets!)
    // =========================================================================
    const sideStepY = 0.48; // Natural 4x4 step height directly below door threshold (0.645 m)
    const sideStepX = side * 0.9; // |x| in [0.795, 1.005] — tucks under sill & aligns with fender edge
    const sideStepLen = 0.82; // Directly spans under cabin doorway [-0.355, +0.465]

    const stepBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.21, 0.038, sideStepLen),
      darkBumperIronMat,
    );
    stepBar.position.set(sideStepX, sideStepY, doorCenterZ);
    stepBar.name = side > 0 ? 'Side_Step_Left' : 'Side_Step_Right';
    bodyShellGroup.add(stepBar);

    // Non-slip dark rubber tread ribs bolted onto top surface of running board
    for (const dx of [-0.045, 0.015, 0.068]) {
      const treadRib = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.01, sideStepLen - 0.06),
        rubberMat,
      );
      treadRib.position.set(sideStepX + side * dx, sideStepY + 0.022, doorCenterZ);
      bodyShellGroup.add(treadRib);
    }

    // Two heavy black steel L-shaped mounting brackets/hangers per step solidly connecting
    // the running board underside to BOTH the cabin floor/door sill AND the ladder chassis rail!
    for (const bz of [doorCenterZ - 0.27, doorCenterZ + 0.27]) {
      // 1) Vertical L-bracket hanger leg bolted directly into underside of door sill & floorboard
      const hangerTopY = FLOOR_Y + 0.01; // Embeds solidly into floor/sill underside (0.625..0.675)
      const hangerBotY = sideStepY - 0.022; // Meets underside of running board cleanly
      const hangerH = hangerTopY - hangerBotY;
      const vertLeg = new THREE.Mesh(
        new THREE.BoxGeometry(0.042, hangerH, 0.056),
        darkBumperIronMat,
      );
      vertLeg.position.set(side * 0.785, (hangerTopY + hangerBotY) * 0.5, bz);
      bodyShellGroup.add(vertLeg);

      // 2) Horizontal L-bracket outer cradle arm supporting the full width of the running board
      const cradleArm = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.032, 0.056),
        darkBumperIronMat,
      );
      cradleArm.position.set(side * 0.885, sideStepY - 0.028, bz);
      bodyShellGroup.add(cradleArm);

      // 3) Horizontal inner outrigger bar tying the vertical hanger straight into the steel chassis rail (|x| = 0.46)
      const frameTie = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.044, 0.056),
        darkBumperIronMat,
      );
      frameTie.position.set(side * 0.62, CHASSIS_Y + 0.02, bz);
      bodyShellGroup.add(frameTie);

      // 4) Diagonal tubular steel chassis-to-step gusset strut for authentic 4x4 structural rigidity
      const gussetStrut = createTubeStrut(
        new THREE.Vector3(side * 0.47, CHASSIS_Y - 0.03, bz),
        new THREE.Vector3(side * 0.84, sideStepY - 0.024, bz),
        0.016,
        darkBumperIronMat,
        8,
      );
      bodyShellGroup.add(gussetStrut);
    }

    // Sculpted Rear Passenger Bay Folk-Art Wall with Clean Wheel Arch Cutout
    const rearWall = new THREE.Mesh(createRearPanelGeo(side), sideFolkMat);
    rearWall.position.set(side * BODY_HALF_W, 0, 0);
    rearWall.name = side > 0 ? 'Rear_Panel_Left' : 'Rear_Panel_Right';
    bodyShellGroup.add(rearWall);

    // Recessed Dark Steel Inner Wheel Well Tub (clears rear tire on all sides with zero body clipping!)
    const wellWallH = ARCH_TOP_Y - FLOOR_Y + 0.02;
    const wellInnerWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, wellWallH, ARCH_Z_FRONT_BOT - ARCH_Z_REAR_BOT),
      chassisSteelMat,
    );
    wellInnerWall.position.set(
      side * WHEEL_WELL_INNER_X,
      FLOOR_Y + wellWallH * 0.5 - 0.01,
      REAR_AXLE_Z,
    );
    wellInnerWall.name = side > 0 ? 'WheelWell_Inner_Left' : 'WheelWell_Inner_Right';
    bodyShellGroup.add(wellInnerWall);

    const wellDepthX = BODY_HALF_W - WHEEL_WELL_INNER_X + 0.04;
    const wellMidX = side * ((BODY_HALF_W + WHEEL_WELL_INNER_X) * 0.5);

    const wellCeiling = new THREE.Mesh(
      new THREE.BoxGeometry(wellDepthX, 0.03, ARCH_Z_FRONT_TOP - ARCH_Z_REAR_TOP + 0.04),
      chassisSteelMat,
    );
    wellCeiling.position.set(wellMidX, ARCH_TOP_Y - 0.005, REAR_AXLE_Z);
    bodyShellGroup.add(wellCeiling);

    // Front & rear angled wheel-well closing bulkheads matching the trapezoid arch cutout
    const slopeDz = ARCH_Z_FRONT_BOT - ARCH_Z_FRONT_TOP; // 0.12 m
    const slopeDy = ARCH_TOP_Y - wallBotY; // 0.385 m
    const slopeLen = Math.hypot(slopeDz, slopeDy);
    const slopeAngle = Math.atan2(slopeDz, slopeDy);

    const frontWellSlope = new THREE.Mesh(
      new THREE.BoxGeometry(wellDepthX, slopeLen, 0.03),
      chassisSteelMat,
    );
    frontWellSlope.position.set(
      wellMidX,
      (ARCH_TOP_Y + wallBotY) * 0.5,
      (ARCH_Z_FRONT_BOT + ARCH_Z_FRONT_TOP) * 0.5,
    );
    frontWellSlope.rotation.x = -slopeAngle;
    bodyShellGroup.add(frontWellSlope);

    const rearWellSlope = new THREE.Mesh(
      new THREE.BoxGeometry(wellDepthX, slopeLen, 0.03),
      chassisSteelMat,
    );
    rearWellSlope.position.set(
      wellMidX,
      (ARCH_TOP_Y + wallBotY) * 0.5,
      (ARCH_Z_REAR_BOT + ARCH_Z_REAR_TOP) * 0.5,
    );
    rearWellSlope.rotation.x = slopeAngle;
    bodyShellGroup.add(rearWellSlope);

    // Horizontal Outer Rear Fender Flare & Yellow Eyebrow Trim sitting cleanly ABOVE the rear tire
    const flareCenterX = side * 0.905;
    const rearArchTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.92), bodyPaintMat);
    rearArchTop.position.set(flareCenterX, ARCH_TOP_Y + 0.02, REAR_AXLE_Z);
    bodyShellGroup.add(rearArchTop);

    const rearArchTrim = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.046, 0.94), trimPaintMat);
    rearArchTrim.position.set(side * 1.015, ARCH_TOP_Y + 0.015, REAR_AXLE_Z);
    bodyShellGroup.add(rearArchTrim);

    // Angled front & rear fender flare cheeks framing the upper rear arch cleanly
    for (const dir of [-1, 1]) {
      const zBot = dir > 0 ? ARCH_Z_FRONT_BOT : ARCH_Z_REAR_BOT;
      const zTop = dir > 0 ? ARCH_Z_FRONT_TOP : ARCH_Z_REAR_TOP;
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.21, slopeLen * 0.62, 0.045), bodyPaintMat);
      cheek.position.set(
        flareCenterX,
        ARCH_TOP_Y - slopeDy * 0.28,
        zTop + (zBot - zTop) * 0.3,
      );
      cheek.rotation.x = -dir * slopeAngle;
      bodyShellGroup.add(cheek);

      const cheekTrim = new THREE.Mesh(new THREE.BoxGeometry(0.036, slopeLen * 0.64, 0.048), trimPaintMat);
      cheekTrim.position.set(
        side * 1.015,
        ARCH_TOP_Y - slopeDy * 0.28,
        zTop + (zBot - zTop) * 0.3,
      );
      cheekTrim.rotation.x = -dir * slopeAngle;
      bodyShellGroup.add(cheekTrim);
    }
  }

  // Rear tailgate lower skirt, dark steel rear bumper, rear entry step & tail lamps
  const rearSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.34, 0.09), bodyPaintMat);
  rearSkirt.position.set(0, FLOOR_Y + 0.14, REAR_TAIL_Z + 0.03);
  bodyShellGroup.add(rearSkirt);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.13, 0.14), darkBumperIronMat);
  rearBumper.position.set(0, CHASSIS_Y + 0.02, REAR_TAIL_Z - 0.05);
  bodyShellGroup.add(rearBumper);

  // Rear Bengali license plate positioned neatly on the rear-right side clear of the rear-left spare tire
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.02), plateMat);
  rearPlate.position.set(-0.34, FLOOR_Y + 0.16, REAR_TAIL_Z - 0.025);
  bodyShellGroup.add(rearPlate);

  // Rear Metal Entry Step (Footboard) solidly hung by two vertical steel hanger straps from rear bumper!
  const stepCenterX = -0.32;
  const stepY = 0.4;
  const stepZ = REAR_TAIL_Z - 0.21;
  const rearStepBoard = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.045, 0.24), darkBumperIronMat);
  rearStepBoard.position.set(stepCenterX, stepY, stepZ);
  rearStepBoard.name = 'Rear_Entry_Footboard';
  bodyShellGroup.add(rearStepBoard);

  // Yellow safety grip stripe on edge of rear entry footboard
  const stepEdgeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.047, 0.022), trimPaintMat);
  stepEdgeTrim.position.set(stepCenterX, stepY, stepZ - 0.115);
  bodyShellGroup.add(stepEdgeTrim);

  // Twin steel mounting hanger brackets bolting the entry step directly to the rear bumper/frame (zero floating!)
  for (const dx of [-0.3, 0.3]) {
    const hanger = createTubeStrut(
      new THREE.Vector3(stepCenterX + dx, stepY + 0.01, stepZ + 0.08),
      new THREE.Vector3(stepCenterX + dx, CHASSIS_Y + 0.02, REAR_TAIL_Z - 0.05),
      0.018,
      darkBumperIronMat,
    );
    bodyShellGroup.add(hanger);
  }

  for (const sx of [-0.68, 0.68]) {
    const tailBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14), chromeMat);
    tailBezel.rotation.x = Math.PI / 2;
    tailBezel.position.set(sx, FLOOR_Y + 0.18, REAR_TAIL_Z - 0.02);
    bodyShellGroup.add(tailBezel);

    const tailLens = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.05, 14), brakeLightMat);
    tailLens.rotation.x = Math.PI / 2;
    tailLens.position.set(sx, FLOOR_Y + 0.18, REAR_TAIL_Z - 0.03);
    bodyShellGroup.add(tailLens);
  }

  // =========================================================================
  // 4e. ENCLOSED DRIVER'S CABIN: SOLID BULKHEAD PARTITION, B-PILLARS & CABIN ROOF
  // =========================================================================
  // 1) Solid Lower Rear Partition Wall (FLOOR_TOP_Y up to BELTLINE_Y at CABIN_BACK_Z)
  const lowerBulkheadH = BELTLINE_Y - FLOOR_Y + 0.04;
  const lowerBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.58, lowerBulkheadH, 0.09), bodyPaintMat);
  lowerBulkhead.position.set(0, FLOOR_Y + lowerBulkheadH * 0.5, CABIN_BACK_Z);
  lowerBulkhead.name = 'Cabin_Partition_Lower';
  bodyShellGroup.add(lowerBulkhead);

  // Yellow decorative trim band across rear side of partition wall
  const bulkheadTrim = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.05, 0.105), trimPaintMat);
  bulkheadTrim.position.set(0, BELTLINE_Y - 0.03, CABIN_BACK_Z);
  bodyShellGroup.add(bulkheadTrim);

  // 2) Sturdy B-Pillars integrated into the Rear Partition Wall (BELTLINE_Y up to CABIN_ROOF_Y)
  const upperBulkheadH = CABIN_ROOF_Y - BELTLINE_Y + 0.04;
  const upperBulkheadCenterY = BELTLINE_Y + upperBulkheadH * 0.5 - 0.02;

  for (const side of [-1, 1]) {
    // Outer wide B-pillar panel forming the side edges of the rectangular rear cabin window cutout
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.27, upperBulkheadH, 0.095), bodyPaintMat);
    bPillar.position.set(side * 0.665, upperBulkheadCenterY, CABIN_BACK_Z);
    bPillar.name = side > 0 ? 'B_Pillar_Left' : 'B_Pillar_Right';
    bodyShellGroup.add(bPillar);
  }

  // Top header panel of the rear partition above the window cutout
  const partitionTopHeader = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 0.095), bodyPaintMat);
  partitionTopHeader.position.set(0, CABIN_ROOF_Y - 0.06, CABIN_BACK_Z);
  bodyShellGroup.add(partitionTopHeader);

  // Bottom sill below the rear partition window cutout
  const partitionWindowSill = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.12, 0.095), bodyPaintMat);
  partitionWindowSill.position.set(0, BELTLINE_Y + 0.06, CABIN_BACK_Z);
  bodyShellGroup.add(partitionWindowSill);

  // Rectangular rear cabin window cutout (x in [-0.53, +0.53], y in [1.44, 1.94]) with glass + protective grille!
  const rearCabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.5, 0.016), glassMat);
  rearCabGlass.position.set(0, 1.69, CABIN_BACK_Z);
  rearCabGlass.name = 'Cabin_Partition_Glass';
  rearCabGlass.renderOrder = 3;
  bodyShellGroup.add(rearCabGlass);

  // Protective black steel grille bars bolted solidly across the rear cabin partition window
  for (const gy of [1.56, 1.69, 1.82]) {
    const hBar = createTubeStrut(
      new THREE.Vector3(-0.54, gy, CABIN_BACK_Z - 0.032),
      new THREE.Vector3(0.54, gy, CABIN_BACK_Z - 0.032),
      0.011,
      cageIronMat,
      8,
    );
    bodyShellGroup.add(hBar);
  }
  for (const gx of [-0.26, 0, 0.26]) {
    const vBar = createTubeStrut(
      new THREE.Vector3(gx, 1.43, CABIN_BACK_Z - 0.032),
      new THREE.Vector3(gx, 1.95, CABIN_BACK_Z - 0.032),
      0.011,
      cageIronMat,
      8,
    );
    bodyShellGroup.add(vBar);
  }

  // 3) Solid Slightly Overhanging Metal Roof ONLY Over the Driver's Cabin!
  // Covers z = CABIN_BACK_Z - 0.05 (-0.39) forward to overhanging sun visor at z = +0.80 (length = 1.19 m)
  const cabinRoofLen = 1.19;
  const cabinRoofCenterZ = (-0.39 + 0.8) * 0.5; // +0.205
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.075, cabinRoofLen), roofPaintMat);
  cabinRoof.position.set(0, CABIN_ROOF_Y + 0.02, cabinRoofCenterZ);
  cabinRoof.name = 'Driver_Cabin_Roof';
  bodyShellGroup.add(cabinRoof);

  // Yellow roof perimeter drip-rail trim around the driver's cabin roof only
  const cabinRoofTrim = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.028, cabinRoofLen + 0.02), trimPaintMat);
  cabinRoofTrim.position.set(0, CABIN_ROOF_Y - 0.018, cabinRoofCenterZ);
  bodyShellGroup.add(cabinRoofTrim);

  // =========================================================================
  // 4f. FLUSH WINDSHIELD FRAME, REAL REFLECTIVE GLASS, WIPERS & LOOKING-GLASS MIRRORS
  // =========================================================================
  const wsGroup = new THREE.Group();
  wsGroup.name = 'Windshield_Assembly';
  // Seated directly into cowl deck (BELTLINE_Y = 1.32) with subtle backward rake meeting CABIN_ROOF_Y flush!
  wsGroup.position.set(0, BELTLINE_Y - 0.02, WINDSHIELD_Z);
  wsGroup.rotation.x = -0.09;
  bodyShellGroup.add(wsGroup);

  // Lower windshield frame rail seated deeply into cowl top deck & dashboard (zero floating gap!)
  const wsLowerRail = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 0.11), bodyPaintMat);
  wsLowerRail.position.set(0, 0.04, 0);
  wsGroup.add(wsLowerRail);

  const wsTrimBottom = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.028, 0.115), trimPaintMat);
  wsTrimBottom.position.set(0, 0.105, 0);
  wsGroup.add(wsTrimBottom);

  // Top painted windshield header ("NICE TOUR · MARINE DRIVE") touching underside of cabin roof cleanly
  const headerBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.15, 0.1), headerMat);
  headerBar.position.set(0, 0.72, 0);
  wsGroup.add(headerBar);

  const wsTrimTop = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.032, 0.105), trimPaintMat);
  wsTrimTop.position.set(0, 0.635, 0);
  wsGroup.add(wsTrimTop);

  // Sturdy Left, Center Split, and Right A-pillars connecting flush from cowl up into the cabin roof!
  for (const px of [-0.765, 0, 0.765]) {
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(px === 0 ? 0.06 : 0.095, 0.64, 0.095),
      bodyPaintMat,
    );
    pillar.position.set(px, 0.38, 0);
    pillar.name = px === 0 ? 'Windshield_Center_Mullion' : px > 0 ? 'A_Pillar_Left' : 'A_Pillar_Right';
    wsGroup.add(pillar);
  }

  // Real Semi-Transparent Reflective Windshield Glass Panes (DoubleSide MeshPhysicalMaterial)
  for (const gx of [-0.38, 0.38]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.52, 0.016), glassMat);
    pane.position.set(gx, 0.37, 0);
    pane.name = gx > 0 ? 'Windshield_Glass_Left' : 'Windshield_Glass_Right';
    pane.renderOrder = 3;
    wsGroup.add(pane);

    // Rubber weatherseal gaskets framing top & bottom of each glass pane
    const sealTop = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.018, 0.036), rubberMat);
    sealTop.position.set(gx, 0.625, 0);
    wsGroup.add(sealTop);

    const sealBot = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.018, 0.036), rubberMat);
    sealBot.position.set(gx, 0.115, 0);
    wsGroup.add(sealBot);
  }

  // Two black windshield wipers mounted firmly on pivot bosses at the bottom edge of the windshield frame
  for (const wx of [-0.38, 0.32]) {
    const pivotBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.035, 10), rubberMat);
    pivotBoss.rotation.x = Math.PI / 2;
    pivotBoss.position.set(wx, 0.11, 0.06);
    wsGroup.add(pivotBoss);

    const wiperArm = createTubeStrut(
      new THREE.Vector3(wx, 0.11, 0.072),
      new THREE.Vector3(wx + 0.12, 0.36, 0.072),
      0.009,
      rubberMat,
      6,
    );
    wsGroup.add(wiperArm);

    const wiperBlade = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.28, 0.016), rubberMat);
    wiperBlade.position.set(wx + 0.12, 0.35, 0.064);
    wiperBlade.rotation.z = -0.44;
    wsGroup.add(wiperBlade);
  }

  // Interior Rear-View Mirror hanging from a stalk bolted to the top center of the windshield frame!
  const rvBase = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.04), cageIronMat);
  rvBase.position.set(0, 0.61, -0.05);
  wsGroup.add(rvBase);

  const rvStalk = createTubeStrut(
    new THREE.Vector3(0, 0.61, -0.05),
    new THREE.Vector3(0, 0.52, -0.11),
    0.009,
    cageIronMat,
    8,
  );
  wsGroup.add(rvStalk);

  const rvMirrorGroup = new THREE.Group();
  rvMirrorGroup.name = 'Interior_RearView_Mirror';
  rvMirrorGroup.position.set(0, 0.51, -0.12);
  rvMirrorGroup.rotation.y = 0.2; // Angled toward RHD driver on -X side
  wsGroup.add(rvMirrorGroup);

  const rvHousing = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.062, 0.022), darkBumperIronMat);
  rvMirrorGroup.add(rvHousing);

  const rvGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.048), mirrorGlassMat);
  rvGlass.position.z = -0.012;
  rvGlass.rotation.y = Math.PI; // Faces backward toward driver (-Z)
  rvMirrorGroup.add(rvGlass);

  // Side Looking-Glass Mirrors bolted to BOTH Left & Right A-Pillars via thin black tubular L-brackets!
  for (const side of [-1, 1]) {
    const pillarX = side * 0.8;
    const outerX = side * 0.99;

    // Upper & lower tubular L-bracket arms welded solidly to the A-pillar
    const upperArmH = createTubeStrut(
      new THREE.Vector3(pillarX, 0.52, 0.0),
      new THREE.Vector3(outerX, 0.54, -0.03),
      0.01,
      cageIronMat,
      8,
    );
    const lowerArmH = createTubeStrut(
      new THREE.Vector3(pillarX, 0.22, 0.0),
      new THREE.Vector3(outerX, 0.26, -0.03),
      0.01,
      cageIronMat,
      8,
    );
    const verticalLoop = createTubeStrut(
      new THREE.Vector3(outerX, 0.26, -0.03),
      new THREE.Vector3(outerX, 0.54, -0.03),
      0.01,
      cageIronMat,
      8,
    );
    wsGroup.add(upperArmH, lowerArmH, verticalLoop);

    // Mirror Head: Dark outer housing + inset highly reflective silver mirror glass face angled toward driver
    const mirrorHead = new THREE.Group();
    mirrorHead.name = side > 0 ? 'Side_Mirror_Left' : 'Side_Mirror_Right';
    mirrorHead.position.set(outerX, 0.4, -0.035);
    // Angle inward toward the right-hand-drive driver (-X)
    mirrorHead.rotation.y = side > 0 ? -0.32 : 0.22;
    wsGroup.add(mirrorHead);

    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.2, 0.036), darkBumperIronMat);
    mirrorHead.add(mirrorHousing);

    const mirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.18), mirrorGlassMat);
    mirrorFace.position.z = -0.019;
    mirrorFace.rotation.y = Math.PI; // Reflective silver face aimed backward (-Z) toward driver
    mirrorHead.add(mirrorFace);
  }

  // =========================================================================
  // 4g. DETAILED RIGHT-HAND-DRIVE DRIVER INTERIOR (STEERING, DASH, CONTROLS, SEATS)
  // =========================================================================
  // Solid painted metal dashboard bridging cowl deck down cleanly
  const dashboard = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.27, 0.34), bodyPaintMat);
  dashboard.position.set(0, BELTLINE_Y - 0.135, DASHBOARD_Z);
  dashboard.name = 'Driver_Dashboard';
  bodyShellGroup.add(dashboard);

  // Recessed black instrument binnacle panel with 3 speedometer/RPM/fuel dials + chrome bezels & needles
  const gaugePanel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.15, 0.025), darkBumperIronMat);
  gaugePanel.position.set(-0.34, 1.22, DASH_FACE_Z - 0.005);
  bodyShellGroup.add(gaugePanel);

  for (const [dx, rad, needleAng] of [
    [-0.49, 0.052, 0.65],
    [-0.34, 0.058, -0.45],
    [-0.19, 0.044, 0.25],
  ] as const) {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.008, 8, 18), chromeMat);
    bezel.position.set(dx, 1.22, DASH_FACE_Z - 0.02);
    bodyShellGroup.add(bezel);

    const dialFace = new THREE.Mesh(new THREE.CylinderGeometry(rad - 0.004, rad - 0.004, 0.012, 16), gaugeFaceMat);
    dialFace.rotation.x = Math.PI / 2;
    dialFace.position.set(dx, 1.22, DASH_FACE_Z - 0.016);
    bodyShellGroup.add(dialFace);

    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, rad * 0.72, 0.006), accentPaintMat);
    needle.position.set(dx, 1.22, DASH_FACE_Z - 0.023);
    needle.rotation.z = needleAng;
    bodyShellGroup.add(needle);
  }

  // Passenger grab bar bolted onto the left side of the dashboard
  const dashGrab = createTubeStrut(
    new THREE.Vector3(0.22, 1.2, DASH_FACE_Z - 0.045),
    new THREE.Vector3(0.62, 1.2, DASH_FACE_Z - 0.045),
    0.012,
    chromeMat,
    8,
  );
  bodyShellGroup.add(dashGrab);
  for (const gx of [0.22, 0.62]) {
    bodyShellGroup.add(
      createTubeStrut(
        new THREE.Vector3(gx, 1.2, DASH_FACE_Z),
        new THREE.Vector3(gx, 1.2, DASH_FACE_Z - 0.045),
        0.011,
        chromeMat,
        8,
      ),
    );
  }

  // Continuous Coaxial Steering System (Right-Hand Drive at x = -0.38!)
  // Steering wheel hub -> solidly through dashboard mounting collar -> straight down into floorboard boot
  const pWheelHub = new THREE.Vector3(-0.38, 1.29, 0.21);
  const pDashEntry = new THREE.Vector3(-0.38, 1.15, DASH_FACE_Z + 0.05);
  const pFloorBoot = new THREE.Vector3(-0.38, FLOOR_TOP_Y - 0.01, FIREWALL_Z - 0.06);

  const upperColDir = new THREE.Vector3().subVectors(pWheelHub, pDashEntry).normalize();

  const upperSteerCol = createTubeStrut(pDashEntry, pWheelHub, 0.028, chassisSteelMat, 12);
  upperSteerCol.name = 'Steering_Column_Upper';
  bodyShellGroup.add(upperSteerCol);

  const lowerSteerCol = createTubeStrut(pFloorBoot, pDashEntry, 0.024, chassisSteelMat, 10);
  lowerSteerCol.name = 'Steering_Column_Lower';
  bodyShellGroup.add(lowerSteerCol);

  // Dashboard steel mounting collar gripping the column at the exact dash face
  const dashCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.085, 14), darkBumperIronMat);
  dashCollar.position.set(-0.38, 1.175, DASH_FACE_Z);
  dashCollar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upperColDir);
  bodyShellGroup.add(dashCollar);

  // Rubber floorboard boot resting flush on FLOOR_TOP_Y
  const floorBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.066, 0.075, 14), rubberMat);
  floorBoot.position.set(-0.38, FLOOR_TOP_Y + 0.034, FIREWALL_Z - 0.07);
  bodyShellGroup.add(floorBoot);

  // Coaxial Steering Wheel Mount (wheel rotates cleanly around the column axis!)
  const steeringWheelMount = new THREE.Group();
  steeringWheelMount.name = 'Steering_Wheel_Mount';
  steeringWheelMount.position.copy(pWheelHub);
  steeringWheelMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), upperColDir);
  bodyShellGroup.add(steeringWheelMount);

  const steeringWheelMesh = new THREE.Group();
  steeringWheelMesh.name = 'Steering_Wheel';
  steeringWheelMount.add(steeringWheelMesh);

  const wheelBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.042, 0.065, 14), darkBumperIronMat);
  wheelBoss.rotation.x = Math.PI / 2;
  wheelBoss.position.z = -0.02;
  steeringWheelMesh.add(wheelBoss);

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 10, 24), darkBumperIronMat);
  steeringWheelMesh.add(wheelRim);

  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.19, 0.018), darkBumperIronMat);
    spoke.rotation.z = (i * Math.PI * 2) / 3;
    spoke.position.y = Math.cos((i * Math.PI * 2) / 3) * 0.09;
    spoke.position.x = -Math.sin((i * Math.PI * 2) / 3) * 0.09;
    steeringWheelMesh.add(spoke);
  }

  const hornCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.026, 14), trimPaintMat);
  hornCap.rotation.x = Math.PI / 2;
  hornCap.position.z = 0.016;
  steeringWheelMesh.add(hornCap);

  // Long Floor-Mounted Gear Shift Lever + Rubber Shift Boot seated flat on FLOOR_TOP_Y
  const shiftBase = new THREE.Vector3(-0.02, FLOOR_TOP_Y, 0.34);
  const shiftTop = new THREE.Vector3(-0.05, FLOOR_TOP_Y + 0.56, 0.24);
  const shiftBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.068, 0.08, 12), rubberMat);
  shiftBoot.position.set(shiftBase.x, FLOOR_TOP_Y + 0.04, shiftBase.z);
  bodyShellGroup.add(shiftBoot);

  bodyShellGroup.add(createTubeStrut(shiftBase, shiftTop, 0.012, chromeMat, 8));
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), accentPaintMat);
  shiftKnob.position.copy(shiftTop);
  bodyShellGroup.add(shiftKnob);

  // Floor-Mounted Handbrake Lever beside driver's left hip (resting flat on FLOOR_TOP_Y)
  const hbBase = new THREE.Vector3(-0.06, FLOOR_TOP_Y, -0.02);
  const hbTop = new THREE.Vector3(-0.06, FLOOR_TOP_Y + 0.34, 0.12);
  const hbBracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.14), darkBumperIronMat);
  hbBracket.position.set(hbBase.x, FLOOR_TOP_Y + 0.04, hbBase.z);
  bodyShellGroup.add(hbBracket);
  bodyShellGroup.add(createTubeStrut(hbBase, hbTop, 0.011, chassisSteelMat, 8));
  const hbGrip = createTubeStrut(
    hbTop.clone().lerp(hbBase, 0.28),
    hbTop,
    0.019,
    rubberMat,
    8,
  );
  bodyShellGroup.add(hbGrip);

  // Foot Pedals (Clutch, Brake, Accelerator) suspended from under-dashboard bracket down into driver footwell
  for (const [px, padW, padH] of [
    [-0.25, 0.065, 0.075], // Clutch
    [-0.37, 0.075, 0.075], // Brake
    [-0.49, 0.052, 0.115], // Accelerator
  ] as const) {
    const pivot = new THREE.Vector3(px, 1.08, FIREWALL_Z - 0.12);
    const foot = new THREE.Vector3(px, FLOOR_TOP_Y + 0.14, FIREWALL_Z - 0.22);
    bodyShellGroup.add(createTubeStrut(pivot, foot, 0.008, chassisSteelMat, 6));
    const pad = new THREE.Mesh(new THREE.BoxGeometry(padW, padH, 0.022), rubberMat);
    pad.position.copy(foot);
    pad.rotation.x = 0.42;
    bodyShellGroup.add(pad);
  }

  // Cushioned Driver (-X) & Front Passenger (+X) Seats bolted flat onto FLOOR_TOP_Y
  bodyShellGroup.add(createFrontSeat(-0.38, seatVinylMat, darkBumperIronMat));
  bodyShellGroup.add(createFrontSeat(0.38, seatVinylMat, darkBumperIronMat));

  // =========================================================================
  // 4h. OPEN-TOP REAR PASSENGER BENCH SEATS (Seated cleanly atop wheel wells & bolted to FLOOR_TOP_Y!)
  // =========================================================================
  const benchLen = 1.58;
  const benchCenterZ = -1.24;
  const benchY = FLOOR_TOP_Y + 0.34; // 1.045 m — wood base clears recessed inner wheel well top (1.03 m) cleanly

  for (const side of [-1, 1]) {
    const bx = side * 0.54;

    // Wooden bench frame base + padded vinyl seat cushion
    const woodBase = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.045, benchLen), woodDeckMat);
    woodBase.position.set(bx, benchY - 0.02, benchCenterZ);
    bodyShellGroup.add(woodBase);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.075, benchLen - 0.02), seatVinylMat);
    cushion.position.set(bx, benchY + 0.04, benchCenterZ);
    bodyShellGroup.add(cushion);

    // 4 solid steel bench legs resting flush on FLOOR_TOP_Y (zero floating!)
    const legH = benchY - 0.03 - FLOOR_TOP_Y;
    for (const lz of [-0.54, -0.96, -1.48, -1.94]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, legH, 0.035), darkBumperIronMat);
      leg.position.set(side * 0.39, FLOOR_TOP_Y + legH * 0.5, lz);
      bodyShellGroup.add(leg);
    }

    // Cushioned padded backrest mounted solidly to the inner side tub wall
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, benchLen), seatVinylMat);
    benchBack.position.set(side * (BODY_HALF_W - 0.085), benchY + 0.21, benchCenterZ);
    bodyShellGroup.add(benchBack);
  }

  tagPart(bodyShellGroup, 'body', inspectableMeshes);

  // =========================================================================
  // 5. RECESSED ROUND HEADLIGHTS WITH GLOWING LENSES & PROTECTIVE WIRE MESH GUARDS
  // =========================================================================
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'Headlights_Rig';
  bodyShellGroup.add(lightsGroup);

  const headlightSpots: THREE.SpotLight[] = [];

  for (const side of [-1, 1]) {
    const hx = side * 0.41;
    const hy = 1.07;

    // Recessed chrome round headlight bezel
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.022, 10, 22), chromeMat);
    bezel.position.set(hx, hy, 2.04);
    lightsGroup.add(bezel);

    // Glowing emissive headlamp glass lens
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xf6faef,
      emissive: 0xffe49e,
      emissiveIntensity: 0.65,
      roughness: 0.1,
      metalness: 0.15,
    });
    headlightBulbs.push(bulbMat);

    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.04, 20), bulbMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(hx, hy, 2.02);
    lightsGroup.add(bulb);

    // Protective Black Wire Mesh Stone Guard bolted cleanly in front of each headlamp!
    const guardZ = 2.075;
    const guardRing = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.008, 8, 22), darkBumperIronMat);
    guardRing.position.set(hx, hy, guardZ);
    lightsGroup.add(guardRing);

    // Horizontal & vertical protective wire bars welded inside the circular guard ring
    for (const offset of [-0.055, 0, 0.055]) {
      const chord = Math.sqrt(Math.max(0.01, 0.118 * 0.118 - offset * offset)) * 2;
      const hWire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, chord, 6), darkBumperIronMat);
      hWire.rotation.z = Math.PI / 2;
      hWire.position.set(hx, hy + offset, guardZ);
      lightsGroup.add(hWire);

      const vWire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, chord, 6), darkBumperIronMat);
      vWire.position.set(hx + offset, hy, guardZ);
      lightsGroup.add(vWire);
    }

    // Small round front grille amber marker light below headlamp
    const indicator = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 14), amberSignalMat);
    indicator.rotation.x = Math.PI / 2;
    indicator.position.set(hx, 0.82, 2.03);
    lightsGroup.add(indicator);

    // Functional driving spotlight beam (non-shadow-casting to stay <= 3 shadow casters)
    const spot = new THREE.SpotLight(0xfff1c9, 0, 42, Math.PI / 4.8, 0.55, 1.4);
    spot.position.set(hx, hy, 2.09);
    spot.target.position.set(side * 0.55, 0.25, 16);
    lightsGroup.add(spot);
    lightsGroup.add(spot.target);
    headlightSpots.push(spot);
  }

  tagPart(lightsGroup, 'lighting', inspectableMeshes);

  // =========================================================================
  // 6. OPEN-TOP REAR TOURIST ROLL-CAGE, OVERHEAD GRAB BARS & REXINE HEADREST BOLSTERS
  // (Connected flush to the Driver Cabin Roof & B-Pillars — open sky between bars!)
  // =========================================================================
  const cageGroup = new THREE.Group();
  cageGroup.name = 'Iron_Cage';
  bodyPivot.add(cageGroup);

  // Soft dark-brown padded rexine/leather material for side-rail headrest bolsters
  const rexineBolsterMat = new THREE.MeshStandardMaterial({
    color: 0x4a2e1b,
    roughness: 0.65,
    metalness: 0.05,
  });

  const railBottomY = BELTLINE_Y - 0.02;
  const midRailY = (railBottomY + CAGE_TOP_Y) * 0.5; // 1.67 m — seated passenger head/upper-back height
  const rearPostZ = REAR_TAIL_Z + 0.04; // -2.06 m
  const bayZs = [CABIN_BACK_Z, -0.92, -1.5, rearPostZ];

  for (const side of [-1, 1]) {
    const sx = side * BODY_HALF_W;
    const xBraceX = sx + side * 0.018; // Slightly outboard so X-braces never clip the inner foam bolster
    const midRailX = sx - side * 0.036; // Slightly inboard along passenger head rest line

    // Top side safety roll-cage rail welded directly into the cabin's B-pillar at CABIN_BACK_Z
    cageGroup.add(
      createTubeStrut(
        new THREE.Vector3(sx, CAGE_TOP_Y, CABIN_BACK_Z),
        new THREE.Vector3(sx, CAGE_TOP_Y, rearPostZ),
        0.024,
        cageIronMat,
      ),
    );

    // Vertical tubular roll-cage stanchions seated into the rear side tub walls
    for (let idx = 1; idx < bayZs.length; idx++) {
      const pz = bayZs[idx];
      cageGroup.add(
        createTubeStrut(
          new THREE.Vector3(sx, railBottomY, pz),
          new THREE.Vector3(sx, CAGE_TOP_Y, pz),
          0.022,
          cageIronMat,
        ),
      );
    }

    // Diagonal side X-bracing acting as safety railings (cleanly outside the padded mid-rail)
    for (let i = 0; i < bayZs.length - 1; i++) {
      const z0 = bayZs[i];
      const z1 = bayZs[i + 1];
      cageGroup.add(
        createTubeStrut(
          new THREE.Vector3(xBraceX, railBottomY + 0.04, z0),
          new THREE.Vector3(xBraceX, CAGE_TOP_Y - 0.04, z1),
          0.014,
          cageIronMat,
        ),
      );
      cageGroup.add(
        createTubeStrut(
          new THREE.Vector3(xBraceX, CAGE_TOP_Y - 0.04, z0),
          new THREE.Vector3(xBraceX, railBottomY + 0.04, z1),
          0.014,
          cageIronMat,
        ),
      );
    }

    // Horizontal middle side rail bar welded via standoff stubs to B-pillar & every vertical stanchion
    const midBarRadius = 0.016;
    cageGroup.add(
      createTubeStrut(
        new THREE.Vector3(midRailX, midRailY, CABIN_BACK_Z),
        new THREE.Vector3(midRailX, midRailY, rearPostZ),
        midBarRadius,
        cageIronMat,
      ),
    );
    for (const pz of bayZs) {
      cageGroup.add(
        createTubeStrut(
          new THREE.Vector3(sx, midRailY, pz),
          new THREE.Vector3(midRailX, midRailY, pz),
          0.014,
          cageIronMat,
          8,
        ),
      );
    }

    // Cylindrical Rexine-Wrapped Foam Headrest Bolster centered around the middle side rail
    // Radius = 0.037 m (~2.31x metal bar radius); leaves 8 cm of exposed welded metal bar at both ends!
    const bolsterStartZ = CABIN_BACK_Z - 0.08; // -0.42 m
    const bolsterEndZ = rearPostZ + 0.08; // -1.98 m
    const bolsterLen = bolsterStartZ - bolsterEndZ; // 1.56 m
    const bolsterCenterZ = (bolsterStartZ + bolsterEndZ) * 0.5; // -1.20 m
    const bolsterRadius = 0.037;

    const foamBolster = new THREE.Mesh(
      new THREE.CylinderGeometry(bolsterRadius, bolsterRadius, bolsterLen, 20),
      rexineBolsterMat,
    );
    foamBolster.rotation.x = Math.PI / 2;
    foamBolster.position.set(midRailX, midRailY, bolsterCenterZ);
    foamBolster.name = side > 0 ? 'Headrest_Bolster_Left' : 'Headrest_Bolster_Right';
    cageGroup.add(foamBolster);

    // Rounded end caps closing both ends of the cylindrical rexine cushion neatly around the steel bar
    for (const ez of [bolsterStartZ, bolsterEndZ]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(bolsterRadius, 16, 10), rexineBolsterMat);
      cap.scale.set(1, 1, 0.42);
      cap.position.set(midRailX, midRailY, ez);
      cageGroup.add(cap);
    }

    // Dark black strap rings/bands cinching the foam bolster cleanly onto the steel bar near both ends & stanchions
    for (const sz of [bolsterStartZ - 0.045, -0.92, -1.5, bolsterEndZ + 0.045]) {
      const strapRing = new THREE.Mesh(
        new THREE.CylinderGeometry(bolsterRadius + 0.0025, bolsterRadius + 0.0025, 0.022, 20),
        rubberMat,
      );
      strapRing.rotation.x = Math.PI / 2;
      strapRing.position.set(midRailX, midRailY, sz);
      cageGroup.add(strapRing);
    }

    // Vertical Rear Boarding Grab Handles bolted onto the back entrance posts!
    const handleX = side * (BODY_HALF_W - 0.03);
    const handleZ = REAR_TAIL_Z - 0.05;
    const hBotY = 1.02;
    const hTopY = 1.92;
    cageGroup.add(
      createTubeStrut(
        new THREE.Vector3(handleX, hBotY, handleZ),
        new THREE.Vector3(handleX, hTopY, handleZ),
        0.016,
        cageIronMat,
        8,
      ),
    );
    // Top & bottom standoffs bolting grab handle solidly into the rear corner post
    cageGroup.add(
      createTubeStrut(
        new THREE.Vector3(sx, hTopY, rearPostZ),
        new THREE.Vector3(handleX, hTopY, handleZ),
        0.014,
        cageIronMat,
        8,
      ),
    );
    cageGroup.add(
      createTubeStrut(
        new THREE.Vector3(sx, hBotY, rearPostZ),
        new THREE.Vector3(handleX, hBotY, handleZ),
        0.014,
        cageIronMat,
        8,
      ),
    );
  }

  // Rear Top Crossbar completing the upper roll-cage perimeter between the left & right rear corner posts
  const rearTopCrossbar = createTubeStrut(
    new THREE.Vector3(-BODY_HALF_W, CAGE_TOP_Y, rearPostZ),
    new THREE.Vector3(BODY_HALF_W, CAGE_TOP_Y, rearPostZ),
    0.024,
    cageIronMat,
  );
  rearTopCrossbar.name = 'Rear_Top_Crossbar';
  cageGroup.add(rearTopCrossbar);

  // 3 Parallel Longitudinal Overhead Roof Bars (passenger grab rails) evenly spaced across the open top!
  // Connects flush at the front into the rear edge of the driver's cabin roof and welds cleanly to the rear crossbar.
  const overheadBarXs = [-BODY_HALF_W * 0.5, 0, BODY_HALF_W * 0.5]; // -0.395, 0, +0.395 (4 equal open sky bays!)
  for (let i = 0; i < overheadBarXs.length; i++) {
    const ox = overheadBarXs[i];
    const bar = createTubeStrut(
      new THREE.Vector3(ox, CAGE_TOP_Y, CABIN_BACK_Z + 0.02),
      new THREE.Vector3(ox, CAGE_TOP_Y, rearPostZ),
      0.021,
      cageIronMat,
      10,
    );
    bar.name = `Overhead_Grab_Bar_${i + 1}`;
    cageGroup.add(bar);

    // Welded front mounting bracket connecting bar flush into the top rear edge of the driver's cabin roof
    const frontWeldLug = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.072, 0.056), cageIronMat);
    frontWeldLug.position.set(ox, CAGE_TOP_Y + 0.028, -0.39);
    cageGroup.add(frontWeldLug);
  }

  tagPart(cageGroup, 'cage', inspectableMeshes);

  // =========================================================================
  // 7. REAR-LEFT SPARE TIRE CARRIER (NEVER Covers "চাঁদের গাড়ি - MARINE DRIVE" Side Banners!)
  // =========================================================================
  const spareTireGroup = new THREE.Group();
  spareTireGroup.name = 'Accessory_SpareTire';
  bodyPivot.add(spareTireGroup);

  const sparePos = new THREE.Vector3(0.46, 1.14, REAR_TAIL_Z - 0.2);

  // Bolted 3-arm steel swing-out spare tire carrier connecting solidly to rear-left corner & rear bumper
  spareTireGroup.add(
    createTubeStrut(
      new THREE.Vector3(BODY_HALF_W - 0.04, 1.24, REAR_TAIL_Z + 0.02),
      new THREE.Vector3(sparePos.x, sparePos.y, sparePos.z + 0.06),
      0.022,
      darkBumperIronMat,
    ),
  );
  spareTireGroup.add(
    createTubeStrut(
      new THREE.Vector3(BODY_HALF_W - 0.04, CHASSIS_Y + 0.04, REAR_TAIL_Z - 0.04),
      new THREE.Vector3(sparePos.x, sparePos.y, sparePos.z + 0.06),
      0.022,
      darkBumperIronMat,
    ),
  );
  const spareHubPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 14), darkBumperIronMat);
  spareHubPlate.rotation.x = Math.PI / 2;
  spareHubPlate.position.set(sparePos.x, sparePos.y, sparePos.z + 0.04);
  spareTireGroup.add(spareHubPlate);

  const spareWheel = createChunkyOffroadWheel(
    tireMat,
    treadLugMat,
    rimMat,
    rimAccentMat,
    chassisSteelMat,
  );
  spareWheel.scale.setScalar(0.9);
  spareWheel.position.copy(sparePos);
  // Rotate so outer wheel rim & lug nuts face cleanly backward (-Z)
  spareWheel.rotation.y = Math.PI / 2;
  spareTireGroup.add(spareWheel);

  tagPart(spareTireGroup, 'spareTire', inspectableMeshes);

  // =========================================================================
  // 8. SOFT RADIAL CONTACT SHADOW GROUNDING
  // =========================================================================
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.2),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.03, 0);
  contactShadow.name = 'Helper_ContactShadow';
  root.add(contactShadow);

  // =========================================================================
  // RUNTIME UPDATERS
  // =========================================================================
  const applyLivery = (livery: LiveryId, plate: PlatePresetId) => {
    const nextSpec = LIVERY_SPECS[livery];
    const nextBundle = createLiveryTextures(livery, plate, maxAnisotropy);

    bodyPaintMat.color.set(nextSpec.bodyHex);
    trimPaintMat.color.set(nextSpec.trimHex);
    accentPaintMat.color.set(nextSpec.accentHex);
    roofPaintMat.color.set(nextSpec.roofHex);
    cageIronMat.color.set(nextSpec.cageHex);
    rimAccentMat.color.set(nextSpec.rimAccentHex);

    sideFolkMat.map = nextBundle.sidePanelMap;
    sideFolkMat.needsUpdate = true;

    fenderFolkMat.map = nextBundle.fenderMap;
    fenderFolkMat.needsUpdate = true;

    bumperStripeMat.map = nextBundle.bumperMap;
    bumperStripeMat.needsUpdate = true;

    headerMat.map = nextBundle.headerMap;
    headerMat.needsUpdate = true;

    plateMat.map = nextBundle.plateMap;
    plateMat.needsUpdate = true;

    const old = liveryBundle;
    liveryBundle = nextBundle;
    old.dispose();
  };

  const setAccessories = (spareTire: boolean, _roofCargo?: boolean) => {
    spareTireGroup.visible = spareTire;
  };

  const setHeadlights = (on: boolean) => {
    for (const spot of headlightSpots) {
      spot.intensity = on ? 16 : 0;
    }
    for (const bulb of headlightBulbs) {
      bulb.emissiveIntensity = on ? 2.9 : 0.65;
    }
  };

  const setBrakeLights = (braking: boolean) => {
    brakeLightMat.emissiveIntensity = braking ? 2.6 : 0.45;
  };

  const setExplodedFactor = (t: number) => {
    const e = THREE.MathUtils.clamp(t, 0, 1);
    chassisGroup.position.set(0, -0.24 * e, 0);
    bodyShellGroup.position.set(0, 0.34 * e, 0);
    cageGroup.position.set(0, 0.98 * e, 0);
    spareTireGroup.position.set(0, 0.36 * e, -0.68 * e);
  };

  const dispose = () => {
    liveryBundle.dispose();
    tireTex.dispose();
    shadowTex.dispose();
    root.traverse((obj) => {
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
    root,
    bodyPivot,
    chassisGroup,
    bodyShellGroup,
    cageGroup,
    spareTireGroup,
    frontAxleGroup,
    rearAxleGroup,
    steeringWheelMesh,
    contactShadow,
    wheels,
    headlightSpots,
    headlightBulbs,
    brakeLightMat,
    exhaustTipLocal: new THREE.Vector3(-0.56, CHASSIS_Y - 0.12, -2.16),
    inspectableMeshes,
    applyLivery,
    setAccessories,
    setHeadlights,
    setBrakeLights,
    setExplodedFactor,
    dispose,
  };
}
