let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function playFocusTick(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.028);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  } catch {
    // Silent fallback
  }
}

export function playConfirmChime(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [587.33, 880];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.035;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.065 : 0.05, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    // Silent fallback
  }
}

export function playBackTick(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(410, now);
    osc.frequency.exponentialRampToValueAtTime(230, now + 0.065);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  } catch {
    // Silent fallback
  }
}

export function playTabWhoosh(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.105);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.115);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  } catch {
    // Silent fallback
  }
}

export function playLaunchSwell(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [220, 329.63, 440, 659.25];
    chord.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.03;
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.985, start);
      osc.frequency.exponentialRampToValueAtTime(f, start + 0.12);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.045 / (idx * 0.25 + 1), start + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.44);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  } catch {
    // Silent fallback
  }
}

export function playBootChime(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Act 1 (0.00s): subtle filtered air riser (bandpass white noise 180Hz -> 900Hz)
    const bufferSize = Math.floor(ctx.sampleRate * 0.78);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.72);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.02, now + 0.55);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.8);

    // Act 2 (0.30s): warm sub-bass swell (D2 + D3)
    const subNotes: [number, number][] = [
      [73.42, 0.045],
      [146.83, 0.042]
    ];
    for (const [freq, vol] of subNotes) {
      const pad = ctx.createOscillator();
      const padGain = ctx.createGain();
      const start = now + 0.3;
      pad.type = 'sine';
      pad.frequency.setValueAtTime(freq, start);
      padGain.gain.setValueAtTime(0.0001, start);
      padGain.gain.linearRampToValueAtTime(vol, start + 0.25);
      padGain.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);
      pad.connect(padGain);
      padGain.connect(ctx.destination);
      pad.start(start);
      pad.stop(start + 1.3);
    }

    // Act 3 (0.72s emblem lock): crisp harmonic impact + crystalline chord (D4 -> A4 -> D5 -> A5)
    const impact = ctx.createOscillator();
    const impactGain = ctx.createGain();
    const lockAt = now + 0.72;
    impact.type = 'triangle';
    impact.frequency.setValueAtTime(196, lockAt);
    impact.frequency.exponentialRampToValueAtTime(65.41, lockAt + 0.24);
    impactGain.gain.setValueAtTime(0.0001, lockAt);
    impactGain.gain.linearRampToValueAtTime(0.06, lockAt + 0.012);
    impactGain.gain.exponentialRampToValueAtTime(0.0001, lockAt + 0.28);
    impact.connect(impactGain);
    impactGain.connect(ctx.destination);
    impact.start(lockAt);
    impact.stop(lockAt + 0.3);

    const chord: [number, number, number][] = [
      [293.66, 0.72, 0.045],
      [440.0, 0.78, 0.04],
      [587.33, 0.85, 0.045],
      [880.0, 0.94, 0.032]
    ];
    for (const [freq, delay, vol] of chord) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + delay;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.95);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.0);
    }
  } catch {
    // Silent fallback
  }
}
