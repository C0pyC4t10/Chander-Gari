import * as THREE from 'three';
import type { PhysicsTuning, TerrainSurface, VehicleTelemetry } from '../types/vehicle';
import {
  FRONT_AXLE_Z,
  HALF_TRACK,
  REAR_AXLE_Z,
  WHEEL_RADIUS,
  type ChanderGariRig,
} from './chanderGariModel';
import { clampVehicleBounds, getTerrainSample, LOOP_RADIUS } from './terrain';

export interface DriveControls {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  revAudition: number; // 0..1 (neutral rev from Sound Mixer)
}

export interface PhysicsStepEvents {
  gearShifted: boolean;
  creakIntensity: number; // 0..1
  avgSlip: number; // 0..1
}

const GEAR_RATIOS = [3.85, 2.34, 1.56, 1.12, 0.84];
const REVERSE_RATIO = 3.65;
const FINAL_DRIVE = 4.55;
const IDLE_RPM = 780;
const REDLINE_RPM = 4200;

interface WheelRuntime {
  localX: number;
  localZ: number;
  compression: number; // 0..1
  prevCompression: number;
  worldY: number;
  grounded: boolean;
  slip: number;
  surface: TerrainSurface;
}

export class ChanderGariPhysics {
  public position = new THREE.Vector3(-LOOP_RADIUS, 2.5, 16);
  public yaw = Math.PI; // Facing -Z toward the coastal timber bridge & sweeping coast
  public velocity = new THREE.Vector3();
  public yawRate = 0;

  // Sprung body kinematics (relative to wheel baseline)
  public heave = 0;
  public heaveVel = 0;
  public pitch = 0;
  public pitchVel = 0;
  public roll = 0;
  public rollVel = 0;

  // Engine & drivetrain state
  public rpm = IDLE_RPM;
  public gear = 1; // -1 = R, 1..5
  public steerAngle = 0;
  public wheelSpinAngle = 0;
  public dominantSurface: TerrainSurface = 'asphalt';
  private shiftCooldown = 0;
  private accumulator = 0;

  public wheels: {
    fl: WheelRuntime;
    fr: WheelRuntime;
    rl: WheelRuntime;
    rr: WheelRuntime;
  };

  private roofCargoLoaded = true;
  private tuning: PhysicsTuning;

  // Pre-allocated scratch vectors (Zero GC in loop)
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();

  constructor(initialTuning: PhysicsTuning, roofCargoLoaded: boolean) {
    this.tuning = { ...initialTuning };
    this.roofCargoLoaded = roofCargoLoaded;
    this.wheels = {
      fl: this.makeWheel(HALF_TRACK, FRONT_AXLE_Z),
      fr: this.makeWheel(-HALF_TRACK, FRONT_AXLE_Z),
      rl: this.makeWheel(HALF_TRACK, REAR_AXLE_Z),
      rr: this.makeWheel(-HALF_TRACK, REAR_AXLE_Z),
    };
    this.resetToMarineDrive();
  }

  private makeWheel(localX: number, localZ: number): WheelRuntime {
    return {
      localX,
      localZ,
      compression: 0.35,
      prevCompression: 0.35,
      worldY: 2.0,
      grounded: true,
      slip: 0,
      surface: 'asphalt',
    };
  }

  public setTuning(next: PhysicsTuning) {
    this.tuning = { ...next };
  }

  public setRoofCargo(loaded: boolean) {
    this.roofCargoLoaded = loaded;
  }

  public shiftManual(delta: 1 | -1) {
    if (this.tuning.transmission !== 'manual') return;
    if (delta > 0) {
      if (this.gear === -1) this.gear = 1;
      else this.gear = Math.min(5, this.gear + 1);
    } else {
      if (this.gear === 1) this.gear = -1;
      else if (this.gear > 1) this.gear -= 1;
    }
    this.shiftCooldown = 0.25;
  }

  public resetToMarineDrive() {
    const startX = -LOOP_RADIUS;
    const startZ = 16;
    const sample = getTerrainSample(startX, startZ);
    this.position.set(startX, sample.height + WHEEL_RADIUS + 0.06, startZ);
    this.yaw = Math.PI; // Facing -Z straight toward the wooden bridge on Marine Drive
    this.velocity.set(0, 0, 0);
    this.yawRate = 0;
    this.heave = 0;
    this.heaveVel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.rpm = IDLE_RPM;
    this.gear = 1;
    this.steerAngle = 0;
    this.dominantSurface = sample.surface;
  }

