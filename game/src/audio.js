// All sound is synthesised with WebAudio — an engine hum that follows speed,
// a skid hiss, countdown beeps and a finish jingle. No audio files, no network.
export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;
  try {
    muted = window.localStorage.getItem('ember-coast-gp-muted') === '1';
  } catch {
    muted = false;
  }

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();
      // Skid: looped filtered noise, gain driven by the game.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, when = 0, vol = 0.2) {
    if (!ensure() || muted) return;
    try {
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch {
      // Sound is garnish; a blocked context never breaks the race.
    }
  }

  return {
    get muted() {
      return muted;
    },
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      try {
        window.localStorage.setItem('ember-coast-gp-muted', muted ? '1' : '0');
      } catch {
        // Private windows: the choice lasts this visit only.
      }
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    /** Called every frame while racing: engine pitch follows speed. */
    engine(speed, racing) {
      if (!ensure() || muted || !racing) {
        if (engineGain) engineGain.gain.value = 0;
        return;
      }
      try {
        const s = Math.abs(speed);
        engine.frequency.value = 55 + s * 0.16;
        engineGain.gain.setTargetAtTime(0.045 + Math.min(0.05, s * 0.00006), ctx.currentTime, 0.08);
      } catch {
        // Ignore.
      }
    },
    skid(on) {
      if (!ensure() || muted || !skidGain) return;
      try {
        skidGain.gain.setTargetAtTime(on ? 0.06 : 0, ctx.currentTime, 0.05);
      } catch {
        // Ignore.
      }
    },
    count(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18, 0, final ? 0.25 : 0.18);
    },
    wall() {
      beep(110, 0.12, 0, 0.22);
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, i * 0.13, 0.2));
    },
  };
}
