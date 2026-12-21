import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Rect } from './controls';
import * as T from './textures';

// Raummaße (m). x: West -> Ost (Leinwandwand), z: Nord (Fenster) -> Süd (Tür), y: oben.
export const L = 4.6;
export const W = 3.4;
export const H = 2.55;
const C = 1.62; // Mittelachse Heimkino (z)

// Fenster
const WX0 = 0.3, WX1 = 4.0, WY0 = 0.9, WY1 = 2.3; // Lage aus Foto 1 nachgemessen
const SEGS: [number, number][] = [[WX0, 1.33], [1.33, 2.16], [2.16, WX1]];
// Tür (Südwand)
const DX0 = 1.9, DX1 = 2.8, DH = 2.05;

export const LAMP = new THREE.Vector3(2.3, H, 1.7);

export interface Room {
  colliders: Rect[];
  start: { x: number; z: number; lookX: number; lookZ: number };
}

/** Box-UVs in Metern (Kachelgröße tile). swap: Maserung immer entlang der längeren Kante. */
function uvBox(geo: THREE.BufferGeometry, w: number, h: number, d: number, tile: number, swap: boolean) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f];
    const sw = swap && dv > du;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      const u = uv.getX(i), v = uv.getY(i);
      if (sw) uv.setXY(i, (v * dv) / tile, (u * du) / tile);
      else uv.setXY(i, (u * du) / tile, (v * dv) / tile);
    }
  }
  uv.needsUpdate = true;
}

interface BoxOpts {
  tile?: number;
  swap?: boolean;
  cast?: boolean;
  recv?: boolean;
}

