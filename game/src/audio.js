// Senja di Atas Kawah — semua suara disintesis WebAudio, tanpa berkas audio.
// Mesin baling-baling mengikuti gas; ring, stall, tabrakan, dan pendaratan
// punya bunyi sendiri. M membisukan semuanya.
(function () {
  'use strict';
  var ctx = null, master = null, engineOsc = null, engineOsc2 = null, engineGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    // Mesin: dua osilator detune + filter, nadanya naik bersama gas.
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 520; filter.Q.value = 2;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 62;
    engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'square'; engineOsc2.frequency.value = 31;
    var g2 = ctx.createGain(); g2.gain.value = 0.55;
    engineOsc.connect(filter); engineOsc2.connect(g2); g2.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); engineOsc2.start();
    return true;
  }

  function tone(freq, dur, type, vol, when, slideTo) {
    if (!ensure()) return;
    var t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(dur, vol, freq) {
    if (!ensure()) return;
    var n = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 700;
    var g = ctx.createGain(); g.gain.value = vol || 0.4;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
  }

  window.SDAKAudio = {
    unlock: function () { ensure(); },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    isMuted: function () { return muted; },
    engine: function (throttle, speed, running) {
      if (!ctx || !engineGain) return;
      var t = ctx.currentTime;
      var base = 52 + throttle * 78 + speed * 0.12;
      engineOsc.frequency.setTargetAtTime(base, t, 0.08);
      engineOsc2.frequency.setTargetAtTime(base / 2, t, 0.08);
      engineGain.gain.setTargetAtTime(running ? 0.045 + throttle * 0.075 : 0, t, 0.12);
    },
    ring: function (perfect) {
      tone(880, 0.35, 'sine', 0.22, 0);
      tone(1318, 0.45, 'sine', 0.2, 0.09);
      if (perfect) tone(1760, 0.6, 'triangle', 0.22, 0.18);
    },
    stall: function () { tone(1180, 0.16, 'square', 0.07, 0); tone(1180, 0.16, 'square', 0.07, 0.2); },
    crash: function () { noise(0.9, 0.55, 480); tone(90, 0.8, 'sine', 0.4, 0, 38); },
    splash: function () { noise(0.7, 0.35, 1400); },
    landed: function () {
      [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.55, 'triangle', 0.2, i * 0.13); });
    },
    click: function () { tone(660, 0.09, 'triangle', 0.14, 0); }
  };
})();
