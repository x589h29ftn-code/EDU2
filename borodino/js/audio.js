/* Borodino 1812 — geluid, volledig gesynthetiseerd met WebAudio:
 * wind, vogels bij dageraad, kanonnen met geluidsvertraging (343 m/s), geweervuur,
 * trommels van de colonne en een sobere strijkersachtige muziek. */
'use strict';
(function () {
  let ctx = null;
  const A = B.Audio = { on: false };

  function noiseBuffer(sec, brown) {
    const n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate); const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  function impulse(sec, decay) {
    const n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return buf;
  }

  A.init = function () {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    A.ctx = ctx;
    A.master = ctx.createGain(); A.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
    A.master.connect(comp); comp.connect(ctx.destination);
    A.verb = ctx.createConvolver(); A.verb.buffer = impulse(4.5, 3.2);
    A.verbIn = ctx.createGain(); A.verbIn.gain.value = 0.6; A.verbIn.connect(A.verb); A.verb.connect(A.master);
    A.white = noiseBuffer(3, false); A.brown = noiseBuffer(6, true);
    // wind
    const w = ctx.createBufferSource(); w.buffer = A.brown; w.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 520;
    A.windGain = ctx.createGain(); A.windGain.gain.value = 0.0;
    w.connect(wf); wf.connect(A.windGain); A.windGain.connect(A.master); w.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    // gerommel van de veldslag in de verte
    const r = ctx.createBufferSource(); r.buffer = A.brown; r.loop = true; r.playbackRate.value = 0.5;
    const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 110;
    A.rumbleGain = ctx.createGain(); A.rumbleGain.gain.value = 0;
    r.connect(rf); rf.connect(A.rumbleGain); A.rumbleGain.connect(A.master); r.start();
    A.musicBus = null;
    A.on = true;
  };

  function burst(time, opts) {
    const src = ctx.createBufferSource(); src.buffer = A.white;
    src.playbackRate.value = opts.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = opts.type || 'lowpass'; f.frequency.value = opts.freq; f.Q.value = opts.q || 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.vol), time + (opts.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, time + opts.decay);
    src.connect(f); f.connect(g); g.connect(A.master);
    if (opts.verb) { const s = ctx.createGain(); s.gain.value = opts.verb; g.connect(s); s.connect(A.verbIn); }
    src.start(time, Math.random() * 2, opts.decay + 0.1);
  }
  function thump(time, vol, f0, f1, dur) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, time); o.frequency.exponentialRampToValueAtTime(f1, time + dur * 0.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vol, time + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g); g.connect(A.master); o.start(time); o.stop(time + dur + 0.05);
  }

  A.cannon = function (dist, when) {
    const t = ctx.currentTime + (when || 0);
    const near = 1 / (1 + dist / 60);
    const lp = Math.max(160, 5000 / (1 + dist / 120));
    burst(t, { freq: lp, vol: 1.6 * near + 0.02, decay: 0.9 + Math.min(2.5, dist / 500), verb: 0.4 + Math.min(1.2, dist / 900) });
    thump(t, 1.1 * near + 0.05, 70, 32, 1.4 + Math.min(1.5, dist / 800));
    if (dist < 120) burst(t, { freq: 3500, type: 'highpass', vol: 0.5 * near, decay: 0.25 });
  };
  A.impact = function (dist) {
    const t = ctx.currentTime; const near = 1 / (1 + dist / 50);
    burst(t, { freq: Math.max(200, 3000 / (1 + dist / 150)), vol: 1.3 * near + 0.02, decay: 1.2, verb: 0.5 });
    thump(t, 0.9 * near, 90, 30, 1.0);
    for (let i = 0; i < 10; i++) burst(t + 0.4 + Math.random() * 1.2, { freq: 2500, type: 'bandpass', vol: 0.12 * near, decay: 0.05 });
  };
  A.volley = function (dist) {
    const t = ctx.currentTime; const v = 0.6 / (1 + dist / 150);
    const lp = Math.max(400, 6000 / (1 + dist / 200));
    for (let i = 0; i < 26; i++) burst(t + Math.random() * 0.8, { freq: lp, vol: v * (0.5 + Math.random() * 0.5), decay: 0.12 + Math.random() * 0.2, verb: 0.6 });
  };
  A.bird = function (time) {
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain(); const f = 2600 + Math.random() * 2200;
    const n = 2 + Math.floor(Math.random() * 4);
    g.gain.value = 0;
    for (let i = 0; i < n; i++) {
      const s = time + i * 0.13;
      o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * 0.4), s + 0.07);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.025, s + 0.02); g.gain.linearRampToValueAtTime(0, s + 0.09);
    }
    o.connect(g); g.connect(A.master); const s2 = ctx.createGain(); s2.gain.value = 0.3; g.connect(s2); s2.connect(A.verbIn);
    o.start(time); o.stop(time + n * 0.13 + 0.1);
  };
  A.drum = function (time, vol, accent) {
    burst(time, { freq: 1800, type: 'highpass', vol: vol * (accent ? 1 : 0.6), decay: 0.12 });
    thump(time, vol * 0.5, 190, 120, 0.12);
  };

  /* muziek: langzame akkoorden in d-klein, zachte zaagtanden door een laagdoorlaatfilter */
  const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const SCORE = [
    // [start, duur, noten (midi)]
    [17, 6, [50, 57, 62, 65]], [23, 5, [46, 58, 62, 65]], [28, 5, [41, 57, 60, 65]], [33, 6, [48, 55, 60, 64]],
    [39, 6, [43, 58, 62, 67]], [45, 5, [45, 57, 61, 64]], [50, 6, [50, 57, 62, 65, 69]], [56, 6, [46, 58, 62, 65, 70]],
    [62, 5, [43, 55, 62, 67, 70]], [67, 5, [45, 57, 61, 64, 69]], [72, 9, [38, 50, 57, 62, 65]]
  ];
  A.startMusic = function (fromT) {
    A.stopMusic();
    const bus = ctx.createGain(); bus.gain.value = 0.16;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1300; lp.Q.value = 0.3;
    bus.connect(lp); lp.connect(A.master);
    const send = ctx.createGain(); send.gain.value = 0.8; lp.connect(send); send.connect(A.verbIn);
    A.musicBus = bus; A.musicNodes = [];
    const now = ctx.currentTime;
    for (const [st, dur, notes] of SCORE) {
      if (st + dur < fromT) continue;
      const t0 = now + Math.max(0, st - fromT);
      const len = dur + 2.5 - Math.max(0, fromT - st);
      const swell = st >= 50 ? 1.35 : 1;
      notes.forEach((n, i) => {
        for (const det of [-6, 5]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(n); o.detune.value = det + (Math.random() - 0.5) * 4;
          const vib = ctx.createOscillator(); vib.frequency.value = 4.8 + Math.random(); const vg = ctx.createGain(); vg.gain.value = 3; vib.connect(vg); vg.connect(o.detune);
          const g = ctx.createGain(); const v = (i === 0 ? 0.32 : 0.16) * swell;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(v, t0 + Math.min(2.2, len * 0.4));
          g.gain.setValueAtTime(v, t0 + Math.max(0.1, len - 2.5));
          g.gain.linearRampToValueAtTime(0.0001, t0 + len);
          o.connect(g); g.connect(bus);
          o.start(t0); o.stop(t0 + len + 0.1); vib.start(t0); vib.stop(t0 + len + 0.1);
          A.musicNodes.push(o, vib);
        }
      });
    }
  };
  A.stopMusic = function () {
    if (A.musicBus) { try { A.musicBus.disconnect(); } catch (e) { } }
    (A.musicNodes || []).forEach(n => { try { n.stop(); } catch (e) { } });
    A.musicBus = null; A.musicNodes = [];
  };

  let lastT = null;
  A.update = function (t, cam, playing) {
    if (!A.on) return;
    if (!playing) { lastT = null; return; }
    if (lastT === null || t < lastT || t - lastT > 0.5) { lastT = t; return; }
    const cp = cam.position;
    // omgeving
    A.windGain.gain.setTargetAtTime(t < 6 ? 0.05 : 0.11 + (cp.y > 30 ? 0.06 : 0), ctx.currentTime, 0.5);
    A.rumbleGain.gain.setTargetAtTime(t < 22 ? 0.03 : Math.min(0.5, 0.1 + (t - 22) * 0.012), ctx.currentTime, 1.0);
    if (t > 4 && t < 30 && Math.random() < 0.035) A.bird(ctx.currentTime + Math.random() * 0.2);
    // trommels van de colonne
    if (t > 31 && t < 45) {
      const bpm = 112, beat = 60 / bpm;
      const b0 = Math.floor((lastT - 31) / beat * 2), b1 = Math.floor((t - 31) / beat * 2);
      const colD = Math.hypot(cp.x + 650, cp.z - 540);
      for (let b = b0 + 1; b <= b1; b++) {
        const pat = [1, 0, 1, 1, 1, 0, 1, 0];
        if (pat[b % 8]) A.drum(ctx.currentTime + 0.01, 0.35 / (1 + colD / 30), b % 8 === 0);
      }
    }
    // hoeven van de ruiters in de koude opening (galop: drie slagen per sprong)
    if (B.People && B.People.coldOn && t > 66 && t < 80) {
      const s0 = Math.floor((lastT - 66) * 1.75), s1 = Math.floor((t - 66) * 1.75);
      const d = B.People.coldRiderDist || 40;
      if (s1 > s0) for (let k = 0; k < 3; k++) {
        const when = ctx.currentTime + 0.01 + k * 0.085;
        const vol = 0.55 / (1 + d / 12);
        thump(when, vol, 110, 55, 0.12);
        burst(when, { freq: 900, vol: vol * 0.35, decay: 0.07 });
      }
    }
    // geluiden met vertraging door de afstand
    let budget = 8;
    for (const s of B.FX.sounds) {
      if (s.t > t) break;
      const d = Math.hypot(s.x - cp.x, s.y - cp.y, s.z - cp.z);
      const arrive = s.t + d / 343;
      if (arrive > lastT && arrive <= t && budget > 0) {
        budget--;
        if (s.type === 'cannon') A.cannon(d);
        else if (s.type === 'impact') A.impact(d);
        else A.volley(d);
      }
    }
    lastT = t;
  };
  A.setMuted = function (m) { if (A.master) A.master.gain.value = m ? 0 : 0.9; };
})();
