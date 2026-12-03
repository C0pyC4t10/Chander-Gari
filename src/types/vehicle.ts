export type LiveryId = 'teal-folk' | 'vintage-white' | 'sunset-ochre' | 'hill-olive';

export type PlatePresetId = 'ctg' | 'dhaka' | 'mymensingh';

export type LightingPresetId = 'golden-hour' | 'tropical-noon' | 'coastal-dusk';

export type CameraMode = 'chase' | 'hood' | 'cockpit' | 'orbit';

export type AppMode = 'drive' | 'inspect';

export type DockTab = 'drive' | 'inspect' | 'livery' | 'physics' | 'sound' | 'export';

export type TerrainSurface = 'asphalt' | 'sand' | 'dirt' | 'bridge';

export type HornStyleId = 'melodic' | 'twin-reed' | 'air-horn';

export interface LiverySpec {
  id: LiveryId;
  name: string;
  subtitle: string;
  bodyHex: string;
  trimHex: string;
  accentHex: string;
  rimAccentHex: string;
  roofHex: string;
  cageHex: string;
  folkArt: boolean;
  bannerText: string;
}

export const LIVERY_SPECS: Record<LiveryId, LiverySpec> = {
  'teal-folk': {
    id: 'teal-folk',
    name: 'Classic Teal Folk-Art',
    subtitle: 'Cox’s Bazar & Bandarban Heritage',
    bodyHex: '#0E766B',
    trimHex: '#F3C623',
    accentHex: '#E0442B',
    rimAccentHex: '#D94B2B',
    roofHex: '#0A5E55',
    cageHex: '#182428',
    folkArt: true,
    bannerText: 'NICE TOUR · MARINE DRIVE',
  },
  'vintage-white': {
    id: 'vintage-white',
    name: 'Cox’s Bazar White',
    subtitle: 'Clean Utility Expedition Spec',
    bodyHex: '#DDE1E2',
    trimHex: '#253136',
    accentHex: '#D94B2B',
    rimAccentHex: '#3A474D',
    roofHex: '#C5CCCE',
    cageHex: '#202629',
    folkArt: false,
    bannerText: 'CHANDER GARI · 4x4',
  },
  'sunset-ochre': {
    id: 'sunset-ochre',
    name: 'Bandarban Ochre',
    subtitle: 'Golden Folk-Art Hill Carrier',
    bodyHex: '#C46D1B',
    trimHex: '#F9DC5C',
    accentHex: '#0F766E',
    rimAccentHex: '#F3C623',
    roofHex: '#9C5111',
    cageHex: '#1C1B18',
    folkArt: true,
    bannerText: 'HILL EXPRESS · BANGLA',
  },
  'hill-olive': {
    id: 'hill-olive',
    name: 'Teknaf Olive',
    subtitle: 'Rugged Trail Patrol Spec',
    bodyHex: '#3D5239',
    trimHex: '#E5B83B',
    accentHex: '#C84B31',
    rimAccentHex: '#D4A534',
    roofHex: '#2E3F2B',
    cageHex: '#1A1F19',
    folkArt: true,
    bannerText: 'TEKNAF TRAIL · 4WD',
  },
};

export interface PlateSpec {
  id: PlatePresetId;
  label: string;
  bengaliText: string;
}

export const PLATE_SPECS: Record<PlatePresetId, PlateSpec> = {
  ctg: {
    id: 'ctg',
    label: 'Chattogram',
    bengaliText: 'চট্ট মেট্রো-ক-০২-০৬৪৩',
  },
  dhaka: {
    id: 'dhaka',
    label: 'Dhaka',
    bengaliText: 'ঢাকা মেট্রো-ন-৯২৭৮',
  },
  mymensingh: {
    id: 'mymensingh',
    label: 'Mymensingh',
    bengaliText: 'ময়মনসিংহ-ক-৭৩১',
  },
};

export interface VehicleConfig {
  livery: LiveryId;
  plate: PlatePresetId;
  spareTireMounted: boolean;
  roofCargoLoaded: boolean;
  headlightsOn: boolean;
  explodedAmount: number; // 0..1
}

export interface PhysicsTuning {
  springStiffness: number; // 0.6 .. 1.6 (1.0 = classic soft leaf spring)
  dampingRatio: number; // 0.5 .. 1.6
  rideHeight: number; // -0.10 .. +0.16 meters offset
  drivetrain: '4WD' | '2WD';
  transmission: 'auto' | 'manual';
}

export interface AudioMixerConfig {
  muted: boolean;
  masterVolume: number; // 0..1
  engineVolume: number; // 0..1
  enginePitch: number; // 0.7 .. 1.4
  exhaustRumble: number; // 0..1
  dieselClatter: number; // 0..1
  hornStyle: HornStyleId;
  fxVolume: number; // suspension creaks + tire grit
  oceanVolume: number; // Bay of Bengal ambience
}

export interface WheelTelemetry {
  compression: number; // 0..1
  grounded: boolean;
  slip: number; // 0..1
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpm: number;
  gear: number; // -1 = R, 1..5
  throttle: number;
  braking: boolean;
  handbrake: boolean;
  surface: TerrainSurface;
  pitchDeg: number;
  rollDeg: number;
  cgHeightMeters: number;
  massKg: number;
  wheels: {
    fl: WheelTelemetry;
    fr: WheelTelemetry;
    rl: WheelTelemetry;
    rr: WheelTelemetry;
  };
  audioActive: boolean;
  hornActive: boolean;
}

export interface InspectedPartInfo {
  id: string;
  name: string;
  category: string;
  description: string;
  specs: string;
}

export const DEFAULT_VEHICLE_CONFIG: VehicleConfig = {
  livery: 'teal-folk',
  plate: 'ctg',
  spareTireMounted: true,
  roofCargoLoaded: false,
  headlightsOn: false,
  explodedAmount: 0,
};

export const DEFAULT_PHYSICS_TUNING: PhysicsTuning = {
  springStiffness: 0.95,
  dampingRatio: 0.85,
  rideHeight: 0.0,
  drivetrain: '4WD',
  transmission: 'auto',
};

export const DEFAULT_AUDIO_MIXER: AudioMixerConfig = {
  muted: false,
  masterVolume: 0.78,
  engineVolume: 0.85,
  enginePitch: 1.0,
  exhaustRumble: 0.78,
  dieselClatter: 0.65,
  hornStyle: 'melodic',
  fxVolume: 0.75,
  oceanVolume: 0.55,
};
