import type {
  AppMode,
  InspectedPartInfo,
  PhysicsTuning,
  TerrainSurface,
  VehicleTelemetry,
} from '../types/vehicle';

interface TopHudProps {
  appMode: AppMode;
  telemetry: VehicleTelemetry;
  physicsTuning: PhysicsTuning;
  inspectedPart: InspectedPartInfo | null;
  onModeChange: (mode: AppMode) => void;
  onUnlockAudio: () => void;
}

const SURFACE_LABELS: Record<TerrainSurface, string> = {
  asphalt: 'Marine Drive Asphalt',
  bridge: 'Coastal Timber Bridge',
  sand: 'Cox’s Bazar Beach Sand',
  dirt: 'Teknaf Hill Dirt',
};

export function TopHud({
  appMode,
  telemetry,
  physicsTuning,
  inspectedPart,
  onModeChange,
  onUnlockAudio,
}: TopHudProps) {
  const gearLabel = telemetry.gear === -1 ? 'R' : String(telemetry.gear);
  const rpmRatio = Math.min(1, Math.max(0, (telemetry.rpm - 750) / 3450));
  const isRedline = telemetry.rpm > 3550;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-4 px-5 py-4 sm:px-7">
      {/* Left Zone: Minimal unboxed brand identity + live tabular driving telemetry */}
      <div className="pointer-events-auto flex flex-col gap-1.5">
        <div className="flex items-baseline gap-2.5">
          <h1
            className="text-lg font-semibold tracking-tight text-[#F4F7F6] whitespace-nowrap drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Marine Drive
          </h1>
          <span aria-hidden="true" className="text-[#94A6AA]/70">
            ·
          </span>
          <span className="text-sm font-medium text-[#D8E2E0] whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
            Chander Gari 4x4
          </span>
        </div>

        {/* Clean unboxed telemetry strip (no pills, no pulsing dots, tabular monospace numerals) */}
        {appMode === 'drive' ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#0C1317]/84 border border-white/12 rounded-lg px-3.5 py-2 text-xs">
            <div className="flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-xl font-semibold leading-none text-[#F4F7F6]">
                {Math.round(telemetry.speedKmh).toString().padStart(2, '0')}
              </span>
              <span className="text-[11px] text-[#94A6AA]">km/h</span>
            </div>

            <span aria-hidden="true" className="text-white/20">
              /
            </span>

            <div className="flex flex-col gap-1 min-w-[102px]">
              <div className="flex items-center justify-between font-mono tabular-nums text-[11px]">
                <span className={isRedline ? 'text-[#F5A623] font-semibold' : 'text-[#D3DFDD]'}>
                  {telemetry.rpm} rpm
                </span>
                <span className="font-semibold text-[#F5A623]">G{gearLabel}</span>
              </div>
              <div className="h-1 w-full rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full transition-transform duration-75 origin-left"
                  style={{
                    transform: `scaleX(${rpmRatio})`,
                    backgroundColor: isRedline ? '#E0442B' : '#0F8B7D',
                  }}
                />
              </div>
            </div>

            <span aria-hidden="true" className="text-white/20 hidden sm:inline">
              ·
            </span>

            <div className="hidden sm:flex items-center gap-2 text-[#B8C7C9] whitespace-nowrap">
              <span className="font-mono font-medium text-[#F4F7F6]">
                {physicsTuning.drivetrain}
              </span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span>{SURFACE_LABELS[telemetry.surface]}</span>
            </div>
          </div>
        ) : (
          <div className="max-w-md bg-[#0C1317]/86 border border-white/12 rounded-lg px-3.5 py-2.5 text-xs">
            {inspectedPart ? (
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2 text-[#F4F7F6]">
                  <span className="font-semibold">{inspectedPart.name}</span>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span className="text-[#F5A623]">{inspectedPart.category}</span>
                </div>
                <p className="text-[#B8C7C9] leading-relaxed">{inspectedPart.description}</p>
                <span className="font-mono text-[11px] text-[#8EA2A6] tabular-nums pt-0.5">
                  {inspectedPart.specs}
                </span>
              </div>
            ) : (
              <p className="text-[#B8C7C9]">
                Drag to orbit 360° · Scroll to zoom · Hover or click any part of the Chander Gari to inspect specs
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right Zone: Clean single-row mode switch + audio activation cue if suspended */}
      <div className="pointer-events-auto flex items-center gap-2.5">
        {!telemetry.audioActive && (
          <button
            type="button"
            onClick={onUnlockAudio}
            className="px-3 py-1.5 text-xs font-medium text-[#0B1215] bg-[#F5A623] hover:bg-[#f7b544] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Enable Engine Sound
          </button>
        )}

        <div className="flex items-center gap-1 p-1 bg-[#0C1317]/88 border border-white/12 rounded-lg">
          <button
            type="button"
            onClick={() => onModeChange('drive')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              appMode === 'drive'
                ? 'bg-[#0F8B7D] text-[#F4F7F6]'
                : 'text-[#A6B8BC] hover:text-[#F4F7F6]'
            }`}
          >
            Drive Track
          </button>
          <button
            type="button"
            onClick={() => onModeChange('inspect')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              appMode === 'inspect'
                ? 'bg-[#0F8B7D] text-[#F4F7F6]'
                : 'text-[#A6B8BC] hover:text-[#F4F7F6]'
            }`}
          >
            Inspect 360°
          </button>
        </div>
      </div>
    </header>
  );
}
