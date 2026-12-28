import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '..', 'public', 'soundtrack.wav');

// ---------------------------------------------------------------------------
// Clock & Format (16 exact bars @ 128 BPM = 30.000s)
// ---------------------------------------------------------------------------
const SAMPLE_RATE = 44100;
const BPM = 128;
const BEAT = 60 / BPM; // 0.46875s
const SIXTEENTH = BEAT / 4; // 0.1171875s
const BAR = BEAT * 4; // 1.875s
const DURATION_SEC = 16 * BAR; // 30.0s exact
const TOTAL_SAMPLES = Math.floor(SAMPLE_RATE * DURATION_SEC);
const TWO_PI = Math.PI * 2;

// ---------------------------------------------------------------------------
// Separate Stereo Buses + FX Sends
// ---------------------------------------------------------------------------
const createBus = () => ({
  L: new Float32Array(TOTAL_SAMPLES),
  R: new Float32Array(TOTAL_SAMPLES)
});

const drumsBus = createBus();
const bassBus = createBus();
const musicBus = createBus();
const sfxBus = createBus();
const reverbSend = createBus();
const delaySend = createBus();

// Track kick times for crisp electronic sidechain ducking
const kickTimes = [];

// ---------------------------------------------------------------------------
// Deterministic PRNG & Utilities
// ---------------------------------------------------------------------------
let rngState = 0x9e3779b9;
function rand() {
  rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
  return (rngState / 0xffffffff) * 2 - 1;
}

function clamp(x, min, max) {
  return x < min ? min : x > max ? max : x;
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function panGains(pan) {
  const p = clamp(pan, -1, 1);
  const angle = ((p + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

function addStereo(bus, idx, l, r) {
  if (idx >= 0 && idx < TOTAL_SAMPLES) {
    bus.L[idx] += l;
    bus.R[idx] += r;
  }
}

function addSend(bus, idx, monoOrL, r, amt) {
  if (idx >= 0 && idx < TOTAL_SAMPLES && amt > 0) {
    bus.L[idx] += monoOrL * amt;
    bus.R[idx] += r * amt;
  }
}

// ---------------------------------------------------------------------------
// Alias-Free PolyBLEP Saw + Stable 2x-Safe State Variable Filter
// ---------------------------------------------------------------------------
function polyBlep(t, dt) {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1.0;
  }
  if (t > 1.0 - dt) {
    const x = (t - 1.0) / dt;
    return x * x + x + x + 1.0;
  }
  return 0.0;
}

function sawSample(phase, dt) {
  return 2.0 * phase - 1.0 - polyBlep(phase, dt);
}

// Unconditionally stable damped Chamberlin SVF (clamped cutoff < sr * 0.16)
function createSVF() {
  let lp = 0;
  let bp = 0;
  return {
    process(input, cutoffHz, resonance = 0.25) {
      const fc = clamp(cutoffHz, 35, SAMPLE_RATE * 0.16);
      const f = clamp(2.0 * Math.sin((Math.PI * fc) / SAMPLE_RATE), 0.002, 0.72);
      const damp = clamp(1.0 - resonance * 0.72, 0.28, 1.0);
      // 2x oversampled update for crisp high-frequency stability
      const hp1 = input - lp - damp * bp;
      bp += 0.5 * f * hp1;
      lp += 0.5 * f * bp;
      const hp2 = input - lp - damp * bp;
      bp += 0.5 * f * hp2;
      lp += 0.5 * f * bp;
      return { lp, bp, hp: hp2 };
    }
  };
}

// ---------------------------------------------------------------------------
// Instrument Synthesizers
// ---------------------------------------------------------------------------

// Lush 5-voice stereo detuned supersaw pad with dynamic filter sweep
function addSupersawPad({
  startSec,
  durSec,
  notes, // array of MIDI notes
  amp = 0.055,
  attackSec = 0.22,
  releaseSec = 0.45,
  cutoffStart = 480,
  cutoffPeak = 2200,
  cutoffEnd = 700,
  resonance = 0.22,
  detuneCents = 14,
  revAmt = 0.48,
  delAmt = 0.14
}) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const voiceOffsets = [-1.0, -0.45, 0.0, 0.45, 1.0];
  const voicePans = [-0.85, -0.38, 0.0, 0.38, 0.85];
  const freqs = notes.map(midiToHz);
  const phases = freqs.map((_, ni) => voiceOffsets.map((__, vi) => ((ni * 0.37 + vi * 0.19) % 1)));
  const filterL = createSVF();
  const filterR = createSVF();
  const norm = amp / Math.sqrt(notes.length * voiceOffsets.length);

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const p = k / Math.max(1, len - 1);

    let env = 1.0;
    if (t < attackSec) {
      env = smoothstep(0, attackSec, t);
    } else if (t > durSec - releaseSec) {
      env = 1.0 - smoothstep(durSec - releaseSec, durSec, t);
    }

    // Subtle breathing cutoff arch
    const cutArch =
      p < 0.45
        ? cutoffStart + (cutoffPeak - cutoffStart) * smoothstep(0, 0.45, p)
        : cutoffPeak + (cutoffEnd - cutoffPeak) * smoothstep(0.45, 1.0, p);

    let sumL = 0;
    let sumR = 0;
    for (let ni = 0; ni < freqs.length; ni++) {
      const baseF = freqs[ni];
      for (let vi = 0; vi < voiceOffsets.length; vi++) {
        const cents = voiceOffsets[vi] * detuneCents + Math.sin(t * 1.4 + vi + ni) * 1.8;
        const vf = baseF * Math.pow(2, cents / 1200);
        const dt = vf / SAMPLE_RATE;
        let ph = phases[ni][vi] + dt;
        if (ph >= 1.0) ph -= 1.0;
        phases[ni][vi] = ph;

        const s = sawSample(ph, dt);
        const pan = voicePans[vi];
        sumL += s * (0.5 - pan * 0.42);
        sumR += s * (0.5 + pan * 0.42);
      }
    }

    const outL = filterL.process(sumL * norm, cutArch, resonance).lp * env;
    const outR = filterR.process(sumR * norm, cutArch, resonance).lp * env;

    const idx = startIdx + k;
    addStereo(musicBus, idx, outL, outR);
    addSend(reverbSend, idx, outL, outR, revAmt);
    addSend(delaySend, idx, outL, outR, delAmt);
  }
}

// Driving Reese / sub-layered saw bass
function addBassNote({
  startSec,
  durSec,
  midi,
  amp = 0.24,
  cutoffStart = 950,
  cutoffEnd = 220,
  resonance = 0.35,
  detuneCents = 8,
  subAmt = 0.65,
  revAmt = 0.05
}) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const baseF = midiToHz(midi);
  const f1 = baseF * Math.pow(2, -detuneCents / 1200);
  const f2 = baseF * Math.pow(2, detuneCents / 1200);
  const fSub = baseF * 0.5;
  let ph1 = 0.0;
  let ph2 = 0.33;
  let phSub = 0.0;
  const fltL = createSVF();
  const fltR = createSVF();

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const p = k / Math.max(1, len - 1);

    const attack = Math.min(1, t / 0.006);
    const release = p > 0.78 ? 1 - smoothstep(0.78, 1.0, p) : 1.0;
    const env = attack * release * (0.8 + 0.2 * Math.exp(-t * 10));

    const dt1 = f1 / SAMPLE_RATE;
    const dt2 = f2 / SAMPLE_RATE;
    ph1 = (ph1 + dt1) % 1;
    ph2 = (ph2 + dt2) % 1;
    phSub = (phSub + fSub / SAMPLE_RATE) % 1;

    const saw1 = sawSample(ph1, dt1);
    const saw2 = sawSample(ph2, dt2);
    const sub = Math.sin(TWO_PI * phSub);

    const cut = cutoffEnd + (cutoffStart - cutoffEnd) * Math.exp(-t * 8.5);
    const midL = fltL.process(saw1 * 0.65 + saw2 * 0.35, cut, resonance).lp;
    const midR = fltR.process(saw2 * 0.65 + saw1 * 0.35, cut, resonance).lp;

    const outL = (midL * 0.75 + sub * subAmt) * amp * env;
    const outR = (midR * 0.75 + sub * subAmt) * amp * env;

    const idx = startIdx + k;
    addStereo(bassBus, idx, outL, outR);
    addSend(reverbSend, idx, midL * amp * env, midR * amp * env, revAmt);
  }
}

