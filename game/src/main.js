// Senja di Atas Kawah — terbang sore di atas pulau vulkanik.
// Tembus 12 ring bercahaya mengelilingi kawah, lalu mendarat di landasan
// pantai timur sebelum bahan bakar habis. Kanvas 2D dengan proyeksi
// pseudo-3D: medan digambar sebagai jaring poligon dari fungsi ketinggian,
// pesawat besar di tengah-bawah bingkai (pandangan kejar).
(function () {
  'use strict';

  var W = 1280, H = 720, CX = W / 2, CY = 352, FOCAL = 920;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  // ---------- dunia ----------
  var VOLCANO = { x: 0, z: -2600 };
  var RUNWAY = { x: 1580, z: -1750, len: 760, wid: 92, alt: 26 };
  var SUN_HEADING = -0.55; // matahari rendah di barat laut
  var RINGS = [
    { x: 0,     z: -400,  alt: 330 },
    { x: -260,  z: -950,  alt: 440 },
    { x: 210,   z: -1450, alt: 560 },
    { x: -150,  z: -1950, alt: 680 },
    { x: 450,   z: -2380, alt: 770 },
    { x: 1060,  z: -2720, alt: 650 },
    { x: 1460,  z: -3320, alt: 510 },
    { x: 920,   z: -3960, alt: 430 },
    { x: 0,     z: -4320, alt: 490 },
    { x: -950,  z: -3960, alt: 440 },
    { x: -1460, z: -3260, alt: 520 },
    { x: -920,  z: -2520, alt: 640 }
  ];
  var RING_R = 72;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angDiff(a, b) {
    var d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  // RNG berbenih supaya sebaran pohon/awan/lampu desa selalu sama.
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // Ketinggian medan: kerucut vulkanik + landas pulau + terasering sawah,
  // kawah cekung di puncak, landasan diratakan. Di bawah 3 = laut.
  function terrainHeight(x, z) {
    var dx = x - VOLCANO.x, dz = z - VOLCANO.z;
    var d = Math.sqrt(dx * dx + dz * dz);
    var cone = 985 * Math.pow(Math.max(0, 1 - d / 1780), 1.28);
    var shelf = 155 * Math.exp(-Math.pow(d / 2350, 2));
    var h = cone + shelf - 42;
    h += 16 * Math.sin(x * 0.0038 + 1.7) * Math.cos(z * 0.0031 - 0.6) * clamp(h / 220, 0, 1);
    if (d < 300) h -= 275 * Math.pow(1 - d / 300, 2); // kawah
    if (h > 48 && h < 540 && d > 720) { // terasering
      var band = 44, q = Math.floor(h / band) * band + band * 0.55;
      h = lerp(h, q, 0.58);
    }
    var rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
    if (rx < 260 && rz < 560) {
      var t = clamp(1 - Math.max(rx / 260, rz / 560), 0, 1);
      h = lerp(h, RUNWAY.alt, Math.min(1, t * 1.7));
    }
    return h;
  }

  // Sebaran tetap: pohon, lampu desa pantai selatan, awan.
  var rng = mulberry(20261219);
  var trees = [], village = [], clouds = [], birds = [];
  for (var i = 0; i < 900 && trees.length < 420; i++) {
    var a = rng() * Math.PI * 2, r = 500 + rng() * 2050;
    var tx = VOLCANO.x + Math.cos(a) * r, tz = VOLCANO.z + Math.sin(a) * r;
    var th = terrainHeight(tx, tz);
    if (th > 14 && th < 560) trees.push({ x: tx, z: tz, h: th, s: 0.7 + rng() * 0.9 });
  }
  for (i = 0; i < 130; i++) {
    var vx = -520 + rng() * 1250, vz = -640 + rng() * 420;
    var vh = terrainHeight(vx, vz);
    if (vh > 6) village.push({ x: vx, z: vz, h: vh, tw: rng() * 6.28 });
  }
  for (i = 0; i < 64; i++) {
    clouds.push({
      x: -4200 + rng() * 8400, z: -7600 + rng() * 7600,
      alt: 880 + rng() * 460, s: 95 + rng() * 190, drift: 2 + rng() * 4
    });
  }
  for (i = 0; i < 9; i++) {
    birds.push({ x: -900 + rng() * 1800, z: -900 - rng() * 2400, alt: 380 + rng() * 260, ph: rng() * 6.28, sp: 9 + rng() * 7 });
  }

  // ---------- keadaan ----------
  var S = null;
  function freshState() {
    return {
      mode: 'title', // title | flying | won | lost | paused
      x: 0, z: 650, alt: 345, heading: 0, pitch: 0, bank: 0,
      speed: 56, throttle: 0.62, vs: 0,
      fuel: 100, score: 0, ringsDone: 0, time: 0,
      message: '', messageT: 0, reason: '', finalLines: [],
      stallWarnT: 0, prop: 0, frozen: false, gear: false
    };
  }
  S = freshState();

  var keys = {};
  var mouse = { active: false, x: CX, y: CY, t: -9 };
  var particles = [];
  var smoke = [];
  var clock = 0;

  function target() {
    if (S.ringsDone < RINGS.length) {
      var r = RINGS[S.ringsDone];
      return { x: r.x, z: r.z, alt: r.alt, kind: 'ring' };
    }
    return { x: RUNWAY.x, z: RUNWAY.z, alt: RUNWAY.alt, kind: 'runway' };
  }

  function startFlight() {
    var keepFrozen = S.frozen;
    S = freshState();
    S.mode = 'flying';
    S.frozen = keepFrozen;
    particles = [];
    window.SDAKAudio.unlock();
    window.SDAKAudio.click();
  }

  // Panggung deterministik untuk tangkapan layar & uji main.
  function stage(name, live) {
    S = freshState();
    S.mode = 'flying';
    S.frozen = !live;
    if (name === 'cover' || name === 'title') {
      S.x = -40; S.z = -1170; S.alt = 618;
      S.heading = Math.atan2(RINGS[3].x - S.x, -(RINGS[3].z - S.z));
      S.bank = -0.17; S.pitch = 0.05; S.speed = 58; S.throttle = 0.68;
      S.ringsDone = 3; S.score = 1650; S.fuel = 74; S.time = 71; S.vs = 2.4;
      if (name === 'title') S.mode = 'title';
    } else if (name === 'course') {
      S.x = 1170; S.z = -2840; S.alt = 565;
      S.heading = Math.atan2(RINGS[6].x - S.x, -(RINGS[6].z - S.z));
      S.bank = 0.44; S.pitch = -0.03; S.speed = 61; S.throttle = 0.72;
      S.ringsDone = 6; S.score = 3400; S.fuel = 58; S.time = 128; S.vs = -1.8;
    } else if (name === 'landing') {
      S.x = RUNWAY.x; S.z = -1060; S.alt = 94;
      S.heading = 0; S.bank = 0.02; S.pitch = -0.13; S.speed = 35; S.throttle = 0.3;
      S.ringsDone = 12; S.score = 6850; S.fuel = 36; S.time = 196; S.gear = true; S.vs = -6.4;
    }
    seedSmoke();
  }

  function seedSmoke() {
    smoke = [];
    for (var i = 0; i < 26; i++) {
      smoke.push({
        x: VOLCANO.x + i * 9, z: VOLCANO.z - i * 3,
        alt: 845 + i * 16, r: 20 + i * 5, a: 0.26 - i * 0.008
      });
    }
  }
  seedSmoke();

  // ---------- masukan ----------
  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    keys[k] = true;
    window.SDAKAudio.unlock();
    if (k === 'm') window.SDAKAudio.setMuted(!window.SDAKAudio.isMuted());
    if ((k === 'enter' || k === ' ') && S.mode === 'title') startFlight();
    else if (k === 'r' && S.mode !== 'title') startFlight();
    else if ((k === 'p' || k === 'escape') && (S.mode === 'flying' || S.mode === 'paused')) {
      S.mode = S.mode === 'paused' ? 'flying' : 'paused';
    }
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener('pointermove', function (e) {
    var r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / r.width * W;
    mouse.y = (e.clientY - r.top) / r.height * H;
    mouse.active = true; mouse.t = clock;
  });
  canvas.addEventListener('pointerdown', function () {
    window.SDAKAudio.unlock();
    if (S.mode === 'title') startFlight();
  });

  function burst(x, alt, z, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 14 + Math.random() * 34;
      particles.push({
        x: x, alt: alt, z: z,
        vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, va: (Math.random() - 0.3) * 26,
        life: 0.9 + Math.random() * 0.5, color: color
      });
    }
  }

  function endFlight(won, reason) {
    S.mode = won ? 'won' : 'lost';
    S.reason = reason;
    if (won) {
      var fuelBonus = Math.round(S.fuel) * 12;
      var timeBonus = Math.max(0, Math.round(240 - S.time)) * 8;
      S.finalLines = [
        'Ring tertembus: ' + S.ringsDone + ' / ' + RINGS.length,
        'Bonus bahan bakar: +' + fuelBonus,
        'Bonus waktu: +' + timeBonus
      ];
      S.score += fuelBonus + timeBonus;
      window.SDAKAudio.landed();
    } else {
      S.finalLines = ['Ring tertembus: ' + S.ringsDone + ' / ' + RINGS.length];
      var ground = terrainHeight(S.x, S.z);
      if (ground < 3) window.SDAKAudio.splash(); else window.SDAKAudio.crash();
      burst(S.x, S.alt + 6, S.z, '#ffb35c', 46);
    }
    window.SDAKAudio.engine(0, 0, false);
  }

  // ---------- simulasi ----------
  function update(dt) {
    clock += dt;
    S.prop += dt * (14 + S.throttle * 46);
    // Asap kawah selalu hidup, juga di layar judul.
    if (Math.random() < dt * 7) {
      smoke.push({ x: VOLCANO.x + (Math.random() - 0.5) * 60, z: VOLCANO.z + (Math.random() - 0.5) * 60, alt: 845, r: 24, a: 0.34 });
    }
    for (var i = smoke.length - 1; i >= 0; i--) {
      var p = smoke[i];
      p.alt += dt * 26; p.x += dt * 17; p.r += dt * 9; p.a -= dt * 0.016;
      if (p.a <= 0) smoke.splice(i, 1);
    }
    for (i = particles.length - 1; i >= 0; i--) {
      var q = particles[i];
      q.x += q.vx * dt; q.z += q.vz * dt; q.alt += q.va * dt; q.va -= dt * 22;
      q.life -= dt;
      if (q.life <= 0) particles.splice(i, 1);
    }
    clouds.forEach(function (c) { c.x += c.drift * dt; if (c.x > 4600) c.x = -4600; });
    birds.forEach(function (b) {
      b.x += b.sp * dt; b.ph += dt * 7;
      if (b.x > 2200) { b.x = -2200; }
    });

    if (S.mode === 'title') {
      S.bank = Math.sin(clock * 0.5) * 0.1 - 0.08;
      S.pitch = 0.04 + Math.sin(clock * 0.7) * 0.02;
      return;
    }
    if (S.mode !== 'flying' || S.frozen) return;

    S.time += dt;
    // Kemudi: papan ketik menang; mouse aktif bila baru digerakkan.
    var bankTarget = 0, pitchTarget = 0, kb = false;
    if (keys['arrowleft'] || keys['a']) { bankTarget = -0.78; kb = true; }
    if (keys['arrowright'] || keys['d']) { bankTarget = 0.78; kb = true; }
    if (keys['arrowup']) { pitchTarget = 0.4; kb = true; }
    if (keys['arrowdown']) { pitchTarget = -0.38; kb = true; }
    if (!kb && mouse.active && clock - mouse.t < 4) {
      bankTarget = clamp((mouse.x - CX) / 430, -1, 1) * 0.78;
      pitchTarget = clamp((CY - mouse.y) / 330, -1, 1) * 0.4;
    }
    S.bank += (bankTarget - S.bank) * Math.min(1, dt * 3.4);
    S.pitch += (pitchTarget - S.pitch) * Math.min(1, dt * 2.8);
    if (keys['w'] || keys['shift']) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
    if (keys['s'] || keys['control']) S.throttle = clamp(S.throttle - dt * 0.55, 0, 1);

    if (S.fuel > 0) S.fuel = Math.max(0, S.fuel - dt * (0.42 + S.throttle * 0.52));
    var effThrottle = S.fuel > 0 ? S.throttle : 0;
    var targetSpeed = 17 + effThrottle * 63 - Math.sin(S.pitch) * 26;
    S.speed += (targetSpeed - S.speed) * Math.min(1, dt * 0.55);
    S.speed = clamp(S.speed, 9, 86);

    S.heading += S.bank * 0.52 * dt * clamp(S.speed / 46, 0.45, 1.25);
    var stall = S.speed < 25;
    S.vs = Math.sin(S.pitch) * S.speed * 0.84 - (stall ? (25 - S.speed) * 0.85 : 0);
    S.alt += S.vs * dt;
    if (S.alt > 1280) { S.alt = 1280; S.vs = Math.min(S.vs, 0); }
    S.x += Math.sin(S.heading) * S.speed * dt;
    S.z += -Math.cos(S.heading) * S.speed * dt;
    S.gear = S.ringsDone >= RINGS.length && S.alt < 240 && S.speed < 46;
    if (S.messageT > 0) S.messageT -= dt;

    if (stall) {
      S.stallWarnT -= dt;
      if (S.stallWarnT <= 0) { window.SDAKAudio.stall(); S.stallWarnT = 1.1; }
    }
    window.SDAKAudio.engine(effThrottle, S.speed, true);

    // Ring berikutnya.
    if (S.ringsDone < RINGS.length) {
      var r = RINGS[S.ringsDone];
      var dx = S.x - r.x, dz = S.z - r.z, da = S.alt - r.alt;
      var dist = Math.sqrt(dx * dx + dz * dz + da * da);
      if (dist < RING_R - 4) {
        var perfect = dist < 27;
        S.ringsDone++;
        S.score += perfect ? 800 : 500;
        S.fuel = Math.min(100, S.fuel + 5);
        S.message = perfect ? 'RING SEMPURNA! +800' : 'RING ' + S.ringsDone + ' TERTEMBUS! +500';
        S.messageT = 2.2;
        burst(r.x, r.alt, r.z, perfect ? '#ffe066' : '#7df9ff', perfect ? 42 : 28);
        window.SDAKAudio.ring(perfect);
        if (S.ringsDone >= RINGS.length) {
          S.message = 'SEMUA RING SELESAI — MENDARAT DI PANTAI TIMUR!';
          S.messageT = 3.4;
        }
      }
    }

    // Sentuh tanah / air.
    var ground = terrainHeight(S.x, S.z);
    var groundAlt = Math.max(ground, 0);
    if (S.alt <= groundAlt + 3) {
      var onRunway = Math.abs(S.x - RUNWAY.x) < RUNWAY.wid / 2 + 8 &&
                     Math.abs(S.z - RUNWAY.z) < RUNWAY.len / 2;
      var axisDiff = Math.min(Math.abs(angDiff(S.heading, 0)), Math.abs(angDiff(S.heading, Math.PI)));
      if (onRunway && S.ringsDone >= RINGS.length && S.speed < 45 &&
          Math.abs(S.vs) < 11.5 && axisDiff < 0.62 && Math.abs(S.bank) < 0.4) {
        S.alt = RUNWAY.alt + 3;
        endFlight(true, 'Mendarat mulus di landasan pantai timur.');
      } else if (onRunway && S.ringsDone < RINGS.length && S.speed < 45 && Math.abs(S.vs) < 11.5) {
        endFlight(false, 'Mendarat terlalu cepat — ring belum selesai semua.');
      } else if (ground < 3) {
        endFlight(false, 'Pesawat menyentuh laut. Terbanglah lebih tinggi.');
      } else {
        endFlight(false, 'Pesawat menghantam lereng. Jaga ketinggianmu.');
      }
    }
    var dc = Math.sqrt(Math.pow(S.x - VOLCANO.x, 2) + Math.pow(S.z - VOLCANO.z, 2));
    if (dc > 6800) {
      S.message = 'TERLALU JAUH DARI PULAU — PUTAR BALIK!';
      S.messageT = 0.4;
    }
  }

  // ---------- proyeksi ----------
  var cam = { fx: 0, fz: -1, rx: 1, rz: 0, cosP: 1, sinP: 0, roll: 0 };
  function setupCam() {
    cam.fx = Math.sin(S.heading); cam.fz = -Math.cos(S.heading);
    cam.rx = Math.cos(S.heading); cam.rz = Math.sin(S.heading);
    var vp = S.pitch * 0.55 - 0.05;
    cam.cosP = Math.cos(vp); cam.sinP = Math.sin(vp);
    cam.roll = -S.bank * 0.58;
  }
  // Titik dunia -> layar. Mengembalikan null bila di belakang kamera.
  function project(x, alt, z) {
    var dx = x - S.x, dz = z - S.z, dy = alt - (S.alt + 14);
    var cx = dx * cam.rx + dz * cam.rz;
    var cz = dx * cam.fx + dz * cam.fz;
    var y2 = dy * cam.cosP - cz * cam.sinP;
    var z2 = dy * cam.sinP + cz * cam.cosP;
    if (z2 < 24) return null;
    var sx = CX + FOCAL * cx / z2;
    var sy = CY - FOCAL * y2 / z2;
    var ox = sx - CX, oy = sy - CY;
    var cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    return { x: CX + ox * cr - oy * sr, y: CY + ox * sr + oy * cr, d: z2, s: FOCAL / z2 };
  }

  function mixColor(c1, c2, t) {
    return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
  }
  function css(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a == null ? 1 : a) + ')'; }
  var HAZE = [252, 154, 96];

  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#241243');
    g.addColorStop(0.34, '#5b2560');
    g.addColorStop(0.52, '#b23a5e');
    g.addColorStop(0.63, '#f2703f');
    g.addColorStop(0.72, '#ffb35c');
    g.addColorStop(1, '#7a3b4f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Bintang tipis di langit atas.
    ctx.fillStyle = 'rgba(255,240,220,0.55)';
    var sr = mulberry(77);
    for (var i = 0; i < 70; i++) {
      var sx = sr() * W, sy = sr() * 190;
      ctx.globalAlpha = 0.16 + sr() * 0.4;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;

    // Matahari rendah mengikuti azimutnya relatif arah hadap.
    var rel = angDiff(SUN_HEADING, S.heading);
    if (Math.abs(rel) < 1.35) {
      var sunX = CX + Math.tan(rel) * FOCAL;
      var sunY = CY + 96 - S.pitch * 190 + Math.sin(cam.roll) * (sunX - CX) * 0.6;
      var glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 340);
      glow.addColorStop(0, 'rgba(255,236,180,0.95)');
      glow.addColorStop(0.18, 'rgba(255,180,90,0.55)');
      glow.addColorStop(1, 'rgba(255,120,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunX - 350, sunY - 350, 700, 700);
      ctx.beginPath();
      ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3c4';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,160,70,0.35)';
      ctx.fill();
    }
  }

  function terrainColor(h, slope, d, x, z, shade) {
    var c;
    if (h < 3) {
      // Laut senja: ungu-teal, kilau matahari di petak tertentu.
      c = mixColor([30, 74, 104], [84, 62, 110], clamp(d / 3400, 0, 1));
      var hash = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      if (hash > 0.93) c = mixColor(c, [255, 190, 110], 0.30);
    } else if (h < 16) c = [232, 190, 130];               // pasir
    else if (h < 130) c = mixColor([74, 148, 72], [120, 178, 84], h / 130);
    else if (h < 540) {                                    // teras sawah
      var bandIdx = Math.floor(h / 44) % 3;
      c = [[74, 156, 70], [152, 196, 84], [52, 130, 92]][bandIdx];
      if (slope > 0.55) c = mixColor(c, [110, 92, 70], 0.5);
    }
    else if (h < 760) c = mixColor([96, 110, 66], [122, 96, 78], (h - 540) / 220);
    else c = mixColor([128, 100, 84], [86, 66, 70], clamp((h - 760) / 180, 0, 1));
    // Sisi menghadap matahari lebih hangat.
    var warm = clamp(0.5 - slope * 0.35, 0, 1);
    c = mixColor(c, [255, 150, 84], warm * 0.16);
    if (h >= 3 && shade) c = [clamp(c[0] * shade, 0, 255), clamp(c[1] * shade, 0, 255), clamp(c[2] * shade, 0, 255)];
    // Kabut senja menurut jarak.
    var fog = clamp((d - 900) / 3600, 0, 0.82) * (h < 3 ? 0.5 : 1);
    return css(mixColor(c, HAZE, fog));
  }

  function drawTerrain() {
    var step = 165, range = 3100;
    var x0 = Math.floor((S.x - range) / step) * step;
    var z0 = Math.floor((S.z - range) / step) * step;
    var n = Math.ceil(range * 2 / step);
    var heights = [], pts = [];
    var ix, iz;
    for (iz = 0; iz <= n; iz++) {
      heights.push([]); pts.push([]);
      for (ix = 0; ix <= n; ix++) {
        var wx = x0 + ix * step, wz = z0 + iz * step;
        var h = terrainHeight(wx, wz);
        heights[iz].push(h);
        pts[iz].push(project(wx, Math.max(h, 0), wz));
      }
    }
    var quads = [];
    for (iz = 0; iz < n; iz++) {
      for (ix = 0; ix < n; ix++) {
        var a = pts[iz][ix], b = pts[iz][ix + 1], c = pts[iz + 1][ix + 1], d = pts[iz + 1][ix];
        if (!a || !b || !c || !d) continue;
        var depth = (a.d + b.d + c.d + d.d) / 4;
        if (depth > 4600) continue;
        var hs = [heights[iz][ix], heights[iz][ix + 1], heights[iz + 1][ix + 1], heights[iz + 1][ix]];
        var hAvg = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
        var slope = (Math.max.apply(null, hs) - Math.min.apply(null, hs)) / step;
        var gx = ((hs[1] + hs[2]) - (hs[0] + hs[3])) / (2 * step);
        var gz = ((hs[3] + hs[2]) - (hs[0] + hs[1])) / (2 * step);
        quads.push({ a: a, b: b, c: c, d: d, depth: depth, h: hAvg, slope: slope, shade: clamp(0.92 - gx * 0.55 + gz * 0.3, 0.62, 1.18), x: x0 + ix * step, z: z0 + iz * step });
      }
    }
    quads.sort(function (p, q) { return q.depth - p.depth; });
    for (var i = 0; i < quads.length; i++) {
      var qd = quads[i];
      ctx.beginPath();
      ctx.moveTo(qd.a.x, qd.a.y);
      ctx.lineTo(qd.b.x, qd.b.y);
      ctx.lineTo(qd.c.x, qd.c.y);
      ctx.lineTo(qd.d.x, qd.d.y);
      ctx.closePath();
      ctx.fillStyle = terrainColor(qd.h, qd.slope, qd.depth, qd.x, qd.z, qd.shade);
      ctx.fill();
    }
    // Cahaya lava di kawah.
    var lava = project(VOLCANO.x, 848, VOLCANO.z);
    if (lava && lava.d < 4200) {
      var lr = Math.max(6, 120 * lava.s);
      var lg = ctx.createRadialGradient(lava.x, lava.y, 1, lava.x, lava.y, lr * 2.4);
      lg.addColorStop(0, 'rgba(255,220,140,0.95)');
      lg.addColorStop(0.35, 'rgba(255,110,40,0.65)');
      lg.addColorStop(1, 'rgba(255,80,30,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(lava.x, lava.y, lr * 2.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawRunway() {
    var hw = RUNWAY.wid / 2, hl = RUNWAY.len / 2;
    var corners = [
      project(RUNWAY.x - hw, RUNWAY.alt + 1, RUNWAY.z - hl),
      project(RUNWAY.x + hw, RUNWAY.alt + 1, RUNWAY.z - hl),
      project(RUNWAY.x + hw, RUNWAY.alt + 1, RUNWAY.z + hl),
      project(RUNWAY.x - hw, RUNWAY.alt + 1, RUNWAY.z + hl)
    ];
    if (corners.some(function (p) { return !p; })) return;
    ctx.beginPath();
    corners.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
    ctx.closePath();
    ctx.fillStyle = '#3d3a4a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,210,0.9)';
    ctx.lineWidth = Math.max(1.5, corners[3].s * 3);
    ctx.stroke();
    // Garis tengah putus-putus + lampu tepi.
    ctx.fillStyle = '#fff6dd';
    for (var i = 0; i < 12; i++) {
      var z = RUNWAY.z - hl + 34 + i * (RUNWAY.len - 68) / 11;
      var p = project(RUNWAY.x, RUNWAY.alt + 2, z);
      if (!p) continue;
      var w = Math.max(1.5, 4.5 * p.s), len = Math.max(3, 26 * p.s);
      ctx.fillRect(p.x - w / 2, p.y - len / 2, w, len);
    }
    var active = S.ringsDone >= RINGS.length;
    for (i = 0; i <= 10; i++) {
      var zz = RUNWAY.z - hl + i * RUNWAY.len / 10;
      [-hw - 7, hw + 7].forEach(function (off) {
        var lp = project(RUNWAY.x + off, RUNWAY.alt + 3, zz);
        if (!lp) return;
        var blink = active && Math.sin(clock * 5 + i) > 0;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, Math.max(2, 4.5 * lp.s), 0, Math.PI * 2);
        ctx.fillStyle = blink ? '#aef29a' : '#ffe9a8';
        ctx.fill();
      });
    }
  }

  function drawScatter() {
    var items = [];
    trees.forEach(function (t) {
      var p = project(t.x, t.h, t.z);
      if (p && p.d < 2600) items.push({ p: p, kind: 'tree', s: t.s });
    });
    village.forEach(function (v) {
      var p = project(v.x, v.h + 7, v.z);
      if (p && p.d < 3200) items.push({ p: p, kind: 'lamp', tw: v.tw });
    });
    items.sort(function (a, b) { return b.p.d - a.p.d; });
    items.forEach(function (it) {
      if (it.kind === 'tree') {
        var h = clamp(26 * it.p.s * it.s, 2, 30), w = h * 0.42;
        ctx.beginPath();
        ctx.moveTo(it.p.x, it.p.y - h);
        ctx.lineTo(it.p.x - w, it.p.y);
        ctx.lineTo(it.p.x + w, it.p.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(34,84,48,0.92)';
        ctx.fill();
      } else {
        var r = clamp(3.4 * it.p.s, 1.4, 5) * (0.85 + 0.3 * Math.sin(clock * 3 + it.tw));
        ctx.beginPath(); ctx.arc(it.p.x, it.p.y, r * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,190,90,0.22)'; ctx.fill();
        ctx.beginPath(); ctx.arc(it.p.x, it.p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd98a'; ctx.fill();
      }
    });
  }

  function drawCloudsAndSmoke() {
    var puffs = [];
    clouds.forEach(function (c) {
      var p = project(c.x, c.alt, c.z);
      if (p && p.d < 5200) puffs.push({ p: p, r: c.s * p.s, kind: 'cloud' });
    });
    smoke.forEach(function (s) {
      var p = project(s.x, s.alt, s.z);
      if (p) puffs.push({ p: p, r: s.r * p.s, kind: 'smoke', a: s.a });
    });
    puffs.sort(function (a, b) { return b.p.d - a.p.d; });
    puffs.forEach(function (pf) {
      if (pf.r < 3) return;
      if (pf.kind === 'cloud') {
        ctx.fillStyle = 'rgba(255,170,150,0.20)';
        [[0, 0, 1], [-0.62, 0.16, 0.66], [0.62, 0.14, 0.72], [0.1, -0.3, 0.6]].forEach(function (o) {
          ctx.beginPath();
          ctx.ellipse(pf.p.x + o[0] * pf.r, pf.p.y + o[1] * pf.r * 0.42, pf.r * o[2], pf.r * o[2] * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.fillStyle = 'rgba(255,220,190,0.18)';
        ctx.beginPath();
        ctx.ellipse(pf.p.x, pf.p.y - pf.r * 0.14, pf.r * 0.78, pf.r * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(pf.p.x, pf.p.y, pf.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(150,116,140,' + Math.max(0, pf.a) + ')';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pf.p.x - pf.r * 0.25, pf.p.y - pf.r * 0.3, pf.r * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(214,150,140,' + Math.max(0, pf.a * 0.55) + ')';
        ctx.fill();
      }
    });
    // Burung pulang: siluet V kecil mengepak.
    ctx.strokeStyle = 'rgba(40,22,44,0.85)';
    ctx.lineWidth = 2.4;
    birds.forEach(function (b) {
      var p = project(b.x, b.alt + Math.sin(b.ph) * 4, b.z);
      if (!p || p.d > 2400) return;
      var w = clamp(15 * p.s, 3, 17), flap = Math.sin(b.ph) * w * 0.55;
      ctx.beginPath();
      ctx.moveTo(p.x - w, p.y - flap);
      ctx.quadraticCurveTo(p.x - w * 0.4, p.y + 2, p.x, p.y);
      ctx.quadraticCurveTo(p.x + w * 0.4, p.y + 2, p.x + w, p.y - flap);
      ctx.stroke();
    });
  }

  function drawRings() {
    var list = RINGS.map(function (r, i) {
      return { r: r, i: i, p: project(r.x, r.alt, r.z) };
    }).filter(function (o) { return o.p && o.p.d < 4600 && o.i >= S.ringsDone - 1 && o.i <= S.ringsDone + 4; });
    list.sort(function (a, b) { return b.p.d - a.p.d; });
    list.forEach(function (o) {
      var done = o.i < S.ringsDone;
      var next = o.i === S.ringsDone;
      var radius = RING_R * o.p.s;
      if (radius < 3) return;
      var pulse = next ? 1 + Math.sin(clock * 4.2) * 0.045 : 1;
      radius *= pulse;
      // Tiang cahaya penanda ring berikutnya.
      if (next) {
        var grad = ctx.createLinearGradient(o.p.x, o.p.y - radius * 2.6, o.p.x, o.p.y + radius);
        grad.addColorStop(0, 'rgba(255,224,102,0)');
        grad.addColorStop(1, 'rgba(255,224,102,0.30)');
        ctx.fillStyle = grad;
        ctx.fillRect(o.p.x - radius * 0.16, o.p.y - radius * 2.6, radius * 0.32, radius * 3.6);
      }
      ctx.beginPath();
      ctx.arc(o.p.x, o.p.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = done ? 'rgba(140,255,170,0.4)'
        : next ? 'rgba(255,224,102,0.98)' : 'rgba(125,249,255,0.62)';
      ctx.lineWidth = clamp(radius * 0.13, 2.5, 17);
      ctx.shadowColor = done ? '#8cffaa' : next ? '#ffe066' : '#7df9ff';
      ctx.shadowBlur = next ? 30 : 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(o.p.x, o.p.y, radius * 0.86, 0, Math.PI * 2);
      ctx.strokeStyle = done ? 'rgba(140,255,170,0.25)' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = clamp(radius * 0.045, 1.2, 6);
      ctx.stroke();
      // Lampu keliling ring.
      for (var k = 0; k < 10; k++) {
        var a = k / 10 * Math.PI * 2 + clock * (next ? 0.7 : 0.15);
        ctx.beginPath();
        ctx.arc(o.p.x + Math.cos(a) * radius, o.p.y + Math.sin(a) * radius,
          clamp(radius * 0.055, 1.6, 7), 0, Math.PI * 2);
        ctx.fillStyle = next ? '#fff6c9' : 'rgba(220,255,255,0.85)';
        ctx.fill();
      }
      if (next && radius > 26) {
        ctx.font = '800 ' + Math.round(clamp(radius * 0.34, 17, 40)) + 'px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff3c4';
        ctx.fillText(String(o.i + 1), o.p.x, o.p.y - radius - 14);
      }
    });
    // Partikel ledakan ring / tabrakan.
    particles.forEach(function (q) {
      var p = project(q.x, q.alt, q.z);
      if (!p) return;
      ctx.globalAlpha = clamp(q.life, 0, 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(5 * p.s, 2, 9), 0, Math.PI * 2);
      ctx.fillStyle = q.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  // ---------- pesawat (pandangan kejar, besar di bingkai) ----------
  function drawPlane() {
    var bob = Math.sin(clock * 2.1) * 4;
    var px = CX + S.bank * 46;
    var py = 470 + bob - S.pitch * 54;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(S.bank * 0.92);
    var sc = 1 + clamp((S.speed - 56) * 0.0012, -0.03, 0.04);
    ctx.scale(sc, sc);

    // Cakram baling-baling di hidung, terlihat mengelilingi badan.
    ctx.save();
    ctx.translate(0, -66);
    ctx.beginPath(); ctx.arc(0, 0, 122, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,230,200,0.10)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,215,0.34)'; ctx.lineWidth = 3; ctx.stroke();
    for (var b = 0; b < 3; b++) {
      var a = S.prop + b * Math.PI * 2 / 3;
      ctx.save(); ctx.rotate(a);
      var bg = ctx.createLinearGradient(0, 0, 0, -120);
      bg.addColorStop(0, 'rgba(60,40,50,0)');
      bg.addColorStop(0.55, 'rgba(60,40,50,0.42)');
      bg.addColorStop(1, 'rgba(255,214,150,0.55)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(0, -66, 13, 56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Sayap utama: merah, ujung krem, roundel, garis aileron.
    function wing(side) {
      var wg = ctx.createLinearGradient(0, -16, 0, 58);
      wg.addColorStop(0, '#e8483a');
      wg.addColorStop(0.55, '#c22e2c');
      wg.addColorStop(1, '#8c1f28');
      ctx.beginPath();
      ctx.moveTo(side * 26, -14);
      ctx.quadraticCurveTo(side * 190, -6, side * 322, 30);
      ctx.quadraticCurveTo(side * 330, 44, side * 312, 52);
      ctx.quadraticCurveTo(side * 180, 44, side * 30, 40);
      ctx.closePath();
      ctx.fillStyle = wg; ctx.fill();
      ctx.strokeStyle = 'rgba(70,14,20,0.65)'; ctx.lineWidth = 2.5; ctx.stroke();
      // Ujung sayap krem.
      ctx.beginPath();
      ctx.moveTo(side * 258, 12);
      ctx.quadraticCurveTo(side * 322, 30, side * 312, 52);
      ctx.quadraticCurveTo(side * 282, 50, side * 252, 44);
      ctx.closePath();
      ctx.fillStyle = '#fff1d6'; ctx.fill();
      // Roundel.
      ctx.beginPath(); ctx.arc(side * 196, 22, 27, 0, Math.PI * 2);
      ctx.fillStyle = '#fff1d6'; ctx.fill();
      ctx.beginPath(); ctx.arc(side * 196, 22, 19, 0, Math.PI * 2);
      ctx.fillStyle = '#2a6db0'; ctx.fill();
      ctx.beginPath(); ctx.arc(side * 196, 22, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#e8483a'; ctx.fill();
      // Garis aileron + lampu navigasi.
      ctx.beginPath();
      ctx.moveTo(side * 120, 40); ctx.quadraticCurveTo(side * 220, 42, side * 306, 50);
      ctx.strokeStyle = 'rgba(80,16,22,0.55)'; ctx.lineWidth = 2; ctx.stroke();
      var blink = Math.sin(clock * 6) > 0.2;
      ctx.beginPath(); ctx.arc(side * 320, 42, blink ? 8 : 5, 0, Math.PI * 2);
      ctx.fillStyle = side < 0 ? '#ff5a4e' : '#5aff8a';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = blink ? 18 : 4;
      ctx.fill(); ctx.shadowBlur = 0;
    }
    wing(-1); wing(1);

    // Roda pendaratan saat pendekatan.
    if (S.gear) {
      [-1, 1].forEach(function (side) {
        ctx.strokeStyle = '#4a3a44'; ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(side * 96, 34); ctx.lineTo(side * 112, 96);
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(side * 114, 108, 17, 23, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#241c26'; ctx.fill();
        ctx.beginPath(); ctx.arc(side * 114, 108, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#d9c9a8'; ctx.fill();
      });
    }

    // Sayap ekor mendatar.
    [-1, 1].forEach(function (side) {
      ctx.beginPath();
      ctx.moveTo(side * 10, 96);
      ctx.quadraticCurveTo(side * 84, 92, side * 134, 112);
      ctx.quadraticCurveTo(side * 138, 124, side * 122, 127);
      ctx.quadraticCurveTo(side * 62, 122, side * 12, 122);
      ctx.closePath();
      ctx.fillStyle = '#c22e2c'; ctx.fill();
      ctx.strokeStyle = 'rgba(70,14,20,0.6)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(side * 96, 103);
      ctx.quadraticCurveTo(side * 134, 112, side * 122, 127);
      ctx.quadraticCurveTo(side * 104, 124, side * 94, 121);
      ctx.closePath();
      ctx.fillStyle = '#fff1d6'; ctx.fill();
    });

    // Badan: dari ekor sempit ke kabin lebar lalu hidung.
    var bodyG = ctx.createLinearGradient(-58, 0, 58, 0);
    bodyG.addColorStop(0, '#8c1f28');
    bodyG.addColorStop(0.32, '#d63a2f');
    bodyG.addColorStop(0.52, '#f0563f');
    bodyG.addColorStop(0.74, '#c22e2c');
    bodyG.addColorStop(1, '#7c1a24');
    ctx.beginPath();
    ctx.moveTo(0, -96);
    ctx.quadraticCurveTo(46, -92, 54, -52);
    ctx.quadraticCurveTo(58, -6, 42, 44);
    ctx.quadraticCurveTo(30, 92, 15, 126);
    ctx.quadraticCurveTo(0, 136, -15, 126);
    ctx.quadraticCurveTo(-30, 92, -42, 44);
    ctx.quadraticCurveTo(-58, -6, -54, -52);
    ctx.quadraticCurveTo(-46, -92, 0, -96);
    ctx.closePath();
    ctx.fillStyle = bodyG; ctx.fill();
    ctx.strokeStyle = 'rgba(70,14,20,0.65)'; ctx.lineWidth = 2.5; ctx.stroke();

    // Garis krem di sisi badan.
    [-1, 1].forEach(function (side) {
      ctx.beginPath();
      ctx.moveTo(side * 50, -44);
      ctx.quadraticCurveTo(side * 52, 6, side * 36, 58);
      ctx.quadraticCurveTo(side * 28, 52, side * 42, 2);
      ctx.quadraticCurveTo(side * 44, -34, side * 42, -46);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,241,214,0.92)'; ctx.fill();
    });

    // Sirip tegak + kemudi krem bergaris.
    var fg = ctx.createLinearGradient(-18, 0, 18, 0);
    fg.addColorStop(0, '#a8262c'); fg.addColorStop(0.5, '#e8483a'); fg.addColorStop(1, '#8c1f28');
    ctx.beginPath();
    ctx.moveTo(-17, 118);
    ctx.quadraticCurveTo(-20, 30, -7, -44);
    ctx.quadraticCurveTo(0, -58, 8, -44);
    ctx.quadraticCurveTo(20, 30, 17, 118);
    ctx.closePath();
    ctx.fillStyle = fg; ctx.fill();
    ctx.strokeStyle = 'rgba(70,14,20,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#fff1d6';
    ctx.fillRect(-18, 58, 36, 17);
    ctx.fillRect(-18, 88, 36, 10);
    ctx.restore();

    // Kap mesin + lubang knalpot.
    ctx.beginPath(); ctx.ellipse(0, -72, 40, 30, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fff1d6'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,50,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    [-1, 1].forEach(function (side) {
      ctx.beginPath(); ctx.ellipse(side * 30, -58, 8, 12, side * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = '#3a2a30'; ctx.fill();
    });
    ctx.beginPath(); ctx.arc(0, -80, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#e8b34b'; ctx.fill();

    // Kanopi kaca berkilau senja + siluet pilot.
    var cg = ctx.createLinearGradient(-34, -64, 34, 6);
    cg.addColorStop(0, '#ffe2ae');
    cg.addColorStop(0.4, '#7fb6d9');
    cg.addColorStop(1, '#2c4a72');
    ctx.beginPath();
    ctx.moveTo(0, -62);
    ctx.quadraticCurveTo(34, -56, 36, -22);
    ctx.quadraticCurveTo(34, 10, 0, 16);
    ctx.quadraticCurveTo(-34, 10, -36, -22);
    ctx.quadraticCurveTo(-34, -56, 0, -62);
    ctx.closePath();
    ctx.fillStyle = cg; ctx.fill();
    ctx.strokeStyle = 'rgba(30,30,54,0.75)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -24, 13, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(42,28,36,0.88)'; ctx.fill(); // kepala pilot
    ctx.beginPath(); ctx.ellipse(0, 2, 17, 13, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(42,28,36,0.8)'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-24, -48); ctx.quadraticCurveTo(-8, -58, 12, -54);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.stroke(); ctx.lineCap = 'butt';
    // Bingkai kanopi.
    ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(0, 16);
    ctx.strokeStyle = 'rgba(30,30,54,0.55)'; ctx.lineWidth = 3; ctx.stroke();

    // Lampu ekor putih berkedip.
    if (Math.sin(clock * 6) > 0.55) {
      ctx.beginPath(); ctx.arc(0, 130, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16;
      ctx.fill(); ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  // ---------- HUD ----------
  function panel(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = 'rgba(26,14,38,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,178,92,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  function fmtTime(t) {
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function drawHUD() {
    var altFt = Math.round(S.alt * 3.281);
    var spdKt = Math.round(S.speed * 1.944);
    var hdg = Math.round(((S.heading * 180 / Math.PI) % 360 + 360) % 360);
    ctx.textAlign = 'left';

    // Kiri atas: skor, ring, waktu.
    panel(18, 16, 252, 118, 14);
    ctx.fillStyle = '#ffcf8a';
    ctx.font = '700 16px "Segoe UI", sans-serif';
    ctx.fillText('SKOR', 36, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 40px "Segoe UI", sans-serif';
    ctx.fillText(S.score.toLocaleString('id-ID'), 34, 86);
    ctx.font = '700 19px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffe066';
    ctx.fillText('◯ RING ' + S.ringsDone + ' / ' + RINGS.length, 36, 118);
    ctx.fillStyle = '#ffd9ae';
    ctx.textAlign = 'right';
    ctx.fillText(fmtTime(S.time), 254, 118);
    ctx.textAlign = 'left';

    // Pita kompas tengah atas.
    panel(452, 16, 376, 58, 14);
    var names = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
    ctx.save();
    ctx.beginPath(); ctx.rect(462, 20, 356, 50); ctx.clip();
    for (var dAbs = Math.floor((hdg - 62) / 15) * 15; dAbs <= hdg + 62; dAbs += 15) {
      var deg = ((dAbs % 360) + 360) % 360;
      var d = dAbs - hdg;
      var x = CX + d * 3.1;
      ctx.strokeStyle = 'rgba(255,217,174,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, 58); ctx.lineTo(x, deg % 45 === 0 ? 44 : 52); ctx.stroke();
      if (deg % 45 === 0) {
        ctx.fillStyle = deg === 0 ? '#ffe066' : '#ffffff';
        ctx.font = '800 20px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(names[deg / 45], x, 42);
      }
    }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(CX - 9, 76); ctx.lineTo(CX + 9, 76); ctx.lineTo(CX, 88); ctx.closePath();
    ctx.fillStyle = '#ffe066'; ctx.fill();
    ctx.font = '800 17px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(hdg).padStart(3, '0') + '°', CX, 108);
    ctx.textAlign = 'left';

    // Tujuan + panah penunjuk.
    var t = target();
    var tdx = t.x - S.x, tdz = t.z - S.z;
    var tDist = Math.round(Math.sqrt(tdx * tdx + tdz * tdz));
    var tBearing = Math.atan2(tdx, -tdz);
    var rel = angDiff(tBearing, S.heading);
    panel(1010, 16, 252, 118, 14);
    ctx.fillStyle = '#ffcf8a';
    ctx.font = '700 16px "Segoe UI", sans-serif';
    ctx.fillText(t.kind === 'ring' ? 'RING BERIKUTNYA' : 'LANDASAN', 1028, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px "Segoe UI", sans-serif';
    ctx.fillText(tDist.toLocaleString('id-ID') + ' m', 1026, 86);
    ctx.save();
    ctx.translate(1052, 112);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(0, 3); ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fillStyle = '#ffe066'; ctx.fill();
    ctx.restore();
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd9ae';
    ctx.fillText(t.kind === 'ring' ? 'Ring ' + (S.ringsDone + 1) + ' dari ' + RINGS.length : 'Pantai timur', 1076, 119);

    // Kiri bawah: ketinggian.
    panel(18, 586, 238, 118, 14);
    ctx.fillStyle = '#ffcf8a';
    ctx.font = '700 16px "Segoe UI", sans-serif';
    ctx.fillText('KETINGGIAN', 36, 614);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Segoe UI", sans-serif';
    ctx.fillText(altFt.toLocaleString('id-ID'), 34, 660);
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd9ae';
    ctx.fillText('kaki · ' + (S.vs >= 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(S.vs * 197)).toLocaleString('id-ID') + ' fpm', 36, 690);

    // Kanan bawah: kecepatan + gas.
    panel(1024, 586, 238, 118, 14);
    ctx.fillStyle = '#ffcf8a';
    ctx.font = '700 16px "Segoe UI", sans-serif';
    ctx.fillText('KECEPATAN', 1042, 614);
    ctx.fillStyle = S.speed < 25 ? '#ff7a5c' : '#ffffff';
    ctx.font = '800 44px "Segoe UI", sans-serif';
    ctx.fillText(String(spdKt), 1040, 660);
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd9ae';
    ctx.fillText('knot', 1132, 660);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(1042, 680, 200, 12);
    ctx.fillStyle = '#ffb35c';
    ctx.fillRect(1042, 680, 200 * S.throttle, 12);
    ctx.font = '700 14px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffe9d2';
    ctx.fillText('GAS ' + Math.round(S.throttle * 100) + '%', 1042, 672);

    // Tengah bawah: horizon buatan + bahan bakar.
    panel(506, 600, 268, 104, 14);
    ctx.save();
    ctx.beginPath(); ctx.arc(566, 652, 38, 0, Math.PI * 2); ctx.clip();
    ctx.translate(566, 652);
    ctx.rotate(-S.bank);
    var pitchPx = clamp(S.pitch * 62, -30, 30);
    ctx.fillStyle = '#3f7fbf'; ctx.fillRect(-60, -60 + pitchPx, 120, 60);
    ctx.fillStyle = '#a86a38'; ctx.fillRect(-60, pitchPx, 120, 60);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-60, pitchPx - 1.5, 120, 3);
    ctx.restore();
    ctx.beginPath(); ctx.arc(566, 652, 38, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,217,174,0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(538, 652); ctx.lineTo(556, 652); ctx.lineTo(566, 660);
    ctx.lineTo(576, 652); ctx.lineTo(594, 652);
    ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = '#ffcf8a';
    ctx.font = '700 15px "Segoe UI", sans-serif';
    ctx.fillText('BAHAN BAKAR', 622, 632);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(622, 642, 134, 16);
    ctx.fillStyle = S.fuel < 22 ? '#ff5a4e' : S.fuel < 45 ? '#ffb35c' : '#8ce86a';
    ctx.fillRect(622, 642, 134 * clamp(S.fuel / 100, 0, 1), 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 19px "Segoe UI", sans-serif';
    ctx.fillText(Math.round(S.fuel) + '%', 622, 686);

    // Pesan & peringatan.
    ctx.textAlign = 'center';
    if (S.messageT > 0 && S.message) {
      ctx.font = '800 34px "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(26,14,38,0.66)';
      var mw = ctx.measureText(S.message).width + 44;
      panel(CX - mw / 2, 122, mw, 54, 14);
      ctx.fillStyle = '#ffe066';
      ctx.fillText(S.message, CX, 159);
    }
    var warn = '';
    var ground = Math.max(terrainHeight(S.x, S.z), 0);
    if (S.mode === 'flying' && S.speed < 25) warn = '⚠ STALL — TAMBAH GAS / TURUNKAN HIDUNG';
    else if (S.mode === 'flying' && S.fuel <= 0) warn = '⚠ BAHAN BAKAR HABIS — MELUNCUR KE LANDASAN';
    else if (S.mode === 'flying' && !S.gear && S.alt - ground < 85 && S.vs < -4) warn = '⚠ MENDEKATI TANAH';
    else if (S.mode === 'flying' && S.fuel < 20) warn = '⚠ BAHAN BAKAR MENIPIS';
    if (warn && Math.sin(clock * 7) > -0.35) {
      ctx.font = '800 27px "Segoe UI", sans-serif';
      ctx.fillStyle = '#ff8a5c';
      ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 8;
      ctx.fillText(warn, CX, 212);
      ctx.shadowBlur = 0;
    }
    if (window.SDAKAudio.isMuted()) {
      ctx.font = '700 16px "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,233,210,0.85)';
      ctx.fillText('SUARA MATI (M)', CX, 700);
    }
    ctx.textAlign = 'left';
  }

  // ---------- layar judul / akhir ----------
  function drawTitle() {
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(20,6,30,0.85)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fff3d6';
    ctx.font = '900 76px Georgia, "Times New Roman", serif';
    ctx.fillText('SENJA DI ATAS KAWAH', CX, 118);
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffd9ae';
    ctx.font = 'italic 700 25px Georgia, serif';
    ctx.fillText('Tembus 12 ring mengelilingi gunung, lalu mendarat sebelum gelap', CX, 158);
    ctx.shadowBlur = 0;

    panel(316, 548, 648, 128, 16);
    ctx.fillStyle = '#ffe9d2';
    ctx.font = '700 21px "Segoe UI", sans-serif';
    ctx.fillText('◀ ▶ / A D  miring & belok      ▲ ▼  naik & turun      W / S  gas', CX, 590);
    ctx.fillText('Mouse juga bisa mengemudi · M suara · P jeda · R ulang', CX, 624);
    var pulse = 0.75 + Math.sin(clock * 4) * 0.25;
    ctx.fillStyle = 'rgba(255,224,102,' + pulse + ')';
    ctx.font = '800 24px "Segoe UI", sans-serif';
    ctx.fillText('TEKAN ENTER / KLIK UNTUK TERBANG', CX, 660);
    ctx.textAlign = 'left';
  }

  function drawEnd() {
    ctx.fillStyle = 'rgba(18,8,30,0.46)';
    ctx.fillRect(0, 0, W, H);
    panel(356, 150, 568, 372, 20);
    ctx.textAlign = 'center';
    ctx.font = '900 52px Georgia, serif';
    ctx.fillStyle = S.mode === 'won' ? '#aef29a' : '#ff9a7a';
    ctx.fillText(S.mode === 'won' ? 'MENDARAT SELAMAT!' : 'PENERBANGAN BERAKHIR', CX, 228);
    ctx.font = '600 22px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffe9d2';
    ctx.fillText(S.reason, CX, 268);
    ctx.font = '700 23px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd9ae';
    S.finalLines.forEach(function (line, i) {
      ctx.fillText(line, CX, 322 + i * 36);
    });
    ctx.font = '800 30px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('SKOR AKHIR  ' + S.score.toLocaleString('id-ID'), CX, 322 + S.finalLines.length * 36 + 18);
    ctx.font = '800 23px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffe066';
    ctx.fillText('Tekan R untuk terbang lagi', CX, 492);
    ctx.textAlign = 'left';
  }

  function render() {
    setupCam();
    drawSky();
    drawTerrain();
    drawRunway();
    drawScatter();
    drawCloudsAndSmoke();
    drawRings();
    drawPlane();
    // Vignette lembut.
    var vg = ctx.createRadialGradient(CX, CY, 420, CX, CY, 860);
    vg.addColorStop(0, 'rgba(20,8,30,0)');
    vg.addColorStop(1, 'rgba(20,8,30,0.34)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    if (S.mode === 'title') drawTitle();
    else {
      drawHUD();
      if (S.mode === 'won' || S.mode === 'lost') drawEnd();
      if (S.mode === 'paused') {
        ctx.textAlign = 'center';
        ctx.font = '900 54px Georgia, serif';
        ctx.fillStyle = '#fff3d6';
        ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 14;
        ctx.fillText('JEDA', CX, 330);
        ctx.font = '700 22px "Segoe UI", sans-serif';
        ctx.fillText('Tekan P untuk melanjutkan', CX, 372);
        ctx.shadowBlur = 0;
        ctx.textAlign = 'left';
      }
    }
  }

  // ---------- putaran utama ----------
  var last = performance.now(), frames = 0;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    frames++;
    if (frames === 6) window.__shotReady = true;
    requestAnimationFrame(frame);
  }

  // Panggung dari URL untuk tangkapan layar: ?shot=cover|title|landing|course
  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  if (shot === 'cover' || shot === 'title' || shot === 'landing' || shot === 'course') {
    stage(shot, false);
  } else {
    stage('title', false);
    S.frozen = false;
  }

  // Pegangan uji: keadaan + panggung hidup (fisika jalan).
  window.SDAK = {
    state: function () {
      return {
        mode: S.mode, x: S.x, z: S.z, alt: S.alt, heading: S.heading,
        pitch: S.pitch, bank: S.bank, speed: S.speed, throttle: S.throttle,
        vs: S.vs, fuel: S.fuel, score: S.score, ringsDone: S.ringsDone,
        time: S.time, gear: S.gear, reason: S.reason,
        ground: terrainHeight(S.x, S.z)
      };
    },
    start: startFlight,
    stage: function (name) { stage(name, true); }
  };

  requestAnimationFrame(frame);
})();