  /**
   * Drops the sprung chassis cleanly to demonstrate soft elliptical leaf-spring travel in Inspect mode.
   */
  public triggerDropTest() {
    this.heave += 0.24;
    this.heaveVel = -1.65;
    this.rollVel += 0.9;
    this.pitchVel -= 0.55;
  }

  public getMassKg(): number {
    return this.roofCargoLoaded ? 1880 : 1620;
  }

  public getCgHeightMeters(): number {
    return (this.roofCargoLoaded ? 1.02 : 0.86) + this.tuning.rideHeight * 0.65;
  }

  /**
   * Vintage 4-cylinder diesel torque curve (Nm) — strong low-end pulling grunt.
   */
  private getDieselTorqueNm(rpm: number): number {
    const norm = THREE.MathUtils.clamp((rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0, 1);
    // Peaks strongly around 1,850 - 2,400 RPM (norm ~ 0.35), tapers after 3,500 RPM
    const peakCurve = Math.sin(Math.pow(norm, 0.72) * Math.PI * 0.92);
    return 145 + 185 * Math.max(0.15, peakCurve);
  }

  public step(dt: number, controls: DriveControls, allowDriving: boolean): PhysicsStepEvents {
    const clampedDt = Math.min(dt, 0.05);
    this.accumulator += clampedDt;
    const fixedStep = 1 / 120;

    let gearShifted = false;
    let maxCreak = 0;
    let avgSlip = 0;

    while (this.accumulator >= fixedStep) {
      const ev = this.fixedSubstep(fixedStep, controls, allowDriving);
      if (ev.gearShifted) gearShifted = true;
      if (ev.creakIntensity > maxCreak) maxCreak = ev.creakIntensity;
      avgSlip = ev.avgSlip;
      this.accumulator -= fixedStep;
    }

    return {
      gearShifted,
      creakIntensity: maxCreak,
      avgSlip,
    };
  }

  private fixedSubstep(
    dt: number,
    controls: DriveControls,
    allowDriving: boolean,
  ): PhysicsStepEvents {
    let gearShifted = false;
    let creakIntensity = 0;
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);

    const mass = this.getMassKg();
    const cgHeight = this.getCgHeightMeters();

    // Forward (+Z local) and Right (-X local, since Three.js +X is left when facing +Z)
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    this._fwd.set(sinY, 0, cosY);
    this._right.set(-cosY, 0, sinY);

    const fwdSpeed = this.velocity.dot(this._fwd);
    const latSpeed = this.velocity.dot(this._right);
    const absSpeed = Math.abs(fwdSpeed);

    // Steering response with speed sensitivity (classic heavy manual Jeep steering)
    const maxSteer = THREE.MathUtils.lerp(0.56, 0.28, THREE.MathUtils.clamp(absSpeed / 24, 0, 1));
    const targetSteer = allowDriving ? controls.steer * maxSteer : 0;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 9.5, dt);

    // =========================================================================
    // 1. SAMPLE TERRAIN AT ALL 4 WHEELS & COMPUTE LEAF-SPRING SUSPENSION FORCES
    // =========================================================================
    const restTravel = 0.24;
    const springBaseY = this.position.y + this.heave;
    const wheelList = [this.wheels.fl, this.wheels.fr, this.wheels.rl, this.wheels.rr];

    let groundAvgY = 0;
    let terrainPitchTarget = 0;
    let terrainRollTarget = 0;
    let surfaceCounts: Record<TerrainSurface, number> = {
      asphalt: 0,
      sand: 0,
      dirt: 0,
      bridge: 0,
    };

    for (const w of wheelList) {
      // Transform local wheel mount into world XZ
      const wx = this.position.x + w.localX * cosY + w.localZ * sinY;
      const wz = this.position.z - w.localX * sinY + w.localZ * cosY;
      const sample = getTerrainSample(wx, wz);

      w.worldY = sample.height;
      w.surface = sample.surface;
      surfaceCounts[sample.surface] += 1;
      groundAvgY += sample.height;

      // Corner height of sprung body above wheel contact
      const cornerBodyOffset =
        -w.localZ * Math.sin(this.pitch) + w.localX * Math.sin(this.roll);
      const hubNominalY = springBaseY + cornerBodyOffset - (WHEEL_RADIUS + this.tuning.rideHeight);
      const compressionDist = sample.height + WHEEL_RADIUS - (hubNominalY + WHEEL_RADIUS);

      w.prevCompression = w.compression;
      const normComp = THREE.MathUtils.clamp(0.42 + compressionDist / (restTravel * 1.45), 0, 1);
      w.compression = normComp;
      w.grounded = compressionDist > -restTravel * 0.85;

      const compVel = Math.abs(w.compression - w.prevCompression) / dt;
      if (compVel > 2.4) {
        creakIntensity = Math.max(creakIntensity, THREE.MathUtils.clamp((compVel - 2.4) / 6.5, 0, 1));
      }
    }