// Cyberpunk 16th-note pluck / arpeggio synth (filtered saw + FM sparkle)
function addPluck({
  startSec,
  durSec = 0.22,
  midi,
  amp = 0.11,
  cutoffStart = 4200,
  cutoffEnd = 420,
  resonance = 0.32,
  pan = 0,
  revAmt = 0.3,
  delAmt = 0.36
}) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const f = midiToHz(midi);
  const f2 = f * 1.004;
  let ph1 = 0;
  let ph2 = 0.25;
  let fmPh = 0;
  const flt = createSVF();
  const [gL, gR] = panGains(pan);

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 14.5);
    const dt1 = f / SAMPLE_RATE;
    const dt2 = f2 / SAMPLE_RATE;
    ph1 = (ph1 + dt1) % 1;
    ph2 = (ph2 + dt2) % 1;
    fmPh = (fmPh + (f * 2.0) / SAMPLE_RATE) % 1;

    const fmIdx = Math.exp(-t * 28) * 1.1;
    const fmBell = Math.sin(TWO_PI * ph1 + fmIdx * Math.sin(TWO_PI * fmPh));
    const raw = (sawSample(ph1, dt1) + sawSample(ph2, dt2)) * 0.38 + fmBell * 0.28;

    const cut = cutoffEnd + (cutoffStart - cutoffEnd) * Math.exp(-t * 19);
    const out = flt.process(raw, cut, resonance).lp * amp * env;

    const idx = startIdx + k;
    addStereo(musicBus, idx, out * gL, out * gR);
    addSend(reverbSend, idx, out * gL, out * gR, revAmt);
    addSend(delaySend, idx, out * gL, out * gR, delAmt);
  }
}

// Glassy FM Bell / Shimmer Chime (also used for UI ticks/confirm/finale)
function addFMBell({
  bus = musicBus,
  startSec,
  durSec = 1.1,
  midi,
  ratio = 2.0,
  modDepth = 1.8,
  amp = 0.09,
  attackSec = 0.004,
  decayRate = 4.2,
  pan = 0,
  revAmt = 0.52,
  delAmt = 0.24
}) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const fc = midiToHz(midi);
  const fm = fc * ratio;
  const [gL, gR] = panGains(pan);

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const env = Math.min(1, t / Math.max(0.001, attackSec)) * Math.exp(-t * decayRate);
    const modEnv = Math.exp(-t * (decayRate * 2.4));
    const s = Math.sin(TWO_PI * fc * t + modDepth * modEnv * Math.sin(TWO_PI * fm * t));
    const out = s * amp * env;

    const idx = startIdx + k;
    addStereo(bus, idx, out * gL, out * gR);
    addSend(reverbSend, idx, out * gL, out * gR, revAmt);
    addSend(delaySend, idx, out * gL, out * gR, delAmt);
  }
}