export function buildRoom(scene: THREE.Scene, screenImg: HTMLImageElement, mobile: boolean): Room {
  const root = new THREE.Group();
  scene.add(root);
  const colliders: Rect[] = [];

  /** Quader von (x0,y0,z0) bis (x1,y1,z1). */
  const at = (
    x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
    mat: THREE.Material, o: BoxOpts = {}, parent: THREE.Object3D = root,
  ) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const geo = new THREE.BoxGeometry(w, h, d);
    if (o.tile) uvBox(geo, w, h, d, o.tile, !!o.swap);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = o.cast ?? true;
    m.receiveShadow = o.recv ?? true;
    parent.add(m);
    return m;
  };
  const rbox = (w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const block = (x0: number, z0: number, x1: number, z1: number) => colliders.push({ x0, z0, x1, z1 });

  // ---------- Materialien ----------
  const wallN = T.wallNormal();
  const paint = new THREE.MeshStandardMaterial({ color: 0xdcd6cd, roughness: 0.93, normalMap: wallN, normalScale: new THREE.Vector2(0.18, 0.18) });
  const green = new THREE.MeshStandardMaterial({ color: 0x56734c, roughness: 0.9, normalMap: wallN, normalScale: new THREE.Vector2(0.15, 0.15) });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xefebe5, roughness: 0.97 });
  const fl = T.floorTextures(mobile ? 1024 : 2048);
  const floorMat = new THREE.MeshStandardMaterial({ map: fl.map, normalMap: fl.normalMap, roughnessMap: fl.roughnessMap, normalScale: new THREE.Vector2(0.5, 0.5) });
  const wal = T.walnutTextures();
  const walnut = new THREE.MeshStandardMaterial({ map: wal.map, normalMap: wal.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.48 });
  const fab = T.fabricTextures();
  fab.map!.repeat.set(3, 3);
  fab.normalMap!.repeat.set(3, 3);
  const sofaMat = new THREE.MeshStandardMaterial({ color: 0xd4ccc0, map: fab.map, normalMap: fab.normalMap, normalScale: new THREE.Vector2(1, 1), roughness: 0.95 });
  const pillowMat = sofaMat.clone();
  pillowMat.color.set(0xdad2c6);
  const seatMat = sofaMat.clone(); // Sitzflächen im Foto heller als die Lehne
  seatMat.color.multiplyScalar(1.3);
  const blindTex = T.fabricTextures();
  blindTex.map!.repeat.set(5, 5);
  blindTex.normalMap!.repeat.set(5, 5);
  const car = T.carpetTextures();
  const carpetMat = new THREE.MeshStandardMaterial({ color: 0x9c9288, map: car.map, normalMap: car.normalMap, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.38 });
  const radMat = new THREE.MeshStandardMaterial({ color: 0xedebe4, roughness: 0.42 });
  const blindMat = new THREE.MeshStandardMaterial({ color: 0x93897e, map: blindTex.map, roughness: 0.95, normalMap: blindTex.normalMap, normalScale: new THREE.Vector2(0.8, 0.8) });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8f8f8f, metalness: 1, roughness: 0.32 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd9d9d9, metalness: 1, roughness: 0.15 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.65 });
  const satin = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.38 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb2c8, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false, envMapIntensity: 1.5 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x353535, roughness: 0.75 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
  const ps = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.3 });

  // ---------- Boden, Decke, Wände ----------
  const fg = new THREE.PlaneGeometry(L, W);
  fg.rotateX(-Math.PI / 2);
  const fuv = fg.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < fuv.count; i++) fuv.setXY(i, (fuv.getX(i) * L) / 2.4, (fuv.getY(i) * W) / 2.28);
  const floor = new THREE.Mesh(fg, floorMat);
  floor.position.set(L / 2, 0, W / 2);
  floor.receiveShadow = true;
  root.add(floor);

  const cg = new THREE.PlaneGeometry(L, W);
  cg.rotateX(Math.PI / 2);
  const ceil = new THREE.Mesh(cg, ceilingMat);
  ceil.position.set(L / 2, H, W / 2);
  ceil.receiveShadow = true;
  root.add(ceil);

  const wo: BoxOpts = { tile: 1, cast: false };
  at(-0.15, 0, -0.3, 0, H, W + 0.15, paint, wo); // West
  at(L, 0, -0.3, L + 0.15, H, W + 0.15, green, wo); // Ost (grün)
  // Süd mit Türöffnung
  at(-0.15, 0, W, DX0, H, W + 0.15, paint, wo);
  at(DX1, 0, W, L + 0.15, H, W + 0.15, paint, wo);
  at(DX0, DH, W, DX1, H, W + 0.15, paint, wo);
  // Nord mit Fensteröffnung (Laibung 30 cm)
  at(-0.15, 0, -0.3, WX0, H, 0, paint, { ...wo, cast: true });
  at(WX1, 0, -0.3, L + 0.15, H, 0, paint, { ...wo, cast: true });
  at(WX0, 0, -0.3, WX1, WY0 - 0.03, 0, paint, { ...wo, cast: true });
  at(WX0, WY1, -0.3, WX1, H, 0, paint, { ...wo, cast: true });

  block(-1, -1, 0, W + 1);
  block(L, -1, L + 1, W + 1);
  block(-1, -1, L + 1, 0.16); // Fensterwand inkl. Heizkörper
  block(-1, W, L + 1, W + 1);

  // Sockelleisten
  const skirt = new THREE.MeshStandardMaterial({ color: 0xe9e5dd, roughness: 0.5 });
  const so: BoxOpts = { cast: false };
  at(0, 0, 0, 0.014, 0.06, W, skirt, so);
  at(0, 0, 0, L, 0.06, 0.014, skirt, so);
  at(L - 0.014, 0, 0, L, 0.06, W, skirt, so);
  at(0, 0, W - 0.014, DX0 - 0.08, 0.06, W, skirt, so);
  at(DX1 + 0.08, 0, W - 0.014, L, 0.06, W, skirt, so);

  // ---------- Fenster ----------
  for (let s = 0; s < SEGS.length; s++) {
    const [x0, x1] = SEGS[s];
    const f = 0.06, sf = 0.06;
    // Blendrahmen
    at(x0, WY0, -0.17, x0 + f, WY1, -0.11, white);
    at(x1 - f, WY0, -0.17, x1, WY1, -0.11, white);
    at(x0, WY0, -0.17, x1, WY0 + f, -0.11, white);
    at(x0, WY1 - f, -0.17, x1, WY1, -0.11, white);
    // Flügel
    const a0 = x0 + f, a1 = x1 - f, b0 = WY0 + f, b1 = WY1 - f;
    at(a0, b0, -0.16, a0 + sf, b1, -0.095, white);
    at(a1 - sf, b0, -0.16, a1, b1, -0.095, white);
    at(a0, b0, -0.16, a1, b0 + sf, -0.095, white);
    at(a0, b1 - sf, -0.16, a1, b1, -0.095, white);
    const gw = a1 - a0 - 2 * sf, gh = b1 - b0 - 2 * sf;
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), glass);
    gl.position.set((a0 + a1) / 2, (b0 + b1) / 2, -0.13);
    root.add(gl);
    // Griff
    const hx = s === 2 ? a0 + 0.03 : a1 - 0.03;
    at(hx - 0.015, 1.3, -0.095, hx + 0.015, 1.38, -0.085, white);
    at(hx - 0.01, 1.2, -0.085, hx + 0.01, 1.36, -0.07, white);
    // Rollo (Klemmfix, halb heruntergelassen)
    at(x0 + 0.012, 2.25, -0.095, x1 - 0.012, WY1 + 0.02, -0.055, white);
    const rb = at(x0 + 0.02, 1.62, -0.084, x1 - 0.02, 2.25, -0.08, blindMat);
    rb.castShadow = true;
    at(x0 + 0.02, 1.6, -0.088, x1 - 0.02, 1.625, -0.076, metal);
  }
  // Fensterbank innen
  at(WX0 - 0.05, WY0 - 0.03, -0.17, WX1 + 0.05, WY0, 0.04, white);
  // kleines Deko-Objekt auf der Fensterbank
  at(2.15, WY0, -0.06, 2.22, WY0 + 0.07, -0.01, new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.6 }));

  // Gardinenstange
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, L - 0.35, 16), metal);
  rod.rotation.z = Math.PI / 2;
  rod.position.set((L - 0.35) / 2 + 0.1, 2.44, 0.09);
  rod.castShadow = true;
  root.add(rod);
  for (const bx of [0.3, 2.2, L - 0.4]) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8), metal);
    br.rotation.x = Math.PI / 2;
    br.position.set(bx, 2.44, 0.045);
    root.add(br);
  }
  for (const ex of [0.1, L - 0.25]) {
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), metal);
    fin.position.set(ex, 2.44, 0.09);
    root.add(fin);
  }

  // Heizkörper (Plattenheizkörper mit Lamellen)
  const RX0 = 0.86, RX1 = 3.18, RY0 = 0.14, RY1 = 0.72;
  at(RX0, RY0, 0.04, RX1, RY1, 0.06, radMat);
  const ribs = Math.floor((RX1 - RX0) / 0.05);
  const ribGeo = new THREE.BoxGeometry(0.028, RY1 - RY0 - 0.02, 0.075);
  const ribMesh = new THREE.InstancedMesh(ribGeo, radMat, ribs);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < ribs; i++) {
    mtx.makeTranslation(RX0 + 0.025 + i * ((RX1 - RX0 - 0.05) / (ribs - 1)), (RY0 + RY1) / 2, 0.0975);
    ribMesh.setMatrixAt(i, mtx);
  }
  ribMesh.castShadow = ribMesh.receiveShadow = true;
  root.add(ribMesh);
  at(RX0, RY1 - 0.012, 0.04, RX1, RY1, 0.14, radMat);
  at(RX0, RY0, 0.06, RX0 + 0.012, RY1, 0.14, radMat);
  at(RX1 - 0.012, RY0, 0.06, RX1, RY1, 0.14, radMat);
  // Ventil + Rohr
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, RX0, 12), radMat);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(RX0 / 2, RY1 - 0.06, 0.07);
  root.add(pipe);
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.07, 20), radMat);
  valve.position.set(2.35, RY1 + 0.035, 0.1);
  root.add(valve);

  // ---------- Grüne Wand: Leinwand ----------
  const SW = 2.5, SH = 1.38, SY = 1.68;
  at(L - 0.03, SY - SH / 2 - 0.03, C - SW / 2 - 0.03, L, SY + SH / 2 + 0.03, C + SW / 2 + 0.03, new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.95 }), { cast: false });
  const scrTex = T.screenTexture(screenImg);
  const scrMat = new THREE.MeshBasicMaterial({ map: scrTex, color: new THREE.Color(1.15, 1.12, 1.08) });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), scrMat);
  scr.rotation.y = -Math.PI / 2;
  scr.position.set(L - 0.031, SY, C);
  root.add(scr);

  // ---------- Lowboard ----------
  const lx0 = L - 0.45, lx1 = L - 0.02, lz0 = C - 1.1, lz1 = C + 1.1;
  const wd: BoxOpts = { tile: 1, swap: true };
  at(lx0, 0.0, lz0 + 0.04, lx1, 0.02, lz1 - 0.04, black);
  at(lx0, 0.02, lz0, lx1, 0.055, lz1, walnut, wd);
  at(lx0 - 0.01, 0.465, lz0, lx1, 0.5, lz1, walnut, wd);
  at(lx0, 0.055, lz0, lx1, 0.465, lz0 + 0.035, walnut, wd);
  at(lx0, 0.055, lz1 - 0.035, lx1, 0.465, lz1, walnut, wd);
  at(lx1 - 0.012, 0.055, lz0 + 0.035, lx1, 0.465, lz1 - 0.035, black);
  const third = (lz1 - lz0) / 3;
  at(lx0 + 0.005, 0.055, lz0 + third - 0.012, lx1, 0.465, lz0 + third + 0.012, black);
  at(lx0 + 0.005, 0.055, lz0 + 2 * third - 0.012, lx1, 0.465, lz0 + 2 * third + 0.012, black);
  block(lx0 - 0.01, lz0, L, lz1);
  // AV-Receiver
  const rz = lz0 + third / 2;
  at(lx0 + 0.04, 0.055, rz - 0.215, lx0 + 0.4, 0.21, rz + 0.215, satin);
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.025), new THREE.MeshBasicMaterial({ color: 0x6fa8d8 }));
  disp.rotation.y = -Math.PI / 2;
  disp.position.set(lx0 + 0.039, 0.16, rz);
  root.add(disp);
  for (const dz of [-0.15, 0.15]) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 24), chrome);
    k.rotation.z = Math.PI / 2;
    k.position.set(lx0 + 0.03, 0.14, rz + dz);
    root.add(k);
  }
  // Center-Lautsprecher
  at(lx0 + 0.02, 0.055, C - 0.26, lx0 + 0.25, 0.225, C + 0.26, satin);
  driver(root, lx0 + 0.019, 0.14, C - 0.15, 0.06, -1, coneMat, rubber, metal);
  driver(root, lx0 + 0.019, 0.14, C, 0.022, -1, chrome, rubber, metal);
  driver(root, lx0 + 0.019, 0.14, C + 0.15, 0.06, -1, coneMat, rubber, metal);
  // Konsole
  const cz = lz1 - third / 2;
  at(lx0 + 0.05, 0.055, cz - 0.2, lx0 + 0.31, 0.155, cz + 0.2, ps);
  at(lx0 + 0.045, 0.09, cz - 0.195, lx0 + 0.315, 0.12, cz + 0.195, satin);
  // Beamer (Ultrakurzdistanz)
  rbox(0.37, 0.13, 0.6, 0.02, satin, lx0 + 0.21, 0.5 + 0.065, C);
  at(lx0 + 0.33, 0.6, C - 0.12, lx0 + 0.37, 0.632, C + 0.12, new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.5 }), { cast: false });

  // Standlautsprecher
  for (const z of [C - 1.38, C + 1.38]) {
    const g = new THREE.Group();
    g.position.set(L - 0.24, 0, z);
    g.rotation.y = (z < C ? -1 : 1) * 0.12;
    root.add(g);
    at(-0.17, 0, -0.13, 0.17, 0.025, 0.13, black, {}, g);
    at(-0.15, 0.025, -0.1, 0.15, 1.05, 0.1, satin, {}, g);
    driver(g, -0.151, 0.93, 0, 0.022, -1, chrome, rubber, metal);
    driver(g, -0.151, 0.8, 0, 0.068, -1, coneMat, rubber, metal);
    driver(g, -0.151, 0.62, 0, 0.068, -1, coneMat, rubber, metal);
    block(L - 0.42, z - 0.16, L, z + 0.16);
  }

  // Subwoofer
  const sub = new THREE.Group();
  sub.position.set(3.78, 0, 0.3);
  sub.rotation.y = 0.15;
  root.add(sub);
  at(-0.18, 0.02, -0.18, 0.18, 0.38, 0.18, satin, {}, sub);
  for (const [fx, fz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) at(fx - 0.02, 0, fz - 0.02, fx + 0.02, 0.02, fz + 0.02, black, {}, sub);
  driver(sub, -0.181, 0.2, 0, 0.12, -1, coneMat, rubber, metal);
  block(3.57, 0.09, 4.0, 0.51);

  // ---------- Teppich ----------
  at(0.75, 0, 0.5, 3.95, 0.012, 2.95, carpetMat, { tile: 0.5, cast: false });

  // ---------- Sofa (Rücken direkt an der Westwand) ----------
  const sx0 = 0.03, sx1 = 0.98, sz0 = 0.55, sz1 = 2.75;
  const sd = sx1 - sx0, sl = sz1 - sz0;
  const sm = (sz0 + sz1) / 2;
  for (const [fx, fz] of [[sx0 + 0.06, sz0 + 0.06], [sx1 - 0.06, sz0 + 0.06], [sx0 + 0.06, sz1 - 0.06], [sx1 - 0.06, sz1 - 0.06]]) at(fx - 0.025, 0, fz - 0.025, fx + 0.025, 0.06, fz + 0.025, black);
  rbox(sd, 0.26, sl, 0.03, sofaMat, sx0 + sd / 2, 0.06 + 0.13, sm); // Unterbau
  const armW = 0.2;
  rbox(sd, 0.6, armW, 0.045, sofaMat, sx0 + sd / 2, 0.06 + 0.3, sz0 + armW / 2);
  rbox(sd, 0.6, armW, 0.045, sofaMat, sx0 + sd / 2, 0.06 + 0.3, sz1 - armW / 2);
  rbox(0.2, 0.64, sl - 2 * armW + 0.02, 0.04, sofaMat, sx0 + 0.1, 0.06 + 0.32, sm); // Rückenteil
  const seatL = (sl - 2 * armW) / 2;
  for (let i = 0; i < 2; i++) {
    const cz = sz0 + armW + seatL * (i + 0.5);
    rbox(sd - 0.22, 0.16, seatL - 0.008, 0.035, seatMat, sx0 + 0.2 + (sd - 0.22) / 2, 0.32 + 0.08, cz); // Sitzkissen
    const bc = rbox(0.2, 0.42, seatL - 0.008, 0.045, sofaMat, sx0 + 0.3, 0.48 + 0.21, cz); // Rückenkissen
    bc.rotation.z = 0.1;
  }
  const p1 = rbox(0.13, 0.42, 0.42, 0.05, pillowMat, sx0 + 0.47, 0.68, sz0 + armW + 0.28);
  p1.rotation.set(0.06, 0.12, 0.26);
  const p2 = rbox(0.13, 0.42, 0.42, 0.05, pillowMat, sx0 + 0.47, 0.68, sz1 - armW - 0.28);
  p2.rotation.set(-0.05, -0.14, 0.24);
  block(sx0 - 0.02, sz0, sx1 + 0.02, sz1);

  // Beistelltisch (C-Form) am Südende
  const tx0 = 0.82, tx1 = 1.24, tz0 = 2.5, tz1 = 2.82;
  at(tx0, 0.655, tz0, tx1, 0.68, tz1, walnut, wd);
  for (const z of [tz0 + 0.015, tz1 - 0.015]) {
    at(tx1 - 0.035, 0.0, z - 0.01, tx1 - 0.015, 0.655, z + 0.01, black);
    at(tx0, 0.0, z - 0.01, tx1 - 0.015, 0.02, z + 0.01, black);
  }
  at(tx0, 0.0, tz0 + 0.005, tx0 + 0.02, 0.02, tz1 - 0.005, black);
  block(tx0, tz0, tx1, tz1);

  // Rear-Lautsprecher auf Ständern
  for (const z of [0.3, 3.0]) {
    const g = new THREE.Group();
    g.position.set(0.28, 0, z);
    g.rotation.y = Math.PI + (z < 1.7 ? -0.35 : 0.35);
    root.add(g);
    at(-0.12, 0, -0.12, 0.12, 0.015, 0.12, black, {}, g);
    at(-0.025, 0.015, -0.025, 0.025, 0.82, 0.025, black, {}, g);
    at(-0.08, 0.82, -0.08, 0.08, 0.83, 0.08, black, {}, g);
    at(-0.11, 0.83, -0.085, 0.11, 1.11, 0.085, satin, {}, g);
    driver(g, -0.111, 1.05, 0, 0.018, -1, chrome, rubber, metal);
    driver(g, -0.111, 0.93, 0, 0.055, -1, coneMat, rubber, metal);
    block(0.16, z - 0.12, 0.4, z + 0.12);
  }

  // ---------- Sideboard an der Südwand ----------
  const bx0 = 2.9, bx1 = 4.2, bz0 = W - 0.43;
  at(bx0 + 0.04, 0, bz0 + 0.05, bx1 - 0.04, 0.06, W, black);
  const darkWood = new THREE.MeshStandardMaterial({ map: wal.map, normalMap: wal.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), color: new THREE.Color(2.5, 3.0, 3.7), roughness: 0.5 }); // Front heller/kühler als die Nussbaum-Textur, an Foto 2 abgeglichen
  at(bx0, 0.06, bz0 + 0.02, bx1, 0.82, W, darkWood, wd);
  at(bx0 - 0.005, 0.82, bz0, bx1 + 0.005, 0.85, W, walnut, wd);
  const dw = (bx1 - bx0 - 0.006) / 3;
  for (let i = 0; i < 3; i++) at(bx0 + 0.002 + i * (dw + 0.002), 0.064, bz0, bx0 + 0.002 + i * (dw + 0.002) + dw - 0.002, 0.816, bz0 + 0.02, darkWood, { tile: 1 });
  block(bx0, bz0, bx1, W);
  // LED-Streifen: Lichtschein an der Wand (Decal statt Flächenlicht – spart GPU-Zeit)
  const glowH = 0.8; // im Foto reicht der helle Schein nur knapp 1 m hoch
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(bx1 - bx0 + 0.8, glowH), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(1.0, 0.62, 0.3) }));
  glow.rotation.y = Math.PI;
  glow.position.set((bx0 + bx1) / 2, 0.85 + glowH / 2, W - 0.003);
  root.add(glow);
  // LED-Licht auf die grüne Wand neben dem Sideboard (im Foto rechts oben heller)
  const led = new THREE.SpotLight(0xffa860, 0.7, 0, 0.9, 1, 2);
  led.position.set(bx1 - 0.05, 0.9, W - 0.35);
  led.target.position.set(L, 2.0, W);
  root.add(led, led.target);

  // ---------- Tür (offen) ----------
  const casing = { cast: false };
  at(DX0 - 0.08, 0, W - 0.012, DX0, DH + 0.08, W, white, casing);
  at(DX1, 0, W - 0.012, DX1 + 0.08, DH + 0.08, W, white, casing);
  at(DX0 - 0.08, DH, W - 0.012, DX1 + 0.08, DH + 0.08, W, white, casing);
  at(DX0, 0, W, DX0 + 0.02, DH, W + 0.15, white, casing);
  at(DX1 - 0.02, 0, W, DX1, DH, W + 0.15, white, casing);
  at(DX0, DH - 0.02, W, DX1, DH, W + 0.15, white, casing);
  const hinge = new THREE.Group();
  const doorAng = 1.45;
  hinge.position.set(DX0 + 0.02, 0, W - 0.01);
  hinge.rotation.y = doorAng;
  root.add(hinge);
  const leafW = DX1 - DX0 - 0.04;
  const doorMat = white.clone();
  // fehlende Mehrfachreflexion ausgleichen (sichtbare Seite ist von der Lampe abgewandt), an Foto 2 abgeglichen
  doorMat.envMapIntensity = 3;
  doorMat.emissive.set(0xffcf9e);
  doorMat.emissiveIntensity = 0.38;
  at(0, 0.008, -0.04, leafW, DH - 0.025, 0, doorMat, {}, hinge);
  const hx = leafW - 0.065;
  for (const [zf, s] of [[-0.04, -1], [0, 1]]) {
    const z0 = Math.min(zf, zf + s * 0.008), z1 = Math.max(zf, zf + s * 0.008);
    at(hx - 0.02, 0.98, z0, hx + 0.02, 1.18, z1, chrome, {}, hinge); // Rosette/Langschild
    const sz0 = Math.min(zf, zf + s * 0.055), sz1 = Math.max(zf, zf + s * 0.055);
    at(hx - 0.009, 1.07, sz0, hx + 0.009, 1.088, sz1, chrome, {}, hinge); // Hals
    const lz0 = zf + s * 0.045, lz1 = zf + s * 0.063;
    at(hx - 0.13, 1.07, Math.min(lz0, lz1), hx + 0.009, 1.088, Math.max(lz0, lz1), chrome, {}, hinge); // Drücker
  }
  for (let t = 0.05; t <= 1; t += 0.15) {
    const px = DX0 + 0.02 + Math.cos(doorAng) * leafW * t;
    const pz = W - Math.sin(doorAng) * leafW * t;
    block(px - 0.04, pz - 0.04, px + 0.04, pz + 0.04);
  }
  // Flur hinter der Tür
  at(DX0 - 0.8, -0.02, W, DX1 + 1.0, 0, W + 1.8, floorMat, { tile: 2.4, cast: false });
  at(DX0 - 0.9, 0, W + 0.15, DX0 - 0.8, H, W + 1.8, paint, wo);
  at(DX1 + 1.0, 0, W + 0.15, DX1 + 1.1, H, W + 1.8, paint, wo);
  at(DX0 - 0.9, 0, W + 1.8, DX1 + 1.1, H, W + 1.9, paint, wo);
  at(DX0 - 0.9, H, W + 0.15, DX1 + 1.1, H + 0.05, W + 1.9, ceilingMat, wo);
  // Lichtschalter neben der Tür
  at(DX1 + 0.15, 1.02, W - 0.012, DX1 + 0.23, 1.1, W, white, { cast: false });

  // ---------- Deckenleuchte ----------
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0xe8dccb, roughness: 0.95, emissive: 0xffcf96, emissiveIntensity: 0.55, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 64, 1, true), shadeMat);
  shade.position.set(LAMP.x, H - 0.03 - 0.1, LAMP.z);
  root.add(shade);
  const diff = new THREE.Mesh(new THREE.CircleGeometry(0.275, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.1, 1.5) }));
  diff.rotation.x = Math.PI / 2;
  diff.position.set(LAMP.x, H - 0.22, LAMP.z);
  root.add(diff);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 32), white);
  cap.position.set(LAMP.x, H - 0.015, LAMP.z);
  root.add(cap);
  // Lichthof um die Leuchte (PC) – ersetzt den teuren Bloom-Pass
  if (!mobile) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 8; i++) grad.addColorStop(i / 8, `rgba(255,255,255,${Math.exp(-i / 1.6) * (1 - i / 8)})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, color: 0xffd2a0, opacity: 0.3, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    halo.scale.set(1.8, 1.8, 1);
    halo.position.set(LAMP.x, H - 0.13, LAMP.z);
    halo.renderOrder = 10;
    root.add(halo);
  }
  // Rauchmelder
  const smoke = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.035, 32), white);
  smoke.position.set(3.75, H - 0.0175, 2.25);
  root.add(smoke);

  // ---------- Außenansicht ----------
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(56, 28), new THREE.MeshBasicMaterial({ map: T.outsideTexture() }));
  outside.position.set(L / 2, 3, -16);
  root.add(outside);

  // ---------- Licht ----------
  // Trommelleuchte: Licht tritt nach unten aus, die Decke bekommt kaum Direktlicht
  const LIGHT_COL = 0xffc796; // Werte an den Fotos kalibriert
  const bulb = new THREE.SpotLight(LIGHT_COL, 8.5, 0, 1.5, 0.25, 2);
  bulb.position.set(LAMP.x, H - 0.2, LAMP.z);
  bulb.target.position.set(LAMP.x, 0, LAMP.z);
  root.add(bulb.target);
  bulb.castShadow = true;
  bulb.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  bulb.shadow.camera.near = 0.05;
  bulb.shadow.camera.far = 9;
  bulb.shadow.bias = -0.0005;
  bulb.shadow.normalBias = 0.02;
  bulb.shadow.radius = 4;
  root.add(bulb);
  // Lampenschirm hellt die Decke um die Leuchte auf
  const up = new THREE.PointLight(LIGHT_COL, 1.0, 0, 2);
  up.position.set(LAMP.x, H - 0.12, LAMP.z);
  root.add(up);
  // Vom Boden zurückgeworfenes Licht: hellt nur nach unten gewandte Flächen (Decke) gleichmäßig auf,
  // senkrechte Wände bleiben unberührt. Sonst bleibt die Decke abseits der Leuchte zu dunkel.
  const bounce = new THREE.DirectionalLight(LIGHT_COL, 0.4);
  bounce.position.set(LAMP.x, 0, LAMP.z);
  bounce.target.position.set(LAMP.x, 1, LAMP.z);
  root.add(bounce, bounce.target);

  // Leinwand und Fenster als breite Spots ohne Schatten statt Flächenlichter (Flächenlichter kosteten ~5 ms/Bild).
  // Quelle hinter der Wand, damit der Lichtkegel so breit wie die Fläche wirkt; Stärke an den Fotos abgeglichen.
  const screenLight = new THREE.SpotLight(0xe9c592, 4.5, 0, Math.PI / 2, 1, 2);
  screenLight.position.set(L + 0.46, SY, C);
  screenLight.target.position.set(0, SY, C);
  root.add(screenLight, screenLight.target);

  const winLight = new THREE.SpotLight(0x5d7fc0, 2.5, 0, Math.PI / 2, 1, 2);
  winLight.position.set((WX0 + WX1) / 2, (WY0 + WY1) / 2, -0.4);
  winLight.target.position.set((WX0 + WX1) / 2, (WY0 + WY1) / 2, 3);
  if (!mobile) root.add(winLight, winLight.target); // auf Handys sparen

  // ---------- Kontaktschatten & Kantenverschattung ----------
  const soft = T.softRectTexture();
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: soft, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const decal = (x0: number, z0: number, x1: number, z1: number, y: number, op = 0.6) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), op === 0.6 ? shadowMat : Object.assign(shadowMat.clone(), { opacity: op }));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.renderOrder = 1;
    root.add(m);
  };
  decal(sx0 - 0.1, sz0 - 0.1, sx1 + 0.1, sz1 + 0.1, 0.0135, 0.7);
  decal(lx0 - 0.08, lz0 - 0.08, L, lz1 + 0.08, 0.002);
  decal(bx0 - 0.08, bz0 - 0.08, bx1 + 0.08, W, 0.002);
  decal(3.55, 0.08, 4.02, 0.52, 0.002);
  for (const z of [C - 1.38, C + 1.38]) decal(L - 0.45, z - 0.2, L, z + 0.2, 0.002);
  for (const z of [0.3, 3.0]) decal(0.12, z - 0.16, 0.44, z + 0.16, 0.002, 0.45);
  decal(tx0 - 0.04, tz0 - 0.05, tx1 + 0.05, tz1 + 0.05, 0.0135, 0.35);

  const edge = T.edgeGradientTexture();
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: edge, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const ceilEdgeMat = Object.assign(edgeMat.clone(), { opacity: 0.3 });
  const strip = (o: THREE.Vector3, along: THREE.Vector3, out: THREE.Vector3, mat: THREE.Material, wdt = 0.32) => {
    const p1 = o.clone().add(along), p2 = p1.clone().addScaledVector(out, wdt), p3 = o.clone().addScaledVector(out, wdt);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...o.toArray(), ...p1.toArray(), ...p2.toArray(), ...p3.toArray()], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 1;
    root.add(m);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const e = 0.002;
  // Boden-Wand-Kanten (auf Wand und Boden)
  const floorEdges: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
    [V(e, 0, 0), V(0, 0, W), V(1, 0, 0)],
    [V(L - e, 0, 0), V(0, 0, W), V(-1, 0, 0)],
    [V(0, 0, e), V(L, 0, 0), V(0, 0, 1)],
    [V(0, 0, W - e), V(DX0, 0, 0), V(0, 0, -1)],
    [V(DX1, 0, W - e), V(L - DX1, 0, 0), V(0, 0, -1)],
  ];
  for (const [o, a, n] of floorEdges) {
    strip(V(o.x, 0.0015, o.z), a, n, edgeMat, 0.28); // auf dem Boden
    strip(V(o.x, 0.06, o.z), a, V(0, 1, 0), edgeMat, 0.25); // auf der Wand
  }
  // Decken-Kanten
  const ceilEdges: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
    [V(e, H, 0), V(0, 0, W), V(1, 0, 0)],
    [V(L - e, H, 0), V(0, 0, W), V(-1, 0, 0)],
    [V(0, H, e), V(L, 0, 0), V(0, 0, 1)],
    [V(0, H, W - e), V(L, 0, 0), V(0, 0, -1)],
  ];
  for (const [o, a, n] of ceilEdges) {
    strip(V(o.x, H - e, o.z), a, n, ceilEdgeMat, 0.3);
    strip(o, a, V(0, -1, 0), ceilEdgeMat, 0.3);
  }
  // Senkrechte Raumecken
  const corners: [number, number, number, number][] = [[0, 0, 1, 1], [L, 0, -1, 1], [0, W, 1, -1], [L, W, -1, -1]];
  for (const [cx, cz, sx, sz] of corners) {
    strip(V(cx + sx * e, 0, cz), V(0, H, 0), V(0, 0, sz), ceilEdgeMat, 0.25);
    strip(V(cx, 0, cz + sz * e), V(0, H, 0), V(sx, 0, 0), ceilEdgeMat, 0.25);
  }

  return {
    colliders,
    start: { x: L / 2, z: W / 2, lookX: L, lookZ: C },
  };
}

/** Lautsprecherchassis auf einer Front mit Normale in Richtung dir (x-Achse). */
function driver(parent: THREE.Object3D, x: number, y: number, z: number, r: number, dir: number, cone: THREE.Material, surround: THREE.Material, trim: THREE.Material) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = dir < 0 ? -Math.PI / 2 : Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r, r * 1.14, 40), trim);
  const sur = new THREE.Mesh(new THREE.RingGeometry(r * 0.8, r, 40), surround);
  const c = new THREE.Mesh(new THREE.CircleGeometry(r * 0.8, 40), cone);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), surround);
  cap.rotation.x = Math.PI / 2;
  cap.scale.y = 0.5;
  ring.position.z = 0.0005;
  g.add(ring, sur, c, cap);
  parent.add(g);
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(128, 256, 8, 128, 256, 250);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
