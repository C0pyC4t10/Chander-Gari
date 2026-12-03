import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { AudioMixerConfig, PhysicsTuning, VehicleConfig } from '../types/vehicle';
import type { ChanderGariRig } from './chanderGariModel';

export interface ExportStats {
  filename: string;
  sizeKb: number;
  meshCount: number;
  triangleCount: number;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Exports the active Chander Gari 3D model hierarchy as a clean, game-engine-ready
 * binary .glb file with embedded procedural folk-art textures and named rig nodes.
 */
export async function exportChanderGariGLB(
  rig: ChanderGariRig,
  config: VehicleConfig,
): Promise<ExportStats> {
  // Snapshot exploded state & vehicle world transform, then temporarily reset for clean origin-aligned export
  const savedPos = rig.root.position.clone();
  const savedRot = rig.root.rotation.clone();
  const savedBodyPos = rig.bodyPivot.position.clone();
  const savedBodyRot = rig.bodyPivot.rotation.clone();
  const savedShadowVis = rig.contactShadow.visible;

  rig.setExplodedFactor(0);
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.bodyPivot.position.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.contactShadow.visible = false;
  rig.root.updateMatrixWorld(true);

  let meshCount = 0;
  let triangleCount = 0;
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.visible) {
      meshCount += 1;
      const geo = (obj as THREE.Mesh).geometry;
      if (geo.index) {
        triangleCount += geo.index.count / 3;
      } else if (geo.attributes.position) {
        triangleCount += geo.attributes.position.count / 3;
      }
    }
  });

  try {
    const exporter = new GLTFExporter();
    const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        rig.root,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            const jsonStr = JSON.stringify(result);
            resolve(new TextEncoder().encode(jsonStr).buffer);
          }
        },
        (err) => reject(err),
        {
          binary: true,
          onlyVisible: true,
          includeCustomExtensions: false,
        },
      );
    });

    const filename = `chander-gari-${config.livery}-marine-drive.glb`;
    const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
    triggerBlobDownload(blob, filename);

    return {
      filename,
      sizeKb: Math.round(glbBuffer.byteLength / 1024),
      meshCount,
      triangleCount: Math.round(triangleCount),
    };
  } finally {
    // Restore exact runtime physics pose & exploded state
    rig.root.position.copy(savedPos);
    rig.root.rotation.copy(savedRot);
    rig.bodyPivot.position.copy(savedBodyPos);
    rig.bodyPivot.rotation.copy(savedBodyRot);
    rig.contactShadow.visible = savedShadowVis;
    rig.setExplodedFactor(config.explodedAmount);
    rig.root.updateMatrixWorld(true);
  }
}

/**
 * Exports a clean JSON vehicle spec containing Chander Gari physics, suspension,
 * drivetrain, livery, and custom procedural engine sound parameters for Marine Drive.
 */
export function exportVehicleSpecJSON(
  config: VehicleConfig,
  physics: PhysicsTuning,
  audio: AudioMixerConfig,
): string {
  const payload = {
    game: 'Marine Drive',
    vehicle: 'Chander Gari (Bangladeshi Mountain & Coastal 4x4)',
    exportedAt: new Date().toISOString(),
    rigHierarchy: [
      'ChanderGari_Root',
      'ChanderGari_SprungBody',
      'Chassis_LadderFrame',
      'Body_Shell',
      'Iron_Cage',
      'Accessory_SpareTire',
      'Axle_Front',
      'Axle_Rear',
      'Wheel_FL',
      'Wheel_FR',
      'Wheel_RL',
      'Wheel_RR',
    ],
    appearance: config,
    physics: {
      ...physics,
      wheelbaseMeters: 2.74,
      trackWidthMeters: 1.68,
      wheelRadiusMeters: 0.43,
      curbMassKg: 1620,
      roofCargoMassKg: config.roofCargoLoaded ? 260 : 0,
      gearRatios: [3.85, 2.34, 1.56, 1.12, 0.84],
      reverseRatio: 3.65,
      finalDrive: 4.55,
      idleRpm: 780,
      redlineRpm: 4200,
    },
    audioMixer: audio,
  };

  const filename = `chander-gari-marine-drive-spec.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, filename);
  return filename;
}
