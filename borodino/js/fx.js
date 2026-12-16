/* Borodino 1812 — kruitdamp, mondingsvuur, inslagen, brandend dorp en ochtendnevel.
 * Elke deeltje-baan is een functie van de tijd, zodat je vrij kunt spoelen. */
'use strict';
(function () {
  const L = B.L;
  let MAXP = 14000;

  function makeAtlas() {
    const T = 256, S = 512;
    const data = new Uint8Array(S * S * 4);
    for (let k = 0; k < 4; k++) {
      const ox = (k % 2) * T, oy = Math.floor(k / 2) * T;
      const dens = new Float32Array(T * T);
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const u = (x + 0.5) / T * 2 - 1, v = (y + 0.5) / T * 2 - 1;
        const r = Math.hypot(u, v);
        const warp = B.fbm2(u * 1.6 + k * 7.1, v * 1.6 - k * 3.3, 4);
        let d = 1 - B.smooth(0.2, 0.95, r + 0.42 * warp);
        const bil = B.fbm2(u * 3.4 + k * 13.0, v * 3.4 + k, 5) * 0.5 + 0.5;
        d *= 0.45 + 0.9 * bil;
        d *= B.smooth(1.0, 0.72, r);
        dens[y * T + x] = B.clamp(d, 0, 1);
      }
      // dikte: wazige versie van de dichtheid
      const blur = new Float32Array(T * T), tmp = new Float32Array(T * T); const rad = 10;
      for (let y = 0; y < T; y++) { let s = 0; for (let x = -rad; x < T + rad; x++) { s += dens[y * T + B.clamp(x + rad, 0, T - 1)] - dens[y * T + B.clamp(x - rad - 1, 0, T - 1)]; if (x >= 0 && x < T) tmp[y * T + x] = s / (2 * rad + 1); } }
      for (let x = 0; x < T; x++) { let s = 0; for (let y = -rad; y < T + rad; y++) { s += tmp[B.clamp(y + rad, 0, T - 1) * T + x] - tmp[B.clamp(y - rad - 1, 0, T - 1) * T + x]; if (y >= 0 && y < T) blur[y * T + x] = s / (2 * rad + 1); } }
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const i = ((oy + y) * S + ox + x) * 4;
        data[i] = Math.round(dens[y * T + x] * 255);
        data[i + 1] = Math.round(B.clamp(blur[y * T + x] * 1.4, 0, 1) * 255);
        data[i + 2] = 0; data[i + 3] = 255;
      }
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  const VS = /* glsl */`
    attribute vec3 iPos; attribute vec4 iData; attribute vec3 iCol;
    varying vec2 vUv; varying vec4 vData; varying vec3 vCol; varying float vViewZ; varying vec2 vSunT;
    varying vec3 vFogC; varying float vFogF; varying vec3 vLight; varying float vPhase; varying vec2 vTile; varying float vSmT;
    uniform vec3 uAmb;
    void main(){
      vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float s = iData.x, rot = iData.y;
      float c = cos(rot), sn = sin(rot);
      vec2 q = vec2(c*position.x - sn*position.y, sn*position.x + c*position.y);
      vec3 wp = iPos + (camR*q.x + camU*q.y) * s;
      vec4 mv = viewMatrix * vec4(wp, 1.0);
      gl_Position = projectionMatrix * mv;
      vViewZ = -mv.z;
      vUv = position.xy + 0.5;
      vData = iData; vCol = iCol;
      float ti = floor(mod(abs(rot)*7.0, 4.0));
      vTile = vec2(mod(ti, 2.0), floor(ti/2.0)) * 0.5;
      vec2 sd = vec2(dot(uSunDir, camR), dot(uSunDir, camU));
      sd = length(sd) > 1e-3 ? normalize(sd) : vec2(0.0, 1.0);
      vSunT = vec2(c*sd.x + sn*sd.y, -sn*sd.x + c*sd.y);
      vec3 V = normalize(iPos - cameraPosition);
      float mu = dot(V, uSunDir);
      float g = 0.62; float hg = (1.0-g*g)/pow(1.0+g*g-2.0*g*mu, 1.5);
      vPhase = hg;
      // nevel
      vec3 rd = iPos - cameraPosition; float dist = length(rd); rd /= max(dist, 1e-3);
      float b = uFogFalloff; float a = uFogDensity * exp(-b*(cameraPosition.y - uFogBase)); float k = rd.y*b;
      float od = abs(k) > 1e-4 ? a*(1.0-exp(-dist*k))/k : a*dist; od = max(od,0.0) + uHaze*dist;
      vFogF = 1.0 - exp(-od);
      vFogC = fogColorDir(rd);
      vLight = uAmb;
      vSmT = mix(1.0, smokeT(iPos + uSunDir * iData.x * 0.5), 0.6);
    }`;
  const FS = /* glsl */`
    uniform sampler2D tAtlas, tDepth; uniform vec2 uRes; uniform float uNear, uFar; uniform vec3 uSunColor;
    varying vec2 vUv; varying vec4 vData; varying vec3 vCol; varying float vViewZ; varying vec2 vSunT;
    varying vec3 vFogC; varying float vFogF; varying vec3 vLight; varying float vPhase; varying vec2 vTile; varying float vSmT;
    float linZ(float d){ return (uNear*uFar)/(uFar - d*(uFar-uNear)); }
    void main(){
      vec2 suv = gl_FragCoord.xy / uRes;
      float sceneZ = linZ(texture2D(tDepth, suv).x);
      if(vViewZ > sceneZ) discard;
      vec4 tx = texture2D(tAtlas, vTile + clamp(vUv, 0.01, 0.99)*0.5);
      float dens = tx.r, thick = tx.g;
      float kind = vData.w;
      float a = dens * vData.z;
      a *= clamp((sceneZ - vViewZ) / (vData.x*0.35), 0.0, 1.0);
      a *= smoothstep(0.4, 2.5, vViewZ) ;
      if(a < 0.003) discard;
      vec3 col;
      if(kind > 0.5 && kind < 1.5){
        // mondingsvuur: emissief, additief (alpha 0)
        float sh = pow(dens, 0.55);
        col = vCol * sh * vData.z * 40.0;
        gl_FragColor = vec4(col * (1.0 - vFogF*0.7), 0.0);
        return;
      }
      float occ = texture2D(tAtlas, vTile + clamp(vUv + vSunT*0.13, 0.01, 0.99)*0.5).g;
      float sunVis = exp(-occ*2.6) * vSmT;
      float trans = exp(-thick*2.2) * vSmT;
      float fwd = vPhase;
      vec3 sunC = uSunColor;
      if(kind > 1.5 && kind < 2.5){
        // aarde en stof
        col = vCol * (vLight*0.8 + sunC*sunVis*0.7);
      } else {
        col = vCol * (vLight*(1.0 - 0.45*thick) + sunC*sunVis*(0.42 + 0.25*fwd*trans) + sunC*fwd*trans*0.22);
      }
      if(kind > 3.5 && kind < 4.5){ a *= 0.8; }
      col = mix(col, vFogC, vFogF);
      gl_FragColor = vec4(col * a, a);
    }`;

  const SVS = /* glsl */`
    attribute vec3 iPos; attribute vec4 iData;
    varying vec2 vUv; varying float vA; varying vec2 vTile;
    void main(){
      vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float s = iData.x, rot = iData.y; float c = cos(rot), sn = sin(rot);
      vec2 q = vec2(c*position.x - sn*position.y, sn*position.x + c*position.y);
      vec3 wp = iPos + (camR*q.x + camU*q.y) * s;
      gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      vUv = position.xy + 0.5;
      float k = iData.w;
      vA = (k > 0.5 && k < 1.5) ? 0.0 : iData.z * (k > 3.5 ? 0.3 : 1.0);
      float ti = floor(mod(abs(rot)*7.0, 4.0));
      vTile = vec2(mod(ti, 2.0), floor(ti/2.0)) * 0.5;
    }`;
  const SFS = /* glsl */`
    uniform sampler2D tAtlas; varying vec2 vUv; varying float vA; varying vec2 vTile;
    void main(){ float d = texture2D(tAtlas, vTile + clamp(vUv, 0.01, 0.99)*0.5).r; gl_FragColor = vec4(d * vA * 2.2, 0.0, 0.0, 1.0); }`;

  B.FX = {
    build(smokeScene) {
      MAXP = B.Q.maxP || 14000;
      this.atlas = makeAtlas();
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage);
      this.aData = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage);
      this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iPos', this.aPos); g.setAttribute('iData', this.aData); g.setAttribute('iCol', this.aCol);
      g.instanceCount = 0;
      this.geo = g;
      this.mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({
          tAtlas: { value: this.atlas }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
          uNear: { value: 0.5 }, uFar: { value: 16000 }, uAmb: { value: new THREE.Color(0.3, 0.35, 0.4) }
        }, B.U),
        vertexShader: B.GLSL_ATMOS + VS, fragmentShader: FS,
        transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor
      });
      const mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false;
      smokeScene.add(mesh);
      this.mesh = mesh;
      // rookschaduwkaart
      this.shMat = new THREE.ShaderMaterial({
        uniforms: { tAtlas: { value: this.atlas } }, vertexShader: SVS, fragmentShader: SFS,
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending
      });
      const res = B.Q.smokeShadow || 256;
      this.shRT = new THREE.WebGLRenderTarget(res, res, { type: B.hdrType || THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      this.shCam = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 6000);
      this.shScene = new THREE.Scene();
      this.shMesh = new THREE.Mesh(g, this.shMat); this.shMesh.frustumCulled = false; this.shScene.add(this.shMesh);
      B.U.tSmokeSh.value = this.shRT.texture;
      this.schedule();
    },

    schedule() {
      const rng = B.rng(1709);
      const FXS = B.Q.fx || 1;
      const P = this.P = { t0: [], life: [], x: [], y: [], z: [], vx: [], vy: [], vz: [], k: [], rise: [], s0: [], s1: [], tau: [], a0: [], kind: [], rot: [], rs: [], grav: [], cr: [], cg: [], cb: [], wind: [] };
      const push = (o) => { for (const key in P) P[key].push(o[key] === undefined ? 0 : o[key]); };
      this.sounds = []; this.flashes = []; this.gunFires = [];
      const people = B.People;
      const WHITE = [0.78, 0.77, 0.74], GREY = [0.55, 0.54, 0.52], DARK = [0.16, 0.15, 0.14], DIRT = [0.24, 0.19, 0.14], FLASH = [1.0, 0.62, 0.28];

      const gunSmoke = (t, x, y, z, dx, dz, n, big) => {
        for (let i = 0; i < n; i++) {
          const sp = (big ? 26 : 30) * (0.25 + rng() * 0.9) * (i < n * 0.6 ? 1 : 0.35);
          const spread = 0.18;
          const vx = (dx + (rng() - 0.5) * spread) * sp, vz = (dz + (rng() - 0.5) * spread) * sp;
          const c = i % 3 === 0 ? GREY : WHITE;
          push({
            t0: t + rng() * 0.08, life: 30 + rng() * 22, x: x + (rng() - 0.5) * 0.4, y: y + (rng() - 0.5) * 0.3, z: z + (rng() - 0.5) * 0.4,
            vx, vy: (rng() * 0.6 + 0.1) * sp * 0.15, vz, k: 1.6 + rng() * 1.2, rise: 0.18 + rng() * 0.3,
            s0: (big ? 2.2 : 1.3) + rng(), s1: (big ? 20 : 10) + rng() * (big ? 16 : 8), tau: 4 + rng() * 6, a0: 0.5 + rng() * 0.35,
            kind: 0, rot: rng() * 6.28, rs: (rng() - 0.5) * 0.12, cr: c[0], cg: c[1], cb: c[2], wind: 0.8 + rng() * 0.4
          });
        }
        // gloed van het mondingsvuur in de rook en mist
        push({ t0: t, life: 0.32 + rng() * 0.12, x: x + dx * 3, y: y + 1.5, z: z + dz * 3, s0: big ? 22 : 10, s1: big ? 30 : 13, tau: 0.15, a0: big ? 0.16 : 0.1, kind: 1, rot: rng() * 6, cr: 1.0, cg: 0.55, cb: 0.25 });
        for (let i = 0; i < 2; i++) push({
          t0: t, life: 0.16 + rng() * 0.08, x: x + dx * (0.6 + i * 1.6), y, z: z + dz * (0.6 + i * 1.6), vx: dx * 12, vz: dz * 12, k: 3,
          s0: big ? 5.5 - i * 2 : 2.2, s1: big ? 8 : 3, tau: 0.08, a0: 1, kind: 1, rot: rng() * 6, cr: FLASH[0], cg: FLASH[1], cb: FLASH[2]
        });
      };

      // kanonnen
      people.guns.forEach((g, gi) => {
        const fires = [];
        if (g.wreck) { this.gunFires[gi] = fires; return; }
        let t;
        if (g.french) t = 22.0 + rng() * 7;
        else if (g.redoubt) t = 24.6 + g.i * 0.6 + rng() * 0.3;
        else t = 23.4 + rng() * 6;
        if (g.french && gi % 8 === 0) t = 22.2;
        while (t < 96) {
          fires.push(t);
          const dx = Math.sin(g.rot), dz = Math.cos(g.rot);
          const mx = g.x + dx * 2.2, mz = g.z + dz * 2.2, my = g.y + 1.05;
          gunSmoke(t, mx, my, mz, dx, dz, Math.ceil((g.redoubt ? 32 : 12) * FXS), !g.redoubt);
          this.flashes.push({ t, x: mx, y: my + 0.5, z: mz, near: g.redoubt });
          this.sounds.push({ t, x: mx, y: my, z: mz, type: 'cannon' });
          t += g.redoubt ? 7.5 + rng() * 4 : 9 + rng() * 8;
          if (!g.redoubt && !g.french && t > 60 && t < 82 && g.x > -1150 && g.x < -400 && g.z > -500 && g.z < 600) t -= 4.5; // het dal vuurt snel tijdens de opening
          if (g.redoubt && t > 44 && t < 62) t -= 1.5; // de batterij vuurt sneller tijdens de scène
        }
        this.gunFires[gi] = fires;
      });

      // geweervuur langs de linies
      const volleyLines = [
        [[-1338, 560], [-1338, 700]], [[-1378, 800], [-1378, 930]], [[-1428, 360], [-1428, 480]],
        [[-1458, 1020], [-1458, 1150]], [[-1580, 640], [-1580, 780]]
      ];
      for (let t = 30; t < 96; t += 2.2 + rng() * 2.5) {
        const ln = volleyLines[Math.floor(rng() * volleyLines.length)];
        const n = Math.ceil(26 * FXS);
        const adv = Math.max(0, t - 36) * 1.0;
        for (let i = 0; i < n; i++) {
          const f = i / (n - 1);
          const x = ln[0][0] + (ln[1][0] - ln[0][0]) * f + adv + (rng() - 0.5) * 2, z = ln[0][1] + (ln[1][1] - ln[0][1]) * f;
          const y = B.groundY(x, z) + 1.5;
          push({
            t0: t + f * 0.6 + rng() * 0.2, life: 18 + rng() * 10, x, y, z, vx: 6 + rng() * 4, vy: 0.5, vz: (rng() - 0.5) * 2, k: 2.5,
            rise: 0.25, s0: 0.8, s1: 5 + rng() * 4, tau: 3, a0: 0.4, kind: 0, rot: rng() * 6, rs: 0.05, cr: WHITE[0], cg: WHITE[1], cb: WHITE[2], wind: 1
          });
        }
        this.sounds.push({ t, x: (ln[0][0] + ln[1][0]) / 2, y: 20, z: (ln[0][1] + ln[1][1]) / 2, type: 'volley' });
      }

      // koude opening: salvo's langs de linies in het dal, met kleine flitsen, en rookbanken
      if (B.coldLines) {
        for (let t = 56; t < 82; t += (0.4 + rng() * 0.6) / Math.max(0.5, FXS)) {
          const ln = B.coldLines[Math.floor(rng() * B.coldLines.length)];
          const zc = ln[1] + rng() * (ln[2] - ln[1]); const len = 30 + rng() * 40;
          const x = ln[0] - (t - 66) * 0.45 - 1.5;
          const n = Math.ceil(18 * FXS);
          for (let i = 0; i < n; i++) {
            const z = zc - len / 2 + len * i / n + (rng() - 0.5) * 2, y = B.groundY(x, z) + 1.5;
            push({ t0: t + i * 0.012 + rng() * 0.1, life: 16 + rng() * 10, x, y, z, vx: -5 - rng() * 4, vy: 0.5, vz: (rng() - 0.5) * 2, k: 2.4,
              rise: 0.3, s0: 2.0, s1: 11 + rng() * 7, tau: 3, a0: 0.5, kind: 0, rot: rng() * 6, rs: 0.05, cr: WHITE[0], cg: WHITE[1], cb: WHITE[2], wind: 1 });
            if (i % 3 === 0) push({ t0: t + i * 0.012, life: 0.12, x: x - 0.8, y, z, s0: 1.6, s1: 2.2, tau: 0.05, a0: 1, kind: 1, rot: rng() * 6, cr: 1, cg: 0.7, cb: 0.35 });
          }
          this.sounds.push({ t, x, y: 20, z: zc, type: 'volley' });
        }
        for (let t = 40; t < 82; t += 0.3 / Math.max(0.5, FXS)) {
          const x = -320 - rng() * 800, z = -450 + rng() * 1000;
          push({ t0: t, life: 70, x, y: B.groundY(x, z) + 3 + rng() * 8, z, s0: 18, s1: 34 + rng() * 34, tau: 20, a0: 0.11, kind: 0, rot: rng() * 6, rs: 0.01, cr: 0.8, cg: 0.8, cb: 0.79, wind: 0.8, rise: 0.06 });
        }
      }
      // inslagen rond de schans
      const RX = L.redoubt[0], RZ = L.redoubt[1];
      const impacts = [];
      for (let t = 34; t < 96; t += 1.4 + rng() * 2.6) {
        const a = Math.PI + (rng() - 0.5) * 2.6; let r = 38 + rng() * 70;
        if (rng() < 0.2) { r = 8 + rng() * 14; }
        impacts.push([t, RX + Math.cos(a) * r, RZ + Math.sin(a) * r]);
      }
      // Russische kogels slaan in tussen de Franse colonnes
      for (let t = 38; t < 96; t += 0.8 + rng() * 1.2) impacts.push([t, -1300 - rng() * 400 + Math.max(0, t - 36), 300 + rng() * 1000]);
      // twee dichtbij tijdens de batterijscène
      impacts.push([50.6, RX - 34, RZ + 9], [56.2, RX - 39, RZ - 14], [59.4, RX + 14, RZ + 20]);
      impacts.forEach(([t, x, z]) => {
        const y = B.groundY(x, z);
        for (let i = 0; i < Math.ceil(16 * FXS); i++) {
          const a = rng() * 6.28, h = rng();
          push({
            t0: t, life: 2.8 + rng() * 1.5, x, y: y + 0.3, z, vx: Math.cos(a) * (2 + rng() * 6), vy: 9 + h * 16, vz: Math.sin(a) * (2 + rng() * 6), k: 0.6,
            grav: 9.8, s0: 0.6 + rng() * 0.8, s1: 2.5 + rng() * 2.5, tau: 0.8, a0: 0.95, kind: 2, rot: rng() * 6, rs: (rng() - 0.5) * 2, cr: DIRT[0], cg: DIRT[1], cb: DIRT[2]
          });
        }
        for (let i = 0; i < Math.ceil(10 * FXS); i++) {
          const a = rng() * 6.28;
          push({
            t0: t + 0.05 + rng() * 0.3, life: 14 + rng() * 10, x, y: y + 0.6, z, vx: Math.cos(a) * 5, vy: 2 + rng() * 5, vz: Math.sin(a) * 5, k: 1.2,
            rise: 0.4, s0: 1.5, s1: 8 + rng() * 6, tau: 2.5, a0: 0.55, kind: 3, rot: rng() * 6, rs: 0.1, cr: 0.36, cg: 0.32, cb: 0.27, wind: 1
          });
        }
        push({ t0: t, life: 0.18, x, y: y + 1.2, z, s0: 4, s1: 7, tau: 0.1, a0: 1, kind: 1, rot: rng() * 6, cr: 1, cg: 0.55, cb: 0.25 });
        this.flashes.push({ t, x, y: y + 2, z, near: true, boom: true });
        this.sounds.push({ t, x, y, z, type: 'impact' });
      });

      // stof opgeworpen door de marcherende colonne
      {
        const ca = L.roadBattery[2], cb = L.roadBattery[3];
        const dl = Math.hypot(cb[0] - ca[0], cb[1] - ca[1]); const dx = (cb[0] - ca[0]) / dl, dz = (cb[1] - ca[1]) / dl;
        for (let t = 28; t < 47; t += 0.07 / FXS) {
          const head = (t - 32) * 1.35 + 40; const along = head - rng() * 53; const side = (rng() - 0.5) * 4.5;
          const x = ca[0] + dx * along - dz * side, z = ca[1] + dz * along + dx * side;
          push({ t0: t, life: 7 + rng() * 4, x, y: B.groundY(x, z) + 0.2, z, vx: (rng() - 0.5), vy: 0.3, vz: (rng() - 0.5), k: 1, rise: 0.15,
            s0: 0.8, s1: 4 + rng() * 3, tau: 2.5, a0: 0.16, kind: 3, rot: rng() * 6, rs: 0.1, cr: 0.5, cg: 0.43, cb: 0.34, wind: 0.8 });
        }
      }
      // rook van kampvuren bij de reserves
      [[-560, 330], [-430, 170], [-880, 1010], [-720, 760], [-300, 60], [150, -60], [60, 120]].forEach(([x, z], ci) => {
        const y = B.groundY(x, z) + 0.5;
        for (let t = -40; t < 100; t += 0.9 / FXS) push({ t0: t + ci * 0.1, life: 30, x: x + (rng() - 0.5), y, z: z + (rng() - 0.5), rise: 1.1 + rng() * 0.4, s0: 0.6, s1: 9 + rng() * 5, tau: 12, a0: 0.2, kind: 0, rot: rng() * 6, rs: 0.04, cr: 0.6, cg: 0.6, cb: 0.62, wind: 1.1 });
      });
      // hoge donkere rookkolommen boven het slagveld (brandende wagens en boerderijen)
      [[-1450, -120], [-2050, 260]].forEach(([x, z], ci) => {
        const y = B.groundY(x, z) + 2;
        for (let t = 20 + ci * 3; t < 100; t += 0.6 / Math.max(0.5, FXS)) {
          push({ t0: t, life: 60, x: x + (rng() - 0.5) * 10, y, z: z + (rng() - 0.5) * 10, rise: 3.6 + rng() * 1.4, s0: 18, s1: 80 + rng() * 40, tau: 12, a0: 0.45,
            kind: 3, rot: rng() * 6, rs: 0.04, cr: 0.14, cg: 0.13, cb: 0.125, wind: 0.5 });
        }
      });
      // het brandende Borodino
      const fires = (L.houses || []).filter((h, i) => i % 6 === 1).slice(0, 5);
      this.fireSpots = fires;
      fires.forEach(([x, z], fi) => {
        const y = B.groundY(x, z) + 3;
        for (let t = -70 + fi * 0.3; t < 100; t += 0.55 / FXS) {
          push({
            t0: t, life: 55 + rng() * 15, x: x + (rng() - 0.5) * 4, y, z: z + (rng() - 0.5) * 4, vx: 0, vy: 0, vz: 0, k: 1,
            rise: 2.4 + rng() * 1.2, s0: 9, s1: 40 + rng() * 20, tau: 9, a0: 0.5, kind: 3, rot: rng() * 6, rs: 0.05,
            cr: 0.17, cg: 0.16, cb: 0.15, wind: 1.6
          });
          if (rng() < 0.5) push({ t0: t, life: 0.9, x: x + (rng() - 0.5) * 3, y: y - 1.5, z: z + (rng() - 0.5) * 3, rise: 2, s0: 3, s1: 4, tau: 0.5, a0: 0.25, kind: 1, rot: rng() * 6, cr: 1, cg: 0.45, cb: 0.15 });
        }
      });

      // ochtendnevel boven de Kolotsja
      for (let i = 0; i < 140; i++) {
        const seg = Math.floor(rng() * (L.river.length - 1)); const f = rng();
        const a = L.river[seg], b = L.river[seg + 1];
        const x = a[0] + (b[0] - a[0]) * f + (rng() - 0.5) * 260, z = a[1] + (b[1] - a[1]) * f + (rng() - 0.5) * 260;
        push({
          t0: -60, life: 200, x, y: B.groundY(x, z) + 6 + rng() * 10, z, s0: 90 + rng() * 80, s1: 100 + rng() * 80, tau: 50, a0: 0.22, kind: 4,
          rot: rng() * 6, rs: 0.01, cr: 0.85, cg: 0.86, cb: 0.88, wind: 0.6
        });
      }

      // de rookdeken die over het veld blijft hangen
      for (let t = 26; t < 96; t += 0.2 / FXS) {
        const pick = rng();
        let x, z;
        if (pick < 0.45) { x = -2020 + (rng() - 0.5) * 260; z = -300 + rng() * 2200; }
        else if (pick < 0.8) { x = -1350 + (rng() - 0.5) * 300; z = -200 + rng() * 2500; }
        else { x = -1450 + (rng() - 0.5) * 300 + Math.max(0, t - 36); z = 250 + rng() * 1100; }
        push({
          t0: t, life: 90, x, y: B.groundY(x, z) + 5 + rng() * 8, z, vx: 0, vy: 0, vz: 0, k: 1, rise: 0.1, s0: 20, s1: 50 + rng() * 50, tau: 25, a0: 0.32, kind: 0,
          rot: rng() * 6, rs: 0.01, cr: 0.74, cg: 0.73, cb: 0.71, wind: 1
        });
      }

      // naar Float32Array
      for (const key in P) P[key] = Float32Array.from(P[key]);
      this.N = P.t0.length;
      this.sounds.sort((a, b) => a.t - b.t);
      this.order = new Uint32Array(MAXP); this.depth = new Float32Array(MAXP);
      this.tmp = { x: new Float32Array(MAXP), y: new Float32Array(MAXP), z: new Float32Array(MAXP), s: new Float32Array(MAXP), a: new Float32Array(MAXP), r: new Float32Array(MAXP), i: new Uint32Array(MAXP) };
      B.log && B.log('deeltjes gepland: ' + this.N);
    },

    update(t, camera, mistAmount) {
      const P = this.P, N = this.N, T = this.tmp;
      const wx = B.U.uWind.value.x, wz = B.U.uWind.value.y;
      const cp = camera.position; const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
      let n = 0;
      for (let i = 0; i < N && n < MAXP; i++) {
        const u = t - P.t0[i];
        if (u < 0 || u > P.life[i]) continue;
        const kd = P.kind[i];
        const k = P.k[i];
        const f = k > 0 ? (1 - Math.exp(-k * u)) / k : u;
        const w = P.wind[i];
        let x = P.x[i] + P.vx[i] * f + wx * u * w;
        let y = P.y[i] + P.vy[i] * f + P.rise[i] * u - 0.5 * P.grav[i] * u * u;
        let z = P.z[i] + P.vz[i] * f + wz * u * w;
        if (kd === 2 && y < P.y[i] - 0.3) y = P.y[i] - 0.3;
        const lf = u / P.life[i];
        const size = P.s0[i] + (P.s1[i] - P.s0[i]) * (1 - Math.exp(-u / P.tau[i]));
        let a = P.a0[i];
        if (kd === 1) a *= 1 - lf;
        else if (kd === 2) a *= Math.min(1, u * 10) * (1 - lf * lf);
        else if (kd === 4) a *= mistAmount * (0.6 + 0.4 * Math.sin(u * 0.05 + i));
        else a *= Math.min(1, u * 4) * Math.pow(1 - lf, 1.6) * (1 - 0.5 * B.smooth(0, 1, (size - P.s0[i]) / (P.s1[i] - P.s0[i] + 0.01)));
        if (a < 0.004) continue;
        const dz = (x - cp.x) * fwd.x + (y - cp.y) * fwd.y + (z - cp.z) * fwd.z;
        if (dz < -size) continue;
        T.x[n] = x; T.y[n] = y; T.z[n] = z; T.s[n] = size; T.a[n] = a; T.r[n] = P.rot[i] + P.rs[i] * u; T.i[n] = i;
        this.depth[n] = dz; this.order[n] = n; n++;
      }
      const ord = Array.prototype.slice.call(this.order.subarray(0, n));
      const D = this.depth;
      ord.sort((a, b) => D[b] - D[a]);
      const ap = this.aPos.array, ad = this.aData.array, ac = this.aCol.array;
      for (let j = 0; j < n; j++) {
        const m = ord[j], i = T.i[m];
        ap[j * 3] = T.x[m]; ap[j * 3 + 1] = T.y[m]; ap[j * 3 + 2] = T.z[m];
        ad[j * 4] = T.s[m]; ad[j * 4 + 1] = T.r[m]; ad[j * 4 + 2] = T.a[m]; ad[j * 4 + 3] = P.kind[i];
        ac[j * 3] = P.cr[i]; ac[j * 3 + 1] = P.cg[i]; ac[j * 3 + 2] = P.cb[i];
      }
      this.geo.instanceCount = n;
      this.aPos.needsUpdate = true; this.aData.needsUpdate = true; this.aCol.needsUpdate = true;
      this.alive = n;
    },

    /* de rook vanuit de zon bekijken en de dichtheid optellen */
    renderShadow(renderer, center, half) {
      const c = this.shCam, sd = B.U.uSunDir.value;
      c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.updateProjectionMatrix();
      c.position.copy(center).addScaledVector(sd, 3000); c.lookAt(center); c.updateMatrixWorld();
      // deeltjes moeten naar de zoncamera kijken: zelfde buffers, andere camera
      renderer.setRenderTarget(this.shRT); renderer.setClearColor(0x000000, 1); renderer.clear();
      renderer.render(this.shScene, c);
      const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      B.U.uSmokeMat.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      B.U.uSmokeOn.value = 1;
    },

    /* sterkste mondingsflits dichtbij de camera, voor een lamp en cameraschok */
    nearFlash(t, cp) {
      let best = null, bi = 0, shake = 0;
      for (const f of this.flashes) {
        const u = t - f.t;
        if (u < 0 || u > 0.9) continue;
        const d = Math.hypot(f.x - cp.x, f.y - cp.y, f.z - cp.z);
        if (d > 160) continue;
        const inten = Math.exp(-u * 18) * (f.boom ? 1.3 : 1);
        if (inten / (1 + d * 0.05) > bi) { bi = inten / (1 + d * 0.05); best = f; }
        shake += Math.exp(-u * 5) * (f.boom ? 2.0 : 1.2) / (1 + d * 0.12);
      }
      return { f: best, i: bi, shake };
    }
  };
})();
