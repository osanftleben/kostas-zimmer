import * as THREE from 'three';

/** Deterministischer Zufall (mulberry32). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mk(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

let maxAniso = 8;
export function setMaxAnisotropy(a: number) {
  maxAniso = Math.min(8, a);
}

export function toTex(c: HTMLCanvasElement, color: boolean, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  return t;
}

/** Kachelbares Value-Noise mit getrennter Zellgröße in x und y (Werte 0..1). */
function noise(w: number, h: number, cx: number, cy: number, rand: () => number): Float32Array {
  const gw = Math.max(1, Math.round(w / cx));
  const gh = Math.max(1, Math.round(h / cy));
  const grid = new Float32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const out = new Float32Array(w * h);
  const sx = gw / w, sy = gh / h;
  // Spaltenwerte einmal vorberechnen statt pro Pixel (Ladezeit)
  const X0 = new Int32Array(w), X1 = new Int32Array(w), TX = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const fx = x * sx, xi = Math.floor(fx), t = fx - xi;
    X0[x] = xi % gw;
    X1[x] = (X0[x] + 1) % gw;
    TX[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < h; y++) {
    const fy = y * sy, yi = Math.floor(fy);
    const r0 = (yi % gh) * gw, r1 = (((yi % gh) + 1) % gh) * gw;
    let ty = fy - yi;
    ty = ty * ty * (3 - 2 * ty);
    const o = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = X0[x], x1 = X1[x], tx = TX[x];
      const g00 = grid[r0 + x0], g10 = grid[r1 + x0];
      const a = g00 + (grid[r0 + x1] - g00) * tx;
      const b = g10 + (grid[r1 + x1] - g10) * tx;
      out[o + x] = a + (b - a) * ty;
    }
  }
  return out;
}

