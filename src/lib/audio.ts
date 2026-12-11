/**
 * Procedural sound for the world, all synthesised with the Web Audio API
 * (no bundled recordings). Nothing plays until `startAudio()` is called from
 * a user gesture ("Enter the World").
 *
 * Buses: master → { music, ambient, sfx }. Volumes follow the settings store.
 */
import { useSettings } from "@/store/settingsStore";
import type { Surface } from "@/world/terrain";

type Ctx = AudioContext;

interface Engine {
  ctx: Ctx;
  master: GainNode;
  music: GainNode;
  ambient: GainNode;
  sfx: GainNode;
  /** Ducks the generated background music (e.g. while the music player plays). */
  musicDuck: GainNode;
  noise: AudioBuffer;
  layers: {
    wind: GainNode;
    water: GainNode;
    rain: GainNode;
    crickets: GainNode;
  };
  mix: AmbientMix;
}

export interface AmbientMix {
  water: number; // 0..1 proximity to pond/stream
  night: number; // 0..1
  rain: number; // 0..1
  indoor: boolean;
}

let engine: Engine | null = null;
let unsubscribe: (() => void) | null = null;

function makeNoise(ctx: Ctx, seconds = 3) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  // pinkish noise (Paul Kellet's economy filter)
  let b0 = 0,
    b1 = 0,
    b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
  }
  return buf;
}

function loopNoise(e: Pick<Engine, "ctx" | "noise">, dest: AudioNode, filter: BiquadFilterType, freq: number, q = 0.7) {
  const src = e.ctx.createBufferSource();
  src.buffer = e.noise;
  src.loop = true;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const f = e.ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(dest);
  src.start(0, Math.random() * 2);
  return { src, filter: f };
}

function applyVolumes() {
  if (!engine) return;
  const s = useSettings.getState();
  const t = engine.ctx.currentTime;
  engine.master.gain.setTargetAtTime(s.muted ? 0 : s.masterVolume, t, 0.1);
  engine.music.gain.setTargetAtTime(s.musicVolume * 0.5, t, 0.1);
  engine.ambient.gain.setTargetAtTime(s.ambientVolume, t, 0.1);
  engine.sfx.gain.setTargetAtTime(s.sfxVolume, t, 0.1);
}

/** Create the audio graph. Must be called from a user gesture. Safe to call twice. */
export function startAudio() {
  if (typeof window === "undefined") return;
  if (engine) {
    void engine.ctx.resume();
    return;
  }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0;
  // gentle limiter so nothing ever gets harsh
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  const music = ctx.createGain();
  const musicDuck = ctx.createGain();
  const ambient = ctx.createGain();
  const sfx = ctx.createGain();
  musicDuck.connect(music).connect(master);
  ambient.connect(master);
  sfx.connect(master);
  const noise = makeNoise(ctx);

  const layer = () => {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(ambient);
    return g;
  };
  engine = {
    ctx,
    master,
    music,
    ambient,
    sfx,
    musicDuck,
    noise,
    layers: { wind: layer(), water: layer(), rain: layer(), crickets: layer() },
    mix: { water: 0, night: 0, rain: 0, indoor: false },
  };
  const e = engine;

  // Wind: low rumble with slow gusts.
  {
    const { filter } = loopNoise(e, e.layers.wind, "lowpass", 420, 0.5);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
  }
  // Water: babbling band of noise with a quick shimmer.
  {
    const { filter } = loopNoise(e, e.layers.water, "bandpass", 1100, 0.9);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 3.3;
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    loopNoise(e, e.layers.water, "highpass", 3500, 0.5);
  }
  // Rain: soft hiss.
  loopNoise(e, e.layers.rain, "highpass", 900, 0.4);
  loopNoise(e, e.layers.rain, "lowpass", 6000, 0.4);
  // Crickets: amplitude-modulated high tone.
  {
    const osc = ctx.createOscillator();
    osc.frequency.value = 4400;
    const am = ctx.createGain();
    am.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain).connect(am.gain);
    osc.connect(am).connect(e.layers.crickets);
    osc.start();
    lfo.start();
  }

  scheduleBirds();
  scheduleMusic();
  scheduleNightFrogs();

  applyVolumes();
  unsubscribe = useSettings.subscribe(applyVolumes);
  document.addEventListener("visibilitychange", () => {
    if (!engine) return;
    // keep playing in the background only while the player's own songs are on
    if (document.hidden && !keepAlive()) void engine.ctx.suspend();
    else void engine.ctx.resume();
  });
}

