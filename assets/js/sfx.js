/* Sound effects for the announcement reveal, synthesised with Web Audio (no audio files).
   Browsers only allow sound after the visitor has tapped/clicked the page, so every
   sound is silently skipped until SFX.unlock() has run from a user gesture. */
(function () {
  const AC = window.AudioContext || window.webkitAudioContext;
  const MUTE_KEY = 'hmpsinf26:sound-off';
  let ctx = null, master = null, verb = null, noiseBuf = null, pad = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}
  const live = new Set();       // one-shot nodes, so skip/close can cut them
  const listeners = new Set();  // UI callbacks for state changes
  let wantPad = false;

  function init() {
    if (ctx || !AC) return ctx;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.75;
    master.connect(comp); comp.connect(ctx.destination);
    // Small synthetic hall for sparkle / impacts
    const len = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    verb = ctx.createConvolver(); verb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = 0.32;
    verb.connect(vg); vg.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    ctx.onstatechange = emit;
    return ctx;
  }

  const ok = () => ctx && ctx.state === 'running' && !muted;
  const emit = () => listeners.forEach((fn) => { try { fn(api.state()); } catch (e) {} });

  function track(node, stopAt) {
    live.add(node);
    node.onended = () => live.delete(node);
    node.stop(stopAt);
  }

  // One enveloped oscillator
  function tone(o) {
    if (!ok()) return;
    const t = ctx.currentTime + (o.at || 0);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.dur));
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const a = o.a || 0.005, vol = o.vol || 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    let out = g;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; g.connect(f); out = f; }
    osc.connect(g);
    out.connect(master);
    if (o.rev) { const s = ctx.createGain(); s.gain.value = o.rev; out.connect(s); s.connect(verb); }
    osc.start(t); track(osc, t + o.dur + 0.05);
  }

  // Filtered noise burst / sweep
  function noise(o) {
    if (!ok()) return;
    const t = ctx.currentTime + (o.at || 0);
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.ft || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = ctx.createGain();
    const a = o.a || 0.005, vol = o.vol || 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(master);
    if (o.rev) { const s = ctx.createGain(); s.gain.value = o.rev; g.connect(s); s.connect(verb); }
    src.start(t, Math.random()); track(src, t + o.dur + 0.05);
  }

  const bell = (f, at, vol, dur) => {
    tone({ f, at, vol, dur: dur || 1.4, rev: 0.6 });
    tone({ f: f * 2.01, at, vol: vol * 0.35, dur: (dur || 1.4) * 0.6, rev: 0.6 });
    tone({ f: f * 3.0, at, vol: vol * 0.12, dur: (dur || 1.4) * 0.35, rev: 0.6 });
  };
  // C major pentatonic, climbing, for each revealed name
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];

  function startPad() {
    wantPad = true;
    if (!ok() || pad) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 2.5);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.7;
    const oscs = [[110, -7], [110, 7], [164.81, 0], [55, 0]].map(([f, dt]) => {
      const o = ctx.createOscillator(); o.type = f === 55 ? 'sine' : 'sawtooth'; o.frequency.value = f; o.detune.value = dt;
      o.connect(lp); o.start(t); return o;
    });
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.15;
    const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(t);
    lp.connect(g); g.connect(master);
    pad = { g, lp, oscs: oscs.concat(lfo) };
  }
  function stopPad(fade) {
    wantPad = false;
    if (!pad || !ctx) return;
    const t = ctx.currentTime, p = pad; pad = null;
    p.g.gain.cancelScheduledValues(t);
    p.g.gain.setValueAtTime(Math.max(0.0001, p.g.gain.value), t);
    p.g.gain.exponentialRampToValueAtTime(0.0001, t + (fade || 0.8));
    p.oscs.forEach((o) => o.stop(t + (fade || 0.8) + 0.05));
  }

  const api = {
    supported: !!AC,
    state() { return { supported: !!AC, running: !!ctx && ctx.state === 'running', muted }; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // Must be called from a user gesture (tap/click/key) to be allowed by the browser.
    unlock() {
      if (!init()) return Promise.resolve(false);
      const p = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
      return Promise.resolve(p).then(() => { if (wantPad) startPad(); emit(); return ctx.state === 'running'; }, () => false);
    },
    // Try without a gesture (works if the browser already allows it, e.g. after clicking a link on this site).
    tryAutoStart() { return api.unlock(); },
    setMuted(m) {
      muted = !!m;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
      if (master) {
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(muted ? 0 : 0.75, t, 0.05);
      }
      if (!muted && wantPad) startPad();
      emit();
    },

    // ---------- cues, in the order the animation uses them ----------
    ambience() { startPad(); },
    whoosh() { noise({ f: 300, f2: 2600, dur: 0.7, vol: 0.12, a: 0.3, q: 1.4 }); },
    blip(i) { tone({ type: 'square', f: i % 2 ? 1318.5 : 1174.7, dur: 0.05, vol: 0.035, lp: 4000 }); },
    impact() {
      tone({ f: 140, f2: 38, dur: 0.9, vol: 0.7, glide: 0.5 });
      noise({ ft: 'lowpass', f: 1400, f2: 200, dur: 0.45, vol: 0.35 });
      [2093, 2637, 3136, 4186].forEach((f, k) => tone({ f, at: 0.04 + k * 0.05, dur: 1.4, vol: 0.05, rev: 0.9 }));
    },
    chime() { bell(1046.5, 0, 0.08, 1.6); bell(1568, 0.12, 0.06, 1.6); },
    riser(sec) {
      noise({ ft: 'highpass', f: 400, f2: 6000, dur: sec, vol: 0.09, a: sec * 0.9, q: 0.8 });
      tone({ type: 'sawtooth', f: 110, f2: 440, dur: sec, vol: 0.05, a: sec * 0.9, lp: 1800 });
    },
    count(num) {
      const f = { 3: 440, 2: 523.25, 1: 659.25 }[num] || 440;
      tone({ type: 'triangle', f, dur: 0.5, vol: 0.28 });
      tone({ type: 'square', f: f * 2, dur: 0.12, vol: 0.05, lp: 3000 });
      tone({ f: 70, f2: 45, dur: 0.35, vol: 0.45 });
      noise({ f: 1200, f2: 300, dur: 0.4, vol: 0.06, q: 2 });
    },
    hit() {
      tone({ f: 110, f2: 32, dur: 1.4, vol: 0.85, glide: 0.8 });
      noise({ ft: 'lowpass', f: 3000, f2: 120, dur: 0.8, vol: 0.4 });
      noise({ ft: 'highpass', f: 5000, dur: 2.2, vol: 0.09, a: 0.01, rev: 0.6 });
      [261.63, 329.63, 392, 523.25].forEach((f) => tone({ type: 'sawtooth', f, dur: 1.6, vol: 0.06, lp: 2400, rev: 0.4 }));
      if (pad) { const t = ctx.currentTime; pad.lp.frequency.setTargetAtTime(900, t, 0.4); }
    },
    sparkle(i) {
      const f = SCALE[i % SCALE.length];
      bell(f, 0, 0.13, 1.8);
      bell(f * 1.5, 0.07, 0.05, 1.2);
      for (let k = 0; k < 6; k++) tone({ f: 2500 + Math.random() * 3500, at: 0.02 + k * 0.035, dur: 0.25, vol: 0.025, rev: 0.8 });
    },
    swoosh() { noise({ f: 2400, f2: 500, dur: 0.45, vol: 0.08, a: 0.12, q: 1.2 }); },
    pop(i) { tone({ f: 900 + (i % 5) * 80, f2: 240, dur: 0.12, vol: 0.18, glide: 0.1 }); },
    // Final "ta-da" pop when everything is on screen: short and bright, then silence.
    popup() {
      tone({ f: 520, f2: 1560, dur: 0.16, vol: 0.22, glide: 0.09 });
      noise({ ft: 'highpass', f: 2500, dur: 0.08, vol: 0.06 });
      bell(1046.5, 0.08, 0.1, 1.1);
      bell(1568, 0.16, 0.08, 1.3);
      [2637, 3136, 4186].forEach((f, k) => tone({ f, at: 0.2 + k * 0.05, dur: 0.6, vol: 0.025, rev: 0.8 }));
    },
    // Let the background hum fade away (one-shots already playing finish on their own)
    end(fade) { stopPad(fade || 1.4); },
    // Cut every one-shot (used when skipping, so a half-played riser doesn't overlap the finale)
    cut() {
      if (!ctx) return;
      const t = ctx.currentTime;
      live.forEach((n) => { try { n.stop(t + 0.03); } catch (e) {} });
      live.clear();
    },
    stop() { api.cut(); stopPad(0.6); }
  };

  window.SFX = api;
  // Any tap/click/key on the page counts as permission, even before the animation starts.
  const gesture = () => api.unlock();
  ['pointerdown', 'keydown', 'touchend'].forEach((ev) => document.addEventListener(ev, gesture, { capture: true, passive: true }));
})();
