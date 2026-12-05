const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

export function createAudio(host = globalThis) {
  let context, master, riverGain, humGain, noise;
  let active = false, muted = false, suspended = true;
  const silent = () => !context || muted || suspended || context.state !== 'running';

  function bed(type, frequency, gain, output) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 0.55;
    source.connect(filter).connect(gain).connect(output);
    source.start();
  }

  function refresh() {
    if (!context) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setValueAtTime(muted || suspended ? 0 : 0.56, context.currentTime);
    riverGain.gain.setTargetAtTime(active ? 0.04 : 0, context.currentTime, 0.12);
    if (!active) humGain.gain.setTargetAtTime(0, context.currentTime, 0.1);
  }

  function unlock() {
    try {
      if (!context) {
        const AudioContext = host.AudioContext ?? host.webkitAudioContext;
        if (!AudioContext) return;
        context = new AudioContext();
        master = context.createGain(); master.connect(context.destination);
        riverGain = context.createGain(); riverGain.gain.value = 0;
        humGain = context.createGain(); humGain.gain.value = 0;
        noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
        const samples = noise.getChannelData(0);
        let pink = 0;
        for (let index = 0; index < samples.length; index++) {
          const white = Math.random() * 2 - 1;
          pink = pink * 0.955 + white * 0.045;
          samples[index] = white * 0.35 + pink * 0.65;
        }
        bed('bandpass', 420, riverGain, master);
        bed('lowpass', 172, humGain, master);
      }
      suspended = false;
      refresh();
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch { context = undefined; }
  }

  function suspend() {
    suspended = true;
    active = false;
    if (!context) return;
    try { refresh(); context.suspend().catch(() => {}); } catch {}
  }

  function tone(frequency, duration, volume, { delay = 0, type = 'sine', end = frequency } = {}) {
    const start = context.currentTime + delay;
    const wave = context.createOscillator(), envelope = context.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(frequency, start);
    if (frequency !== end) wave.frequency.exponentialRampToValueAtTime(end, start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + 0.011);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    wave.connect(envelope).connect(master);
    wave.start(start); wave.stop(start + duration + 0.01);
  }

  function splash() {
    const start = context.currentTime;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), envelope = context.createGain();
    source.buffer = noise;
    filter.type = 'bandpass'; filter.frequency.value = 780;
    envelope.gain.setValueAtTime(0.16, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
    source.connect(filter).connect(envelope).connect(master);
    source.start(start, 0, 0.29);
  }

  return {
    unlock, suspend,
    setMuted(value) { if (muted !== value) { muted = value; refresh(); } },
    setActive(value) { if (active !== value) { active = value; refresh(); } },
    setProximity(value) { if (!silent() && active) humGain.gain.setTargetAtTime(Math.min(1, Math.max(0, value)) * 0.084, context.currentTime, 0.12); },
    cue(kind, event = {}) {
      if (silent()) return;
      if (kind === 'pickup' && !event.golden) {
        const frequency = scale[Math.min(scale.length - 1, Math.max(0, (event.combo ?? 1) - 1))];
        tone(frequency, 0.33, 0.12, { type: 'triangle' }); tone(frequency * 2, 0.18, 0.028);
      } else if (kind === 'pickup' || kind === 'skim') {
        tone(783.99, 0.35, 0.14, { type: 'triangle' }); tone(1174.66, 0.35, 0.095, { delay: 0.025 });
      } else if (kind === 'leg_complete') {
        tone(220, 1.4, 0.18); tone(440, 1.05, 0.07); tone(587, 0.7, 0.045);
      } else if (kind === 'hit') {
        tone(130, 0.18, 0.31, { end: 45 }); splash();
      } else if (kind === 'win') {
        [0, 2, 3, 5].forEach((note, index) => tone(scale[note], 0.61, 0.14, { type: 'triangle', delay: index * 0.11 }));
      } else if (kind === 'capsize' || kind === 'timeout') {
        tone(329.63, 0.43, 0.13, { type: 'triangle' }); tone(261.63, 0.66, 0.12, { delay: 0.2 });
      }
    }
  };
}
