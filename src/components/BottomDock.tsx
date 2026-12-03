import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  FileJson,
  Lightbulb,
  Palette,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  LIVERY_SPECS,
  PLATE_SPECS,
  type AppMode,
  type AudioMixerConfig,
  type CameraMode,
  type DockTab,
  type HornStyleId,
  type LightingPresetId,
  type LiveryId,
  type PhysicsTuning,
  type PlatePresetId,
  type VehicleConfig,
  type VehicleTelemetry,
} from '../types/vehicle';

interface BottomDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
  appMode: AppMode;
  cameraMode: CameraMode;
  lighting: LightingPresetId;
  vehicleConfig: VehicleConfig;
  physicsTuning: PhysicsTuning;
  audioConfig: AudioMixerConfig;
  telemetry: VehicleTelemetry;
  exportingGlb: boolean;
  onCameraChange: (cam: CameraMode) => void;
  onLightingChange: (preset: LightingPresetId) => void;
  onVehicleConfigChange: (next: VehicleConfig) => void;
  onPhysicsChange: (next: PhysicsTuning) => void;
  onAudioChange: (next: AudioMixerConfig) => void;
  onHornPress: (active: boolean) => void;
  onRevPress: (active: boolean) => void;
  onVirtualDrive: (control: 'throttle' | 'brake' | 'left' | 'right', active: boolean) => void;
  onShiftGear: (delta: 1 | -1) => void;
  onDropTest: () => void;
  onResetVehicle: () => void;
  onExportGLB: () => void;
  onExportSpecJSON: () => void;
}

const TABS: { id: DockTab; label: string }[] = [
  { id: 'drive', label: 'Drive' },
  { id: 'inspect', label: 'Inspect' },
  { id: 'livery', label: 'Livery & Rig' },
  { id: 'physics', label: 'Physics' },
  { id: 'sound', label: 'Sound Mixer' },
  { id: 'export', label: 'Export GLB' },
];

