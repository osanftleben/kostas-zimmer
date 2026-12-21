import * as THREE from 'three';
import { buildRoom, L, W } from './room';
import { Controls } from './controls';
import { setMaxAnisotropy } from './textures';
import { FrameMeter, formatResult, markPlayable, PERF_HEIGHT, PERF_WIDTH } from './perf';
import refUrl from './assets/ref2.jpg';

const mobile = matchMedia('(pointer: coarse)').matches;
const overlay = document.getElementById('overlay')!;
const hint = document.getElementById('hint')!;

/** ?perf startet einen automatischen Messlauf (PC: 1920x1080, Handy: echte Bildschirmauflösung; feste Kamerafahrt, 600 Frames). */
const PERF = new URLSearchParams(location.search).has('perf');
const PERF_FIXED = PERF && !mobile;
const PERF_FRAMES = 600;
/** Obergrenze der Bildpunkte am PC (entspricht Vollbild 1920x1080), damit das 17-ms-Budget auch bei hoher Skalierung hält. */
const MAX_PIXELS = 1920 * 1080;
const phases: string[] = [];
const phase = (label: string) => phases.push(`${label}: ${performance.now().toFixed(0)} ms`);

function pixelRatio(w: number, h: number) {
  if (PERF_FIXED) return 1;
  if (mobile) return Math.min(devicePixelRatio, 1.5);
  return Math.min(devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (w * h)));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio(innerWidth, innerHeight));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.93;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // Szene ist statisch
  renderer.shadowMap.needsUpdate = true;
  document.body.prepend(renderer.domElement);
  setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070c);
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 80);

  const img = await loadImage(refUrl);
  phase('Foto geladen');
  const room = buildRoom(scene, img, mobile);
  phase('Raum gebaut');

  // Indirektes Licht: Umgebung zweimal aus dem beleuchteten Raum aufnehmen (zwei Lichtsprünge)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const probe = new THREE.Vector3(L / 2, 1.3, W / 2);
  scene.environmentIntensity = 0.4;
  let env = pmrem.fromScene(scene, 0.03, 0.05, 40, { position: probe });
  scene.environment = env.texture;
  const env2 = pmrem.fromScene(scene, 0.03, 0.05, 40, { position: probe });
  scene.environment = env2.texture;
  env.dispose();
  pmrem.dispose();
  phase('indirektes Licht');

  const controls = new Controls(camera, renderer.domElement, room.colliders, document.getElementById('joy')!, document.getElementById('knob')!);
  controls.setStart(room.start.x, room.start.z, room.start.lookX, room.start.lookZ);
  controls.update(0);

  // Randabdunklung per CSS statt Nachbearbeitungs-Pass (kostet keine GPU-Zeit im Frame)
  if (!mobile) document.body.classList.add('vignette');

  const resize = () => {
    const w = PERF_FIXED ? PERF_WIDTH : innerWidth, h = PERF_FIXED ? PERF_HEIGHT : innerHeight;
    const a = w / h;
    camera.aspect = a;
    // Hochformat: horizontales Sichtfeld nicht zu eng werden lassen
    camera.fov = a < 1 ? Math.min(95, (2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(35)) / a) * 180) / Math.PI * 0.8) : 70;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio(w, h));
    renderer.setSize(w, h);
  };
  addEventListener('resize', resize);
  resize();

  await renderer.compileAsync(scene, camera);
  // Alle Texturen jetzt hochladen, nicht erst beim ersten Sichtkontakt (sonst Ruckler beim Umsehen)
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (!m) return;
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) renderer.initTexture(v);
  });
  renderer.render(scene, camera); // Schatten rendern – zählt zur Ladezeit, nicht zum ersten Frame
  phase('Shader kompiliert, vorgerendert');

  overlay.textContent = mobile
    ? 'Tippen zum Starten\nLinks ziehen: gehen · Rechts wischen: umsehen'
    : 'Klicken zum Starten\nWASD / Pfeiltasten: gehen · Maus: umsehen · Shift: schneller · Esc: Pause';
  overlay.classList.add('ready');

  const start = () => {
    overlay.classList.add('hidden');
    controls.enabled = true;
    if (!mobile) renderer.domElement.requestPointerLock?.();
    else hint.classList.add('show');
  };
  overlay.addEventListener('click', start);
  document.addEventListener('pointerlockchange', () => {
    if (!mobile && document.pointerLockElement !== renderer.domElement) {
      controls.enabled = false;
      overlay.classList.remove('hidden');
    }
  });

  const clock = new THREE.Clock();
  const frame = (meter?: FrameMeter) => {
    meter?.begin();
    const dt = Math.min(clock.getDelta(), 0.05);
    controls.update(dt);
    renderer.render(scene, camera);
    meter?.end();
  };
  let first = true;
  renderer.setAnimationLoop(() => {
    frame();
    if (!first) return;
    first = false;
    phase('erstes Bild');
    markPlayable();
    if (PERF) setTimeout(() => runPerf(), 0);
  });

  /** Messlauf: Frames direkt hintereinander (ohne VSync), feste Kamerafahrt. */
  function runPerf() {
    renderer.setAnimationLoop(null);
    overlay.classList.add('hidden');
    const gl = renderer.getContext() as WebGL2RenderingContext;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // ausstehende GPU-Arbeit (Compositing) abwarten
    const meter = new FrameMeter(gl);
    for (let i = 0; i < PERF_FRAMES; i++) {
      perfCamera(controls, i);
      frame(meter);
    }
    const r = meter.result();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    document.getElementById('perf')!.textContent = formatResult(r, `${size.x}x${size.y}`) + '\nLadephasen:\n  ' + phases.join('\n  ');
    console.info('[perf]', r, phases);
    Object.assign(window, { __perf: { ...r, phases, times: meter.sortedTimes() } });
  }
  Object.assign(window, { __ready: true });
}

/** Feste Kamerafahrt für reproduzierbare Messläufe: Kreis durch den Raum mit Umsehen. */
function perfCamera(c: Controls, frame: number) {
  const t = frame / PERF_FRAMES;
  c.pos.set(2.45 + Math.cos(t * Math.PI * 2) * 0.9, 1.62, 1.75 + Math.sin(t * Math.PI * 2) * 0.75);
  c.yaw = t * Math.PI * 4;
  c.pitch = Math.sin(t * Math.PI * 6) * 0.4;
}

main().catch((e) => {
  overlay.textContent = 'Fehler beim Laden: ' + String(e);
  console.error(e);
});