    // Dominant surface under the 4 tires
    let bestSurf: TerrainSurface = 'asphalt';
    let bestCount = -1;
    for (const s of ['asphalt', 'bridge', 'sand', 'dirt'] as TerrainSurface[]) {
      if (surfaceCounts[s] > bestCount) {
        bestCount = surfaceCounts[s];
        bestSurf = s;
      }
    }
    this.dominantSurface = bestSurf;

    groundAvgY *= 0.25;
    const frontGroundY = (this.wheels.fl.worldY + this.wheels.fr.worldY) * 0.5;
    const rearGroundY = (this.wheels.rl.worldY + this.wheels.rr.worldY) * 0.5;
    const leftGroundY = (this.wheels.fl.worldY + this.wheels.rl.worldY) * 0.5;
    const rightGroundY = (this.wheels.fr.worldY + this.wheels.rr.worldY) * 0.5;

    terrainPitchTarget = Math.atan2(rearGroundY - frontGroundY, FRONT_AXLE_Z - REAR_AXLE_Z);
    terrainRollTarget = Math.atan2(leftGroundY - rightGroundY, HALF_TRACK * 2);

    // =========================================================================
    // 2. ENGINE, 5-SPEED DIESEL GEARBOX & SURFACE TRACTION
    // =========================================================================
    let throttleInput = allowDriving ? controls.throttle : 0;
    let brakeInput = allowDriving ? controls.brake : 0;
    const handbrake = allowDriving && controls.handbrake;

    // Auto gearbox reverse/drive switching & shift schedule
    if (this.tuning.transmission === 'auto' && allowDriving) {
      if (brakeInput > 0.2 && fwdSpeed < 0.85 && throttleInput < 0.1) {
        if (this.gear !== -1) {
          this.gear = -1;
          gearShifted = true;
        }
        // Swap brake pedal into reverse throttle when stopped/reversing
        throttleInput = brakeInput;
        brakeInput = 0;
      } else if (throttleInput > 0.1 && this.gear === -1 && fwdSpeed > -0.85) {
        this.gear = 1;
        gearShifted = true;
      }
    }

    const activeRatio =
      this.gear === -1 ? -REVERSE_RATIO : GEAR_RATIOS[THREE.MathUtils.clamp(this.gear - 1, 0, 4)];
    const wheelRpmFromSpeed = (fwdSpeed / (2 * Math.PI * WHEEL_RADIUS)) * 60;
    const coupledRpm = Math.abs(wheelRpmFromSpeed * activeRatio * FINAL_DRIVE);

    // Audition neutral rev from Sound Mixer or clutch slip at low speeds
    const revTarget =
      IDLE_RPM + Math.max(throttleInput, controls.revAudition) * (REDLINE_RPM - IDLE_RPM) * 0.92;
    const targetRpm =
      controls.revAudition > 0.05 || !allowDriving
        ? revTarget
        : Math.max(IDLE_RPM + throttleInput * 750, Math.min(REDLINE_RPM, coupledRpm + throttleInput * 360));

    this.rpm = THREE.MathUtils.damp(this.rpm, targetRpm, throttleInput > 0.1 ? 8.5 : 5.5, dt);

    // Automatic upshift / downshift for 5-speed diesel gearbox
    if (this.tuning.transmission === 'auto' && this.gear >= 1 && this.shiftCooldown <= 0 && allowDriving) {
      if (this.rpm > 3550 && this.gear < 5 && throttleInput > 0.25) {
        this.gear += 1;
        this.shiftCooldown = 0.48;
        gearShifted = true;
      } else if (this.rpm < 1380 && this.gear > 1 && absSpeed > 2.2) {
        this.gear -= 1;
        this.shiftCooldown = 0.45;
        gearShifted = true;
      }
    }

    // Surface physical grip & rolling resistance
    const surfaceGrip: Record<TerrainSurface, number> = {
      asphalt: 1.0,
      bridge: 0.92,
      dirt: 0.78,
      sand: 0.62,
    };
    const surfaceRollDrag: Record<TerrainSurface, number> = {
      asphalt: 0.018,
      bridge: 0.022,
      dirt: 0.044,
      sand: 0.072,
    };