// ---------------------------------------------------------------------------
// Layered Electronic Drums
// ---------------------------------------------------------------------------
function addKick(startSec, amp = 0.44, sidechain = true) {
  if (sidechain) kickTimes.push(startSec);
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(0.36 * SAMPLE_RATE);
  let phase = 0;
  let subPhase = 0;

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    // Fast punch pitch sweep 145Hz -> 44Hz
    const freq = 44 + 105 * Math.exp(-t * 36) + 28 * Math.exp(-t * 110);
    phase += (TWO_PI * freq) / SAMPLE_RATE;
    subPhase += (TWO_PI * 44) / SAMPLE_RATE;

    const env = Math.min(1, t / 0.002) * Math.exp(-t * 8.2);
    const body = Math.sin(phase) * 0.85 + Math.sin(subPhase) * 0.25;
    // Crisp transient click
    const click = rand() * Math.exp(-t * 190) * 0.22;
    const punch = Math.tanh((body + click) * 1.45) * amp * env;

    addStereo(drumsBus, startIdx + k, punch, punch);
  }
}

function addSnareClap(startSec, amp = 0.26) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(0.28 * SAMPLE_RATE);
  const fltL = createSVF();
  const fltR = createSVF();

  // Multi-tap clap offsets (subtle stereo slap)
  const taps = [0, 0.011, 0.022, 0.032];

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    let clapEnv = 0;
    for (let ti = 0; ti < taps.length; ti++) {
      const dt = t - taps[ti];
      if (dt >= 0) {
        const decay = ti === taps.length - 1 ? 19 : 75;
        clapEnv += Math.exp(-dt * decay) * (ti === taps.length - 1 ? 0.72 : 0.4);
      }
    }

    const noiseL = fltL.process(rand(), 2100, 0.28).bp;
    const noiseR = fltR.process(rand(), 2350, 0.28).bp;

    // Snare tonal body (190Hz -> 130Hz)
    const bodyF = 130 + 75 * Math.exp(-t * 45);
    const body = Math.sin(TWO_PI * bodyF * t) * Math.exp(-t * 24) * 0.38;

    const outL = (noiseL * clapEnv * 0.9 + body) * amp;
    const outR = (noiseR * clapEnv * 0.9 + body) * amp;

    const idx = startIdx + k;
    addStereo(drumsBus, idx, outL, outR);
    addSend(reverbSend, idx, outL, outR, 0.28);
  }
}

function addHat(startSec, { open = false, amp = 0.09, pan = 0.15 } = {}) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const dur = open ? 0.22 : 0.052;
  const len = Math.floor(dur * SAMPLE_RATE);
  const decay = open ? 14 : 72;
  const flt = createSVF();
  const [gL, gR] = panGains(pan);

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    // Metallic square partials mixed with crisp white noise
    const metal =
      Math.sign(Math.sin(TWO_PI * 318 * t)) * 0.18 +
      Math.sign(Math.sin(TWO_PI * 462 * t)) * 0.15 +
      Math.sign(Math.sin(TWO_PI * 695 * t)) * 0.12 +
      rand() * 0.82;
    const hp = flt.process(metal, 6200, 0.18).hp;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * decay);
    const out = hp * amp * env;

    const idx = startIdx + k;
    addStereo(drumsBus, idx, out * gL, out * gR);
    addSend(reverbSend, idx, out * gL, out * gR, open ? 0.2 : 0.05);
  }
}

// ---------------------------------------------------------------------------
// Cinematic SFX (Synced to Visuals & Console Mode Vocabulary)
// ---------------------------------------------------------------------------
function addSubImpact(startSec, amp = 0.48, durSec = 1.6) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  let ph = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const f = 36 + 115 * Math.exp(-t * 14);
    ph += (TWO_PI * f) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.5);
    const sub = Math.tanh(Math.sin(ph) * 1.4) * amp * env;
    const idx = startIdx + k;
    addStereo(sfxBus, idx, sub, sub);
    addSend(reverbSend, idx, sub * 0.35, sub * 0.35, 0.2);
  }
}

function addAirRiser(startSec, durSec, freqStart, freqEnd, amp = 0.16, revAmt = 0.35) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const fltL = createSVF();
  const fltR = createSVF();

  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const p = k / Math.max(1, len - 1);
    const fc = freqStart * Math.pow(freqEnd / freqStart, p);
    const env = p < 0.88 ? Math.pow(p / 0.88, 1.9) : 1 - (p - 0.88) / 0.12;
    const sweepL = fltL.process(rand(), fc * 0.96, 0.42).bp;
    const sweepR = fltR.process(rand(), fc * 1.04, 0.42).bp;
    const panShift = Math.sin(t * 2.6) * 0.32;
    const outL = sweepL * amp * env * (0.7 - panShift);
    const outR = sweepR * amp * env * (0.7 + panShift);

    const idx = startIdx + k;
    addStereo(sfxBus, idx, outL, outR);
    addSend(reverbSend, idx, outL, outR, revAmt);
  }
}

