import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { TopHud } from './components/TopHud';
import { MarineDriveSceneController } from './engine/MarineDriveScene';
import {
  DEFAULT_AUDIO_MIXER,
  DEFAULT_PHYSICS_TUNING,
  DEFAULT_VEHICLE_CONFIG,
  type AppMode,
  type AudioMixerConfig,
  type CameraMode,
  type DockTab,
  type InspectedPartInfo,
  type LightingPresetId,
  type PhysicsTuning,
  type VehicleConfig,
  type VehicleTelemetry,
} from './types/vehicle';

const INITIAL_TELEMETRY: VehicleTelemetry = {
  speedKmh: 0,
  rpm: 780,
  gear: 1,
  throttle: 0,
  braking: false,
  handbrake: false,
  surface: 'asphalt',
  pitchDeg: 0,
  rollDeg: 0,
  cgHeightMeters: 1.02,
  massKg: 1880,
  wheels: {
    fl: { compression: 0.42, grounded: true, slip: 0 },
    fr: { compression: 0.42, grounded: true, slip: 0 },
    rl: { compression: 0.42, grounded: true, slip: 0 },
    rr: { compression: 0.42, grounded: true, slip: 0 },
  },
  audioActive: false,
  hornActive: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MarineDriveSceneController | null>(null);

  const [appMode, setAppMode] = useState<AppMode>('drive');
  const [activeTab, setActiveTab] = useState<DockTab>('drive');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [lighting, setLighting] = useState<LightingPresetId>('golden-hour');

  const [vehicleConfig, setVehicleConfig] = useState<VehicleConfig>(DEFAULT_VEHICLE_CONFIG);
  const [physicsTuning, setPhysicsTuning] = useState<PhysicsTuning>(DEFAULT_PHYSICS_TUNING);
  const [audioConfig, setAudioConfig] = useState<AudioMixerConfig>(DEFAULT_AUDIO_MIXER);
  const [telemetry, setTelemetry] = useState<VehicleTelemetry>(INITIAL_TELEMETRY);
  const [inspectedPart, setInspectedPart] = useState<InspectedPartInfo | null>(null);

  const [exportingGlb, setExportingGlb] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3800);
  }, []);

  // Mount WebGL scene controller once inside isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const controller = new MarineDriveSceneController(
      mount,
      DEFAULT_VEHICLE_CONFIG,
      DEFAULT_PHYSICS_TUNING,
      DEFAULT_AUDIO_MIXER,
      'golden-hour',
      {
        onTelemetry: (next) => setTelemetry(next),
        onInspectedPart: (part) => setInspectedPart(part),
        onCameraCycle: (nextCam) => setCameraMode(nextCam),
        onToggleHeadlights: () => {
          setVehicleConfig((prev) => {
            const updated = { ...prev, headlightsOn: !prev.headlightsOn };
            controller.updateVehicleConfig(updated);
            return updated;
          });
        },
        onToggleDock: () => setDockCollapsed((c) => !c),
        onContextLost: (lost) => setWebglLost(lost),
      },
    );

    controllerRef.current = controller;

    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const handleModeChange = useCallback((nextMode: AppMode) => {
    setAppMode(nextMode);
    controllerRef.current?.setAppMode(nextMode);
    if (nextMode === 'inspect') {
      setActiveTab((prev) => (prev === 'drive' ? 'inspect' : prev));
    } else {
      setActiveTab((prev) => (prev === 'inspect' ? 'drive' : prev));
    }
  }, []);

  const handleSelectTab = useCallback((tab: DockTab) => {
    setActiveTab(tab);
    setDockCollapsed(false);
    if (tab === 'inspect') {
      setAppMode('inspect');
      controllerRef.current?.setAppMode('inspect');
    } else if (tab === 'drive') {
      setAppMode('drive');
      controllerRef.current?.setAppMode('drive');
    }
  }, []);

  const handleCameraChange = useCallback((cam: CameraMode) => {
    setCameraMode(cam);
    setAppMode('drive');
    controllerRef.current?.setAppMode('drive');
    controllerRef.current?.setCameraMode(cam);
  }, []);

  const handleLightingChange = useCallback((preset: LightingPresetId) => {
    setLighting(preset);
    controllerRef.current?.setLightingPreset(preset);
    // Auto-flip headlights on at Coastal Dusk for dramatic beams!
    if (preset === 'coastal-dusk') {
      setVehicleConfig((prev) => {
        if (prev.headlightsOn) return prev;
        const next = { ...prev, headlightsOn: true };
        controllerRef.current?.updateVehicleConfig(next);
        return next;
      });
    }
  }, []);

  const handleVehicleConfigChange = useCallback((next: VehicleConfig) => {
    setVehicleConfig(next);
    controllerRef.current?.updateVehicleConfig(next);
  }, []);

  const handlePhysicsChange = useCallback((next: PhysicsTuning) => {
    setPhysicsTuning(next);
    controllerRef.current?.updatePhysicsTuning(next);
  }, []);

  const handleAudioChange = useCallback((next: AudioMixerConfig) => {
    setAudioConfig(next);
    controllerRef.current?.unlockAudio();
    controllerRef.current?.updateAudioConfig(next);
  }, []);

  const handleVirtualDrive = useCallback(
    (control: 'throttle' | 'brake' | 'left' | 'right', active: boolean) => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      if (control === 'throttle') ctrl.setVirtualDrive({ throttle: active ? 1 : 0 });
      if (control === 'brake') ctrl.setVirtualDrive({ brake: active ? 1 : 0 });
      if (control === 'left') ctrl.setVirtualDrive({ steer: active ? 1 : 0 });
      if (control === 'right') ctrl.setVirtualDrive({ steer: active ? -1 : 0 });
    },
    [],
  );

  const handleExportGLB = useCallback(async () => {
    const ctrl = controllerRef.current;
    if (!ctrl || exportingGlb) return;
    setExportingGlb(true);
    try {
      const stats = await ctrl.exportGLB();
      showToast(
        `Exported ${stats.filename} (${stats.sizeKb} KB · ${stats.meshCount} meshes · ${stats.triangleCount.toLocaleString()} tris)`,
      );
    } catch {
      showToast('Could not package GLB model. Please try again.');
    } finally {
      setExportingGlb(false);
    }
  }, [exportingGlb, showToast]);

  const handleExportSpecJSON = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const filename = ctrl.exportSpecJSON();
    showToast(`Downloaded ${filename}`);
  }, [showToast]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0B1215]">
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 h-full w-full"
        aria-label="Marine Drive Chander Gari 3D Viewport"
      />

      {/* Graceful WebGL Context Loss Fallback */}
      {webglLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0B1215]/95 p-6 text-center">
          <div className="max-w-md rounded-xl border border-white/15 bg-[#121D22] p-6">
            <h2
              className="text-lg font-semibold text-[#F4F7F6]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              3D Graphics Context Paused
            </h2>
            <p className="mt-2 text-sm text-[#A6B8BC]">
              The WebGL context was interrupted by the browser. Reload the preview to restore the Marine Drive 3D scene.
            </p>
          </div>
        </div>
      )}

      {/* Minimal Top Brand & Unboxed Tabular Telemetry */}
      <TopHud
        appMode={appMode}
        telemetry={telemetry}
        physicsTuning={physicsTuning}
        inspectedPart={inspectedPart}
        onModeChange={handleModeChange}
        onUnlockAudio={() => controllerRef.current?.unlockAudio()}
      />

      {/* Non-Blocking Export Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed top-20 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#0F8B7D]/55 bg-[#0C1317]/95 px-4 py-2 text-xs font-medium text-[#E8F5F3] shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Single Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <BottomDock
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        appMode={appMode}
        cameraMode={cameraMode}
        lighting={lighting}
        vehicleConfig={vehicleConfig}
        physicsTuning={physicsTuning}
        audioConfig={audioConfig}
        telemetry={telemetry}
        exportingGlb={exportingGlb}
        onCameraChange={handleCameraChange}
        onLightingChange={handleLightingChange}
        onVehicleConfigChange={handleVehicleConfigChange}
        onPhysicsChange={handlePhysicsChange}
        onAudioChange={handleAudioChange}
        onHornPress={(active) => controllerRef.current?.setHornFromUi(active)}
        onRevPress={(active) => controllerRef.current?.setRevAudition(active ? 1 : 0)}
        onVirtualDrive={handleVirtualDrive}
        onShiftGear={(delta) => controllerRef.current?.shiftGear(delta)}
        onDropTest={() => controllerRef.current?.triggerDropTest()}
        onResetVehicle={() => controllerRef.current?.resetVehicle()}
        onExportGLB={handleExportGLB}
        onExportSpecJSON={handleExportSpecJSON}
      />
    </main>
  );
}
