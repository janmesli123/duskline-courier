// WebAudio sound for Duskline Courier: a radial-engine growl that
// follows the throttle, slipstream wind that follows the airspeed, and
// small musical cues for rings, crates, landings and trouble. Everything
// is synthesised; the game ships no audio files.

let ctx = null;
let engineOsc = null;
let engineSub = null;
let engineGain = null;
let engineFilter = null;
let windGain = null;
let windFilter = null;
let muted = false;

export function audioReady() {
  return ctx !== null;
}

export function startAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();

  // Engine: two detuned saws through a lowpass, pitch from RPM.
  engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 52;
  engineSub = ctx.createOscillator();
  engineSub.type = 'square';
  engineSub.frequency.value = 26;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.5;
  engineOsc.connect(engineFilter);
  engineSub.connect(subGain);
  subGain.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(ctx.destination);
  engineOsc.start();
  engineSub.start();

  // Wind: looped filtered noise, gain from airspeed.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // pinkish
    data[i] = last * 1.6;
  }
  const wind = ctx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 640;
  windFilter.Q.value = 0.6;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  wind.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(ctx.destination);
  wind.start();
}

export function setMuted(value) {
  muted = value;
  if (ctx && engineGain) {
    engineGain.gain.setTargetAtTime(muted ? 0 : engineLevel, ctx.currentTime, 0.1);
    windGain.gain.setTargetAtTime(muted ? 0 : windLevel, ctx.currentTime, 0.1);
  }
}

export function isMuted() {
  return muted;
}

let engineLevel = 0;
let windLevel = 0;

// Called every frame while flying.
export function updateEngine(rpm, speed, flying) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const freq = 40 + rpm * 88;
  engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
  engineSub.frequency.setTargetAtTime(freq / 2, t, 0.08);
  engineFilter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
  engineLevel = flying ? 0.028 + rpm * 0.075 : 0;
  windLevel = flying ? Math.min(0.11, Math.max(0, (speed - 18) / 700)) : 0;
  if (!muted) {
    engineGain.gain.setTargetAtTime(engineLevel, t, 0.12);
    windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    windFilter.frequency.setTargetAtTime(420 + speed * 9, t, 0.2);
  }
}

function tone(freq, dur, type, gain, when, slideTo) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (when || 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain || 0.12, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function chimeRing(combo) {
  const base = 660 * Math.pow(1.059, Math.min(combo || 0, 8));
  tone(base, 0.5, 'sine', 0.14);
  tone(base * 1.5, 0.65, 'sine', 0.1, 0.07);
}

export function chimeDrop() {
  tone(520, 0.35, 'triangle', 0.12, 0, 300);
}

export function chimeDelivered() {
  tone(784, 0.4, 'sine', 0.13);
  tone(988, 0.55, 'sine', 0.12, 0.11);
  tone(1175, 0.8, 'sine', 0.11, 0.22);
}

export function thud(strength) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(90, t0);
  osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.28);
  g.gain.setValueAtTime(Math.min(0.4, 0.12 + strength * 0.05), t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.32);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.36);
}

export function alarmStall() {
  tone(1180, 0.16, 'square', 0.045);
}

export function fanfare() {
  const notes = [523, 659, 784, 1047];
  notes.forEach((n, i) => tone(n, 0.7, 'triangle', 0.13, i * 0.13));
  tone(1319, 1.1, 'sine', 0.1, 0.55);
}

export function crashNoise() {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const len = ctx.sampleRate * 0.7;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1600, t0);
  filter.frequency.exponentialRampToValueAtTime(160, t0 + 0.65);
  const g = ctx.createGain();
  g.gain.value = 0.5;
  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(t0);
  thud(6);
}