function addWhoosh(startSec, dir = 1, amp = 0.18) {
  addAirRiser(startSec - 0.12, 0.42, 220, 2600, amp, 0.4);
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(0.28 * SAMPLE_RATE);
  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const p = k / len;
    const f = 180 * Math.pow(520 / 180, p);
    const env = Math.sin(Math.PI * p) * 0.08;
    const pan = (p * 2 - 1) * dir;
    const [gL, gR] = panGains(pan * 0.75);
    const s = Math.sin(TWO_PI * f * t) * env;
    addStereo(sfxBus, startIdx + k, s * gL, s * gR);
  }
}

function addFocusTick(startSec, pan = 0, pitchMidi = 74) {
  // Crisp mechanical-glass tick modeled on Console Mode
  addFMBell({
    bus: sfxBus,
    startSec,
    durSec: 0.08,
    midi: pitchMidi,
    ratio: 3.0,
    modDepth: 1.4,
    amp: 0.11,
    attackSec: 0.002,
    decayRate: 44,
    pan,
    revAmt: 0.22,
    delAmt: 0.08
  });
}

function addConfirmChord(startSec, midiNotes = [62, 69, 74, 81], amp = 0.095) {
  midiNotes.forEach((m, i) => {
    addFMBell({
      bus: sfxBus,
      startSec: startSec + i * 0.032,
      durSec: 1.15,
      midi: m,
      ratio: 2.0,
      modDepth: 1.6,
      amp: amp / (i * 0.18 + 1),
      attackSec: 0.005,
      decayRate: 3.6,
      pan: (i - 1.5) * 0.28,
      revAmt: 0.55,
      delAmt: 0.26
    });
  });
}

// ===========================================================================
// MUSICAL ARRANGEMENT — D Minor / Dorian @ 128 BPM (16 Bars = 30.000s)
// ===========================================================================

// Chord voicings (MIDI)
const CHORDS = {
  Dm9: [50, 57, 60, 64, 69], // D3 A3 C4 E4 A4
  BbMaj7: [46, 53, 57, 62, 65], // Bb2 F3 A3 D4 F4
  C6: [48, 55, 57, 60, 64], // C3 G3 A3 C4 E4
  Am7: [45, 52, 55, 60, 64], // A2 E3 G3 C4 E4
  Dadd9: [50, 57, 62, 64, 69, 74] // D3 A3 D4 E4 A4 D5 (Heroic resolve)
};

// Bass roots per bar (MIDI)
const BAR_BASS = [
  38, // Bar 1: D2
  38, // Bar 2: D2
  38, // Bar 3: D2 (anticipation)
  38, // Bar 4: D2 (DROP)
  34, // Bar 5: Bb1
  36, // Bar 6: C2
  33, // Bar 7: A1
  38, // Bar 8: D2
  34, // Bar 9: Bb1 (Console Mode)
  36, // Bar 10: C2
  38, // Bar 11: D2
  33, // Bar 12: A1 (Network breakdown)
  34, // Bar 13: Bb1
  36, // Bar 14: C2 (build)
  38, // Bar 15: D2 (Finale resolve)
  38 // Bar 16: D2
];

// 16th-note cyberpunk arpeggio patterns (D minor pentatonic + 9th)
const ARP_PATTERNS = {
  Dm: [62, 65, 69, 74, 72, 69, 65, 64, 62, 69, 74, 76, 74, 72, 69, 65],
  Bb: [58, 62, 65, 70, 69, 65, 62, 60, 58, 65, 70, 74, 70, 69, 65, 62],
  C: [60, 64, 67, 72, 74, 72, 67, 64, 60, 67, 72, 76, 74, 72, 67, 64],
  Am: [57, 60, 64, 69, 72, 69, 64, 62, 57, 64, 69, 72, 69, 67, 64, 60]
};

// ---------------------------------------------------------------------------
// BARS 1–2 (0.00s – 3.75s): Scene 1 — Boot Hook
// ---------------------------------------------------------------------------
addSupersawPad({
  startSec: 0.0,
  durSec: 3.9,
  notes: CHORDS.Dm9,
  amp: 0.085,
  attackSec: 0.45,
  releaseSec: 0.45,
  cutoffStart: 320,
  cutoffPeak: 1950,
  cutoffEnd: 1100,
  detuneCents: 16,
  revAmt: 0.58
});
// Boot riser + emblem lock impact (synced to 0.72s)
addAirRiser(0.0, 0.74, 240, 2400, 0.14, 0.45);
addSubImpact(0.72, 0.48, 1.45);
addConfirmChord(0.72, [62, 69, 74, 81], 0.1);
// Subtle pulsing 16th bass build through Bar 2 into Scene 2
for (let s = 0; s < 16; s++) {
  const t = BAR + s * SIXTEENTH;
  const open = s / 15;
  addBassNote({
    startSec: t,
    durSec: SIXTEENTH * 0.82,
    midi: 38,
    amp: 0.09 + open * 0.11,
    cutoffStart: 260 + open * 950,
    cutoffEnd: 180,
    subAmt: 0.5
  });
}