let keepAlive: () => boolean = () => false;
/** Let the music player keep audio running while the page is in the background. */
export function setAudioKeepAlive(fn: () => boolean) {
  keepAlive = fn;
}

export function isAudioStarted() {
  return !!engine;
}

/** Per-frame (throttled) ambience mix from the world state. */
export function setAmbientMix(mix: AmbientMix) {
  if (!engine) return;
  engine.mix = mix;
  const t = engine.ctx.currentTime;
  const indoor = mix.indoor ? 0.25 : 1;
  const L = engine.layers;
  L.wind.gain.setTargetAtTime((0.22 + mix.rain * 0.25) * indoor, t, 0.8);
  L.water.gain.setTargetAtTime(mix.water * 0.35 * indoor, t, 0.5);
  L.rain.gain.setTargetAtTime(mix.rain * 0.4 * (mix.indoor ? 0.45 : 1), t, 0.8);
  L.crickets.gain.setTargetAtTime(Math.max(0, mix.night - 0.3) * 0.5 * indoor * (1 - mix.rain), t, 1.2);
}

/** Lower the generated background music, e.g. while the player's own songs play. */
export function duckBackgroundMusic(duck: boolean) {
  if (!engine) return;
  engine.musicDuck.gain.setTargetAtTime(duck ? 0 : 1, engine.ctx.currentTime, 0.6);
}

function every(minS: number, maxS: number, fn: () => void) {
  const tick = () => {
    if (!engine) return;
    fn();
    window.setTimeout(tick, (minS + Math.random() * (maxS - minS)) * 1000);
  };
  // Loops stop on their own once `engine` is cleared by stopAudio().
  window.setTimeout(tick, (minS + Math.random() * (maxS - minS)) * 1000);
}

// ------------------------------------------------------------------ birds
function chirp(e: Engine, when: number, base: number, dest: AudioNode, gain = 0.06) {
  const o = e.ctx.createOscillator();
  const g = e.ctx.createGain();
  o.type = "sine";
  const dur = 0.06 + Math.random() * 0.08;
  o.frequency.setValueAtTime(base, when);
  o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.5), when + dur * 0.5);
  o.frequency.exponentialRampToValueAtTime(base * (0.9 + Math.random() * 0.2), when + dur);
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(gain, when + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(g).connect(dest);
  o.start(when);
  o.stop(when + dur + 0.02);
}

function scheduleBirds() {
  every(2.5, 7, () => {
    const e = engine!;
    if (e.mix.night > 0.5 || e.mix.rain > 0.6) return;
    const pan = e.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(e.ambient);
    const base = 2200 + Math.random() * 2200;
    const notes = 2 + Math.floor(Math.random() * 5);
    let t = e.ctx.currentTime + 0.05;
    const quiet = (e.mix.indoor ? 0.25 : 1) * (1 - e.mix.night);
    for (let i = 0; i < notes; i++) {
      chirp(e, t, base * (1 + (Math.random() - 0.5) * 0.25), pan, 0.045 * quiet);
      t += 0.09 + Math.random() * 0.12;
    }
  });
}

// ------------------------------------------------------------------ frogs
function croakAt(e: Engine, when: number, dest: AudioNode, pitch = 1, gain = 0.25) {
  // two or three throaty pulses, falling slightly in pitch
  const pulses = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < pulses; i++) {
    const t = when + i * 0.11;
    const o = e.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(210 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(120 * pitch, t + 0.09);
    const f = e.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 650 * pitch;
    f.Q.value = 3;
    const g = e.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(f).connect(g).connect(dest);
    o.start(t);
    o.stop(t + 0.12);
  }
}

function scheduleNightFrogs() {
  every(3, 9, () => {
    const e = engine!;
    const chorus = e.mix.night * 0.8 + e.mix.water * 0.4;
    if (Math.random() > chorus || e.mix.indoor) return;
    const pan = e.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(e.ambient);
    croakAt(e, e.ctx.currentTime + 0.05, pan, 0.8 + Math.random() * 0.5, 0.08);
  });
}