function fbm(w: number, h: number, cx: number, cy: number, oct: number, rand: () => number): Float32Array {
  const out = new Float32Array(w * h);
  let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const n = noise(w, h, Math.max(1, cx / 2 ** o), Math.max(1, cy / 2 ** o), rand);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** Höhenfeld -> Tangentenraum-Normalmap (kachelbar). */
function heightToNormal(hgt: Float32Array, w: number, h: number, strength: number): HTMLCanvasElement {
  const { c, g } = mk(w, h);
  const img = g.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const ru = ((y - 1 + h) % h) * w, rd = ((y + 1) % h) * w, o = y * w;
    for (let x = 0; x < w; x++) {
      const xl = x === 0 ? w - 1 : x - 1, xr = x === w - 1 ? 0 : x + 1;
      const dx = (hgt[o + xr] - hgt[o + xl]) * strength;
      const dy = (hgt[ru + x] - hgt[rd + x]) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (o + x) * 4;
      d[i] = (-dx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function grayCanvas(v: Float32Array, w: number, h: number): HTMLCanvasElement {
  const { c, g } = mk(w, h);
  const img = g.createImageData(w, h);
  for (let i = 0; i < v.length; i++) {
    const b = Math.max(0, Math.min(255, v[i] * 255));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Sinus-Tabelle (schneller als Math.sin in großen Pixelschleifen, nur für positive Argumente). */
const SIN_N = 4096, SIN_MASK = SIN_N - 1, SIN_K = SIN_N / (Math.PI * 2);
const SIN = new Float32Array(SIN_N).map((_, i) => Math.sin(i / SIN_K));

export interface PBRSet {
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

/** Laminat Eiche honigfarben (an Foto gemessen). Kachel = 2,4 m (Länge, x) x 2,28 m (12 Dielen à 19 cm). */
export function floorTextures(size: number): PBRSet {
  const w = size, h = size;
  const rows = 12;
  const pw = h / rows;
  const plankLen = w / 2;
  const rand = rng(11);
  const grainA = fbm(w, h, w / 4, pw / 12, 4, rand);
  const grainF = noise(w, h, w / 64, 1.5, rand);
  const knots = noise(w, h, w / 16, pw / 2, rand);
  const col = new Uint8ClampedArray(w * h * 4);
  const hgt = new Float32Array(w * h);
  const rough = new Float32Array(w * h);
  const rowOff: number[] = [];
  const tone: number[] = [];
  for (let r = 0; r < rows; r++) rowOff.push(Math.floor(rand() * plankLen));
  for (let i = 0; i < rows * 3; i++) tone.push(0.95 + rand() * 0.1);
  const shift: number[] = [];
  for (let i = 0; i < rows * 3; i++) shift.push(Math.floor(rand() * w));
  const gap = Math.max(1, size / 1024);
  const ringF = (0.55 * 1024 / size) * 2.2;
  for (let y = 0; y < h; y++) {
    const r = Math.min(rows - 1, Math.floor(y / pw));
    const v = y - r * pw;
    for (let x = 0; x < w; x++) {
      const xx = (x + rowOff[r]) % w;
      const s = Math.floor(xx / plankLen);
      const u = xx - s * plankLen;
      const id = r * 3 + s;
      const sx = (x + shift[id]) % w;
      const gi = y * w + sx;
      const ga = grainA[gi];
      const gf = grainF[gi];
      // Jahresringe: verzerrte Streifen entlang der Diele
      const ring = SIN[(((v + ga * 60 + knots[gi] * 30) * ringF + id) * SIN_K) & SIN_MASK];
      const rp = ring > 0 ? ring * ring * ring : 0;
      const ringDark = rp * rp * 0.12;
      let k = tone[id] * (0.86 + ga * 0.22 + gf * 0.06) - ringDark;
      const seam = v < gap, joint = u < gap;
      const edge = seam || joint;
      if (seam) k *= 0.7;
      else if (joint) k *= 0.8;
      const i = (y * w + x) * 4;
      col[i] = 178 * k;
      col[i + 1] = 140 * k;
      col[i + 2] = 90 * k * (0.95 + gf * 0.08);
      col[i + 3] = 255;
      hgt[y * w + x] = edge ? -1 : ga * 0.25 + gf * 0.1 - ringDark;
      rough[y * w + x] = edge ? 0.8 : 0.3 + ga * 0.1 + ringDark * 0.4;
    }
  }
  const { c, g } = mk(w, h);
  g.putImageData(new ImageData(col, w, h), 0, 0);
  return {
    map: toTex(c, true),
    normalMap: toTex(heightToNormal(hgt, w, h, 1.2), false),
    roughnessMap: toTex(grayCanvas(rough, w, h), false),
  };
}

/** Nussbaum, Maserung entlang u. Kachel ca. 1 m x 0,5 m. */
export function walnutTextures(): PBRSet {
  const w = 1024, h = 512;
  const rand = rng(23);
  const a = fbm(w, h, 512, 16, 4, rand);
  const f = noise(w, h, 64, 1.2, rand);
  const col = new Uint8ClampedArray(w * h * 4);
  const hgt = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const band = Math.sin((y + a[i] * 90) * 0.18);
      const bp = band > 0 ? band * band : 0;
      const dark = bp * bp * 0.3;
      const k = 0.85 + a[i] * 0.3 + f[i] * 0.08 - dark;
      col[i * 4] = 82 * k;
      col[i * 4 + 1] = 66 * k;
      col[i * 4 + 2] = 50 * k;
      col[i * 4 + 3] = 255;
      hgt[i] = f[i] * 0.3 - dark;
    }
  }
  const { c, g } = mk(w, h);
  g.putImageData(new ImageData(col, w, h), 0, 0);
  return { map: toTex(c, true), normalMap: toTex(heightToNormal(hgt, w, h, 0.8), false) };
}

/** Leinenartiger Sofastoff. Kachel ca. 0,3 m. */
export function fabricTextures(): PBRSet {
  const w = 512, h = 512;
  const rand = rng(5);
  const fine = noise(w, h, 2, 2, rand);
  const slubU = noise(w, h, 24, 2, rand);
  const slubV = noise(w, h, 2, 24, rand);
  const mott = fbm(w, h, 128, 128, 3, rand);
  const col = new Uint8ClampedArray(w * h * 4);
  const hgt = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i / w) | 0;
    const weave = ((x >> 1) + (y >> 1)) % 2 === 0 ? slubU[i] : slubV[i];
    const k = 0.86 + mott[i] * 0.08 + weave * 0.1 + fine[i] * 0.05;
    col[i * 4] = 255 * k;
    col[i * 4 + 1] = 255 * k;
    col[i * 4 + 2] = 255 * k;
    col[i * 4 + 3] = 255;
    hgt[i] = weave * 0.6 + fine[i] * 0.4;
  }
  const { c, g } = mk(w, h);
  g.putImageData(new ImageData(col, w, h), 0, 0);
  return { map: toTex(c, true), normalMap: toTex(heightToNormal(hgt, w, h, 1.6), false) };
}

/** Kurzflor-Teppich. Kachel ca. 0,5 m. */
export function carpetTextures(): PBRSet {
  const w = 512, h = 512;
  const rand = rng(9);
  const fine = noise(w, h, 1, 1, rand);
  const mid = noise(w, h, 4, 4, rand);
  const mott = fbm(w, h, 128, 128, 3, rand);
  const col = new Uint8ClampedArray(w * h * 4);
  const hgt = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const k = 0.72 + fine[i] * 0.28 + mid[i] * 0.1 + mott[i] * 0.14;
    col[i * 4] = 255 * k;
    col[i * 4 + 1] = 255 * k;
    col[i * 4 + 2] = 255 * k;
    col[i * 4 + 3] = 255;
    hgt[i] = fine[i] * 0.7 + mid[i] * 0.3;
  }
  const { c, g } = mk(w, h);
  g.putImageData(new ImageData(col, w, h), 0, 0);
  return { map: toTex(c, true), normalMap: toTex(heightToNormal(hgt, w, h, 2.2), false) };
}

/** Feine Wandstruktur (Vliestapete). Kachel 1 m. */
export function wallNormal(): THREE.Texture {
  const w = 512, h = 512;
  const rand = rng(31);
  const a = noise(w, h, 3, 3, rand);
  const b = noise(w, h, 9, 9, rand);
  const hgt = new Float32Array(w * h);
  for (let i = 0; i < hgt.length; i++) hgt[i] = a[i] * 0.6 + Math.pow(b[i], 3) * 0.25;
  return toTex(heightToNormal(hgt, w, h, 0.9), false);
}

/** Blick aus dem Fenster in der Dämmerung: Plattenbauten, kahle Bäume. */
export function outsideTexture(): THREE.Texture {
  // Gezeichnet wird in 2048x1024-Koordinaten, gespeichert in halber Größe (Texturen max. 1024 px)
  const w = 2048, h = 1024;
  const { c, g } = mk(w / 2, h / 2);
  g.scale(0.5, 0.5);
  const rand = rng(77);
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#14203f');
  sky.addColorStop(0.45, '#25406f');
  sky.addColorStop(0.75, '#36598c');
  sky.addColorStop(1, '#2a3f63');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // Gebäudereihen (hinten -> vorne)
  const rowsDef = [
    { top: 0.32, base: 0.95, col: '#2b3a5c', win: 0.1, scale: 0.55 },
    { top: 0.18, base: 1.0, col: '#26324f', win: 0.16, scale: 0.8 },
  ];
  for (const r of rowsDef) {
    let x = -50;
    while (x < w) {
      const bw = (260 + rand() * 360) * r.scale * 1.6;
      const top = h * (r.top + rand() * 0.08);
      g.fillStyle = r.col;
      g.fillRect(x, top, bw, h * r.base - top);
      // Fenstergitter
      const fw = 26 * r.scale, fh = 30 * r.scale, gx = 52 * r.scale, gy = 64 * r.scale;
      for (let yy = top + gy * 0.5; yy < h * r.base - fh; yy += gy) {
        for (let xx = x + gx * 0.4; xx < x + bw - fw; xx += gx) {
          const p = rand();
          if (p < r.win) {
            const warm = rand();
            g.fillStyle = warm < 0.7 ? `rgba(255,${190 + rand() * 40},${110 + rand() * 50},0.9)` : 'rgba(200,215,255,0.75)';
          } else {
            g.fillStyle = `rgba(20,28,48,${0.5 + rand() * 0.3})`;
          }
          g.fillRect(xx, yy, fw, fh);
        }
      }
      x += bw + 20 + rand() * 120;
    }
  }

  // Kahle Bäume (Silhouetten)
  g.strokeStyle = '#0d1322';
  g.lineCap = 'round';
  const branch = (x: number, y: number, len: number, ang: number, wdt: number, depth: number) => {
    const x2 = x + Math.cos(ang) * len, y2 = y - Math.sin(ang) * len;
    g.lineWidth = wdt;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
    if (depth <= 0) return;
    const n = 2 + (rand() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      branch(x2, y2, len * (0.62 + rand() * 0.2), ang + (rand() - 0.5) * 1.3, wdt * 0.68, depth - 1);
    }
  };
  for (let i = 0; i < 7; i++) {
    const tx = rand() * w;
    branch(tx, h, 160 + rand() * 120, Math.PI / 2 + (rand() - 0.5) * 0.2, 16, 8);
  }
  const t = toTex(c, true, false);
  return t;
}

/** Weicher Rechteck-Schatten (Alpha in Rot-Kanal genutzt als alphaMap). */
export function softRectTexture(): THREE.Texture {
  const s = 128;
  const { c, g } = mk(s, s);
  const img = g.createImageData(s, s);
  const inner = 0.3;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const u = Math.abs((x + 0.5) / s - 0.5) * 2, v = Math.abs((y + 0.5) / s - 0.5) * 2;
      const dx = Math.max(0, u - inner) / (1 - inner), dy = Math.max(0, v - inner) / (1 - inner);
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = 1 - d * d * (3 - 2 * d);
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = a * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTex(c, false, false);
}

/** Linearer Verlauf 1 -> 0 (für Kanten-Verschattung). v=0 dunkel. */
export function edgeGradientTexture(): THREE.Texture {
  const { c, g } = mk(4, 128);
  const img = g.createImageData(4, 128);
  for (let y = 0; y < 128; y++) {
    const t = y / 127; // canvas oben = v 1
    const a = Math.pow(t, 2.2);
    for (let x = 0; x < 4; x++) {
      const i = (y * 4 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = a * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTex(c, false, false);
}

/** Leinwandbild aus dem Referenzfoto ausschneiden und entzerren (im Foto leicht perspektivisch verzogen). */
export function screenTexture(img: HTMLImageElement): THREE.Texture {
  const src = mk(img.width, img.height);
  src.g.drawImage(img, 0, 0);
  const s = src.g.getImageData(0, 0, img.width, img.height).data;
  const sw = img.width;
  // Innenecken des Bildes im Foto (gemessen), je 1 px nach innen versetzt
  const TL = [268.5, 135], TR = [540, 122.5], BL = [271, 261], BR = [537, 263.5];
  const W = 1024, H = 540;
  const { c, g } = mk(W, H);
  const out = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const tx = TL[0] + (TR[0] - TL[0]) * u, ty = TL[1] + (TR[1] - TL[1]) * u;
      const bx = BL[0] + (BR[0] - BL[0]) * u, by = BL[1] + (BR[1] - BL[1]) * u;
      const px = tx + (bx - tx) * v - 0.5, py = ty + (by - ty) * v - 0.5;
      const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
      const o = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const a = s[(y0 * sw + x0) * 4 + ch], b = s[(y0 * sw + x0 + 1) * 4 + ch];
        const cc = s[((y0 + 1) * sw + x0) * 4 + ch], d = s[((y0 + 1) * sw + x0 + 1) * 4 + ch];
        out.data[o + ch] = (a + (b - a) * fx) * (1 - fy) + (cc + (d - cc) * fx) * fy;
      }
      out.data[o + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return toTex(c, true, false);
}
