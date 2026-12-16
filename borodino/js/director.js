/* Borodino 1812 — regie: shots, licht, nevel, titels en de hoofdlus. */
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const S = B.smooth, lerp = B.lerp;
  const params = new URLSearchParams(location.search);
  B.log = (m) => { console.log('[borodino] ' + m); };

  const dpr = window.devicePixelRatio || 1;
  const QUALITY = B.QUALITY = {
    hoog: { coldArmy: 1, pr: Math.min(dpr, 1.5), shadow: 4096, grass: 70000, trees: 12, msaa: true, dof: true, dofN: 28, terr: 1, ao: 12, cs: 12, shaft: 16, mb: true, fx: 1, maxP: 14000, smokeShadow: 256, sheen: true, stones: 2600 },
    normaal: { coldArmy: 1.2, pr: 1, shadow: 2048, grass: 38000, trees: 15, msaa: false, dof: true, dofN: 22, terr: 1.25, ao: 8, cs: 8, shaft: 12, mb: true, fx: 0.85, maxP: 11000, smokeShadow: 256, sheen: true, stones: 2000 },
    mobiel: { coldArmy: 2.2, pr: Math.min(dpr, 2) * 0.55, shadow: 1024, grass: 9000, trees: 22, treeNear: 220, treeMid: 900, msaa: false, dof: true, dofN: 14, terr: 2.0, ao: 6, cs: 6, shaft: 8, mb: true, fx: 0.55, maxP: 7000, smokeShadow: 128, minScale: 0.55, sheen: false, stones: 700 },
    licht: { coldArmy: 2, pr: 0.75, shadow: 1024, grass: 14000, trees: 20, msaa: false, dof: false, terr: 1.8, ao: 0, cs: 0, shaft: 0, mb: false, fx: 0.7, maxP: 9000, smokeShadow: 128, sheen: false, stones: 900 }
  };
  B.isMobile = (window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820) || /iPhone|iPad|Android/i.test(navigator.userAgent);

  /* De film opent met een koude opening van 14 s: de slag in volle gang (wereldtijd 66–80).
   * Daarna volgt de titel en begint het verhaal bij de dageraad (wereldtijd 0). */
  const OPEN = 14, COLD_W = 66;
  const DUR = 84 + OPEN;
  B.DUR = DUR; B.OPEN = OPEN;
  const worldT = (ft) => ft < OPEN ? COLD_W + ft : ft - OPEN;
  B.worldT = worldT;
  let renderer, scene, smokeScene, camera, post, sun, hemi, flashLight, envGen, envScene;
  let t = 0, playing = false, started = false, lastFrame = 0, hideUI = false, Q = null;
  let perfAcc = 0, perfN = 0, perfLast = 0;

  /* ---------- shots ---------- */
  function spline(pts, u) {
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    return c.getPoint(B.clamp(u, 0, 1));
  }
  const ease = (u) => u * u * (3 - 2 * u);
  const ground = (x, z) => B.groundY(x, z);

  function buildShots() {
    const L = B.L;
    const P0 = V3(-150, ground(-150, 12), 12);
    const RX = L.redoubt[0], RZ = L.redoubt[1];
    const RY = L.plateau;
    const ca = L.roadBattery[2], cb = L.roadBattery[3];
    const cd = V3(cb[0] - ca[0], 0, cb[1] - ca[1]).normalize();
    const n1 = V3(-cd.z, 0, cd.x); // zijkant
    const roadAt = (along, side, h) => { const x = ca[0] + cd.x * along + n1.x * side, z = ca[1] + cd.z * along + n1.z * side; return V3(x, ground(x, z) + h, z); };

    /* koude opening, naar de referentiebeelden: camera op de westhelling bij Gorki, pan van
     * links (zuidwest) naar rechts (noordwest) over het dal vol linies, rook en mist; op de
     * voorgrond de staf, ruiters en rechts een colonne met een officier op een schimmel */
    const CO = B.L.cold;
    B.coldShot = {
      name: 'gevecht',
      atmo: { mist: 0.0, sunAz: Math.PI + 0.15, sunEl: 23, cloud: 0.62, cloudDark: 1.6, rays: 1.3, sunWarm: 1.0, haze: 0.00006, turbidity: 2.2, rayleigh: 5.0, cloudScale: 0.45, mie: 0.0016, skyBlue: 1, fogDensity: 0.00015, skyGain: 0.55 },
      cam(u, tt) {
        const e = u * 0.75 + ease(u) * 0.25;
        const yaw = lerp(CO.a0, CO.a1, e);
        const p = V3(CO.C[0], 0, CO.C[1]);
        p.y = ground(p.x, p.z) + 2.1;
        const pitch = 0.05;
        const look = V3(p.x + Math.cos(yaw) * 100, p.y + Math.tan(pitch) * 100, p.z + Math.sin(yaw) * 100);
        return { pos: p, look, fov: 33, focus: 1000, aperture: 0, hand: 0.8 };
      },
      shadow: [V3(CO.C[0] - 28, ground(CO.C[0] - 28, CO.C[1]), CO.C[1] - 4), 60], grass: ['cold']
    };
    return [
      { // 0 — zwart, titel
        name: 'titel', start: 0, end: 6,
        cam(u) { return { pos: V3(420, 160, 140), look: V3(-955, 10, -630), fov: 34 }; },
        shadow: [V3(-200, 10, -200), 900], grass: []
      },
      { // A — dageraad: tegen de opkomende zon in, over het nevelige dal naar de kerk
        name: 'dageraad', start: 6, end: 18,
        cam(u) {
          const e = ease(u);
          const p = spline([V3(-1420, 0, -880), V3(-1385, 0, -858), V3(-1345, 0, -835)], e);
          p.y = Math.max(ground(p.x, p.z), 4) + 16 - e * 3;
          return { pos: p, look: spline([V3(-955, 24, -630), V3(-940, 24, -612), V3(-925, 24, -595)], e), fov: 32, focus: 1000, aperture: 0 };
        },
        shadow: [V3(-1150, 10, -720), 700], grass: []
      },
      { // B — Pierre op de heuvel van Gorki; daarna zoomt het beeld in op de verre batterij
        name: 'pierre', start: 18, end: 32,
        cam(u) {
          const e = ease(S(0, 0.55, u)), z = ease(S(0.5, 1, u));
          const pos = spline([P0.clone().add(V3(5.0, 1.35, -2.4)), P0.clone().add(V3(4.6, 2.4, -3.0)), P0.clone().add(V3(3.6, 4.2, -3.4))], e);
          const red = V3(RX - 12, RY + 5, RZ + 4);
          const look = spline([P0.clone().add(V3(-60, -5, 22)), P0.clone().add(V3(-400, -16, 150)), red], e).lerp(red, z);
          const focus = lerp(5.6, 1100, S(0.3, 0.5, u));
          return { pos, look, fov: lerp(lerp(30, 36, e), 6.5, z), focus, aperture: lerp(3.5, 0.0, S(0.38, 0.55, u)) };
        },
        pierre(u) { return { x: P0.x, z: P0.z, rot: -Math.PI / 2 + 0.25, walk: 0 }; },
        shadow: [P0, 70], grass: ['mound']
      },
      { // C — de colonne marcheert naar de batterij (tele)
        name: 'colonne', start: 32, end: 44,
        cam(u) {
          const along = 36 + u * 9;
          const pos = roadAt(along - 6, 15, 1.05);
          const look = roadAt(along + 6, -0.5, 1.5);
          return { pos, look, fov: 19, focus: pos.distanceTo(look) - 1, aperture: 2.6 };
        },
        shadow: [roadAt(36, 0, 0), 55], grass: ['column']
      },
      { // D — op de schans, tussen de kanonnen
        name: 'batterij', start: 44, end: 62,
        cam(u, tt) {
          const p = this.pierre(u);
          const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
          const back = lerp(4.6, 3.8, u), right = 1.5;
          const pos = V3(p.x - fx * back + fz * right, 0, p.z - fz * back - fx * right);
          pos.y = ground(pos.x, pos.z) + 1.62 + Math.sin(tt * 1.7) * 0.03;
          const look = V3(p.x + fx * 18, ground(p.x, p.z) + 1.9, p.z + fz * 18);
          return { pos, look, fov: 40, focus: back + 0.4, aperture: 1.8, hand: 1 };
        },
        pierre(u) {
          const w = S(0, 0.78, u);
          const x = lerp(RX + 15, RX - 13, w), z = lerp(RZ + 4, RZ + 0.5, w) + Math.sin(w * 5) * 1.2;
          const walking = u < 0.8 ? 1 : 1 - S(0.8, 0.86, u);
          return { x, z, rot: -Math.PI / 2 + Math.cos(w * 5) * 0.12, walk: walking };
        },
        shadow: [V3(RX, RY, RZ), 75], grass: ['redoubt']
      },
      { // E — achter de kanonnen langs, dan omhoog: de Franse colonnes rukken op door de rook
        name: 'slagveld', start: 62, end: 78,
        cam(u) {
          const e = ease(u);
          const pos = spline([V3(RX + 4, RY + 4.2, RZ + 13), V3(RX + 20, RY + 18, RZ + 26), V3(RX + 42, RY + 34, RZ + 40)], e);
          const look = spline([V3(RX - 300, RY - 3, RZ + 70), V3(RX - 250, RY - 10, RZ + 50), V3(RX - 210, RY - 16, RZ + 30)], e);
          return { pos, look, fov: lerp(38, 44, e), focus: 1000, aperture: 0 };
        },
        pierre(u) { return { x: RX - 13, z: RZ + 0.5, rot: -Math.PI / 2, walk: 0 }; },
        shadow: [V3(RX - 60, RY, RZ + 30), 220], grass: ['redoubt']
      },
      { // slot
        name: 'slot', start: 78, end: DUR,
        cam(u) {
          return { pos: V3(RX + 42 + u * 4, RY + 34 + u * 3, RZ + 40 + u * 2), look: V3(RX - 210, RY - 16, RZ + 30), fov: 44 };
        },
        shadow: [V3(RX - 80, RY, RZ + 40), 450], grass: []
      }
    ];
  }

  const CAPTIONS = [
    [0.8, 5.6, '<div class="groot">Borodino</div><div class="klein">26 augustus 1812 &middot; bij zonsopgang</div>'],
    [8.5, 14, 'Over het dal van de Kolotsja lag nog een witte zee van nevel.'],
    [21, 26.5, 'Pierre stond op de heuvel en kon zijn ogen niet afwenden van het schouwspel.'],
    [27, 31.5, 'Ver weg bolde een wit wolkje op &mdash; en pas tellen later rolde de knal over het veld.'],
    [78.5, 84, '<div class="groot">Oorlog en vrede</div><div class="klein">naar Lev Tolstoj</div>']
  ];

  /* ---------- zon, nevel, licht ---------- */
  function atmosphere(tt, ov) {
    const el = (ov ? ov.sunEl : 3.2 + tt * 0.09) * Math.PI / 180;
    const az = ov ? ov.sunAz : Math.atan2(0.52, 0.85);
    const sd = V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    B.U.uSunDir.value.copy(sd);
    const warm = ov ? ov.sunWarm : S(2, 14, el * 180 / Math.PI);
    const sc = new THREE.Color(1.0, lerp(0.48, 0.9, warm), lerp(0.22, 0.75, warm)).multiplyScalar(lerp(2.2, 3.0, warm));
    B.U.uSunColor.value.copy(sc);
    // ochtendnevel trekt op, de kruitdamp neemt toe
    const mist = ov ? ov.mist : 1 - S(15, 27, tt);
    B.U.uFogDensity.value = ov && ov.fogDensity ? ov.fogDensity : lerp(0.0005, 0.012, mist);
    B.U.uFogFalloff.value = lerp(0.025, 0.17, mist);
    B.U.uFogBase.value = 0;
    B.U.uHaze.value = ov ? ov.haze : 0.00008 + 0.0001 * S(24, 70, tt);
    B.U.uFogTint.value.setRGB(lerp(0.84, 1.08, mist), lerp(0.89, 1.04, mist), lerp(0.97, 1.0, mist));
    B.U.uTurbidity.value = ov && ov.turbidity ? ov.turbidity : lerp(3.2, 6.5, S(20, 70, tt));
    B.U.uCloud.value = ov ? ov.cloud : 0.42;
    B.U.uCloudScale.value = ov && ov.cloudScale ? ov.cloudScale : 1;
    B.U.uSkyBlue.value = ov && ov.skyBlue ? ov.skyBlue : 0;
    B.U.uSkyGain.value = ov && ov.skyGain ? ov.skyGain : 1.0;
    B.U.uRayleigh.value = ov && ov.rayleigh ? ov.rayleigh : 3.0;
    B.U.uMieCoef.value = ov && ov.mie ? ov.mie : 0.005;
    B.U.uCloudDark.value = ov ? ov.cloudDark : 0;
    B.U.uRays.value = ov && (!Q || Q.shaft) ? ov.rays : 0;
    sun.color.copy(sc).multiplyScalar(1 / 3.0);
    sun.intensity = 3.0 * (1 - 0.25 * S(30, 75, tt));
    return mist;
  }

  function updateShadow(center, size) {
    const sd = B.U.uSunDir.value;
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(sd, Math.max(400, size * 3));
    const c = sun.shadow.camera;
    c.left = -size; c.right = size; c.top = size; c.bottom = -size;
    c.near = 1; c.far = Math.max(800, size * 7);
    c.updateProjectionMatrix();
    sun.shadow.normalBias = 0.02 + size * 0.0015;
    sun.target.updateMatrixWorld();
  }

  let lastShot = null;
  function update(ft, dt) {
    const cold = ft < OPEN;
    const tt = worldT(ft);
    B.U.uTime.value = tt;
    const mist = atmosphere(tt, cold ? B.coldShot.atmo : null);
    const shots = B.shots;
    let shot = shots[shots.length - 1], u;
    if (cold) { shot = B.coldShot; u = ft / OPEN; }
    else {
      for (const s of shots) if (tt >= s.start && tt < s.end) { shot = s; break; }
      u = (tt - shot.start) / (shot.end - shot.start);
    }
    B.People.setCold(cold);
    const c = shot.cam(u, tt);
    camera.position.copy(c.pos);
    // houd de horizontale beeldhoek gelijk aan die van een 16:9-beeld, ook staand op een telefoon
    const af = (1 / camera.aspect) * (16 / 9);
    camera.fov = 2 * Math.atan(Math.tan((c.fov || 40) * Math.PI / 360) * af) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    camera.lookAt(c.look);
    if (params.get('cam')) { const v = params.get('cam').split(',').map(Number); camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]); if (v[6]) { camera.fov = v[6]; camera.updateProjectionMatrix(); } }

    // Pierre
    const pf = shot.pierre ? shot.pierre(u) : { x: 0, z: -9000, rot: 0, walk: 0 };
    Object.assign(B.People.pierreState, pf);
    B.People.pierreAnim.array[2] = pf.walk || 0;
    B.People.pierreAnim.array[1] = 0.82;

    if (shot !== lastShot) {
      if (post) post.reset = true;
      for (const k in B.World.grass) B.World.grass[k].visible = shot.grass.includes(k);
      updateShadow(shot.shadow[0], shot.shadow[1]);
      if (envGen) refreshEnv();
      lastShot = shot;
    }
    updateShadow(shot.shadow[0], shot.shadow[1]);

    B.People.update(tt);
    B.FX.update(tt, camera, mist);
    B.FX.renderShadow(renderer, shot.shadow[0], B.clamp(shot.shadow[1] * 2.5, 160, 900));
    B.frameInfo = { sun, dt, shaftDens: lerp(0.0022, 0.006, mist) + 0.0025 * S(26, 60, tt) };

    // mondingsvuur verlicht de omgeving en schudt de camera
    const nf = B.FX.nearFlash(tt, camera.position);
    if (nf.f) { flashLight.position.set(nf.f.x, nf.f.y, nf.f.z); flashLight.intensity = Math.min(1, nf.i) * 22; }
    else flashLight.intensity = 0;
    // handcamera: rustige, vloeiende bewegingen (geen snelle trilling)
    const hand = c.hand || 0;
    if (hand) {
      camera.rotation.x += (Math.sin(tt * 1.3) * 0.6 + Math.sin(tt * 2.9 + 1.7) * 0.3 + Math.sin(tt * 6.1 + 0.5) * 0.06) * 0.0045 * hand;
      camera.rotation.y += (Math.sin(tt * 0.9 + 0.4) * 0.6 + Math.sin(tt * 2.3 + 2.1) * 0.3 + Math.sin(tt * 5.3 + 1.1) * 0.06) * 0.0055 * hand;
      camera.rotation.z += Math.sin(tt * 0.7 + 0.3) * 0.003 * hand;
    }
    // korte schok bij kanonschoten en inslagen dichtbij
    if (nf.shake > 0.05) {
      const k = Math.min(0.03, nf.shake * 0.02);
      camera.rotation.x += (Math.sin(tt * 37.1) + Math.sin(tt * 23.3)) * k;
      camera.rotation.y += (Math.sin(tt * 29.7) + Math.cos(tt * 41.9)) * k;
      camera.rotation.z += Math.sin(tt * 17.3) * k * 0.5;
    }

    // ambient voor de rook
    B.FX.mat.uniforms.uAmb.value.setRGB(0.20, 0.24, 0.30).multiplyScalar(lerp(1.0, 1.25, S(10, 60, tt)));
    hemi.intensity = 0.2;

    // nabewerking
    const f = post.matFinal.uniforms;
    f.uFocus.value = c.focus || 1000; f.uAperture.value = c.aperture || 0;
    f.uTime.value = tt;
    let fade = 1;
    if (cold) fade = S(0.0, 1.2, ft) * (1 - S(13.0, 14.0, ft));
    else {
      fade *= S(5.0, 7.2, tt);           // uit het zwart
      fade *= 1 - S(77.0, 79.0, tt);     // naar zwart
      for (const s of shots) { const d = Math.abs(tt - s.start); if (s.start > 7 && s.start < 77 && d < 0.35) fade *= lerp(0.0, 1.0, d / 0.35) * 0.6 + 0.4; }
    }
    f.uFade.value = fade;
    f.uExposure.value = cold ? 0.82 : tt < 18 ? 0.9 : 1.12;
    f.uLetterbox.value = cold ? 0 : (B.letterbox || 0);
    {
      const sp = camera.position.clone().addScaledVector(B.U.uSunDir.value, 5000).project(camera);
      const front = camera.getWorldDirection(new THREE.Vector3()).dot(B.U.uSunDir.value) > 0;
      f.uSunUV.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
      f.uFlare.value = front ? (cold ? 1.0 : 0.45) : 0;
    }

    // titels
    let html = '';
    if (!cold) for (const cp of CAPTIONS) if (tt >= cp[0] && tt < cp[1]) {
      const a = Math.min(S(cp[0], cp[0] + 0.8, tt), 1 - S(cp[1] - 0.8, cp[1], tt));
      html = '<div style="opacity:' + a.toFixed(3) + '">' + cp[2] + '</div>';
    }
    const capEl = document.getElementById('titel');
    if (capEl.dataset.h !== html) { capEl.innerHTML = html; capEl.dataset.h = html; }
    document.getElementById('tijd').textContent = ft.toFixed(1) + ' s — ' + shot.name;
    B.audioT = tt;
  }

  function refreshEnv() {
    const old = scene.environment;
    scene.environment = envGen.fromScene(envScene, 0, 0.1, 200).texture;
    if (old) old.dispose();
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    post.setSize(w * pr, h * pr);
    const target = 2.39;
    B.letterbox = w / h < target ? (1 - (w / target) / h) / 2 : 0;
    post.matFinal.uniforms.uLetterbox.value = B.letterbox;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, (now - lastFrame) / 1000 || 0);
    lastFrame = now;
    if (playing) {
      t += dt;
      if (t >= DUR) { t = DUR; playing = false; document.getElementById('einde').style.display = 'flex'; B.Audio.stopMusic && B.Audio.on && B.Audio.stopMusic(); }
    }
    if (!B.renderOff) {
      update(t, playing ? dt : 0);
      post.render(scene, smokeScene, camera, B.FX.mat, B.frameInfo);
    }
    if (B.Audio.on) B.Audio.update(B.audioT != null ? B.audioT : worldT(t), camera, playing);
    // dynamische resolutie: houd ongeveer 30 beelden per seconde aan
    if (playing && dt > 0 && document.visibilityState === 'visible') {
      perfAcc += dt; perfN++;
      if (now - perfLast > 1500 && perfN > 20) {
        const avg = perfAcc / perfN * 1000;
        let sc = post.scale;
        if (avg > 40 && sc > (Q.minScale || 0.6)) sc = Math.max(Q.minScale || 0.6, sc - 0.1);
        else if (avg < 24 && sc < 1) sc = Math.min(1, sc + 0.1);
        if (sc !== post.scale) { post.setScale(sc); resize(); }
        perfAcc = 0; perfN = 0; perfLast = now;
      }
    }
    if (B.onFrame) B.onFrame(t, playing, DUR);
  }

  B.init = function (qName) {
    const q = Q = B.Q = QUALITY[qName] || QUALITY.hoog;
    const canvas = document.getElementById('beeld');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('t') });
    if (!renderer.capabilities.isWebGL2) throw new Error('deze browser ondersteunt geen WebGL 2');
    B.hdrType = (renderer.extensions.get('EXT_color_buffer_float') || renderer.extensions.get('EXT_color_buffer_half_float')) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    renderer.setPixelRatio(q.pr);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene(); smokeScene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xffffff, 0.001); // zet USE_FOG aan; eigen nevel in core.js
    camera = new THREE.PerspectiveCamera(40, 1, 0.3, 16000);
    camera.rotation.order = 'YXZ';

    sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true; sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.bias = -0.0004;
    scene.add(sun, sun.target);
    hemi = new THREE.HemisphereLight(B.lin('#9fb3cf'), B.lin('#4a4236'), 0.35); scene.add(hemi);
    flashLight = new THREE.PointLight(0xffa860, 0, 45, 2); scene.add(flashLight);

    B.World.build(scene, q);
    B.People.build(scene);
    B.FX.build(smokeScene);
    B.shots = buildShots();

    // omgevingslicht uit de hemel (zonder zonneschijf)
    envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), B.World.sky.material.clone());
    envSky.material.uniforms = Object.assign({}, B.U, { uWithSun: { value: 0 } });
    envScene.add(envSky);
    envGen = new THREE.PMREMGenerator(renderer);
    atmosphere(0);

    post = new B.Post(renderer, q);
    resize();
    window.addEventListener('resize', resize);
    B.log('klaar: driehoeken terrein ' + B.terrainInfo.tris);
  };

  B.play = function () {
    started = true; playing = true;
    if (B.Audio.on) { B.Audio.ctx.resume(); B.Audio.startMusic(t - OPEN); }
  };
  B.togglePause = function () {
    playing = !playing;
    if (B.Audio.on) { if (playing) { B.Audio.ctx.resume(); B.Audio.startMusic(t - OPEN); } else B.Audio.stopMusic(); }
  };
  B.seekTo = function (abs) { B.seek(abs - t); };
  B.isPlaying = () => playing;
  B.seek = function (dt) {
    t = B.clamp(t + dt, 0, DUR - 0.01);
    if (post) post.reset = true;
    document.getElementById('einde').style.display = 'none';
    if (B.Audio.on && playing) B.Audio.startMusic(t - OPEN);
  };
  B.restart = function () {
    t = 0; document.getElementById('einde').style.display = 'none'; B.play();
  };
  B.start = function () {
    requestAnimationFrame((n) => { lastFrame = n; frame(n); });
  };
  /* testmodus: een paar beelden voor het gekozen moment renderen, zodat TAA en
   * bewegingsonscherpte er net zo uitzien als tijdens het afspelen */
  B.renderAt = function (tt) {
    for (let i = 10; i >= 0; i--) {
      t = tt - i / 60; update(t, 1 / 60);
      post.render(scene, smokeScene, camera, B.FX.mat, B.frameInfo);
    }
  };
  B.getT = () => t;
  B.params = params;
})();
