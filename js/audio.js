// Deep, distant soundscape (Web Audio, generated live — no files, nothing copyrighted).
// Everything passes through a long, dark hall reverb and is low-passed, so the sounds
// feel as if they come from far away / deep inside the walls.
//   Lavender → slow, heavy sea swells far away, a sub-bass surf rumble and a low drone
//   Sage     → distant forest: low wind, muffled leaves, far-away birds, a warm drone
//   Mint     → silence
// Pushing a wall releases scent with a soft, deep "breath".

function noiseBuffer(ctx, seconds, brown) {
  const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  }
  return buf;
}
// Dark hall impulse response: decaying noise that loses its highs over time.
function hallIR(ctx, seconds = 5, decay = 1.25) {
  const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len, k = 0.5 - 0.45 * t;          // one-pole low-pass that darkens with time
      lp += k * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - t, decay * 3) * (i < 200 ? i / 200 : 1);
    }
  }
  return buf;
}

export class Soundscape {
  constructor(master = 0.8) { this.ctx = null; this.masterLevel = master; this.muted = false; this.levels = { sea: 0, forest: 0 }; this._timer = null; }
  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.masterLevel;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.reverb = ctx.createConvolver(); this.reverb.buffer = hallIR(ctx);
    const wet = ctx.createGain(); wet.gain.value = 1.0;
    this.reverb.connect(wet); wet.connect(this.master);