    const grip = surfaceGrip[this.dominantSurface];
    const rollDrag = surfaceRollDrag[this.dominantSurface];

    // 4WD gives huge traction advantage on loose Cox's Bazar sand and Teknaf dirt hills!
    const drivetrainTraction =
      this.tuning.drivetrain === '4WD'
        ? 1.0
        : this.dominantSurface === 'asphalt' || this.dominantSurface === 'bridge'
          ? 0.96
          : 0.64;

    const engineTorque = this.getDieselTorqueNm(this.rpm) * throttleInput;
    const wheelForceRaw = (engineTorque * activeRatio * FINAL_DRIVE * 0.68) / WHEEL_RADIUS;
    const maxTractionForce = mass * 9.81 * grip * drivetrainTraction * 0.92;
    const driveForce = THREE.MathUtils.clamp(wheelForceRaw, -maxTractionForce, maxTractionForce);

    // Longitudinal slip metric for wheelspin audio & telemetry
    const longitudinalSlip =
      Math.abs(wheelForceRaw) > maxTractionForce * 0.85
        ? THREE.MathUtils.clamp((Math.abs(wheelForceRaw) - maxTractionForce * 0.85) / (maxTractionForce * 0.9), 0, 1)
        : 0;

    // Gravity slope component along vehicle forward direction (makes hills genuinely pull back!)
    const slopeForce = mass * 9.81 * Math.sin(terrainPitchTarget) * 1.15;

    // Braking & handbrake force
    const brakeStrength = handbrake ? 14500 : brakeInput * 12800;
    const brakeForce = absSpeed > 0.08 ? -Math.sign(fwdSpeed) * brakeStrength * grip : 0;

    // Aerodynamic drag + rolling resistance + engine braking
    const aeroDrag = -0.68 * fwdSpeed * absSpeed;
    const rollForce = -Math.sign(fwdSpeed) * mass * 9.81 * rollDrag * THREE.MathUtils.clamp(absSpeed * 2, 0, 1);
    const engineBrake =
      throttleInput < 0.05 && absSpeed > 0.3 ? -Math.sign(fwdSpeed) * 420 * Math.abs(activeRatio) * 0.35 : 0;

    const totalFwdForce = driveForce + slopeForce + brakeForce + aeroDrag + rollForce + engineBrake;
    let nextFwdSpeed = fwdSpeed + (totalFwdForce / mass) * dt;

    // Stop cleanly at crawl speeds when braking/idle
    if (
      Math.abs(throttleInput) < 0.04 &&
      (brakeInput > 0.1 || handbrake || Math.abs(slopeForce) < 600) &&
      Math.abs(nextFwdSpeed) < 0.12
    ) {
      nextFwdSpeed = 0;
    }

    // Clamp top speed authentically for a vintage heavy Chander Gari (~76 km/h = 21.1 m/s)
    nextFwdSpeed = THREE.MathUtils.clamp(nextFwdSpeed, -8.5, 21.2);

    // Lateral grip & heavy 4x4 cornering yaw dynamics
    const wheelbase = FRONT_AXLE_Z - REAR_AXLE_Z;
    const targetYawRate =
      absSpeed > 0.15 ? (nextFwdSpeed / wheelbase) * Math.tan(this.steerAngle) * (handbrake ? 1.38 : 1.0) : 0;
    const latGripFactor = (handbrake ? 2.4 : 7.8) * grip * (this.tuning.drivetrain === '4WD' ? 1.12 : 0.94);

    this.yawRate = THREE.MathUtils.damp(this.yawRate, targetYawRate, latGripFactor, dt);
    this.yaw += this.yawRate * dt;

    const nextLatSpeed = THREE.MathUtils.damp(latSpeed, 0, latGripFactor * 1.15, dt);
    const lateralSlip = THREE.MathUtils.clamp(Math.abs(nextLatSpeed) / 4.2 + (handbrake && absSpeed > 2 ? 0.55 : 0), 0, 1);

    // Reconstruct world velocity
    const newSin = Math.sin(this.yaw);
    const newCos = Math.cos(this.yaw);
    this.velocity.set(
      newSin * nextFwdSpeed - newCos * nextLatSpeed,
      0,
      newCos * nextFwdSpeed + newSin * nextLatSpeed,
    );

