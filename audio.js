const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

export function createAudio(host = globalThis) {
  let context, master, riverGain, wakeGain, windGain, humGain, noise;
  let lapFilter, windFilter;
  let active = false, muted = false, suspended = true;
  let bellTimer = null, bellToggle = 0;
  let motionSpeed = 0.5, bridgeNear = 0;

  const silent = () => !context || muted || suspended || context.state !== 'running';

  function clearBellTimer() {
    if (bellTimer != null) {
      host.clearTimeout?.(bellTimer);
      bellTimer = null;
    }
  }

  function scheduleBell() {
    clearBellTimer();
    if (!active || muted || suspended || !host.setTimeout) return;
    const delayMs = 17500 + ((bellToggle * 3719) % 8500);
    bellTimer = host.setTimeout(() => {
      bellTimer = null;
      if (!silent() && active) {
        distantBell(bellToggle++ % 2 ? 196.0 : 220.0, 0.044, 2.9);
      }
      scheduleBell();
    }, delayMs);
  }

  function bed(type, frequency, q, gain, output) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(gain).connect(output);
    source.start();
    return filter;
  }

  function addLfo(rate, depth, targetParam) {
    if (!context.createOscillator || !targetParam) return;
    const lfo = context.createOscillator();
    const depthGain = context.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = rate;
    depthGain.gain.value = depth;
    lfo.connect(depthGain).connect(targetParam);
    lfo.start();
  }

  function refresh() {
    if (!context) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(muted || suspended ? 0 : 0.58, now);
    riverGain.gain.setTargetAtTime(active ? 0.058 : 0, now, 0.14);
    wakeGain.gain.setTargetAtTime(active ? 0.014 + motionSpeed * 0.032 : 0, now, 0.14);
    windGain.gain.setTargetAtTime(active ? 0.018 + bridgeNear * 0.022 : 0, now, 0.18);
    if (!active) humGain.gain.setTargetAtTime(0, now, 0.1);
    if (active && !muted && !suspended) {
      if (bellTimer == null) scheduleBell();
    } else {
      clearBellTimer();
    }
  }

  function unlock() {
    try {
      if (!context) {
        const AudioContext = host.AudioContext ?? host.webkitAudioContext;
        if (!AudioContext) return;
        context = new AudioContext();
        master = context.createGain(); master.connect(context.destination);
        riverGain = context.createGain(); riverGain.gain.value = 0;
        wakeGain = context.createGain(); wakeGain.gain.value = 0;
        windGain = context.createGain(); windGain.gain.value = 0;
        humGain = context.createGain(); humGain.gain.value = 0;

        // 4-second smooth pink/brownian noise loop for natural water & breeze
        noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
        const samples = noise.getChannelData(0);
        let pink = 0, brown = 0;
        for (let index = 0; index < samples.length; index++) {
          const white = Math.random() * 2 - 1;
          pink = pink * 0.96 + white * 0.04;
          brown = brown * 0.985 + white * 0.015;
          // Crossfade edges smoothly for clickless looping
          const fade = Math.min(1, index / 512, (samples.length - 1 - index) / 512);
          samples[index] = (white * 0.28 + pink * 0.54 + brown * 0.18) * fade;
        }

        // Lapping river bed with slow rhythmic swell against the hull
        lapFilter = bed('bandpass', 370, 0.65, riverGain, master);
        addLfo(0.24, 95, lapFilter.frequency);
        // Bow wake water sheen (tracks boat speed)
        bed('bandpass', 1180, 0.9, wakeGain, master);
        // Soft drifting twilight wind
        windFilter = bed('bandpass', 720, 2.3, windGain, master);
        addLfo(0.11, 210, windFilter.frequency);
        // Whirlpool proximity low rumble
        bed('lowpass', 172, 0.6, humGain, master);
      }
      suspended = false;
      refresh();
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch { context = undefined; }
  }

  function suspend() {
    suspended = true;
    active = false;
    clearBellTimer();
    if (!context) return;
    try { refresh(); context.suspend().catch(() => {}); } catch {}
  }

  function tone(frequency, duration, volume, { delay = 0, type = 'sine', end = frequency, attack = 0.011 } = {}) {
    const start = context.currentTime + delay;
    const wave = context.createOscillator(), envelope = context.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(frequency, start);
    if (frequency !== end) wave.frequency.exponentialRampToValueAtTime(end, start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    wave.connect(envelope).connect(master);
    wave.start(start); wave.stop(start + duration + 0.02);
  }

  function distantBell(fundamental = 220, volume = 0.05, duration = 2.6, delay = 0) {
    // Warm inharmonic bronze temple bell partials (1.0, 2.0, 2.76)
    const partials = [[1.0, 1.0, 1.0], [2.0, 0.42, 0.72], [2.76, 0.22, 0.48]];
    for (const [ratio, gainMul, durMul] of partials) {
      tone(fundamental * ratio, duration * durMul, volume * gainMul, { delay, type: 'sine', attack: 0.026 });
    }
  }

  function splash(centerFreq = 780, volume = 0.17, duration = 0.30, sweepEnd = centerFreq) {
    const start = context.currentTime;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), envelope = context.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(centerFreq, start);
    if (sweepEnd !== centerFreq) filter.frequency.exponentialRampToValueAtTime(sweepEnd, start + duration);
    envelope.gain.setValueAtTime(volume, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(envelope).connect(master);
    source.start(start, 0, duration + 0.02);
  }

  return {
    unlock, suspend,
    setMuted(value) { if (muted !== value) { muted = value; refresh(); } },
    setActive(value) { if (active !== value) { active = value; refresh(); } },
    setProximity(value) {
      if (!silent() && active) {
        humGain.gain.setTargetAtTime(Math.min(1, Math.max(0, value)) * 0.09, context.currentTime, 0.12);
      }
    },
    setMotion({ speed = 0.5, nearBridge = 0 } = {}) {
      motionSpeed = Math.min(1.5, Math.max(0, speed));
      bridgeNear = Math.min(1, Math.max(0, nearBridge));
      if (!silent() && active) {
        const now = context.currentTime;
        wakeGain.gain.setTargetAtTime(0.014 + motionSpeed * 0.032, now, 0.15);
        windGain.gain.setTargetAtTime(0.018 + bridgeNear * 0.024, now, 0.18);
      }
    },
    cue(kind, event = {}) {
      if (silent()) return;
      if (kind === 'pickup' && !event.golden) {
        const combo = Math.min(5, Math.max(1, event.combo ?? 1));
        const baseIdx = Math.min(scale.length - 4, combo - 1);
        const f0 = scale[baseIdx];
        // Plucked lotus chime with combo-escalating pentatonic arpeggio
        tone(f0, 0.36, 0.125, { type: 'triangle', attack: 0.008 });
        tone(f0 * 2, 0.22, 0.032, { type: 'sine', attack: 0.008 });
        if (combo >= 2) {
          tone(scale[baseIdx + 2], 0.34, 0.088, { type: 'triangle', delay: 0.048, attack: 0.008 });
        }
        if (combo >= 4) {
          tone(scale[baseIdx + 3], 0.42, 0.072, { type: 'sine', delay: 0.095, attack: 0.01 });
          if (combo >= 5) tone(scale[baseIdx + 4], 0.48, 0.055, { type: 'sine', delay: 0.14, attack: 0.01 });
        }
      } else if (kind === 'pickup' && event.golden) {
        // Radiant 4-note golden lotus cascade
        [3, 4, 5, 7].forEach((idx, step) => {
          tone(scale[idx], 0.48, 0.125 - step * 0.014, { type: step < 2 ? 'triangle' : 'sine', delay: step * 0.046, attack: 0.009 });
        });
      } else if (kind === 'skim') {
        // Airy whirlpool skim sweep + crisp water chime
        splash(520, 0.09, 0.24, 1560);
        tone(783.99, 0.36, 0.13, { type: 'triangle', attack: 0.009 });
        tone(1174.66, 0.40, 0.095, { type: 'sine', delay: 0.038 });
      } else if (kind === 'leg_complete') {
        // Deep resonant bridge arch temple bell + warm pentatonic flourish
        distantBell(196.0, 0.145, 2.3, 0);
        tone(587.33, 0.72, 0.068, { type: 'triangle', delay: 0.07 });
        tone(880.0, 0.85, 0.055, { type: 'sine', delay: 0.15 });
      } else if (kind === 'heart_restore') {
        tone(659.25, 0.36, 0.10, { type: 'triangle' });
        tone(880.0, 0.45, 0.09, { type: 'sine', delay: 0.08 });
        tone(1046.5, 0.55, 0.08, { type: 'sine', delay: 0.16 });
      } else if (kind === 'hit') {
        // Fair wooden hull impact thud + crisp splash
        tone(145, 0.21, 0.30, { type: 'triangle', end: 42, attack: 0.006 });
        tone(92, 0.18, 0.18, { type: 'sine', end: 36, attack: 0.006 });
        splash(760, 0.19, 0.32, 340);
      } else if (kind === 'win') {
        distantBell(261.63, 0.12, 2.5, 0);
        [0, 2, 3, 5, 7].forEach((note, index) => {
          tone(scale[note], 0.68, 0.125, { type: index < 3 ? 'triangle' : 'sine', delay: index * 0.10 });
        });
      } else if (kind === 'capsize' || kind === 'timeout') {
        tone(329.63, 0.46, 0.12, { type: 'triangle' });
        tone(261.63, 0.72, 0.11, { type: 'triangle', delay: 0.20 });
        distantBell(196.0, 0.06, 1.8, 0.32);
      }
    }
  };
}
