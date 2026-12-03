// audio.js — all sound is synthesised with WebAudio: no audio files, so
// the game stays fully offline. An engine hum that follows the player's
// revs, a skid hiss while drifting, countdown beeps and a finish jingle.

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidGain = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(skidFilter).connect(skidGain).connect(ctx.destination);
    noise.start();
    return true;
  }

  function beep(freq, seconds, when = 0, type = 'square', volume = 0.12) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + seconds + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    // Called every frame with the player's state.
    update(playerCar) {
      if (!ctx) return;
      const revs = Math.abs(playerCar.speed) / 335;
      engineOsc.frequency.value = 55 + revs * 165 + playerCar.throttle * 14;
      engineGain.gain.value = 0.015 + revs * 0.035;
      skidGain.gain.value = playerCar.driftAmount > 0.3 ? playerCar.driftAmount * 0.05 : 0;
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.42 : 0.16, 0, 'square', 0.14);
    },
    lapJingle() {
      beep(660, 0.1, 0, 'triangle', 0.1);
      beep(990, 0.16, 0.09, 'triangle', 0.1);
    },
    finishJingle() {
      beep(523, 0.14, 0, 'triangle', 0.12);
      beep(659, 0.14, 0.13, 'triangle', 0.12);
      beep(784, 0.14, 0.26, 'triangle', 0.12);
      beep(1046, 0.34, 0.39, 'triangle', 0.12);
    },
  };
}