    const brown = noiseBuffer(ctx, 8, true), white = noiseBuffer(ctx, 6, false);
    const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 5); return s; };
    // a bus with mostly-wet distant sound
    const bus = (dry, send) => {
      const g = ctx.createGain(); g.gain.value = 0;
      const dg = ctx.createGain(); dg.gain.value = dry; const sg = ctx.createGain(); sg.gain.value = send;
      g.connect(dg); dg.connect(this.master); g.connect(sg); sg.connect(this.reverb);
      return g;
    };
    const drone = (freqs, level, out) => {
      const g = ctx.createGain(); g.gain.value = level; g.connect(out);
      for (const f of freqs) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.05;
        const lg = ctx.createGain(); lg.gain.value = f * 0.004; lfo.connect(lg); lg.connect(o.frequency);
        o.connect(g); o.start(); lfo.start();
      }
    };

    // ---- deep sea ----------------------------------------------------------------
    this.seaBus = bus(0.35, 0.9);
    this.waveF = ctx.createBiquadFilter(); this.waveF.type = 'lowpass'; this.waveF.frequency.value = 200; this.waveF.Q.value = 0.3;
    this.waveG = ctx.createGain(); this.waveG.gain.value = 0.2;
    loop(brown).connect(this.waveF); this.waveF.connect(this.waveG); this.waveG.connect(this.seaBus);
    const subF = ctx.createBiquadFilter(); subF.type = 'lowpass'; subF.frequency.value = 85;
    const sub = ctx.createGain(); sub.gain.value = 0.7;
    loop(brown).connect(subF); subF.connect(sub); sub.connect(this.seaBus);
    drone([55, 82.4], 0.05, this.seaBus);
    this.nextWave = ctx.currentTime + 0.5;

    // ---- distant forest ----------------------------------------------------------
    this.forestBus = bus(0.25, 1.0);
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 340; this.windF.Q.value = 0.5;
    this.windG = ctx.createGain(); this.windG.gain.value = 0.3;
    loop(white).connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.forestBus);
    const leafBP = ctx.createBiquadFilter(); leafBP.type = 'bandpass'; leafBP.frequency.value = 1500; leafBP.Q.value = 0.4;
    const leafG = ctx.createGain(); leafG.gain.value = 0.025;
    for (const [f, a] of [[0.29, 0.018], [0.63, 0.012]]) { const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = a; o.connect(g); g.connect(leafG.gain); o.start(); }
    loop(white).connect(leafBP); leafBP.connect(leafG); leafG.connect(this.forestBus);
    this.birdF = ctx.createBiquadFilter(); this.birdF.type = 'lowpass'; this.birdF.frequency.value = 2200;
    this.birdG = ctx.createGain(); this.birdG.gain.value = 0.06; this.birdF.connect(this.birdG); this.birdG.connect(this.forestBus);
    drone([65.4, 98], 0.04, this.forestBus);
    this.nextGust = ctx.currentTime + 0.5; this.nextBird = ctx.currentTime + 2;

    // ---- scent "breath" on touch ----------------------------------------------------
    this.puffBus = ctx.createGain(); this.puffBus.gain.value = 0.9;
    const pd = ctx.createGain(); pd.gain.value = 0.35; const ps = ctx.createGain(); ps.gain.value = 0.9;
    this.puffBus.connect(pd); pd.connect(this.master); this.puffBus.connect(ps); ps.connect(this.reverb);
    this.white = white; this.lastPuff = 0;

    this._timer = setInterval(() => this._schedule(), 250);
  }

  _schedule() {
    const ctx = this.ctx, ahead = ctx.currentTime + 2;
    while (this.nextWave < ahead) { // slow, heavy swells far away
      const t = this.nextWave, peak = 0.6 + Math.random() * 0.35, rise = 3.5 + Math.random() * 1.5;
      this.waveG.gain.setTargetAtTime(peak, t, rise / 2.5); this.waveG.gain.setTargetAtTime(0.16, t + rise, 2.4);
      this.waveF.frequency.setTargetAtTime(520 + Math.random() * 260, t, rise / 2.5); this.waveF.frequency.setTargetAtTime(190, t + rise, 2.2);
      this.nextWave = t + 10 + Math.random() * 5;
    }
    while (this.nextGust < ahead) {
      const t = this.nextGust, d = 3 + Math.random() * 4;
      this.windG.gain.setTargetAtTime(0.18 + Math.random() * 0.3, t, d / 3);
      this.windF.frequency.setTargetAtTime(260 + Math.random() * 220, t, d / 3);
      this.nextGust = t + d;
    }
    while (this.nextBird < ahead) {
      if (this.levels.forest > 0.03) this._bird(this.nextBird);
      this.nextBird += 3 + Math.random() * 6;
    }
  }

  _bird(t0) {
    const ctx = this.ctx, n = 2 + Math.floor(Math.random() * 3), base = 1500 + Math.random() * 900;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.16 + Math.random() * 0.12), d = 0.09 + Math.random() * 0.1;
      const o = ctx.createOscillator(), g = ctx.createGain();
      const f0 = base * (0.9 + Math.random() * 0.2);
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.35 : 0.75), t + d);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(this.birdF); o.start(t); o.stop(t + d + 0.02);
    }
  }

  // Deep, breathy release of scent. tone: 0..1 (lavender low … mint high), pan: -1..1
  puff(strength = 1, tone = 0.5, pan = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    if (now - this.lastPuff < 0.18) return;
    this.lastPuff = now;
    const s = ctx.createBufferSource(); s.buffer = this.white; const off = Math.random() * 4;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 280 + tone * 700; bp.Q.value = 0.8;
    const g = ctx.createGain(), v = Math.min(0.5, 0.12 + strength * 1.5);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(v, now + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    bp.frequency.setTargetAtTime(160 + tone * 300, now + 0.1, 0.4);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.connect(bp); bp.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.puffBus); } else g.connect(this.puffBus);
    s.start(now, off, 1.6);
    const o = ctx.createOscillator(), og = ctx.createGain(); // low body of the breath
    o.frequency.setValueAtTime(70 + tone * 40, now); o.frequency.exponentialRampToValueAtTime(42, now + 0.9);
    og.gain.setValueAtTime(0.0001, now); og.gain.exponentialRampToValueAtTime(v * 0.6, now + 0.05); og.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
    o.connect(og); og.connect(this.puffBus); o.start(now); o.stop(now + 1.1);
  }

  setLevels(levels) {
    this.levels = levels;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.seaBus.gain.setTargetAtTime(levels.sea * 0.9, now, 0.4);
    this.forestBus.gain.setTargetAtTime(levels.forest * 0.9, now, 0.4);
  }
  setMaster(v) { this.masterLevel = v; if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  toggleMute() { this.muted = !this.muted; if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.masterLevel, this.ctx.currentTime, 0.1); return this.muted; }
  dispose() { clearInterval(this._timer); this.ctx?.close(); this.ctx = null; }
}