// ---------------------------------------------------------------------------
// BAR 3 (3.75s – 5.625s): Scene 2 — Anticipation Pulse before Engage click
// ---------------------------------------------------------------------------
addSupersawPad({
  startSec: 2 * BAR,
  durSec: BAR + 0.15,
  notes: CHORDS.Dm9,
  amp: 0.075,
  attackSec: 0.15,
  releaseSec: 0.25,
  cutoffStart: 700,
  cutoffPeak: 2400,
  cutoffEnd: 1200
});
addAirRiser(2 * BAR + 0.85, 1.0, 350, 3200, 0.15, 0.4);
for (let b = 0; b < 4; b++) {
  addKick(2 * BAR + b * BEAT, 0.28 + b * 0.04, true);
  if (b < 3) addHat(2 * BAR + b * BEAT + BEAT * 0.5, { open: false, amp: 0.07 });
}
for (let s = 0; s < 16; s++) {
  addBassNote({
    startSec: 2 * BAR + s * SIXTEENTH,
    durSec: SIXTEENTH * 0.8,
    midi: s % 4 === 3 ? 50 : 38,
    amp: 0.14 + (s / 16) * 0.08,
    cutoffStart: 500 + (s / 16) * 900,
    cutoffEnd: 200
  });
}

// ---------------------------------------------------------------------------
// BARS 4–8 (5.625s – 15.00s): Scene 2 Drop + Scene 3 Overlay HUD
// ---------------------------------------------------------------------------
const dropPatterns = [
  { bar: 3, chord: CHORDS.Dm9, arp: ARP_PATTERNS.Dm, bass: BAR_BASS[3] },
  { bar: 4, chord: CHORDS.BbMaj7, arp: ARP_PATTERNS.Bb, bass: BAR_BASS[4] },
  { bar: 5, chord: CHORDS.C6, arp: ARP_PATTERNS.C, bass: BAR_BASS[5] },
  { bar: 6, chord: CHORDS.Am7, arp: ARP_PATTERNS.Am, bass: BAR_BASS[6] },
  { bar: 7, chord: CHORDS.Dm9, arp: ARP_PATTERNS.Dm, bass: BAR_BASS[7] }
];

// Massive drop hit synced to Gaming Mode Engage click (5.63s)
addSubImpact(3 * BAR, 0.5, 1.25);
addConfirmChord(5.63, [62, 69, 74, 81], 0.11);

for (const sec of dropPatterns) {
  const barStart = sec.bar * BAR;
  const isHud = sec.bar >= 5;

  // Wide background pad
  addSupersawPad({
    startSec: barStart,
    durSec: BAR + 0.1,
    notes: sec.chord,
    amp: isHud ? 0.078 : 0.068,
    attackSec: 0.08,
    releaseSec: 0.22,
    cutoffStart: isHud ? 1200 : 900,
    cutoffPeak: isHud ? 2900 : 2200,
    cutoffEnd: 1300
  });

  // 4-on-the-floor punchy kick + clap/snare on 2 & 4
  for (let b = 0; b < 4; b++) {
    const bt = barStart + b * BEAT;
    addKick(bt, 0.45, true);
    if (b === 1 || b === 3) {
      addSnareClap(bt, 0.25);
    }
  }

  // Velocity-grooved 16th hi-hats + offbeat open hat accents
  for (let s = 0; s < 16; s++) {
    const ht = barStart + s * SIXTEENTH;
    if (s % 4 === 2) {
      addHat(ht, { open: true, amp: isHud ? 0.085 : 0.072, pan: 0.22 });
    } else if (s % 2 === 1) {
      addHat(ht, { open: false, amp: 0.05 + (s % 4 === 3 ? 0.025 : 0), pan: -0.18 });
    } else if (isHud) {
      addHat(ht, { open: false, amp: 0.036, pan: 0.12 });
    }
  }

  // Driving octave rolling bass
  for (let e = 0; e < 8; e++) {
    const bt = barStart + e * (BEAT / 2);
    const octaveUp = isHud && (e % 2 === 1);
    addBassNote({
      startSec: bt,
      durSec: BEAT * 0.45,
      midi: sec.bass + (octaveUp ? 12 : 0),
      amp: e % 2 === 0 ? 0.24 : 0.21,
      cutoffStart: isHud ? 1350 : 1080,
      cutoffEnd: 240,
      subAmt: octaveUp ? 0.4 : 0.72
    });
  }

  // 16th-note cyberpunk pluck arpeggio with rising filter energy across Scene 3
  const hudLift = isHud ? (sec.bar - 4) * 550 : 0;
  for (let s = 0; s < 16; s++) {
    const pt = barStart + s * SIXTEENTH;
    const accent = s % 4 === 0 ? 1.15 : 0.85;
    addPluck({
      startSec: pt,
      durSec: SIXTEENTH * 1.9,
      midi: sec.arp[s],
      amp: (isHud ? 0.095 : 0.082) * accent,
      cutoffStart: 2600 + hudLift + (s % 4) * 280,
      cutoffEnd: 460,
      pan: Math.sin(s * 0.85) * 0.55,
      revAmt: 0.28,
      delAmt: 0.34
    });
  }
}

// ---------------------------------------------------------------------------
// BARS 9–11 (15.00s – 20.625s): Scene 4 — PS5 Cinema Stage Console Mode
// ---------------------------------------------------------------------------
const consoleBars = [
  { bar: 8, chord: CHORDS.BbMaj7, bass: 34, arp: ARP_PATTERNS.Bb },
  { bar: 9, chord: CHORDS.C6, bass: 36, arp: ARP_PATTERNS.C },
  { bar: 10, chord: CHORDS.Dm9, bass: 38, arp: ARP_PATTERNS.Dm }
];

