/** Messungen für die Anforderungen (Bildzeit < 17 ms bei Vollbild, Ladezeit < 5 s). */

export const BUDGET_MS = 17;
export const LOAD_BUDGET_MS = 5000;
export const PERF_WIDTH = 1920;
export const PERF_HEIGHT = 1080;

/** Ein Frame, der das Budget reißt: Frame-Nummer, Startzeit seit Navigationsbeginn, Dauer. */
export interface SlowFrame {
  frame: number;
  atMs: number;
  ms: number;
}

/** Markiertes Ereignis (z. B. Nachladen) mit dem Frame, vor dem es eintrat. */
export interface PerfEvent {
  frame: number;
  atMs: number;
  label: string;
}

export interface PerfResult {
  frames: number;
  avgMs: number;
  p99Ms: number;
  maxMs: number;
  underBudgetPct: number;
  playableMs: number;
  pass: boolean;
  slowFrames: SlowFrame[];
  events: PerfEvent[];
}

let playableMs = NaN;

/** Zeit seit Navigationsbeginn bis zum ersten gerenderten, steuerbaren Frame. */
export function markPlayable() {
  playableMs = performance.now();
  console.info(`[perf] begehbar nach ${playableMs.toFixed(0)} ms`);
  return playableMs;
}

/**
 * Misst die Arbeitszeit pro Frame (Update + Render + GPU-Sync über readPixels).
 * Der Messlauf rendert die Frames direkt hintereinander, ohne auf requestAnimationFrame zu warten:
 * VSync und Browser-Compositing fallen so nicht in die Messung, und die GPU läuft unter Volllast
 * (bei Teillast taktet z. B. Intel Iris Xe herunter und die Einzelzeiten wären nicht aussagekräftig).
 */
export class FrameMeter {
  private times: number[] = [];
  private t0 = 0;
  private px = new Uint8Array(4);
  private slow: SlowFrame[] = [];
  private events: PerfEvent[] = [];

  constructor(private gl: WebGL2RenderingContext) {}

  begin() {
    this.t0 = performance.now();
  }

  end() {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.px);
    const ms = performance.now() - this.t0;
    if (ms >= BUDGET_MS) this.slow.push({ frame: this.times.length, atMs: this.t0, ms });
    this.times.push(ms);
  }

  /** Ereignis zeitlich einordnen; `frame` ist der nächste zu messende Frame. */
  mark(label: string) {
    this.events.push({ frame: this.times.length, atMs: performance.now(), label });
  }

  sortedTimes() {
    return [...this.times].sort((a, b) => b - a);
  }

  get count() {
    return this.times.length;
  }

  result(): PerfResult {
    const sorted = [...this.times].sort((a, b) => a - b);
    const n = sorted.length;
    const under = sorted.filter((t) => t < BUDGET_MS).length;
    const r = {
      frames: n,
      avgMs: sorted.reduce((s, t) => s + t, 0) / n,
      p99Ms: sorted[Math.min(n - 1, Math.floor(n * 0.99))],
      maxMs: sorted[n - 1],
      underBudgetPct: (under / n) * 100,
      playableMs,
      slowFrames: [...this.slow],
      events: [...this.events],
    };
    return { ...r, pass: under === n && playableMs < LOAD_BUDGET_MS };
  }
}

const MAX_LISTED = 10;

export function formatResult(r: PerfResult) {
  const ok = (b: boolean) => (b ? 'OK' : 'FEHLER');
  const lines = [
    `Messlauf ${PERF_WIDTH}x${PERF_HEIGHT}, ${r.frames} Frames ohne VSync`,
    `Ø ${r.avgMs.toFixed(2)} ms | p99 ${r.p99Ms.toFixed(2)} ms | max ${r.maxMs.toFixed(2)} ms`,
    `< ${BUDGET_MS} ms: ${r.underBudgetPct.toFixed(1)} %  ${ok(r.underBudgetPct === 100)}`,
    `begehbar nach ${r.playableMs.toFixed(0)} ms  ${ok(r.playableMs < LOAD_BUDGET_MS)}`,
    `Gesamt: ${ok(r.pass)}`,
  ];
  for (const e of r.events) lines.push(`Ereignis bei Frame ${e.frame} (${e.atMs.toFixed(0)} ms): ${e.label}`);
  if (r.slowFrames.length) {
    lines.push(`Frames ≥ ${BUDGET_MS} ms (${r.slowFrames.length}):`);
    for (const s of r.slowFrames.slice(0, MAX_LISTED)) {
      lines.push(`  #${s.frame} bei ${s.atMs.toFixed(0)} ms: ${s.ms.toFixed(1)} ms`);
    }
    if (r.slowFrames.length > MAX_LISTED) lines.push(`  … weitere in window.__perf.slowFrames`);
  }
  return lines.join('\n');
}
