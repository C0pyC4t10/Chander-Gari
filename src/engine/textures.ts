import * as THREE from 'three';
import { LIVERY_SPECS, PLATE_SPECS, type LiveryId, type PlatePresetId } from '../types/vehicle';

export interface LiveryTextureBundle {
  sidePanelMap: THREE.CanvasTexture;
  fenderMap: THREE.CanvasTexture;
  bumperMap: THREE.CanvasTexture;
  headerMap: THREE.CanvasTexture;
  plateMap: THREE.CanvasTexture;
  dispose: () => void;
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a traditional Bangladeshi rickshaw / Chander Gari folk-art floral rosette.
 */
function drawFolkFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  petalColor: string,
  centerColor: string,
  outlineColor: string,
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer green leaves
  const leafCount = 6;
  ctx.fillStyle = '#2BB673';
  for (let i = 0; i < leafCount; i++) {
    ctx.save();
    ctx.rotate((i / leafCount) * Math.PI * 2 + 0.3);
    ctx.beginPath();
    ctx.ellipse(radius * 0.95, 0, radius * 0.42, radius * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Petals
  const petals = 8;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.rotate((i / petals) * Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? petalColor : '#FF8C42';
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(radius * 0.55, 0, radius * 0.45, radius * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Center disc
  ctx.fillStyle = centerColor;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws geometric diamond/starburst folk-art fender ornament seen in the reference photos.
 */
function drawFenderMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  trimHex: string,
  accentHex: string,
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer yellow/gold diamond frame
  ctx.strokeStyle = trimHex;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.45);
  ctx.lineTo(w * 0.45, 0);
  ctx.lineTo(0, h * 0.45);
  ctx.lineTo(-w * 0.45, 0);
  ctx.closePath();
  ctx.stroke();

  // Inner red/orange flourish petals
  ctx.fillStyle = accentHex;
  for (let s = -1; s <= 1; s += 2) {
    ctx.beginPath();
    ctx.ellipse(s * w * 0.18, 0, w * 0.18, h * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = trimHex;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Center rosette dot
  ctx.fillStyle = '#FFF3C4';
  ctx.beginPath();
  ctx.arc(0, 0, Math.min(w, h) * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Generates subtle coastal dust and painted sheet-metal grain.
 */
function paintWeatheringGrain(ctx: CanvasRenderingContext2D, w: number, h: number, intensity = 0.08) {
  ctx.save();
  // Subtle lower-body coastal dust fade
  const dustGrad = ctx.createLinearGradient(0, h * 0.65, 0, h);
  dustGrad.addColorStop(0, 'rgba(138, 108, 72, 0)');
  dustGrad.addColorStop(1, `rgba(138, 108, 72, ${intensity * 2.2})`);
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  // Hand-brushed metal specks
  for (let i = 0; i < 650; i++) {
    const x = ((i * 73) % w);
    const y = ((i * 197) % h);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 3, 2);
  }
  ctx.restore();
}

export function createLiveryTextures(
  liveryId: LiveryId,
  plateId: PlatePresetId,
  maxAnisotropy: number,
): LiveryTextureBundle {
  const spec = LIVERY_SPECS[liveryId];
  const plate = PLATE_SPECS[plateId];

  // 1. Side Body Panel Texture (1024 x 512)
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 1024;
  sideCanvas.height = 512;
  const sctx = sideCanvas.getContext('2d')!;
  sctx.fillStyle = spec.bodyHex;
  sctx.fillRect(0, 0, 1024, 512);

  // Subtle top-to-bottom panel shading
  const bodyGrad = sctx.createLinearGradient(0, 0, 0, 512);
  bodyGrad.addColorStop(0, 'rgba(255,255,255,0.08)');
  bodyGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
  bodyGrad.addColorStop(1, 'rgba(0,0,0,0.18)');
  sctx.fillStyle = bodyGrad;
  sctx.fillRect(0, 0, 1024, 512);

  // Signature yellow/gold horizontal trim beltlines
  sctx.fillStyle = spec.trimHex;
  sctx.fillRect(0, 26, 1024, 18);
  sctx.fillRect(0, 446, 1024, 24);

  if (spec.folkArt) {
    // Red & yellow decorative ribbon banner centered crisply along upper rear side panel
    sctx.fillStyle = spec.accentHex;
    sctx.fillRect(140, 62, 744, 68);
    sctx.strokeStyle = spec.trimHex;
    sctx.lineWidth = 6;
    sctx.strokeRect(140, 62, 744, 68);

    sctx.fillStyle = '#FFF7D6';
    sctx.font = 'bold 38px "Outfit", sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText('চাঁদের গাড়ি - MARINE DRIVE', 512, 97);

    // Traditional scalloped coastal wave border
    sctx.strokeStyle = spec.trimHex;
    sctx.lineWidth = 7;
    sctx.beginPath();
    for (let x = 30; x < 990; x += 48) {
      sctx.arc(x + 24, 412, 22, Math.PI, 0, false);
    }
    sctx.stroke();

    // Floral rickshaw-art clusters
    drawFolkFlower(sctx, 180, 270, 66, '#E63946', '#FFD166', '#102124');
    drawFolkFlower(sctx, 430, 280, 58, '#FF595E', '#FFF3B0', '#102124');
    drawFolkFlower(sctx, 760, 240, 64, '#E63946', '#FFD166', '#102124');

    // Geometric chevron / arrow dart on front cowl (as seen in reference vector & photos)
    sctx.fillStyle = spec.trimHex;
    sctx.beginPath();
    sctx.moveTo(855, 118);
    sctx.lineTo(975, 146);
    sctx.lineTo(855, 166);
    sctx.closePath();
    sctx.fill();
    sctx.strokeStyle = spec.accentHex;
    sctx.lineWidth = 4;
    sctx.stroke();

    // Small decorative stars
    for (const [sx, sy] of [
      [620, 120],
      [670, 120],
      [720, 120],
      [300, 200],
      [560, 210],
    ]) {
      sctx.fillStyle = '#FFE066';
      sctx.beginPath();
      sctx.arc(sx, sy, 8, 0, Math.PI * 2);
      sctx.fill();
    }
  } else {
    // Clean expedition stripe for Vintage White livery
    sctx.fillStyle = spec.accentHex;
    sctx.fillRect(0, 48, 1024, 8);
    sctx.fillStyle = '#334147';
    sctx.font = 'bold 28px "Outfit", sans-serif';
    sctx.textAlign = 'left';
    sctx.fillText('MARINE DRIVE · 4x4 UTILITY', 54, 112);
  }

  paintWeatheringGrain(sctx, 1024, 512, 0.09);

  // 2. Front Fender Folk-Art Texture (512 x 512)
  const fenderCanvas = document.createElement('canvas');
  fenderCanvas.width = 512;
  fenderCanvas.height = 512;
  const fctx = fenderCanvas.getContext('2d')!;
  fctx.fillStyle = spec.bodyHex;
  fctx.fillRect(0, 0, 512, 512);

  // Bold yellow border trim around fender lip
  fctx.strokeStyle = spec.trimHex;
  fctx.lineWidth = 22;
  fctx.strokeRect(14, 14, 484, 484);

  if (spec.folkArt) {
    drawFenderMotif(fctx, 256, 256, 330, 240, spec.trimHex, spec.accentHex);
  } else {
    fctx.strokeStyle = spec.accentHex;
    fctx.lineWidth = 8;
    fctx.strokeRect(42, 42, 428, 428);
  }
  paintWeatheringGrain(fctx, 512, 512, 0.11);

  // 3. Striped Heavy Front Bumper Texture (512 x 128)
  const bumperCanvas = document.createElement('canvas');
  bumperCanvas.width = 512;
  bumperCanvas.height = 128;
  const bctx = bumperCanvas.getContext('2d')!;
  bctx.fillStyle = spec.folkArt ? '#165B54' : '#C9CFD1';
  bctx.fillRect(0, 0, 512, 128);

  if (spec.folkArt) {
    // Authentic diagonal multicolored hazard/folk stripes on bumper ends (like reference photos 2-4)
    const colors = [spec.trimHex, spec.accentHex, '#F4F7F6', '#0E766B'];
    for (let i = -2; i < 16; i++) {
      bctx.fillStyle = colors[((i % colors.length) + colors.length) % colors.length];
      bctx.beginPath();
      bctx.moveTo(i * 42, 0);
      bctx.lineTo(i * 42 + 24, 0);
      bctx.lineTo(i * 42 - 14, 128);
      bctx.lineTo(i * 42 - 38, 128);
      bctx.closePath();
      bctx.fill();
    }
    // Center clean block behind license plate
    bctx.fillStyle = '#0E4C46';
    bctx.fillRect(140, 12, 232, 104);
    bctx.strokeStyle = spec.trimHex;
    bctx.lineWidth = 6;
    bctx.strokeRect(140, 12, 232, 104);
  } else {
    // Classic white bumper with dark end caps
    bctx.fillStyle = '#2B353B';
    bctx.fillRect(0, 0, 56, 128);
    bctx.fillRect(456, 0, 56, 128);
    bctx.fillStyle = spec.accentHex;
    bctx.fillRect(56, 0, 14, 128);
    bctx.fillRect(442, 0, 14, 128);
  }
  paintWeatheringGrain(bctx, 512, 128, 0.14);

  // 4. Windshield Top Header Banner (512 x 128)
  const headerCanvas = document.createElement('canvas');
  headerCanvas.width = 512;
  headerCanvas.height = 128;
  const hctx = headerCanvas.getContext('2d')!;
  hctx.fillStyle = spec.bodyHex;
  hctx.fillRect(0, 0, 512, 128);

  hctx.strokeStyle = spec.trimHex;
  hctx.lineWidth = 10;
  hctx.strokeRect(8, 8, 496, 112);

  hctx.fillStyle = spec.folkArt ? '#FFF7D6' : '#1E2A2F';
  hctx.font = 'bold 34px "Outfit", sans-serif';
  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.fillText(spec.bannerText, 256, 66);

  if (spec.folkArt) {
    drawFolkFlower(hctx, 56, 64, 24, '#E63946', '#FFD166', '#102124');
    drawFolkFlower(hctx, 456, 64, 24, '#E63946', '#FFD166', '#102124');
  }

  // 5. Authentic Bengali License Plate (512 x 128)
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 512;
  plateCanvas.height = 128;
  const pctx = plateCanvas.getContext('2d')!;
  pctx.fillStyle = '#F2EFE6';
  pctx.fillRect(0, 0, 512, 128);
  pctx.strokeStyle = '#181E20';
  pctx.lineWidth = 10;
  pctx.strokeRect(8, 8, 496, 112);

  pctx.fillStyle = '#111618';
  pctx.font = 'bold 42px sans-serif';
  pctx.textAlign = 'center';
  pctx.textBaseline = 'middle';
  pctx.fillText(plate.bengaliText, 256, 68);
  paintWeatheringGrain(pctx, 512, 128, 0.08);

  const sidePanelMap = configureColorTexture(sideCanvas, maxAnisotropy);
  const fenderMap = configureColorTexture(fenderCanvas, maxAnisotropy);
  const bumperMap = configureColorTexture(bumperCanvas, maxAnisotropy);
  const headerMap = configureColorTexture(headerCanvas, maxAnisotropy);
  const plateMap = configureColorTexture(plateCanvas, maxAnisotropy);

  return {
    sidePanelMap,
    fenderMap,
    bumperMap,
    headerMap,
    plateMap,
    dispose: () => {
      sidePanelMap.dispose();
      fenderMap.dispose();
      bumperMap.dispose();
      headerMap.dispose();
      plateMap.dispose();
    },
  };
}

/**
 * Generates high-traction bias-ply off-road knobby tire tread bump & albedo textures.
 */
export function createTireTreadTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const albedo = document.createElement('canvas');
  albedo.width = 512;
  albedo.height = 512;
  const actx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = 512;
  bump.height = 512;
  const bctx = bump.getContext('2d')!;

  actx.fillStyle = '#1E2224';
  actx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#202020';
  bctx.fillRect(0, 0, 512, 512);

  // Diagonal deep bias-ply lugs + center rib
  const rows = 16;
  const stepY = 512 / rows;
  for (let i = 0; i < rows; i++) {
    const y = i * stepY;

    // Left chevron lug
    actx.fillStyle = '#2C3133';
    bctx.fillStyle = '#E0E0E0';
    actx.beginPath();
    actx.moveTo(22, y + 4);
    actx.lineTo(224, y + 12);
    actx.lineTo(224, y + stepY - 6);
    actx.lineTo(22, y + stepY - 14);
    actx.closePath();
    actx.fill();

    bctx.beginPath();
    bctx.moveTo(22, y + 4);
    bctx.lineTo(224, y + 12);
    bctx.lineTo(224, y + stepY - 6);
    bctx.lineTo(22, y + stepY - 14);
    bctx.closePath();
    bctx.fill();

    // Right staggered chevron lug
    const yOff = (y + stepY * 0.5) % 512;
    actx.beginPath();
    actx.moveTo(490, yOff + 4);
    actx.lineTo(288, yOff + 12);
    actx.lineTo(288, yOff + stepY - 6);
    actx.lineTo(490, yOff + stepY - 14);
    actx.closePath();
    actx.fill();

    bctx.beginPath();
    bctx.moveTo(490, yOff + 4);
    bctx.lineTo(288, yOff + 12);
    bctx.lineTo(288, yOff + stepY - 6);
    bctx.lineTo(490, yOff + stepY - 14);
    bctx.closePath();
    bctx.fill();
  }

  // Subtle coastal sand dust inside grooves
  actx.fillStyle = 'rgba(165, 134, 92, 0.14)';
  actx.fillRect(0, 0, 512, 512);

  const map = configureColorTexture(albedo, maxAnisotropy, 1, 2);
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 2);

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Generates radial contact shadow texture for grounding the Chander Gari softly on terrain.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 256, 20, 128, 256, 124);
  grad.addColorStop(0, 'rgba(5, 9, 12, 0.72)');
  grad.addColorStop(0.58, 'rgba(5, 9, 12, 0.42)');
  grad.addColorStop(1, 'rgba(5, 9, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}
