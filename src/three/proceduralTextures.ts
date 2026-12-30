import * as THREE from 'three';

/** Detect software WebGL rasterizers solely for tuning rendering cost. */
export function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface ProceduralTextureSet {
  brushedBump: THREE.CanvasTexture;
  brushedRoughness: THREE.CanvasTexture;
  brushedAlbedo: THREE.CanvasTexture;
  knurlBump: THREE.CanvasTexture;
  matteBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  etchDark: THREE.CanvasTexture;
  etchLight: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createEtchTexture(colorHex: string, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  ctx.clearRect(0, 0, 1024, 512);

  // Subtle architectural laser-etched wordmark near lower front barrel
  ctx.fillStyle = colorHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 44px "Manrope", -apple-system, sans-serif';

  // Manually letter-space "BOTCAP" for precision hardware feel
  const word = 'BOTCAP';
  const spacing = 20;
  const chars = word.split('');
  const totalWidth =
    chars.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0) + spacing * (chars.length - 1);
  let cursorX = 512 - totalWidth / 2;
  const centerY = 300;
  for (const ch of chars) {
    const w = ctx.measureText(ch).width;
    ctx.fillText(ch, cursorX + w / 2, centerY);
    cursorX += w + spacing;
  }

  // Whisper-fine registration line beneath wordmark
  ctx.fillRect(512 - 46, centerY + 38, 92, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createBottleTextures(maxAnisotropy = 4): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Horizontal micro-brushed stainless steel albedo + bump + roughness
  const [albedoCanvas, aCtx] = makeCanvas(512, 512);
  const [bumpCanvas, bCtx] = makeCanvas(512, 512);
  const [roughCanvas, rCtx] = makeCanvas(512, 512);

  aCtx.fillStyle = '#dde1e5';
  aCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#3d3d3d';
  rCtx.fillRect(0, 0, 512, 512);

  const rand = seededRand(202612);
  for (let y = 0; y < 512; y++) {
    const baseVar = (rand() - 0.5) * 18;
    const toneA = Math.round(218 + baseVar * 0.7);
    const toneB = Math.round(128 + baseVar * 2.2);
    const toneR = Math.round(62 + (rand() - 0.5) * 30);

    aCtx.fillStyle = `rgb(${toneA},${toneA + 2},${toneA + 5})`;
    aCtx.fillRect(0, y, 512, 1);
    bCtx.fillStyle = `rgb(${toneB},${toneB},${toneB})`;
    bCtx.fillRect(0, y, 512, 1);
    rCtx.fillStyle = `rgb(${toneR},${toneR},${toneR})`;
    rCtx.fillRect(0, y, 512, 1);

    // Occasional finer horizontal scratch streaks
    if (rand() > 0.45) {
      const sx = rand() * 512;
      const sw = 40 + rand() * 240;
      const lum = Math.round(105 + rand() * 52);
      bCtx.fillStyle = `rgba(${lum},${lum},${lum},0.45)`;
      bCtx.fillRect(sx, y, sw, 1);
      const aLum = Math.round(205 + rand() * 35);
      aCtx.fillStyle = `rgba(${aLum},${aLum + 2},${aLum + 4},0.35)`;
      aCtx.fillRect(sx, y, sw, 1);
    }
  }

  const brushedAlbedo = configureTexture(albedoCanvas, true, aniso, 2, 2);
  const brushedBump = configureTexture(bumpCanvas, false, aniso, 2, 2);
  const brushedRoughness = configureTexture(roughCanvas, false, aniso, 2, 2);

  // 2. Diamond-knurled cap grip bump map
  const [knurlCanvas, kCtx] = makeCanvas(512, 128);
  kCtx.fillStyle = '#383838';
  kCtx.fillRect(0, 0, 512, 128);
  const step = 8;
  kCtx.lineWidth = 2.6;
  for (let i = -128; i < 640; i += step) {
    kCtx.strokeStyle = '#d8d8d8';
    kCtx.beginPath();
    kCtx.moveTo(i, 0);
    kCtx.lineTo(i + 128, 128);
    kCtx.stroke();

    kCtx.beginPath();
    kCtx.moveTo(i + 128, 0);
    kCtx.lineTo(i, 128);
    kCtx.stroke();
  }
  const knurlBump = configureTexture(knurlCanvas, false, aniso, 3, 1);

  // 3. Fine bead-blasted matte powder-coat micro-grain bump
  const [matteCanvas, mCtx] = makeCanvas(256, 256);
  const imgData = mCtx.createImageData(256, 256);
  const mRand = seededRand(88712);
  for (let i = 0; i < imgData.data.length; i += 4) {
    const v = Math.round(112 + (mRand() - 0.5) * 44);
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 255;
  }
  mCtx.putImageData(imgData, 0, 0);
  const matteBump = configureTexture(matteCanvas, false, aniso, 4, 5);

  // 4. Soft studio radial contact shadow
  const [shadowCanvas, sCtx] = makeCanvas(256, 256);
  const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(12, 14, 18, 0.52)');
  grad.addColorStop(0.45, 'rgba(12, 14, 18, 0.22)');
  grad.addColorStop(0.75, 'rgba(12, 14, 18, 0.06)');
  grad.addColorStop(1, 'rgba(12, 14, 18, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  // 5. Laser-etched wordmarks
  const etchDark = createEtchTexture('#1A1C20', aniso);
  const etchLight = createEtchTexture('#F1F3F5', aniso);

  return {
    brushedAlbedo,
    brushedBump,
    brushedRoughness,
    knurlBump,
    matteBump,
    contactShadow,
    etchDark,
    etchLight,
    dispose: () => {
      brushedAlbedo.dispose();
      brushedBump.dispose();
      brushedRoughness.dispose();
      knurlBump.dispose();
      matteBump.dispose();
      contactShadow.dispose();
      etchDark.dispose();
      etchLight.dispose();
    },
  };
}
