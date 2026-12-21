import * as THREE from 'three';

export interface Rect { x0: number; z0: number; x1: number; z1: number }

const EYE = 1.62;
const RADIUS = 0.15;

/** Ich-Perspektive: PC (Maus + WASD) und Touch (linker Stick laufen, rechts wischen umsehen). */
export class Controls {
  readonly pos = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  enabled = false;
  private keys = new Set<string>();
  private joy = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private drag = false;

  constructor(
    private cam: THREE.PerspectiveCamera,
    private el: HTMLElement,
    private rects: Rect[],
    private base: HTMLElement,
    private knob: HTMLElement,
  ) {
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.el) this.rotate(e.movementX * 0.0022, e.movementY * 0.0022);
    });
  }

  setStart(x: number, z: number, lookX: number, lookZ: number) {
    this.pos.set(x, EYE, z);
    this.yaw = Math.atan2(-(lookX - x), -(lookZ - z));
    this.pitch = -0.22;
  }

  private rotate(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy));
  }

  private capture(id: number) {
    try {
      this.el.setPointerCapture(id);
    } catch {
      /* Zeiger nicht mehr aktiv */
    }
  }

  private down(e: PointerEvent) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement !== this.el) {
        this.drag = true;
        this.capture(e.pointerId);
      }
      return;
    }
    this.capture(e.pointerId);
    if (e.clientX < innerWidth / 2 && this.joy.id < 0) {
      this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      this.base.style.display = 'block';
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      this.knob.style.transform = 'translate(-50%,-50%)';
    } else if (this.look.id < 0) {
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  }

  private move(e: PointerEvent) {
    if (e.pointerType === 'mouse') {
      if (this.drag && document.pointerLockElement !== this.el) this.rotate(e.movementX * 0.004, e.movementY * 0.004);
      return;
    }
    if (e.pointerId === this.joy.id) {
      const max = 55;
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
      const len = Math.hypot(dx, dy);
      if (len > max) {
        dx *= max / len;
        dy *= max / len;
      }
      this.joy.x = dx / max;
      this.joy.y = dy / max;
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    } else if (e.pointerId === this.look.id) {
      this.rotate((e.clientX - this.look.x) * 0.0055, (e.clientY - this.look.y) * 0.0055);
      this.look.x = e.clientX;
      this.look.y = e.clientY;
    }
  }

  private up(e: PointerEvent) {
    if (e.pointerType === 'mouse') {
      this.drag = false;
      return;
    }
    if (e.pointerId === this.joy.id) {
      this.joy = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
      this.base.style.display = 'none';
    } else if (e.pointerId === this.look.id) {
      this.look.id = -1;
    }
  }

  update(dt: number) {
    if (this.enabled) {
      const k = this.keys;
      let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - this.joy.y;
      let s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + this.joy.x;
      const len = Math.hypot(f, s);
      if (len > 1) {
        f /= len;
        s /= len;
      }
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 2.4 : 1.3;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      this.pos.x += (-sin * f + cos * s) * speed * dt;
      this.pos.z += (-cos * f - sin * s) * speed * dt;
      this.collide();
    }
    this.cam.position.copy(this.pos);
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private collide() {
    const p = this.pos;
    for (let it = 0; it < 4; it++) {
      for (const r of this.rects) {
        const cx = Math.max(r.x0, Math.min(p.x, r.x1));
        const cz = Math.max(r.z0, Math.min(p.z, r.z1));
        const dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          p.x += (dx / d) * (RADIUS - d);
          p.z += (dz / d) * (RADIUS - d);
        } else {
          // Mittelpunkt im Rechteck: kürzester Weg hinaus
          const opts = [p.x - r.x0, r.x1 - p.x, p.z - r.z0, r.z1 - p.z];
          const m = Math.min(...opts);
          if (m === opts[0]) p.x = r.x0 - RADIUS;
          else if (m === opts[1]) p.x = r.x1 + RADIUS;
          else if (m === opts[2]) p.z = r.z0 - RADIUS;
          else p.z = r.z1 + RADIUS;
        }
      }
    }
  }
}