// ------------------------------------------------------------------ background music
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // major pentatonic
const CHORDS = [
  [0, 4, 7],
  [-3, 0, 4],
  [-7, -3, 0],
  [-5, -1, 2],
];
const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function pluck(e: Engine, when: number, hz: number, dest: AudioNode, gain = 0.07, decay = 1.6) {
  const o = e.ctx.createOscillator();
  const o2 = e.ctx.createOscillator();
  o.type = "triangle";
  o2.type = "sine";
  o.frequency.value = hz;
  o2.frequency.value = hz * 2;
  const g = e.ctx.createGain();
  const g2 = e.ctx.createGain();
  g2.gain.value = 0.25;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(gain, when + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  o.connect(g);
  o2.connect(g2).connect(g);
  g.connect(dest);
  o.start(when);
  o2.start(when);
  o.stop(when + decay + 0.05);
  o2.stop(when + decay + 0.05);
}

function pad(e: Engine, when: number, notes: number[], dur: number, dest: AudioNode) {
  for (const n of notes) {
    const o = e.ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = midiToHz(n);
    o.detune.value = (Math.random() - 0.5) * 8;
    const g = e.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.025, when + dur * 0.35);
    g.gain.linearRampToValueAtTime(0, when + dur);
    o.connect(g).connect(dest);
    o.start(when);
    o.stop(when + dur + 0.1);
  }
}

function scheduleMusic() {
  const e = engine!;
  const reverb = e.ctx.createConvolver();
  // tiny synthetic room reverb
  const len = e.ctx.sampleRate * 2.2;
  const ir = e.ctx.createBuffer(2, len, e.ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  reverb.buffer = ir;
  const wet = e.ctx.createGain();
  wet.gain.value = 0.35;
  reverb.connect(wet).connect(e.musicDuck);
  const dry = e.ctx.createGain();
  dry.gain.value = 0.8;
  dry.connect(e.musicDuck);
  const bus = e.ctx.createGain();
  bus.connect(dry);
  bus.connect(reverb);

  const bar = 4.2; // seconds per chord: slow and unhurried
  let chordIndex = 0;
  let next = e.ctx.currentTime + 1.5;
  const root = 60; // C4
  const tick = () => {
    if (!engine) return;
    const ctx = engine.ctx;
    while (next < ctx.currentTime + 6) {
      const chord = CHORDS[chordIndex % CHORDS.length];
      // night: softer and lower
      const nightShift = engine.mix.night > 0.5 ? -12 : 0;
      pad(engine, next, chord.map((c) => root - 12 + c + nightShift), bar + 0.5, bus);
      // a few unhurried melody plucks over the chord
      const count = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        const step = SCALE[Math.floor(Math.random() * SCALE.length)];
        const t = next + (i / count) * bar + Math.random() * 0.3;
        if (Math.random() < 0.8) pluck(engine, t, midiToHz(root + step + nightShift), bus, 0.05, 2.2);
      }
      chordIndex++;
      next += bar;
    }
    window.setTimeout(tick, 2000);
  };
  tick();
}

// ------------------------------------------------------------------ sound effects
export function playCroak(pitch = 1, volume = 1) {
  if (!engine) return;
  croakAt(engine, engine.ctx.currentTime + 0.01, engine.sfx, pitch, 0.22 * volume);
}

export function playFootstep(surface: Surface, volume = 1) {
  if (!engine) return;
  const e = engine;
  const t = e.ctx.currentTime;
  const src = e.ctx.createBufferSource();
  src.buffer = e.noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = e.ctx.createBiquadFilter();
  const g = e.ctx.createGain();
  let dur = 0.09;
  let gain = 0.12;
  switch (surface) {
    case "grass":
      f.type = "lowpass";
      f.frequency.value = 900 + Math.random() * 300;
      gain = 0.1;
      dur = 0.1;
      break;
    case "path":
      f.type = "bandpass";
      f.frequency.value = 1800 + Math.random() * 600;
      f.Q.value = 0.8;
      gain = 0.16;
      dur = 0.08;
      break;
    case "stone":
      f.type = "highpass";
      f.frequency.value = 1500;
      gain = 0.09;
      dur = 0.05;
      break;
    case "wood": {
      f.type = "bandpass";
      f.frequency.value = 420;
      f.Q.value = 2;
      gain = 0.3;
      dur = 0.12;
      const o = e.ctx.createOscillator();
      const og = e.ctx.createGain();
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.08);
      og.gain.setValueAtTime(0.12 * volume, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(og).connect(e.sfx);
      o.start(t);
      o.stop(t + 0.1);
      break;
    }
  }
  g.gain.setValueAtTime(gain * volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(e.sfx);
  src.start(t, Math.random() * 2, dur + 0.02);
}

/** Wooden door: a soft creak and a low knock as it closes. */
export function playDoor() {
  if (!engine) return;
  const e = engine;
  const t = e.ctx.currentTime;
  const o = e.ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(180, t);
  o.frequency.linearRampToValueAtTime(260, t + 0.25);
  o.frequency.linearRampToValueAtTime(210, t + 0.45);
  const f = e.ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 900;
  f.Q.value = 6;
  const g = e.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.05);
  g.gain.linearRampToValueAtTime(0, t + 0.45);
  o.connect(f).connect(g).connect(e.sfx);
  o.start(t);
  o.stop(t + 0.5);
  const k = e.ctx.createOscillator();
  const kg = e.ctx.createGain();
  k.frequency.setValueAtTime(120, t + 0.5);
  k.frequency.exponentialRampToValueAtTime(60, t + 0.62);
  kg.gain.setValueAtTime(0.3, t + 0.5);
  kg.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
  k.connect(kg).connect(e.sfx);
  k.start(t + 0.5);
  k.stop(t + 0.7);
}