    if (allowDriving) {
      this.position.x += this.velocity.x * dt;
      this.position.z += this.velocity.z * dt;

      const clamped = clampVehicleBounds(this.position.x, this.position.z);
      if (clamped.hitBoundary) {
        this.position.x = clamped.x;
        this.position.z = clamped.z;
        this.velocity.multiplyScalar(0.35);
      }
    } else {
      this.velocity.multiplyScalar(0.85);
    }

    // =========================================================================
    // 3. SOFT LEAF-SPRING CHASSIS HEAVE, PITCH & BODY ROLL SPRING-DAMPER SOLVER
    // =========================================================================
    const targetBaseY = groundAvgY + WHEEL_RADIUS + this.tuning.rideHeight;
    const heightError = targetBaseY - this.position.y;
    // Follow gross ground elevation smoothly while letting leaf springs absorb shocks!
    const prevBaseY = this.position.y;
    this.position.y += heightError * Math.min(1, dt * 16);
    const groundRiseImpulse = (this.position.y - prevBaseY) / dt;

    // Heave spring-damper (soft vintage leaf springs!)
    const kHeave = 42 * this.tuning.springStiffness * (1620 / mass);
    const cHeave = 6.2 * this.tuning.dampingRatio;
    const heaveAccel = -kHeave * this.heave - cHeave * this.heaveVel - groundRiseImpulse * 0.52;
    this.heaveVel += heaveAccel * dt;
    this.heave = THREE.MathUtils.clamp(this.heave + this.heaveVel * dt, -0.22, 0.28);