export function BottomDock({
  collapsed,
  onToggleCollapse,
  activeTab,
  onSelectTab,
  cameraMode,
  lighting,
  vehicleConfig,
  physicsTuning,
  audioConfig,
  telemetry,
  exportingGlb,
  onCameraChange,
  onLightingChange,
  onVehicleConfigChange,
  onPhysicsChange,
  onAudioChange,
  onHornPress,
  onRevPress,
  onVirtualDrive,
  onShiftGear,
  onDropTest,
  onResetVehicle,
  onExportGLB,
  onExportSpecJSON,
}: BottomDockProps) {
  const wheelEntries: [string, number][] = [
    ['FL', telemetry.wheels.fl.compression],
    ['FR', telemetry.wheels.fr.compression],
    ['RL', telemetry.wheels.rl.compression],
    ['RR', telemetry.wheels.rr.compression],
  ];

  return (
    <div
      className="pointer-events-none fixed bottom-4 left-1/2 z-20 flex w-[min(940px,95vw)] -translate-x-1/2 flex-col items-center transition-transform duration-200 ease-out"
      style={{
        transform: collapsed ? 'translate(-50%, calc(100% - 34px))' : 'translate(-50%, 0)',
      }}
    >
      {/* Clean Collapse / Expand Handle pinned to top of dock */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-t-lg rounded-b-md bg-[#0C1317]/90 border border-white/14 px-3.5 py-1 text-xs font-medium text-[#C8D6D8] hover:text-[#F4F7F6] transition-colors whitespace-nowrap cursor-pointer"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? 'Show Controls (U)' : 'Hide Controls (U)'}</span>
      </button>

      {/* Main Consolidated Bottom Dock (No backdrop-filter over WebGL!) */}
      <section
        aria-label="Chander Gari Studio Controls"
        className="pointer-events-auto w-full rounded-xl bg-[#0C1317]/92 border border-white/14 shadow-[0_14px_40px_rgba(0,0,0,0.45)] overflow-hidden"
      >
        {/* Tab Bar Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2 overflow-x-auto">
          <div className="flex items-center gap-1">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0F8B7D] text-[#F4F7F6]'
                      : 'text-[#9CB0B4] hover:text-[#F4F7F6] hover:bg-white/6'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Persistent Quick Actions: Mute + Iconic Horn */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onMouseDown={() => onHornPress(true)}
              onMouseUp={() => onHornPress(false)}
              onMouseLeave={() => onHornPress(false)}
              onTouchStart={(e) => {
                e.preventDefault();
                onHornPress(true);
              }}
              onTouchEnd={() => onHornPress(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                telemetry.hornActive
                  ? 'bg-[#F5A623] text-[#0B1215]'
                  : 'bg-[#1A272D] text-[#F5A623] border border-[#F5A623]/35 hover:bg-[#23353D]'
              }`}
            >
              Horn (H)
            </button>

            <button
              type="button"
              onClick={() => onAudioChange({ ...audioConfig, muted: !audioConfig.muted })}
              aria-label={audioConfig.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-7 w-7 items-center justify-center rounded-md bg-[#162228] text-[#C8D6D8] hover:text-white cursor-pointer"
            >
              {audioConfig.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Active Tab Body */}
        <div className="px-4 py-3 text-xs">
          {/* ============================================================== */}
          {/* TAB 1: DRIVE CONTROLS                                          */}
          {/* ============================================================== */}
          {activeTab === 'drive' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Camera Selector */}
              <div className="flex items-center gap-2">
                <Camera className="h-3.5 w-3.5 text-[#8EA2A6] shrink-0" />
                <div className="flex items-center gap-1 rounded-lg bg-[#141F24] p-0.5">
                  {(
                    [
                      ['chase', 'Chase'],
                      ['hood', 'Hood'],
                      ['cockpit', 'Cockpit'],
                      ['orbit', 'Orbit'],
                    ] as [CameraMode, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onCameraChange(id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        cameraMode === id
                          ? 'bg-[#0F8B7D] text-white'
                          : 'text-[#9CB0B4] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Drivetrain + Transmission + Headlights + Reset */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPhysicsChange({
                      ...physicsTuning,
                      drivetrain: physicsTuning.drivetrain === '4WD' ? '2WD' : '4WD',
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-md font-mono font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    physicsTuning.drivetrain === '4WD'
                      ? 'bg-[#0F8B7D]/25 text-[#5CE1CF] border border-[#0F8B7D]/50'
                      : 'bg-[#162228] text-[#B8C7C9] border border-white/10'
                  }`}
                >
                  {physicsTuning.drivetrain}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onPhysicsChange({
                      ...physicsTuning,
                      transmission: physicsTuning.transmission === 'auto' ? 'manual' : 'auto',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-md bg-[#162228] text-[#D8E2E0] border border-white/10 hover:border-white/25 whitespace-nowrap cursor-pointer"
                >
                  {physicsTuning.transmission === 'auto' ? 'Auto Gear' : 'Manual (Q/E)'}
                </button>

                {physicsTuning.transmission === 'manual' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onShiftGear(-1)}
                      className="px-2 py-1.5 rounded-md bg-[#162228] text-[#F4F7F6] hover:bg-[#1E2E36] cursor-pointer"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => onShiftGear(1)}
                      className="px-2 py-1.5 rounded-md bg-[#162228] text-[#F4F7F6] hover:bg-[#1E2E36] cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onVehicleConfigChange({
                      ...vehicleConfig,
                      headlightsOn: !vehicleConfig.headlightsOn,
                    })
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    vehicleConfig.headlightsOn
                      ? 'bg-[#F5A623]/20 text-[#F5A623] border border-[#F5A623]/45'
                      : 'bg-[#162228] text-[#B8C7C9] border border-white/10 hover:text-white'
                  }`}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>Lights (L)</span>
                </button>

                <button
                  type="button"
                  onClick={onResetVehicle}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#162228] text-[#C8D6D8] border border-white/10 hover:text-white whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset (R)</span>
                </button>
              </div>

              {/* Touch / Mouse Drive Triggers + Key Guide */}
              <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-[11px] text-[#8EA2A6]">
                <span>
                  Keys: <strong className="text-[#D8E2E0]">WASD / Arrows</strong> Drive ·{' '}
                  <strong className="text-[#D8E2E0]">Space</strong> Handbrake ·{' '}
                  <strong className="text-[#D8E2E0]">C</strong> Camera ·{' '}
                  <strong className="text-[#D8E2E0]">H</strong> Horn
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['left', 'Left'],
                      ['right', 'Right'],
                      ['brake', 'Brake / Rev'],
                      ['throttle', 'Accelerate'],
                    ] as const
                  ).map(([ctrl, lbl]) => (
                    <button
                      key={ctrl}
                      type="button"
                      onMouseDown={() => onVirtualDrive(ctrl, true)}
                      onMouseUp={() => onVirtualDrive(ctrl, false)}
                      onMouseLeave={() => onVirtualDrive(ctrl, false)}
                      onTouchStart={(e) => {
                        e.preventDefault();
                        onVirtualDrive(ctrl, true);
                      }}
                      onTouchEnd={() => onVirtualDrive(ctrl, false)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                        ctrl === 'throttle'
                          ? 'bg-[#0F8B7D] text-white'
                          : 'bg-[#162228] text-[#D8E2E0] hover:bg-[#1F2F37]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: 360° INSPECT & EXPLODED ASSEMBLY                        */}
          {/* ============================================================== */}
          {activeTab === 'inspect' && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-1 min-w-[230px] flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#D8E2E0]">Exploded Assembly View</span>
                  <span className="font-mono tabular-nums text-[#F5A623]">
                    {Math.round(vehicleConfig.explodedAmount * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={vehicleConfig.explodedAmount}
                  onChange={(e) =>
                    onVehicleConfigChange({
                      ...vehicleConfig,
                      explodedAmount: parseFloat(e.target.value),
                    })
                  }
                  className="md-slider w-full"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onDropTest}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0F8B7D] hover:bg-[#129e8e] text-white font-medium whitespace-nowrap cursor-pointer"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  <span>Leaf-Spring Drop Test</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onVehicleConfigChange({
                      ...vehicleConfig,
                      explodedAmount: vehicleConfig.explodedAmount > 0.1 ? 0 : 0.85,
                    })
                  }
                  className="px-3 py-1.5 rounded-md bg-[#162228] text-[#D8E2E0] border border-white/10 hover:border-white/25 whitespace-nowrap cursor-pointer"
                >
                  {vehicleConfig.explodedAmount > 0.1 ? 'Assemble' : 'Expand All'}
                </button>
              </div>

              {/* Coastal Lighting Presets */}
              <div className="flex items-center gap-1.5">
                <span className="text-[#8EA2A6] whitespace-nowrap">Lighting</span>
                <div className="flex items-center gap-1 rounded-lg bg-[#141F24] p-0.5">
                  {(
                    [
                      ['golden-hour', 'Golden Hour'],
                      ['tropical-noon', 'Midday'],
                      ['coastal-dusk', 'Dusk'],
                    ] as [LightingPresetId, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onLightingChange(id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                        lighting === id ? 'bg-[#0F8B7D] text-white' : 'text-[#9CB0B4] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: LIVERY, FOLK-ART & UTILITY RIG                          */}
          {/* ============================================================== */}
          {activeTab === 'livery' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Palette className="h-3.5 w-3.5 text-[#8EA2A6] shrink-0" />
                  {(Object.keys(LIVERY_SPECS) as LiveryId[]).map((id) => {
                    const spec = LIVERY_SPECS[id];
                    const selected = vehicleConfig.livery === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onVehicleConfigChange({ ...vehicleConfig, livery: id })}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                          selected
                            ? 'bg-[#16282E] border-[#0F8B7D] text-[#F4F7F6]'
                            : 'bg-[#121C21] border-white/10 text-[#A6B8BC] hover:border-white/25'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-sm border border-white/30 shrink-0"
                          style={{ backgroundColor: spec.bodyHex }}
                        />
                        <span>{spec.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-2.5">
                {/* Bengali Plate Presets */}
                <div className="flex items-center gap-2">
                  <span className="text-[#8EA2A6] whitespace-nowrap">Bengali Plate</span>
                  <div className="flex items-center gap-1 rounded-lg bg-[#141F24] p-0.5">
                    {(Object.keys(PLATE_SPECS) as PlatePresetId[]).map((pid) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => onVehicleConfigChange({ ...vehicleConfig, plate: pid })}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                          vehicleConfig.plate === pid
                            ? 'bg-[#0F8B7D] text-white'
                            : 'text-[#9CB0B4] hover:text-white'
                        }`}
                      >
                        {PLATE_SPECS[pid].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Toggleable Rear Spare Tire */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onVehicleConfigChange({
                        ...vehicleConfig,
                        spareTireMounted: !vehicleConfig.spareTireMounted,
                      })
                    }
                    className={`px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer ${
                      vehicleConfig.spareTireMounted
                        ? 'bg-[#0F8B7D]/20 border-[#0F8B7D]/55 text-[#7AE8DA]'
                        : 'bg-[#141F24] border-white/10 text-[#9CB0B4]'
                    }`}
                  >
                    Rear Spare Tire: {vehicleConfig.spareTireMounted ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: LEAF-SPRING 4x4 PHYSICS TUNER & LIVE TELEMETRY          */}
          {/* ============================================================== */}
          {activeTab === 'physics' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
              <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Leaf Stiffness</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(physicsTuning.springStiffness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.05}
                    value={physicsTuning.springStiffness}
                    onChange={(e) =>
                      onPhysicsChange({
                        ...physicsTuning,
                        springStiffness: parseFloat(e.target.value),
                      })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Shock Damping</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(physicsTuning.dampingRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.6}
                    step={0.05}
                    value={physicsTuning.dampingRatio}
                    onChange={(e) =>
                      onPhysicsChange({
                        ...physicsTuning,
                        dampingRatio: parseFloat(e.target.value),
                      })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Ride Lift</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {physicsTuning.rideHeight >= 0 ? '+' : ''}
                      {Math.round(physicsTuning.rideHeight * 100)} cm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.08}
                    max={0.16}
                    step={0.01}
                    value={physicsTuning.rideHeight}
                    onChange={(e) =>
                      onPhysicsChange({
                        ...physicsTuning,
                        rideHeight: parseFloat(e.target.value),
                      })
                    }
                    className="md-slider w-full"
                  />
                </label>
              </div>

              {/* Compact 4-Corner Leaf-Spring Compression & Mass Telemetry */}
              <div className="md:col-span-5 flex items-center justify-between gap-3 border-t md:border-t-0 md:border-l border-white/10 pt-2.5 md:pt-0 md:pl-4">
                <div className="flex items-end gap-2">
                  {wheelEntries.map(([label, comp]) => (
                    <div key={label} className="flex flex-col items-center gap-1">
                      <div className="h-9 w-2.5 rounded-sm bg-white/10 overflow-hidden flex items-end">
                        <div
                          className="w-full bg-[#0F8B7D] transition-all duration-75"
                          style={{ height: `${Math.round(comp * 100)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-[#8EA2A6]">{label}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-0.5 font-mono text-[11px] tabular-nums text-[#B8C7C9]">
                  <span>Mass {telemetry.massKg} kg · CG {telemetry.cgHeightMeters.toFixed(2)} m</span>
                  <span>
                    Roll {telemetry.rollDeg.toFixed(1)}° · Pitch {telemetry.pitchDeg.toFixed(1)}°
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onDropTest}
                  className="px-2.5 py-1.5 rounded-md bg-[#162228] hover:bg-[#1E2E36] text-[#F4F7F6] whitespace-nowrap cursor-pointer"
                >
                  Bounce
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: LIVE PROCEDURAL DIESEL & HORN SOUND MIXER               */}
          {/* ============================================================== */}
          {activeTab === 'sound' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Diesel Vol</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(audioConfig.engineVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={audioConfig.engineVolume}
                    onChange={(e) =>
                      onAudioChange({ ...audioConfig, engineVolume: parseFloat(e.target.value) })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Engine Pitch</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {audioConfig.enginePitch.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.35}
                    step={0.02}
                    value={audioConfig.enginePitch}
                    onChange={(e) =>
                      onAudioChange({ ...audioConfig, enginePitch: parseFloat(e.target.value) })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Exhaust Bass</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(audioConfig.exhaustRumble * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={audioConfig.exhaustRumble}
                    onChange={(e) =>
                      onAudioChange({ ...audioConfig, exhaustRumble: parseFloat(e.target.value) })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Valve Clatter</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(audioConfig.dieselClatter * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={audioConfig.dieselClatter}
                    onChange={(e) =>
                      onAudioChange({ ...audioConfig, dieselClatter: parseFloat(e.target.value) })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Creak &amp; Grit</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(audioConfig.fxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={audioConfig.fxVolume}
                    onChange={(e) =>
                      onAudioChange({ ...audioConfig, fxVolume: parseFloat(e.target.value) })
                    }
                    className="md-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9CB0B4]">Ocean Surf</span>
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {Math.round(audioConfig.oceanVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={audioConfig.oceanVolume}
                    onChange={(e) =>
                      onAudioChange({ ...audioConfig, oceanVolume: parseFloat(e.target.value) })
                    }
                    className="md-slider w-full"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-2.5">
                <div className="flex items-center gap-2">
                  <Sliders className="h-3.5 w-3.5 text-[#8EA2A6] shrink-0" />
                  <span className="text-[#8EA2A6] whitespace-nowrap">Horn Tone</span>
                  <div className="flex items-center gap-1 rounded-lg bg-[#141F24] p-0.5">
                    {(
                      [
                        ['melodic', 'Highway Melodic'],
                        ['twin-reed', 'Classic Twin-Reed'],
                        ['air-horn', 'Hill Air Horn'],
                      ] as [HornStyleId, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onAudioChange({ ...audioConfig, hornStyle: id })}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                          audioConfig.hornStyle === id
                            ? 'bg-[#0F8B7D] text-white'
                            : 'text-[#9CB0B4] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onMouseDown={() => onRevPress(true)}
                    onMouseUp={() => onRevPress(false)}
                    onMouseLeave={() => onRevPress(false)}
                    onTouchStart={(e) => {
                      e.preventDefault();
                      onRevPress(true);
                    }}
                    onTouchEnd={() => onRevPress(false)}
                    className="px-3 py-1.5 rounded-md bg-[#0F8B7D] hover:bg-[#129e8e] text-white font-medium whitespace-nowrap cursor-pointer"
                  >
                    Hold to Rev Diesel
                  </button>
                  <button
                    type="button"
                    onMouseDown={() => onHornPress(true)}
                    onMouseUp={() => onHornPress(false)}
                    onMouseLeave={() => onHornPress(false)}
                    className="px-3 py-1.5 rounded-md bg-[#F5A623] hover:bg-[#f7b544] text-[#0B1215] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Test Horn
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 6: GAME-READY GLB & MARINE DRIVE SPEC EXPORT               */}
          {/* ============================================================== */}
          {activeTab === 'export' && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1 max-w-lg">
                <span className="font-medium text-[#F4F7F6]">
                  Export Configured Chander Gari for Marine Drive
                </span>
                <p className="text-[11px] text-[#9CB0B4] leading-relaxed">
                  Exports a clean origin-aligned binary <span className="font-mono text-[#D8E2E0]">.glb</span> with embedded folk-art &amp; Bengali plate textures and named vehicle rig nodes (<span className="font-mono text-[#D8E2E0]">Chassis_LadderFrame</span>, <span className="font-mono text-[#D8E2E0]">Body_Shell</span>, <span className="font-mono text-[#D8E2E0]">Iron_Cage</span>, <span className="font-mono text-[#D8E2E0]">Wheel_FL/FR/RL/RR</span>) ready for Unity, Unreal, Godot, or Three.js.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={exportingGlb}
                  onClick={onExportGLB}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F8B7D] hover:bg-[#129e8e] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{exportingGlb ? 'Packaging GLB...' : 'Download Chander Gari (.glb)'}</span>
                </button>

                <button
                  type="button"
                  onClick={onExportSpecJSON}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#162228] hover:bg-[#1E2E36] border border-white/12 text-[#D8E2E0] text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <FileJson className="h-4 w-4 text-[#F5A623]" />
                  <span>Physics &amp; Sound Spec (.json)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
