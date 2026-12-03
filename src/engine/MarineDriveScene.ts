import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AppMode,
  AudioMixerConfig,
  CameraMode,
  InspectedPartInfo,
  LightingPresetId,
  PhysicsTuning,
  VehicleConfig,
  VehicleTelemetry,
} from '../types/vehicle';
import { ChanderGariAudioEngine } from './audioEngine';
import { buildChanderGari, type ChanderGariRig } from './chanderGariModel';
import { exportChanderGariGLB, exportVehicleSpecJSON, type ExportStats } from './exportVehicle';
import { buildMarineDriveWorld, type MarineDriveWorld } from './marineDriveWorld';
import { ChanderGariPhysics, type DriveControls } from './physics';

export interface SceneCallbacks {
  onTelemetry: (telemetry: VehicleTelemetry) => void;
  onInspectedPart: (part: InspectedPartInfo | null) => void;
  onCameraCycle?: (nextCamera: CameraMode) => void;
  onToggleHeadlights?: () => void;
  onToggleDock?: () => void;
  onContextLost?: (lost: boolean) => void;
}

interface PuffParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
  isDust: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class MarineDriveSceneController {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private rig: ChanderGariRig;
  private world: MarineDriveWorld;
  private physics: ChanderGariPhysics;
  private audio: ChanderGariAudioEngine;

  // Pooled dust & diesel exhaust particles (Zero GC)
  private particleMesh: THREE.InstancedMesh;
  private particles: PuffParticle[] = [];
  private particleSpawnAccum = 0;

  // State mirrored from React
  private appMode: AppMode = 'drive';
  private cameraMode: CameraMode = 'chase';
  private vehicleConfig: VehicleConfig;
  private physicsTuning: PhysicsTuning;
  private audioConfig: AudioMixerConfig;
  private currentExploded = 0;

  // Smooth scripted camera transition target (cancelled when user orbits)
  private cameraTransitionActive = false;
  private cameraTargetPos = new THREE.Vector3();
  private cameraTargetLook = new THREE.Vector3();

  // Keyboard + virtual controls
  private keys = new Set<string>();
  private virtualControls: DriveControls = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    revAudition: 0,
  };
  private hornViaUi = false;
  private hornViaKey = false;

  // Raycasting for Inspect Mode
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private lastRaycastMs = 0;

  // Pre-allocated scratch math helpers (Zero GC in render loop)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _dummy = new THREE.Object3D();
  private readonly _color = new THREE.Color();

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private lastTelemetryPushMs = 0;

  // Bound event listeners for clean teardown
  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  constructor(
    container: HTMLElement,
    initialVehicle: VehicleConfig,
    initialPhysics: PhysicsTuning,
    initialAudio: AudioMixerConfig,
    initialLighting: LightingPresetId,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.vehicleConfig = { ...initialVehicle };
    this.physicsTuning = { ...initialPhysics };
    this.audioConfig = { ...initialAudio };

    this.isSoftwareGl = detectSoftwareGl();

    // 1. Renderer setup following Three.js studio PBR & Software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene + Mandatory RoomEnvironment IBL reflections on every device
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.15, 650);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 18;
    this.controls.enabled = false;
    this.controls.addEventListener('start', () => {
      // Never fight manual user camera orbiting
      this.cameraTransitionActive = false;
    });

    // 4. Build World, Hero Chander Gari, Physics Solver & Procedural Audio Engine
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildMarineDriveWorld(this.scene, initialLighting, this.isSoftwareGl);
    this.rig = buildChanderGari(
      initialVehicle.livery,
      initialVehicle.plate,
      maxAniso,
      this.isSoftwareGl,
    );
    this.rig.setAccessories(initialVehicle.spareTireMounted, initialVehicle.roofCargoLoaded);
    this.rig.setHeadlights(initialVehicle.headlightsOn);
    this.scene.add(this.rig.root);

    this.physics = new ChanderGariPhysics(initialPhysics, initialVehicle.roofCargoLoaded);
    this.audio = new ChanderGariAudioEngine(initialAudio);

    // 5. Pooled Exhaust & Sand/Dust Puff InstancedMesh
    const puffCount = 42;
    const puffGeo = new THREE.IcosahedronGeometry(0.22, 1);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(puffGeo, puffMat, puffCount);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < puffCount; i++) {
      this.particles.push({
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 10,
        maxAge: 1,
        scale: 0.01,
        isDust: false,
      });
      this._dummy.position.set(0, -100, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummy.matrix);
      this.particleMesh.setColorAt(i, this._color.setHex(0x888888));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Initial placement & dramatic opening camera framing
    this.physics.applyToRig(this.rig, 0);
    this.snapCameraForCurrentMode();

    // Pre-warm shaders once on hardware GPU (skip on software WebGL)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 6. Bind DOM listeners
    this.boundResize = this.onResize.bind(this);
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.(true);
    };
    this.boundContextRestored = () => {
      this.callbacks.onContextLost?.(false);
    };

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.addEventListener('pointermove', this.boundPointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);

    // Start loop (paced via afterDraw on software WebGL, requestAnimationFrame on GPU)
    this.lastTimeMs = performance.now();
    this.tick();
  }

  private snapCameraForCurrentMode() {
    const p = this.physics.position;
    const sinY = Math.sin(this.physics.yaw);
    const cosY = Math.cos(this.physics.yaw);
    // Start in a flattering coastal 3/4 rear chase angle overlooking the Chander Gari & Marine Drive bridge ahead
    this.camera.position.set(p.x - sinY * 7.6 - cosY * 2.2, p.y + 2.85, p.z - cosY * 7.6 + sinY * 2.2);
    this.camera.lookAt(p.x + sinY * 3.0, p.y + 1.05, p.z + cosY * 3.0);
    this.controls.target.set(p.x, p.y + 0.95, p.z);
  }

  private onResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    // Unlock Web Audio cleanly on first driving/horn key
    this.audio.unlock();

    if (!this.keys.has(code)) {
      if (code === 'KeyE') {
        this.physics.shiftManual(1);
        this.audio.playGearShift();
      } else if (code === 'KeyQ') {
        this.physics.shiftManual(-1);
        this.audio.playGearShift();
      } else if (code === 'KeyR') {
        this.resetVehicle();
      } else if (code === 'KeyL') {
        this.callbacks.onToggleHeadlights?.();
      } else if (code === 'KeyC') {
        const order: CameraMode[] = ['chase', 'hood', 'cockpit', 'orbit'];
        const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
        this.setCameraMode(next);
        this.callbacks.onCameraCycle?.(next);
      } else if (code === 'KeyU') {
        this.callbacks.onToggleDock?.();
      } else if (code === 'KeyH') {
        this.hornViaKey = true;
        this.syncHorn();
      }
    }

    this.keys.add(code);
  }

  private onKeyUp(e: KeyboardEvent) {
    const code = e.code;
    this.keys.delete(code);
    if (code === 'KeyH') {
      this.hornViaKey = false;
      this.syncHorn();
    }
  }

  private onPointerDown(e: PointerEvent) {
    this.audio.unlock();
    if (this.appMode === 'inspect') {
      this.performInspectRaycast(e, true);
    }
  }

  private onPointerMove(e: PointerEvent) {
    if (this.appMode !== 'inspect') return;
    const now = performance.now();
    if (now - this.lastRaycastMs < 90) return;
    this.lastRaycastMs = now;
    this.performInspectRaycast(e, false);
  }

  private performInspectRaycast(e: PointerEvent, lockSelection: boolean) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.rig.inspectableMeshes, false);
    if (hits.length > 0) {
      const info = hits[0].object.userData.partInfo as InspectedPartInfo | undefined;
      this.renderer.domElement.style.cursor = info ? 'pointer' : 'grab';
      if (info && lockSelection) {
        this.callbacks.onInspectedPart(info);
      } else if (info) {
        this.callbacks.onInspectedPart(info);
      }
    } else {
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  private syncHorn() {
    this.audio.setHornActive(this.hornViaKey || this.hornViaUi);
  }

  // =========================================================================
  // PUBLIC IMPERATIVE API CALLED BY REACT UI
  // =========================================================================
  public setAppMode(mode: AppMode) {
    this.appMode = mode;
    if (mode === 'inspect') {
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = 'grab';
      // Smoothly glide to hero front-3/4 angle showcasing the teal folk-art nose, X-cage & spare tire
      const p = this.physics.position;
      const sinY = Math.sin(this.physics.yaw);
      const cosY = Math.cos(this.physics.yaw);
      // Forward (+Z) and right (-X) offset in vehicle frame
      this.cameraTargetPos.set(
        p.x + sinY * 4.9 - cosY * 4.1,
        p.y + 1.85,
        p.z + cosY * 4.9 + sinY * 4.1,
      );
      this.cameraTargetLook.set(p.x, p.y + 1.0, p.z);
      this.cameraTransitionActive = true;
    } else {
      this.cameraTransitionActive = false;
      this.controls.enabled = this.cameraMode === 'orbit';
      this.renderer.domElement.style.cursor = 'default';
      this.callbacks.onInspectedPart(null);
    }
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    if (this.appMode === 'drive') {
      this.controls.enabled = mode === 'orbit';
      if (mode === 'orbit') {
        const p = this.physics.position;
        this.controls.target.set(p.x, p.y + 1.0, p.z);
      }
    }
  }

  public updateVehicleConfig(next: VehicleConfig) {
    const liveryChanged =
      next.livery !== this.vehicleConfig.livery || next.plate !== this.vehicleConfig.plate;
    const accessoriesChanged =
      next.spareTireMounted !== this.vehicleConfig.spareTireMounted ||
      next.roofCargoLoaded !== this.vehicleConfig.roofCargoLoaded;
    const lightsChanged = next.headlightsOn !== this.vehicleConfig.headlightsOn;

    this.vehicleConfig = { ...next };

    if (liveryChanged) {
      this.rig.applyLivery(next.livery, next.plate);
    }
    if (accessoriesChanged) {
      this.rig.setAccessories(next.spareTireMounted, next.roofCargoLoaded);
      this.physics.setRoofCargo(next.roofCargoLoaded);
    }
    if (lightsChanged) {
      this.rig.setHeadlights(next.headlightsOn);
    }
  }

  public updatePhysicsTuning(next: PhysicsTuning) {
    this.physicsTuning = { ...next };
    this.physics.setTuning(next);
  }

  public updateAudioConfig(next: AudioMixerConfig) {
    this.audioConfig = { ...next };
    this.audio.setConfig(next);
  }

  public unlockAudio() {
    this.audio.unlock();
  }

  public setLightingPreset(preset: LightingPresetId) {
    this.world.setLightingPreset(preset, this.scene);
  }

  public setHornFromUi(active: boolean) {
    this.audio.unlock();
    this.hornViaUi = active;
    this.syncHorn();
  }

  public setRevAudition(level: number) {
    if (level > 0) this.audio.unlock();
    this.virtualControls.revAudition = level;
  }

  public setVirtualDrive(partial: Partial<DriveControls>) {
    this.audio.unlock();
    Object.assign(this.virtualControls, partial);
  }

  public shiftGear(delta: 1 | -1) {
    this.audio.unlock();
    this.physics.shiftManual(delta);
    this.audio.playGearShift();
  }

  public triggerDropTest() {
    this.audio.unlock();
    this.physics.triggerDropTest();
    this.audio.triggerSuspensionCreak(0.95);
  }

  public resetVehicle() {
    this.physics.resetToMarineDrive();
    this.physics.applyToRig(this.rig, this.currentExploded);
    if (this.appMode === 'drive') {
      this.snapCameraForCurrentMode();
    } else {
      this.setAppMode('inspect');
    }
  }

  public async exportGLB(): Promise<ExportStats> {
    return exportChanderGariGLB(this.rig, this.vehicleConfig);
  }

  public exportSpecJSON(): string {
    return exportVehicleSpecJSON(this.vehicleConfig, this.physicsTuning, this.audioConfig);
  }

  // =========================================================================
  // MAIN SIMULATION & RENDER LOOP (Software-WebGL Safe Pacing!)
  // =========================================================================
  private gatherControls(): DriveControls {
    const throttle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : this.virtualControls.throttle;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : this.virtualControls.brake;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const steer = left - right !== 0 ? left - right : this.virtualControls.steer;
    const handbrake = this.keys.has('Space') || this.virtualControls.handbrake;

    return {
      throttle,
      brake,
      steer,
      handbrake,
      revAudition: this.virtualControls.revAudition,
    };
  }

  private updateParticles(dt: number, throttle: number, speedKmh: number) {
    this.particleSpawnAccum += dt * (4 + throttle * 14 + (speedKmh > 6 ? 8 : 0));

    if (this.particleSpawnAccum >= 1) {
      this.particleSpawnAccum = 0;

      // Spawn a diesel exhaust puff at the tailpipe
      const slot = this.particles.find((p) => p.age >= p.maxAge);
      if (slot) {
        this._v1.copy(this.rig.exhaustTipLocal);
        this.rig.bodyPivot.localToWorld(this._v1);
        slot.pos.copy(this._v1);
        slot.vel.set(
          (Math.random() - 0.5) * 0.4,
          0.55 + throttle * 0.45,
          (Math.random() - 0.5) * 0.4,
        );
        slot.age = 0;
        slot.maxAge = 0.7 + Math.random() * 0.45;
        slot.scale = 0.25 + throttle * 0.35;
        slot.isDust = false;
      }

      // Spawn coastal sand/dirt tire plume when driving off-road!
      if (
        speedKmh > 10 &&
        (this.physics.dominantSurface === 'sand' || this.physics.dominantSurface === 'dirt')
      ) {
        const dustSlot = this.particles.find((p) => p.age >= p.maxAge);
        if (dustSlot) {
          const rearWheel = Math.random() > 0.5 ? this.rig.wheels.rl : this.rig.wheels.rr;
          rearWheel.steerPivot.getWorldPosition(this._v2);
          dustSlot.pos.set(
            this._v2.x + (Math.random() - 0.5) * 0.3,
            this._v2.y - 0.32,
            this._v2.z + (Math.random() - 0.5) * 0.3,
          );
          dustSlot.vel.set(
            (Math.random() - 0.5) * 1.1,
            0.75 + Math.random() * 0.6,
            (Math.random() - 0.5) * 1.1,
          );
          dustSlot.age = 0;
          dustSlot.maxAge = 0.95 + Math.random() * 0.5;
          dustSlot.scale = 0.55 + Math.min(1, speedKmh / 45) * 0.65;
          dustSlot.isDust = true;
        }
      }
    }

    const sandColorHex = this.physics.dominantSurface === 'sand' ? 0xdcc292 : 0xa56940;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.age < p.maxAge) {
        p.age += dt;
        p.pos.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(1 - dt * 1.4);
        const t = p.age / p.maxAge;
        const s = p.scale * (0.4 + t * 1.65) * (1 - t * 0.75);

        this._dummy.position.copy(p.pos);
        this._dummy.scale.setScalar(Math.max(0.001, s));
        this._dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this._dummy.matrix);
        this.particleMesh.setColorAt(i, this._color.setHex(p.isDust ? sandColorHex : 0x52585c));
      } else {
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.setScalar(0.001);
        this._dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this._dummy.matrix);
      }
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private updateCamera(dt: number, speedKmh: number) {
    const p = this.physics.position;
    const sinY = Math.sin(this.physics.yaw);
    const cosY = Math.cos(this.physics.yaw);

    if (this.appMode === 'inspect') {
      if (this.cameraTransitionActive) {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.cameraTargetPos.x, 5.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.cameraTargetPos.y, 5.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.cameraTargetPos.z, 5.5, dt);
        this.controls.target.lerp(this.cameraTargetLook, 1 - Math.exp(-6 * dt));
        if (this.camera.position.distanceTo(this.cameraTargetPos) < 0.08) {
          this.cameraTransitionActive = false;
        }
      }
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 5, dt);
      this.camera.updateProjectionMatrix();
      this.controls.update();
      return;
    }

    // Drive Mode cameras
    if (this.cameraMode === 'chase') {
      const speedNorm = THREE.MathUtils.clamp(speedKmh / 65, 0, 1);
      const desiredFov = 54 + speedNorm * 10;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 4.5, dt);
      this.camera.updateProjectionMatrix();

      const dist = 7.4 + speedNorm * 1.1;
      const height = 2.85 + speedNorm * 0.25;
      this._v1.set(
        p.x - sinY * dist - cosY * this.physics.steerAngle * 1.1,
        p.y + height,
        p.z - cosY * dist + sinY * this.physics.steerAngle * 1.1,
      );
      const camAlpha = 1 - Math.exp(-5.8 * dt);
      this.camera.position.lerp(this._v1, camAlpha);

      this._v2.set(p.x + sinY * 3.4, p.y + 1.15, p.z + cosY * 3.4);
      this.controls.target.lerp(this._v2, 1 - Math.exp(-9 * dt));
      this.camera.lookAt(this.controls.target);
    } else if (this.cameraMode === 'hood') {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 60, 6, dt);
      this.camera.updateProjectionMatrix();

      this._v1.set(0, 1.72, 0.85);
      this.rig.bodyPivot.localToWorld(this._v1);
      this.camera.position.copy(this._v1);

      this._v2.set(0, 1.28, 12.0);
      this.rig.bodyPivot.localToWorld(this._v2);
      this.camera.lookAt(this._v2);
    } else if (this.cameraMode === 'cockpit') {
      // Authentic Right-Hand-Drive driver viewpoint looking past steering wheel & split windshield
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 64, 6, dt);
      this.camera.updateProjectionMatrix();

      this._v1.set(-0.38, 1.66, -0.04);
      this.rig.bodyPivot.localToWorld(this._v1);
      this.camera.position.copy(this._v1);

      this._v2.set(-0.32, 1.48, 14.0);
      this.rig.bodyPivot.localToWorld(this._v2);
      this.camera.lookAt(this._v2);
    } else {
      // Interactive orbit following the moving vehicle
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 5, dt);
      this.camera.updateProjectionMatrix();
      this._v3.set(p.x, p.y + 1.0, p.z);
      this._v1.subVectors(this._v3, this.controls.target);
      this.camera.position.add(this._v1);
      this.controls.target.copy(this._v3);
      this.controls.update();
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastTimeMs) / 1000, 0.06);
    this.lastTimeMs = now;
    this.elapsedSec += dt;

    const controls = this.gatherControls();
    const allowDriving = this.appMode === 'drive' && this.currentExploded < 0.05;

    // 1. Step 120Hz leaf-spring physics solver
    const events = this.physics.step(dt, controls, allowDriving);

    // 2. Smoothly damp exploded assembly slider
    const targetExploded = this.appMode === 'inspect' ? this.vehicleConfig.explodedAmount : 0;
    this.currentExploded = THREE.MathUtils.damp(this.currentExploded, targetExploded, 7.5, dt);
    this.rig.setExplodedFactor(this.currentExploded);

    // 3. Apply physics + brake light state to 3D rig
    this.physics.applyToRig(this.rig, this.currentExploded);
    this.rig.setBrakeLights(controls.brake > 0.1 || controls.handbrake);

    // 4. Update procedural Web Audio engine & sound events
    const speedKmh = Math.hypot(this.physics.velocity.x, this.physics.velocity.z) * 3.6;
    if (events.gearShifted) this.audio.playGearShift();
    if (events.creakIntensity > 0.18) this.audio.triggerSuspensionCreak(events.creakIntensity);
    this.audio.update(
      dt,
      this.physics.rpm,
      Math.max(controls.throttle, controls.revAudition),
      speedKmh,
      this.physics.dominantSurface,
      events.avgSlip,
    );

    // 5. Update ocean waves, shadow frustum follow, exhaust/dust particles & camera
    this.world.update(this.elapsedSec, this.physics.position);
    this.updateParticles(dt, Math.max(controls.throttle, controls.revAudition), speedKmh);
    this.updateCamera(dt, speedKmh);

    // 6. Push throttled telemetry snapshot (~18 Hz) to React HUD
    if (now - this.lastTelemetryPushMs >= 55) {
      this.lastTelemetryPushMs = now;
      this.callbacks.onTelemetry(
        this.physics.getTelemetry(controls, this.audio.isRunning(), this.audio.isHornPlaying()),
      );
    }

    // 7. Render frame
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.removeEventListener('pointermove', this.boundPointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);

    this.controls.dispose();
    this.audio.dispose();
    this.rig.dispose();
    this.world.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