    // Pitch spring-damper (squat under diesel torque, nose-dive under braking, slope alignment)
    const longAccel = (nextFwdSpeed - fwdSpeed) / dt;
    const squatTarget = THREE.MathUtils.clamp(-longAccel * 0.016 * (cgHeight / 0.86), -0.14, 0.14);
    const targetPitch = terrainPitchTarget + squatTarget;
    const kPitch = 36 * this.tuning.springStiffness;
    const cPitch = 6.4 * this.tuning.dampingRatio;
    const pitchAccel = kPitch * (targetPitch - this.pitch) - cPitch * this.pitchVel;
    this.pitchVel += pitchAccel * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, -0.34, 0.34);

    // Roll spring-damper (authentic tall-CG Chander Gari body roll — roof cargo amplifies roll!)
    const lateralG = nextFwdSpeed * this.yawRate;
    const rollSensitivity = 0.032 * (cgHeight / 0.86) * (this.roofCargoLoaded ? 1.32 : 1.0);
    const targetRoll =
      terrainRollTarget + THREE.MathUtils.clamp(-lateralG * rollSensitivity, -0.24, 0.24);
    const kRoll = 30 * this.tuning.springStiffness;
    const cRoll = 5.4 * this.tuning.dampingRatio;
    const rollAccel = kRoll * (targetRoll - this.roll) - cRoll * this.rollVel;
    this.rollVel += rollAccel * dt;
    this.roll = THREE.MathUtils.clamp(this.roll + this.rollVel * dt, -0.36, 0.36);

    // Add subtle diesel idle chassis vibration!
    const idleVib = Math.sin(performance.now() * 0.045) * (0.0022 + throttleInput * 0.003);
    this.heave += idleVib * dt * 6;

    // Wheel spin & per-wheel slip metrics
    const avgSlip = THREE.MathUtils.clamp(Math.max(longitudinalSlip, lateralSlip), 0, 1);
    const spinRate = (nextFwdSpeed / WHEEL_RADIUS) * (1 + longitudinalSlip * 0.45);
    this.wheelSpinAngle += spinRate * dt;

    for (const w of wheelList) {
      w.slip = avgSlip;
    }

    if (Math.abs(this.heaveVel) > 0.72) {
      creakIntensity = Math.max(creakIntensity, THREE.MathUtils.clamp((Math.abs(this.heaveVel) - 0.72) / 1.4, 0, 1));
    }

    return {
      gearShifted,
      creakIntensity,
      avgSlip,
    };
  }

  /**
   * Synchronizes the 3D ChanderGariRig meshes with current physics state (chassis, solid axles, 4 wheels, steering wheel).
   */
  public applyToRig(rig: ChanderGariRig, explodedFactor: number) {
    rig.root.position.set(this.position.x, this.position.y - WHEEL_RADIUS, this.position.z);
    rig.root.rotation.set(0, this.yaw, 0);

    // Sprung chassis + body heave, pitch, roll
    rig.bodyPivot.position.set(0, this.heave + this.tuning.rideHeight, 0);
    rig.bodyPivot.rotation.set(this.pitch, 0, this.roll);

    // Individual wheel hub vertical articulation matching exact ground contour
    const baseGroundRef = this.position.y - WHEEL_RADIUS;
    const yFL = THREE.MathUtils.clamp(this.wheels.fl.worldY - baseGroundRef + WHEEL_RADIUS, 0.2, 0.75);
    const yFR = THREE.MathUtils.clamp(this.wheels.fr.worldY - baseGroundRef + WHEEL_RADIUS, 0.2, 0.75);
    const yRL = THREE.MathUtils.clamp(this.wheels.rl.worldY - baseGroundRef + WHEEL_RADIUS, 0.2, 0.75);
    const yRR = THREE.MathUtils.clamp(this.wheels.rr.worldY - baseGroundRef + WHEEL_RADIUS, 0.2, 0.75);

    const spreadX = explodedFactor * 0.52;
    const spreadZ = explodedFactor * 0.24;

    rig.wheels.fl.steerPivot.position.set(HALF_TRACK + spreadX, yFL, FRONT_AXLE_Z + spreadZ);
    rig.wheels.fr.steerPivot.position.set(-HALF_TRACK - spreadX, yFR, FRONT_AXLE_Z + spreadZ);
    rig.wheels.rl.steerPivot.position.set(HALF_TRACK + spreadX, yRL, REAR_AXLE_Z - spreadZ);
    rig.wheels.rr.steerPivot.position.set(-HALF_TRACK - spreadX, yRR, REAR_AXLE_Z - spreadZ);

    // Front wheel steering & all-wheel rolling spin
    rig.wheels.fl.steerPivot.rotation.y = this.steerAngle;
    rig.wheels.fr.steerPivot.rotation.y = this.steerAngle;

    rig.wheels.fl.spinGroup.rotation.x = this.wheelSpinAngle;
    rig.wheels.fr.spinGroup.rotation.x = this.wheelSpinAngle;
    rig.wheels.rl.spinGroup.rotation.x = this.wheelSpinAngle;
    rig.wheels.rr.spinGroup.rotation.x = this.wheelSpinAngle;

    // Solid front & rear axle tilt connecting left/right wheel hubs!
    rig.frontAxleGroup.position.set(0, (yFL + yFR) * 0.5, FRONT_AXLE_Z + spreadZ * 0.5);
    rig.frontAxleGroup.rotation.z = Math.atan2(yFL - yFR, HALF_TRACK * 2);

    rig.rearAxleGroup.position.set(0, (yRL + yRR) * 0.5, REAR_AXLE_Z - spreadZ * 0.5);
    rig.rearAxleGroup.rotation.z = Math.atan2(yRL - yRR, HALF_TRACK * 2);

    // Right-hand-drive steering wheel rotates proportionally to front steer angle!
    rig.steeringWheelMesh.rotation.z = -this.steerAngle * 3.2;

    // Grounded contact shadow tilts smoothly with terrain slope
    rig.contactShadow.position.y = Math.min(yFL, yFR, yRL, yRR) - WHEEL_RADIUS + 0.04;
  }

  public getTelemetry(
    controls: DriveControls,
    audioActive: boolean,
    hornActive: boolean,
  ): VehicleTelemetry {
    const speedKmh = Math.hypot(this.velocity.x, this.velocity.z) * 3.6;
    return {
      speedKmh,
      rpm: Math.round(this.rpm),
      gear: this.gear,
      throttle: Math.max(controls.throttle, controls.revAudition),
      braking: controls.brake > 0.1 || controls.handbrake,
      handbrake: controls.handbrake,
      surface: this.dominantSurface,
      pitchDeg: THREE.MathUtils.radToDeg(this.pitch),
      rollDeg: THREE.MathUtils.radToDeg(this.roll),
      cgHeightMeters: this.getCgHeightMeters(),
      massKg: this.getMassKg(),
      wheels: {
        fl: {
          compression: this.wheels.fl.compression,
          grounded: this.wheels.fl.grounded,
          slip: this.wheels.fl.slip,
        },
        fr: {
          compression: this.wheels.fr.compression,
          grounded: this.wheels.fr.grounded,
          slip: this.wheels.fr.slip,
        },
        rl: {
          compression: this.wheels.rl.compression,
          grounded: this.wheels.rl.grounded,
          slip: this.wheels.rl.slip,
        },
        rr: {
          compression: this.wheels.rr.compression,
          grounded: this.wheels.rr.grounded,
          slip: this.wheels.rr.slip,
        },
      },
      audioActive,
      hornActive,
    };
  }
}