for (const sec of consoleBars) {
  const barStart = sec.bar * BAR;

  // Lush PS5-inspired wide supersaw chord swell
  addSupersawPad({
    startSec: barStart,
    durSec: BAR + 0.28,
    notes: sec.chord,
    amp: 0.115,
    attackSec: 0.28,
    releaseSec: 0.45,
    cutoffStart: 850,
    cutoffPeak: 3100,
    cutoffEnd: 1600,
    detuneCents: 18,
    revAmt: 0.62,
    delAmt: 0.18
  });

  // Warm grounded bass pulse (half-time cinematic feel)
  addBassNote({
    startSec: barStart,
    durSec: BAR * 0.94,
    midi: sec.bass,
    amp: 0.25,
    cutoffStart: 820,
    cutoffEnd: 260,
    subAmt: 0.78
  });

  // Sleek soft-kick pulse (beats 1 & 3) + light hats
  addKick(barStart, 0.36, true);
  addKick(barStart + 2 * BEAT, 0.32, true);
  addSnareClap(barStart + 2 * BEAT, 0.18);
  for (let s = 0; s < 16; s += 2) {
    addHat(barStart + s * SIXTEENTH, {
      open: s === 6 || s === 14,
      amp: s % 4 === 2 ? 0.068 : 0.042,
      pan: s % 4 === 0 ? -0.25 : 0.25
    });
  }

  // Sparkling high shimmer bell accents
  sec.chord.slice(2).forEach((m, i) => {
    addFMBell({
      startSec: barStart + i * BEAT * 0.5,
      durSec: 1.4,
      midi: m + 12,
      ratio: 2.0,
      modDepth: 1.3,
      amp: 0.042,
      decayRate: 2.8,
      pan: (i - 1) * 0.45,
      revAmt: 0.66,
      delAmt: 0.32
    });
  });
}

// ---------------------------------------------------------------------------
// BARS 12–14 (20.625s – 26.25s): Scene 5 — Network Burst & Reversible Restore
// ---------------------------------------------------------------------------
const netBars = [
  { bar: 11, chord: CHORDS.Am7, bass: 33, arp: ARP_PATTERNS.Am },
  { bar: 12, chord: CHORDS.BbMaj7, bass: 34, arp: ARP_PATTERNS.Bb },
  { bar: 13, chord: CHORDS.C6, bass: 36, arp: ARP_PATTERNS.C }
];

for (const sec of netBars) {
  const barStart = sec.bar * BAR;
  const isBuild = sec.bar === 13;

  addSupersawPad({
    startSec: barStart,
    durSec: BAR + 0.15,
    notes: sec.chord,
    amp: isBuild ? 0.095 : 0.068,
    attackSec: 0.18,
    releaseSec: 0.3,
    cutoffStart: isBuild ? 1100 : 620,
    cutoffPeak: isBuild ? 3600 : 1850,
    cutoffEnd: isBuild ? 3200 : 950,
    revAmt: 0.55
  });

  // Precision filtered kick/hat pulse
  for (let b = 0; b < 4; b++) {
    const bt = barStart + b * BEAT;
    addKick(bt, isBuild ? 0.38 : 0.28, true);
    if (isBuild) {
      addSnareClap(bt + BEAT * 0.5, 0.12 + b * 0.03);
    }
  }
  for (let s = 0; s < 16; s++) {
    addHat(barStart + s * SIXTEENTH, {
      open: false,
      amp: (isBuild ? 0.065 : 0.045) * (s % 2 === 0 ? 1.0 : 0.72),
      pan: Math.cos(s * 0.9) * 0.4
    });
  }

  // Tight rhythmic bass
  addBassNote({
    startSec: barStart,
    durSec: BAR * 0.46,
    midi: sec.bass,
    amp: 0.2,
    cutoffStart: isBuild ? 1200 : 680,
    cutoffEnd: 200
  });
  addBassNote({
    startSec: barStart + 2 * BEAT,
    durSec: BAR * 0.46,
    midi: sec.bass,
    amp: 0.22,
    cutoffStart: isBuild ? 1500 : 760,
    cutoffEnd: 220
  });

  // Precision telemetry plucks echoing the 20-probe burst chart
  for (let s = 0; s < 16; s += 2) {
    addPluck({
      startSec: barStart + s * SIXTEENTH,
      durSec: 0.2,
      midi: sec.arp[s] + (isBuild ? 12 : 0),
      amp: isBuild ? 0.088 : 0.072,
      cutoffStart: isBuild ? 4200 : 2800,
      cutoffEnd: 520,
      pan: (s / 14) * 1.1 - 0.55,
      delAmt: 0.42
    });
  }
}

// Rising pre-finale build into Bar 15
addAirRiser(13 * BAR + 0.15, BAR - 0.1, 320, 4800, 0.2, 0.5);