/** Soft UI/interaction chime (two bell tones). */
export function playChime(kind: "soft" | "open" | "close" | "sparkle" = "soft") {
  if (!engine) return;
  const e = engine;
  const t = e.ctx.currentTime;
  const seqs: Record<string, number[]> = {
    soft: [84, 88],
    open: [79, 84, 88],
    close: [88, 84],
    sparkle: [84, 88, 91, 96, 100],
  };
  seqs[kind].forEach((m, i) => {
    const o = e.ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = midiToHz(m);
    const g = e.ctx.createGain();
    const at = t + i * (kind === "sparkle" ? 0.08 : 0.07);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.06, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    o.connect(g).connect(e.sfx);
    o.start(at);
    o.stop(at + 1);
  });
}

/** Breath of air (blowing out candles, page turns). */
export function playWhoosh(duration = 0.6, volume = 0.25) {
  if (!engine) return;
  const e = engine;
  const t = e.ctx.currentTime;
  const src = e.ctx.createBufferSource();
  src.buffer = e.noise;
  const f = e.ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(600, t);
  f.frequency.exponentialRampToValueAtTime(2500, t + duration * 0.6);
  const g = e.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(volume, t + duration * 0.3);
  g.gain.linearRampToValueAtTime(0, t + duration);
  src.connect(f).connect(g).connect(e.sfx);
  src.start(t, Math.random(), duration + 0.05);
}

// ------------------------------------------------------------------ plucked strings (Karplus–Strong)
const ksCache = new Map<string, AudioBuffer>();

function karplusStrong(ctx: Ctx, hz: number, seconds: number, brightness: number) {
  const key = `${hz.toFixed(2)}-${brightness}`;
  const cached = ksCache.get(key);
  if (cached) return cached;
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(1, len, rate);
  const out = buf.getChannelData(0);
  const period = Math.max(2, Math.round(rate / hz));
  const ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0;
  const damping = 0.996;
  for (let i = 0; i < len; i++) {
    const next = (idx + 1) % period;
    const v = ring[idx];
    out[i] = v;
    ring[idx] = damping * (brightness * v + (1 - brightness) * 0.5 * (v + ring[next]));
    idx = next;
  }
  ksCache.set(key, buf);
  return buf;
}

/** Play a plucked string note: used by the guitar & ukulele in the Music House. */
export function pluckString(hz: number, opts: { volume?: number; brightness?: number; seconds?: number } = {}) {
  if (!engine) return;
  const e = engine;
  const src = e.ctx.createBufferSource();
  src.buffer = karplusStrong(e.ctx, hz, opts.seconds ?? 2.5, opts.brightness ?? 0.1);
  const f = e.ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 3800;
  const g = e.ctx.createGain();
  g.gain.value = (opts.volume ?? 1) * 0.45;
  src.connect(f).connect(g).connect(e.sfx);
  src.start();
}

export function getAudioContext(): AudioContext | null {
  return engine?.ctx ?? null;
}

/** Destination for the music player (respects music volume + mute). */
export function getMusicDestination(): AudioNode | null {
  return engine?.music ?? null;
}

export function stopAudio() {
  if (!engine) return;
  unsubscribe?.();
  void engine.ctx.close();
  engine = null;
}