// ---------------------------------------------------------------------------
// BARS 15–16 (26.25s – 30.00s): Scene 6 — Heroic Finale Resolve (Dadd9)
// ---------------------------------------------------------------------------
addSubImpact(14 * BAR, 0.55, 2.2);
addSupersawPad({
  startSec: 14 * BAR,
  durSec: 3.65,
  notes: CHORDS.Dadd9,
  amp: 0.13,
  attackSec: 0.06,
  releaseSec: 1.55,
  cutoffStart: 3800,
  cutoffPeak: 3200,
  cutoffEnd: 460,
  detuneCents: 19,
  revAmt: 0.72,
  delAmt: 0.2
});
addBassNote({
  startSec: 14 * BAR,
  durSec: 3.3,
  midi: 38,
  amp: 0.24,
  cutoffStart: 920,
  cutoffEnd: 160,
  subAmt: 0.85,
  revAmt: 0.18
});
// Shimmering Dadd9 bell cascade
[74, 76, 81, 86, 88].forEach((m, i) => {
  addFMBell({
    startSec: 14 * BAR + i * 0.09,
    durSec: 2.8,
    midi: m,
    ratio: 2.0,
    modDepth: 1.4,
    amp: 0.072 / (i * 0.14 + 1),
    attackSec: 0.008,
    decayRate: 1.75,
    pan: (i - 2) * 0.34,
    revAmt: 0.75,
    delAmt: 0.35
  });
});

// ---------------------------------------------------------------------------
// Frame-Synced UI & Transition SFX
// ---------------------------------------------------------------------------
// Scene transition whooshes (3.8s, 9.2s, 14.8s, 20.6s, 25.4s)
addWhoosh(3.8, 1, 0.16);
addWhoosh(9.2, -1, 0.17);
addWhoosh(14.8, 1, 0.16);
addWhoosh(20.6, -1, 0.16);
addWhoosh(25.4, 1, 0.18);

// Scene 2 hover/cascade ticks
addFocusTick(4.8, -0.25, 72);
addFocusTick(6.1, -0.15, 76);
addFocusTick(6.32, 0.1, 79);
addFocusTick(6.54, 0.25, 81);

// Scene 3 HUD stabilization ticks + 144 FPS lock chime (12.15s)
addFocusTick(10.6, 0.2, 74);
addFocusTick(11.3, 0.2, 76);
addFocusTick(12.0, 0.25, 81);
addConfirmChord(12.15, [76, 81, 86], 0.075);

// Scene 4 Console rail hops (15.5s, 16.25s, 17.0s) + Control Center swell (17.85s)
addFocusTick(15.5, -0.45, 71);
addFocusTick(16.25, -0.12, 74);
addFocusTick(17.0, 0.22, 78);
addConfirmChord(17.85, [57, 64, 69, 76], 0.088);
addFocusTick(18.6, 0.35, 76);
addFocusTick(19.05, 0.35, 79);

// Scene 5 ascending D-minor pentatonic restore chimes (22.4s, 22.85s, 23.3s, 23.75s)
addFocusTick(22.4, 0.3, 74);
addFocusTick(22.85, 0.3, 77);
addFocusTick(23.3, 0.3, 79);
addFocusTick(23.75, 0.3, 81);
addConfirmChord(23.8, [74, 81, 86], 0.08);

// ---------------------------------------------------------------------------
// Sidechain Ducking (Bass & Music duck smoothly on every kick hit)
// ---------------------------------------------------------------------------
kickTimes.sort((a, b) => a - b);
let nextKickIdx = 0;
let scGain = 1.0;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  while (nextKickIdx < kickTimes.length && t >= kickTimes[nextKickIdx]) {
    nextKickIdx++;
  }
  let target = 1.0;
  if (nextKickIdx > 0) {
    const dt = t - kickTimes[nextKickIdx - 1];
    if (dt >= 0 && dt < 0.28) {
      const attack = Math.min(1, dt / 0.008);
      const release = Math.exp(-dt / 0.085);
      target = 1.0 - 0.44 * attack * release;
    }
  }
  scGain += (target - scGain) * 0.012;
  const bassDuck = 1.0 - (1.0 - scGain) * 1.15;
  bassBus.L[i] *= bassDuck;
  bassBus.R[i] *= bassDuck;
  musicBus.L[i] *= scGain;
  musicBus.R[i] *= scGain;
}

// ---------------------------------------------------------------------------
// Stereo Ping-Pong Delay (dotted-8th / 3/16th beat = 0.35156s)
// ---------------------------------------------------------------------------
const delaySamples = Math.floor(3 * SIXTEENTH * SAMPLE_RATE);
const pingBufL = new Float32Array(delaySamples);
const pingBufR = new Float32Array(delaySamples);
const delayWet = createBus();
let dIdx = 0;
let dLpL = 0;
let dLpR = 0;

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const tapL = pingBufL[dIdx];
  const tapR = pingBufR[dIdx];
  // Warm dark tape high-cut in feedback path
  dLpL += (tapL - dLpL) * 0.38;
  dLpR += (tapR - dLpR) * 0.38;
  delayWet.L[i] = dLpL;
  delayWet.R[i] = dLpR;

  pingBufL[dIdx] = delaySend.L[i] + dLpR * 0.42;
  pingBufR[dIdx] = delaySend.R[i] + dLpL * 0.42;
  dIdx = (dIdx + 1) % delaySamples;
}

// ---------------------------------------------------------------------------
// Lush Stereo Schroeder Reverb (4 damped combs + 2 allpasses per channel)
// ---------------------------------------------------------------------------
function makeComb(size, feedback, damp) {
  const buf = new Float32Array(size);
  let idx = 0;
  let store = 0;
  return (x) => {
    const y = buf[idx];
    store = y * (1 - damp) + store * damp;
    buf[idx] = x + store * feedback;
    idx = (idx + 1) % size;
    return y;
  };
}

function makeAllpass(size, gain = 0.5) {
  const buf = new Float32Array(size);
  let idx = 0;
  return (x) => {
    const b = buf[idx];
    const y = -x + b;
    buf[idx] = x + b * gain;
    idx = (idx + 1) % size;
    return y;
  };
}

const combsL = [
  makeComb(1557, 0.82, 0.36),
  makeComb(1617, 0.81, 0.38),
  makeComb(1491, 0.83, 0.34),
  makeComb(1422, 0.8, 0.4)
];
const combsR = [
  makeComb(1580, 0.82, 0.36),
  makeComb(1640, 0.81, 0.38),
  makeComb(1514, 0.83, 0.34),
  makeComb(1445, 0.8, 0.4)
];
const apL = [makeAllpass(225, 0.5), makeAllpass(556, 0.5)];
const apR = [makeAllpass(248, 0.5), makeAllpass(579, 0.5)];

const revWet = createBus();
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const inL = reverbSend.L[i] + delayWet.L[i] * 0.22;
  const inR = reverbSend.R[i] + delayWet.R[i] * 0.22;

  let sL = 0;
  let sR = 0;
  for (let c = 0; c < 4; c++) {
    sL += combsL[c](inL);
    sR += combsR[c](inR);
  }
  sL *= 0.25;
  sR *= 0.25;
  sL = apL[1](apL[0](sL));
  sR = apR[1](apR[0](sR));
  revWet.L[i] = sL;
  revWet.R[i] = sR;
}

// ---------------------------------------------------------------------------
// Mix Buses + DC Block (24Hz) + Smooth Mastering Limiter + WAV Export
// ---------------------------------------------------------------------------
const mixL = new Float32Array(TOTAL_SAMPLES);
const mixR = new Float32Array(TOTAL_SAMPLES);

// 1-pole DC blocker at ~24Hz
const dcR = 1.0 - (TWO_PI * 24) / SAMPLE_RATE;
let dcXL = 0;
let dcYL = 0;
let dcXR = 0;
let dcYR = 0;

let peak = 0;
let sumSq = 0;
let badSamples = 0;

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  const masterFade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(28.7, 29.92, t));

  const rawL =
    (drumsBus.L[i] * 0.92 +
      bassBus.L[i] * 0.88 +
      musicBus.L[i] * 0.9 +
      sfxBus.L[i] * 0.86 +
      delayWet.L[i] * 0.3 +
      revWet.L[i] * 0.34) *
    masterFade;
  const rawR =
    (drumsBus.R[i] * 0.92 +
      bassBus.R[i] * 0.88 +
      musicBus.R[i] * 0.9 +
      sfxBus.R[i] * 0.86 +
      delayWet.R[i] * 0.3 +
      revWet.R[i] * 0.34) *
    masterFade;

  dcYL = rawL - dcXL + dcR * dcYL;
  dcXL = rawL;
  dcYR = rawR - dcXR + dcR * dcYR;
  dcXR = rawR;

  // Gentle glue drive + smooth tanh soft limiter targeting peak ~0.90 (-1.0 dBFS)
  const drive = 2.35;
  const outL = Math.tanh(dcYL * drive) * 0.91;
  const outR = Math.tanh(dcYR * drive) * 0.91;

  if (!Number.isFinite(outL) || !Number.isFinite(outR)) {
    badSamples++;
    mixL[i] = 0;
    mixR[i] = 0;
  } else {
    mixL[i] = outL;
    mixR[i] = outR;
    const aL = Math.abs(outL);
    const aR = Math.abs(outR);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
    sumSq += (outL * outL + outR * outR) * 0.5;
  }
}

const rms = Math.sqrt(sumSq / TOTAL_SAMPLES);
const peakDb = 20 * Math.log10(Math.max(1e-9, peak));
const rmsDb = 20 * Math.log10(Math.max(1e-9, rms));

// Encode 16-bit stereo PCM WAV
const blockAlign = 4;
const dataSize = TOTAL_SAMPLES * blockAlign;
const buffer = Buffer.alloc(44 + dataSize);
buffer.write('RIFF', 0);
buffer.writeUInt32LE(36 + dataSize, 4);
buffer.write('WAVE', 8);
buffer.write('fmt ', 12);
buffer.writeUInt32LE(16, 16);
buffer.writeUInt16LE(1, 20);
buffer.writeUInt16LE(2, 22);
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(SAMPLE_RATE * blockAlign, 28);
buffer.writeUInt16LE(blockAlign, 32);
buffer.writeUInt16LE(16, 34);
buffer.write('data', 36);
buffer.writeUInt32LE(dataSize, 40);

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const off = 44 + i * 4;
  buffer.writeInt16LE(clamp(Math.round(mixL[i] * 32767), -32768, 32767), off);
  buffer.writeInt16LE(clamp(Math.round(mixR[i] * 32767), -32768, 32767), off + 2);
}

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, buffer);
console.log(
  `Generated ${OUT_PATH} (${(buffer.length / (1024 * 1024)).toFixed(2)} MB, ${DURATION_SEC.toFixed(1)}s, ` +
    `peak=${peak.toFixed(3)} [${peakDb.toFixed(1)} dBFS], rms=${rmsDb.toFixed(1)} dBFS, bad=${badSamples})`
);
