/* Borodino 1812 — het landschap: terrein, hemel, rivier, bossen, dorpen, kerk en de schans. */
'use strict';
(function () {
  const S = B.smooth, lerp = B.lerp;

  /* Plattegrond (meters; x = oost, z = zuid). Losjes naar de echte situatie:
   * Gorki-heuvel (uitkijkpunt), de Kolotsja, het dorp Borodino met zijn witte kerk,
   * en de grote batterij (Rajevski-schans) ten zuidwesten. */
  const L = B.L = {
    river: [[-3600, 2300], [-2700, 1700], [-2050, 1150], [-1750, 450], [-1500, -150], [-1250, -520], [-850, -900], [-350, -1350], [200, -2100], [700, -3300]],
    roadMain: [[5000, -420], [800, -250], [120, -130], [-500, -420], [-1000, -700], [-1250, -760], [-1700, -950], [-3600, -1350], [-6000, -1700]],
    roadBattery: [[120, -130], [-200, 180], [-500, 420], [-800, 610], [-1045, 700]],
    redoubt: [-1100, 700], redR: 30,
    church: [-955, -630],
    gunAngles: []
  };
  for (let k = -4; k <= 4; k++) L.gunAngles.push(Math.PI + k * 0.25);
  /* koude opening: camera op de westhelling van de heuvel bij Gorki, pant van zuidwest naar noordwest */
  L.cold = { C: [-188, -40], a0: Math.PI - 0.55, a1: Math.PI + 0.41 };
  /* de schans als lunet: twee rechte facen met een saillant naar het westen, korte flanken,
   * open aan de achterkant (keel). Lokale punten: x = oost, z = zuid. */
  L.lunette = [[16, -30], [-14, -28], [-36, 0], [-14, 28], [16, 30]].map(p => [L.redoubt[0] + p[0], L.redoubt[1] + p[1]]);
  L.gunSpots = [];
  (function () {
    const P = L.lunette;
    const put = (i, ts) => {
      const a = P[i], b = P[i + 1]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      const nx = -dz / l, nz = dx / l;
      for (const t of ts) {
        const wx = a[0] + dx * t, wz = a[1] + dz * t;
        L.gunSpots.push({ x: wx - nx * 3.4, z: wz - nz * 3.4, wx, wz, nx, nz });
      }
    };
    put(0, [0.5]); put(1, [0.2, 0.4, 0.6, 0.8]); put(2, [0.2, 0.4, 0.6, 0.8]); put(3, [0.5]);
  })();
  function inPoly(P, x, z) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      if (((P[i][1] > z) !== (P[j][1] > z)) && (x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c;
    }
    return c;
  }
  B.inLunette = (x, z) => inPoly(L.lunette, x, z);

  function distPoly(pts, x, z) {
    let best = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
      const dx = bx - ax, dz = bz - az;
      let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ax + dx * t - x, ez = az + dz * t - z;
      const d = ex * ex + ez * ez;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  B.distPoly = distPoly;
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  B.angDiff = angDiff;

  const RX = L.redoubt[0], RZ = L.redoubt[1], R = L.redR;
  function rawH(x, z) {
    let h = 16 + 11 * B.fbm2(x / 1300 + 11, z / 1300 - 7, 4) + 3.2 * B.fbm2(x / 300, z / 300, 3) + 0.45 * B.fbm2(x / 45, z / 45, 2);
    const dr = distPoly(L.river, x, z);
    h = lerp(h, 2.2 + dr * 0.03, S(430, 40, dr));
    h = lerp(h, -1.7, S(13, 5, dr));
    h += 52 * Math.exp(-(x * x + z * z) / (2 * 205 * 205));
    const rx = x - RX, rz = z - RZ;
    h += 7 * Math.exp(-(rx * rx + rz * rz) / (2 * 120 * 120));
    h += 70 * S(-2200, -3400, x) * (0.65 + 0.35 * B.fbm2(x / 900, z / 700, 3));
    return h;
  }
  const plateau = rawH(RX, RZ) - 0.4;
  L.plateau = plateau;

  function H(x, z) {
    let h = rawH(x, z);
    const rd = Math.min(distPoly(L.roadMain, x, z), distPoly(L.roadBattery, x, z));
    h -= 0.25 * S(5, 1, rd);
    const rx = x - RX, rz = z - RZ;
    if (Math.abs(rx) < 110 && Math.abs(rz) < 110) {
      const d = distPoly(L.lunette, x, z);
      const inside = inPoly(L.lunette, x, z);
      const dc = inside ? 0 : d;
      h = lerp(h, plateau, S(50, 6, dc));
      let wall = 3.0 * Math.exp(-Math.pow(d / 3.3, 2));
      let notch = 0;
      for (const g of L.gunSpots) { const dd = Math.hypot(x - g.wx, z - g.wz); notch = Math.max(notch, Math.exp(-(dd / 1.4) * (dd / 1.4))); }
      wall *= 1 - 0.55 * notch;
      h += wall;
      const gorge = S(20, 11, rx);
      if (!inside) h -= 2.3 * Math.exp(-Math.pow((d - 7.5) / 2.6, 2)) * gorge;
      // kraters van inslaande kogels rond de schans
      if (!inside) h -= 0.5 * Math.max(0, B.noise2(x / 6, z / 6) - 0.55) * 4 * S(5, 14, d) * S(110, 60, Math.hypot(rx, rz));
    }
    return h;
  }
  B.H = H;

  /* ---------- terrein: rechthoekig rooster met verdichting rond de draaiplekken ---------- */
  function axis(foci) {
    const out = []; let c = -7000;
    while (c < 7000) {
      out.push(c);
      let s = 40;
      for (const f of foci) {
        const d = Math.abs(c - f[0]);
        const sp = (d < 40 ? 0.8 + 0.005 * d : 1.0 + 0.09 * (d - 40)) * f[1] * (B.terrMul || 1);
        if (sp < s) s = sp;
      }
      c += s;
    }
    out.push(7000);
    return out;
  }
  let xs, zs, nx, nz, hgt;
  function makeGrid() {
    xs = axis([[RX, 1], [-650, 1.2], [0, 1.1], [L.church[0], 2.5], [-1380, 3], [-200, 1.4]]);
    zs = axis([[RZ, 1], [500, 1.2], [0, 1.1], [L.church[1], 2.5], [-860, 3], [-45, 1.4]]);
    nx = xs.length; nz = zs.length;
    hgt = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) hgt[j * nx + i] = H(xs[i], zs[j]);
  }

  function search(arr, v) {
    let lo = 0, hi = arr.length - 2;
    if (v <= arr[0]) return 0; if (v >= arr[hi + 1]) return hi;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= v) lo = m; else hi = m - 1; }
    return lo;
  }
  /* exacte hoogte van het getekende terrein (zelfde driehoeken) */
  B.groundY = function (x, z) {
    const i = search(xs, x), j = search(zs, z);
    const u = B.clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1), v = B.clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
    const ha = hgt[j * nx + i], hb = hgt[j * nx + i + 1], hc = hgt[(j + 1) * nx + i], hd = hgt[(j + 1) * nx + i + 1];
    if (u + v < 1) return ha + (hb - ha) * u + (hc - ha) * v;
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  };

  const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
  B.lin = lin;
  const C = {
    grass: lin('#5f6a34'), lush: lin('#4c5e2a'), dry: lin('#8a8150'), stubble: lin('#a8955f'),
    meadow: lin('#6f8236'), trampled: lin('#4f5a2c'), dirt: lin('#6e5c45'), mud: lin('#4a3d30'), earth: lin('#7a6a52'), bank: lin('#3f4d24'), sand: lin('#8a7a5c')
  };
  const hash2 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  function forestMask(x, z) {
    const n = B.fbm2(x / 760 + 3.1, z / 760 - 5.7, 4);
    const far = Math.hypot(x + 600, z - 100);
    let m = S(0.2, 0.28, n + S(2600, 4200, far) * 0.12);
    // Utitsa-bos in het zuiden
    m = Math.max(m, S(0.0, 0.1, B.fbm2(x / 400, z / 400, 3) + 0.1) * S(1900, 2300, z) * S(-400, -1200, x) * 0);
    const keep = [[0, 0, 360], [RX, RZ, 420], [-650, 500, 260], [L.church[0], L.church[1], 260], [-1700, 400, 500], [-2300, 250, 450]];
    for (const k of keep) m *= S(k[2] * 0.75, k[2], Math.hypot(x - k[0], z - k[1]));
    m *= S(70, 120, distPoly(L.river, x, z));
    m *= S(25, 45, Math.min(distPoly(L.roadMain, x, z), distPoly(L.roadBattery, x, z)));
    return m;
  }
  B.forestMask = forestMask;

  function groundColor(out, x, z, slope) {
    const dr = distPoly(L.river, x, z);
    const u = x * 0.94 + z * 0.34, v = -x * 0.34 + z * 0.94;
    const id = hash2(Math.floor(u / 75), Math.floor(v / 240));
    let c = C.grass.clone();
    if (id < 0.3) c.copy(C.stubble); else if (id < 0.5) c.copy(C.dry); else if (id < 0.62) c.lerp(C.dry, 0.5);
    // binnen het dal en bij de rivier: weide
    c.lerp(C.lush, S(320, 120, dr));
    c.lerp(C.bank, S(40, 14, dr));
    c.lerp(C.sand, S(13, 8, dr));
    // bosbodem
    c.lerp(C.bank, forestMask(x, z) * 0.8);
    // wegen
    const rd = Math.min(distPoly(L.roadMain, x, z), distPoly(L.roadBattery, x, z));
    c.lerp(C.dirt, S(7, 2.5, rd) * 0.95);
    // schans: omgewoelde aarde
    const r = Math.hypot(x - RX, z - RZ);
    const dl = Math.abs(x - RX) < 110 && Math.abs(z - RZ) < 110 ? distPoly(L.lunette, x, z) : 999;
    const ins = dl < 999 && inPoly(L.lunette, x, z);
    c.lerp(C.mud, (ins ? 0.85 : S(30, 8, dl) * 0.85));
    c.lerp(C.earth, S(11, 4, dl) * 0.9 * (ins ? S(1.5, 4, dl) : 1));
    c.lerp(C.mud, S(120, 50, r) * S(0.7, 0.85, B.noise2(x / 9, z / 9) * 0.5 + 0.5) * 0.45);
    // heuvel bij Gorki: vertrapt rond het hoofdkwartier
    c.lerp(C.dry, S(60, 20, Math.hypot(x + 20, z - 10)) * 0.4);
    c.lerp(C.meadow, S(360, 220, Math.hypot(x, z)) * 0.9);
    // het dal onder Gorki: vertrapt, donkerder groen (het slagveld van de opening)
    const vmask = S(-180, -320, x) * S(-1350, -1150, x) * S(-700, -550, z) * S(800, 650, z);
    c.lerp(C.trampled, vmask * 0.8);
    c.lerp(C.earth, B.clamp(slope * 1.6 - 0.35, 0, 0.7));
    const n = B.fbm2(x / 35, z / 35, 2) * 0.12;
    c.multiplyScalar(1 + n);
    out.copy(c);
  }

  function tileNormalTex(size, seed, strength) {
    const r = B.rng(seed); const h = new Float32Array(size * size);
    const octs = [[8, 1], [16, 0.55], [32, 0.3], [64, 0.18], [128, 0.1]];
    for (const [P, amp] of octs) {
      const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = r();
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = x / size * P, fy = y / size * P; const ix = Math.floor(fx), iy = Math.floor(fy);
        let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const a = g[(iy % P) * P + ix % P], b = g[(iy % P) * P + (ix + 1) % P], c = g[((iy + 1) % P) * P + ix % P], d = g[((iy + 1) % P) * P + (ix + 1) % P];
        h[y * size + x] += amp * lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
      }
    }
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const hx = h[y * size + (x + 1) % size] - h[y * size + (x - 1 + size) % size];
      const hy = h[((y + 1) % size) * size + x] - h[((y - 1 + size) % size) * size + x];
      let nx_ = -hx * strength, ny_ = -hy * strength, nz_ = 1; const l = Math.hypot(nx_, ny_, nz_);
      const k = (y * size + x) * 4;
      data[k] = (nx_ / l * 0.5 + 0.5) * 255; data[k + 1] = (ny_ / l * 0.5 + 0.5) * 255; data[k + 2] = (nz_ / l * 0.5 + 0.5) * 255; data[k + 3] = 255;
    }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }

  function buildTerrain(scene) {
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), wet = new Float32Array(nx * nz);
    const c = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = xs[i], z = zs[j];
      pos[k * 3] = x; pos[k * 3 + 1] = hgt[k]; pos[k * 3 + 2] = z;
      uv[k * 2] = x / 1.6; uv[k * 2 + 1] = z / 1.6;
      const i2 = Math.min(i + 1, nx - 1), j2 = Math.min(j + 1, nz - 1);
      const sx = (hgt[j * nx + i2] - hgt[k]) / Math.max(0.5, xs[i2] - x || 1), sz = (hgt[j2 * nx + i] - hgt[k]) / Math.max(0.5, zs[j2] - z || 1);
      groundColor(c, x, z, Math.hypot(sx, sz));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      // waar het nat is: vertrapte modder bij de schans, wagensporen, rivieroever
      let w = 0;
      if (Math.abs(x - RX) < 120 && Math.abs(z - RZ) < 120) {
        const dl = distPoly(L.lunette, x, z);
        w = Math.max(w, (inPoly(L.lunette, x, z) ? 0.9 : S(40, 8, dl) * 0.75));
      }
      if (Math.abs(x + 600) < 700 && Math.abs(z - 300) < 600) w = Math.max(w, S(4.5, 1.2, distPoly(L.roadBattery, x, z)) * 0.8);
      w = Math.max(w, S(26, 12, distPoly(L.river, x, z)) * 0.6);
      wet[k] = w;
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let p = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
      idx[p++] = a; idx[p++] = cc; idx[p++] = b; idx[p++] = b; idx[p++] = cc; idx[p++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aWet', new THREE.BufferAttribute(wet, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const nmap = tileNormalTex(256, 77, 4);
    const m = B.std({ vertexColors: true, roughness: 0.97, normalMap: nmap, normalScale: new THREE.Vector2(0.55, 0.55) }, 'terrain', (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWet; varying float vWet;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = aWet;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWet;\n' + B.GLSL_NOISE + B.GLSL_BUMP)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 wq = vFogWorld.xz;
          float n1 = fbm3v(wq*0.31); float n2 = vnoise(wq*2.1); float n3 = vnoise(wq*8.7);
          diffuseColor.rgb *= 0.8 + 0.4*n1 + 0.12*(n2-0.5) + 0.1*(n3-0.5);
          float dryp = smoothstep(0.52, 0.78, fbm3v(wq*0.045 + 7.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(1.22,1.06,0.7), dryp*0.6);
          // plassen en natte modder
          float pud = smoothstep(0.7, 0.78, fbm3v(wq*0.45 + 3.1) + 0.12*vnoise(wq*3.0)) * vWet * vWet;
          float damp = vWet * (0.55 + 0.45*vnoise(wq*0.8));
          diffuseColor.rgb *= mix(1.0, 0.62, damp) * mix(1.0, 0.35, pud);
          // fijne aardkluiten en voetsporen
          float camD = length(vFogWorld - cameraPosition);
          float bh = (fbm3v(wq*3.3)*0.05 + vnoise(wq*17.0)*0.012 + vnoise(wq*41.0)*0.004) * (1.0 - pud) * smoothstep(90.0, 8.0, camD);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.55, damp*0.6);
          roughnessFactor = mix(roughnessFactor, 0.2, pud);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = bumpN(normal, -vViewPosition, bh);
          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          normal = normalize(mix(normal, upV, pud * 0.75));`);
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true; mesh.castShadow = true;
    scene.add(mesh);
    B.terrainInfo = { nx, nz, tris: idx.length / 3 };
    return mesh;
  }

  /* ---------- hemel ---------- */
  B.GLSL_SKY = B.GLSL_NOISE + B.GLSL_ATMOS + /* glsl */`
  uniform float uCloud; uniform float uTime; uniform float uRays; uniform float uCloudDark; uniform float uCloudScale; uniform float uSkyBlue;
  float cloudD(vec2 p){
    float n = fbmv(p*1.2)*0.62 + fbmv(p*4.3+3.0)*0.28 + vnoise(p*13.0)*0.1;
    return smoothstep(0.6-uCloud*0.33, 0.84-uCloud*0.3, n);
  }
  vec3 skyFull(vec3 d, float withSun){
    vec3 col = skyCore(d, withSun);
    // helderder blauw weg van de zon (koude opening)
    if(uSkyBlue > 0.0){
      float muS = max(dot(d, uSunDir), 0.0);
      col = mix(col, col * vec3(0.5, 0.72, 1.18), uSkyBlue * smoothstep(0.0, 0.22, d.y) * (1.0 - pow(muS, 3.0)));
    }
    float hy = d.y;
    if(hy > 0.0){
      vec2 p = d.xz/(hy+0.16) * 0.9 * uCloudScale + uTime*vec2(0.0045, 0.0018);
      float cov = cloudD(p) * smoothstep(0.0, 0.08, hy);
      // zelfschaduw: hoeveel wolk ligt er tussen dit punt en de zon?
      vec2 sd2 = normalize(uSunDir.xz + 1e-4);
      float occ = cloudD(p + sd2*0.06) * 0.5 + cloudD(p + sd2*0.15) * 0.35 + cloudD(p + sd2*0.3) * 0.25;
      float mu = dot(d, uSunDir);
      vec3 amb = skyCore(vec3(0.0,1.0,0.0), 0.0);
      vec3 lit = uSunColor*(0.38 + 1.2*pow(max(mu,0.0),4.0)) * exp(-occ*1.8) * mix(vec3(1.0), vec3(0.86, 0.92, 1.05), uSkyBlue) + amb*0.85;
      vec3 dark = amb*0.5 + uSunColor*0.05;
      vec3 cc = mix(lit, dark, smoothstep(0.35, 1.0, cov) * 0.7);
      cc += uSunColor * 3.0 * pow(max(mu,0.0), 12.0) * (1.0-cov) * smoothstep(0.0, 0.3, cov);
      float thick = smoothstep(0.55, 1.0, cov) * smoothstep(0.0, 0.5, occ);
      cc *= 1.0 - uCloudDark * (0.3 * smoothstep(0.3, 1.0, cov) + 0.45 * thick);
      col = mix(col, cc, cov*0.95);
      // zonnestralen: lichtbanen die vanuit gaten in het wolkendek naar de zon lopen
      if(uRays > 0.0){
        vec2 ps = uSunDir.xz/(max(uSunDir.y, 0.05)+0.16) * 0.9 * uCloudScale + uTime*vec2(0.0045, 0.0018);
        float acc = 0.0;
        for(int i = 0; i < 10; i++){ float f = (float(i) + 0.5) / 10.0; acc += 1.0 - cloudD(mix(p, ps, f)); }
        acc /= 10.0;
        float mr = max(mu, 0.0);
        col += uSunColor * uRays * pow(acc, 3.0) * (0.12*pow(mr, 10.0) + 0.9*pow(mr, 40.0)) * (1.0 - cov*0.5);
      }
    }
    col = mix(col, fogColorDir(d), clamp(exp(-max(hy,0.0)*22.0)*0.7, 0.0, 1.0));
    return col;
  }`;

  function buildSky(scene) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: Object.assign({ uWithSun: { value: 1 } }, B.U),
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; gl_Position.z = gl_Position.w*0.99999; }',
      fragmentShader: B.GLSL_SKY + 'uniform float uWithSun; varying vec3 vW; void main(){ vec3 d = normalize(vW - cameraPosition); gl_FragColor = vec4(skyFull(d, uWithSun), 1.0); }'
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(14000, 48, 24), m);
    sky.renderOrder = -10; sky.frustumCulled = false;
    scene.add(sky);
    return sky;
  }

  /* ---------- rivier ---------- */
  function buildRiver(scene) {
    const pts = L.river.map(p => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(pts);
    const N = 900, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N; const p = curve.getPointAt(t); const tg = curve.getTangentAt(t);
      const w = 9 + 2.5 * Math.sin(t * 40);
      pos.push(p.x - tg.z * w, -0.35, p.z + tg.x * w, p.x + tg.z * w, -0.35, p.z - tg.x * w);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, B.U),
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: B.GLSL_NOISE + B.GLSL_ATMOS + /* glsl */`uniform float uTime; varying vec3 vW;
        void main(){
          vec3 V = normalize(vW - cameraPosition);
          vec2 p = vW.xz; float t = uTime;
          vec2 g = vec2(vnoise(p*0.45+vec2(t*0.3,0.0)) - vnoise(p*0.45+vec2(0.37,t*0.25)),
                        vnoise(p*1.3-vec2(t*0.4,0.0)) - vnoise(p*1.3+vec2(0.71,-t*0.35)));
          vec3 N = normalize(vec3(g.x*0.12, 1.0, g.y*0.12));
          vec3 Rf = reflect(V, N); Rf.y = abs(Rf.y);
          vec3 refl = skyCore(Rf, 1.0);
          float fres = 0.02 + 0.98*pow(1.0 - max(dot(-V, N), 0.0), 5.0);
          vec3 deep = vec3(0.018, 0.026, 0.02);
          vec3 col = mix(deep, refl, fres);
          gl_FragColor = vec4(applyFog(col, vW), 1.0);
        }`
    });
    const mesh = new THREE.Mesh(g, m);
    scene.add(mesh);
  }

  /* ---------- bomen ---------- */
  function crownColorFn(base, rng) {
    const b = lin(base);
    const v = 0.8 + rng() * 0.4;
    return (c, x, y, z, nx_, ny_, nz_) => {
      const ao = 0.45 + 0.55 * (ny_ * 0.5 + 0.5);
      const n = 0.85 + 0.3 * (B.noise2(x * 1.7 + z, y * 1.7) * 0.5 + 0.5);
      c.copy(b).multiplyScalar(ao * v * n);
    };
  }
  function displace(geo, amt, seed) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + amt * B.noise2(x * 0.9 + seed, y * 0.9 + z * 0.7 - seed);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
    // zachte normalen: richting vanaf het midden mengen voor een bladmassa
    const n = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      const w = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, 0.65).normalize();
      n.setXYZ(i, w.x, w.y, w.z);
    }
    return geo;
  }
  /* bladkaarten: kleine vlakjes met een bladtextuur over de kruin, voor bomen dichtbij */
  function leafTexture() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    const r = B.rng(3);
    for (let i = 0; i < 46; i++) {
      const x = 20 + r() * 216, y = 20 + r() * 216, a = r() * 6.28, l = 14 + r() * 14;
      const v = 150 + r() * 105;
      g.fillStyle = 'rgb(' + Math.round(v * 0.92) + ',' + Math.round(v) + ',' + Math.round(v * 0.75) + ')';
      g.save(); g.translate(x, y); g.rotate(a);
      g.beginPath(); g.ellipse(0, 0, l, l * 0.42, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(60,60,40,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke();
      g.restore();
    }
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }
  function treeGeo(kind, lod, seed) {
    const hi = lod === 2;
    const rng = B.rng(seed); const P = new B.Parts();
    const blobs = [];
    if (kind === 'pine') {
      const th = 14;
      P.add(new THREE.CylinderGeometry(0.12, 0.3, th, hi ? 6 : 4, 1, true), '#4a3a2e', B.M(0, th / 2, 0));
      const n = hi ? 7 : lod ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const y = 3.5 + i * (th - 3) / n; const r = (2.6 - i * 2.2 / n) * (0.9 + rng() * 0.25);
        const cg = new THREE.ConeGeometry(r, 3.4, hi ? 9 : 5, 1, true);
        P.add(hi ? displace(cg, 0.12, seed + i) : cg, crownColorFn('#1b2619', rng), B.M(0, y + 1.6, 0, 0, rng() * 3));
        blobs.push({ x: 0, y: y + 1.0, z: 0, r: r * 0.85, sy: 0.55, col: '#22301f' });
      }
    } else {
      const birch = kind === 'birch';
      const th = birch ? 6 : 4.5;
      P.add(new THREE.CylinderGeometry(0.13, birch ? 0.2 : 0.3, th + 2, hi ? 7 : 4, 1, true), birch ? '#8f8a80' : '#3e352d', B.M(0, (th + 2) / 2, 0));
      const n = hi ? 6 : lod ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const r = (hi ? 2.0 : 2.7) + rng() * (birch ? 0.8 : 1.4);
        const a = rng() * Math.PI * 2, d = i === 0 ? 0 : 1.2 + rng() * 1.6;
        const col = birch ? '#4b5a2c' : (rng() < 0.5 ? '#2b3a1b' : '#34421f');
        const y = th + 1.6 + rng() * 3.5 + (i === 0 ? 2 : 0), sy = birch ? 1.35 : 0.85;
        const geo = displace(new THREE.IcosahedronGeometry(hi ? r * 0.86 : lod ? r : r * 1.15, lod ? 1 : 0), hi ? 0.3 : 0.2, seed * 3 + i);
        P.add(geo, crownColorFn(col, rng), B.M(Math.cos(a) * d, y, Math.sin(a) * d, 0, 0, 0, 1, sy, 1));
        blobs.push({ x: Math.cos(a) * d, y, z: Math.sin(a) * d, r, sy, col });
      }
      // takken
      if (hi) for (let i = 0; i < 4; i++) {
        const a = rng() * 6.28;
        P.add(new THREE.CylinderGeometry(0.05, 0.1, 3, 5, 1, true), birch ? '#8f8a80' : '#3e352d', B.M(Math.cos(a) * 0.8, th + 1.2, Math.sin(a) * 0.8, 0, a, 0.7));
      }
    }
    const core = P.geometry();
    if (!hi) return { core, leaves: null };
    // bladkaarten
    const pos = [], nor = [], col = [], uv = [];
    const q = new THREE.Quaternion(), v = new THREE.Vector3(), d = new THREE.Vector3();
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const bl of blobs) {
      const base = lin(bl.col);
      const m = kind === 'pine' ? 34 : 60;
      for (let i = 0; i < m; i++) {
        d.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1); if (d.lengthSq() < 0.01) d.set(0, 1, 0); d.normalize();
        const rr = bl.r * (0.7 + rng() * 0.38);
        const cx = bl.x + d.x * rr, cy = bl.y + d.y * rr * bl.sy, cz = bl.z + d.z * rr;
        q.setFromEuler(new THREE.Euler(rng() * 6.28, rng() * 6.28, rng() * 6.28));
        const sz = (kind === 'pine' ? 1.1 : 1.25) + rng() * 0.6;
        const ao = 0.35 + 0.65 * (d.y * 0.5 + 0.5); const vv = (0.75 + rng() * 0.5) * ao;
        for (const c of corners) {
          v.set(c[0] * sz, c[1] * sz, 0).applyQuaternion(q);
          pos.push(cx + v.x, cy + v.y, cz + v.z);
          nor.push(d.x, d.y * 0.8 + 0.2, d.z);
          col.push(base.r * vv * 1.5, base.g * vv * 1.5, base.b * vv * 1.5);
          uv.push(c[0] + 0.5, c[1] + 0.5);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    return { core, leaves: g };
  }
  const treeMat = (extra, key) => B.std(Object.assign({ vertexColors: true, roughness: 0.92 }, extra || {}), key || 'tree', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
        float sw = pow(max(position.y,0.0)/12.0, 2.0) * (0.18 + 0.12*sin(uTime*0.9 + ip.x*0.07));
        transformed.x += sw * sin(uTime*1.3 + ip.x*0.11 + ip.z*0.13);
        transformed.z += sw * 0.6 * cos(uTime*1.1 + ip.z*0.09);
      #endif`).replace('#include <common>', '#include <common>\nuniform float uTime;');
    if (extra && extra.map) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + B.GLSL_TRANSLUCENT('0.45', 'vec3(1.0, 1.2, 0.6)'));
  });

  function buildForests(scene, q) {
    const rng = B.rng(42);
    const focus = [[-150, 12], [-650, 500], [RX, RZ], [-1380, -860], [-188, -40]];
    const kinds = ['oak', 'birch', 'pine'];
    const lists = {};
    const step = q.trees;
    for (let gx = -5000; gx < 4000; gx += step) for (let gz = -4600; gz < 4600; gz += step) {
      const x = gx + (rng() - 0.5) * step * 0.9, z = gz + (rng() - 0.5) * step * 0.9;
      const far = Math.hypot(x + 600, z - 200);
      if (far > 4800) continue;
      if (far > 2600 && rng() < 0.45) continue;
      let m = forestMask(x, z);
      // losse bomen en houtwallen in het open veld
      const hedge = S(0.95, 0.985, B.noise2(x / 60, z / 60) * 0.5 + 0.5) * 0.12;
      const riverTrees = S(55, 22, distPoly(L.river, x, z)) * 0.55;
      m = Math.max(m, hedge, riverTrees);
      if (rng() > m) continue;
      const fd = Math.min(...focus.map(f => Math.hypot(x - f[0], z - f[1])));
      if (fd < 45) continue;
      if (Math.hypot(x - RX, z - RZ) < 200 || Math.hypot(x, z) < 120) continue;
      const nb = B.noise2(x / 300, z / 300);
      const kind = riverTrees > 0.2 ? 'oak' : nb > 0.25 ? 'pine' : nb < -0.3 ? 'birch' : 'oak';
      const hi = fd < (q.treeNear || 380) ? 2 : fd < (q.treeMid || 1300) ? 1 : 0;
      if (hi === 0 && rng() < 0.4) continue;
      const tile = Math.floor((x + 6000) / 2500) * 10 + Math.floor((z + 6000) / 2500);
      const key = kind + '|' + tile + '|' + hi;
      (lists[key] = lists[key] || []).push([x, z, 0.75 + rng() * 0.6, rng() * 6.28]);
    }
    {
      const CO = L.cold;
      for (let i = 0; i < 46; i++) {
        const a = CO.a1 + 0.3 + rng() * 0.4, r = 60 + rng() * 80;
        const x = CO.C[0] + Math.cos(a) * r, z = CO.C[1] + Math.sin(a) * r;
        const kind = rng() < 0.75 ? 'oak' : 'birch';
        const tile = Math.floor((x + 6000) / 2500) * 10 + Math.floor((z + 6000) / 2500);
        const key = kind + '|' + tile + '|2';
        (lists[key] = lists[key] || []).push([x, z, 0.95 + rng() * 0.5, rng() * 6.28]);
      }
    }
    const out = [];
    let total = 0; const geoCache = {}; const mat = treeMat();
    const ltex = leafTexture();
    const leafMat = treeMat({ map: ltex, alphaTest: 0.5, side: THREE.DoubleSide }, 'leaf');
    const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: ltex, alphaTest: 0.5 });
    for (const key in lists) {
      const arr = lists[key]; if (!arr.length) continue;
      const kind = key.split('|')[0], hi = +key.split('|')[2];
      const variants = hi === 2 ? 3 : 2;
      for (let v = 0; v < variants; v++) {
        const sub = arr.filter((_, i) => i % variants === v);
        if (!sub.length) continue;
        const gk = kind + hi + v; if (!geoCache[gk]) geoCache[gk] = treeGeo(kind, hi, 100 + v * 7 + kind.length);
        const mesh = new THREE.InstancedMesh(geoCache[gk].core.clone(), mat, sub.length);
        const m4 = new THREE.Matrix4();
        sub.forEach((t, i) => {
          m4.compose(new THREE.Vector3(t[0], B.groundY(t[0], t[1]) - 0.3, t[1]),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t[3]), new THREE.Vector3(t[2] * (hi ? 1 : 1.15), t[2] * (0.85 + (i % 7) * 0.05) * (hi ? 1 : 1.15), t[2] * (hi ? 1 : 1.15)));
          mesh.setMatrixAt(i, m4);
        });
        mesh.castShadow = true; mesh.receiveShadow = true;
        B.fitInstBounds(mesh);
        scene.add(mesh); out.push(mesh); total += sub.length;
        if (geoCache[gk].leaves) {
          const lm = new THREE.InstancedMesh(geoCache[gk].leaves.clone(), leafMat, sub.length);
          lm.instanceMatrix = mesh.instanceMatrix;
          lm.castShadow = true; lm.receiveShadow = true;
          lm.customDepthMaterial = leafDepth;
          B.fitInstBounds(lm);
          scene.add(lm); out.push(lm); B.leafTrees = (B.leafTrees || 0) + sub.length;
        }
      }
    }
    B.treeCount = total;
    return out;
  }

  /* ---------- gras rond de draaiplekken ---------- */
  function grassGeo() {
    const rng = B.rng(9); const pos = [], nor = [], col = [];
    const base = lin('#39421d'), tipA = lin('#86844a'), tipB = lin('#677238');
    const blades = 12;
    for (let b = 0; b < blades; b++) {
      const a = rng() * Math.PI * 2, d = rng() * 0.28;
      const ox = Math.cos(a) * d, oz = Math.sin(a) * d;
      const h = 0.22 + rng() * 0.42, w = 0.018 + rng() * 0.012;
      const face = rng() * Math.PI; const fx = Math.cos(face), fz = Math.sin(face);
      const lean = (rng() - 0.5) * 0.5; const lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
      const tip = rng() < 0.5 ? tipA : tipB;
      const segs = 3; const ring = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs; const ww = w * (1 - t * 0.9);
        const cx = ox + lx * t * t * h, cz = oz + lz * t * t * h, cy = t * h;
        ring.push([[cx - fx * ww, cy, cz - fz * ww], [cx + fx * ww, cy, cz + fz * ww], t]);
      }
      for (let s = 0; s < segs; s++) {
        const A = ring[s][0], Bv = ring[s][1], Cv = ring[s + 1][0], D = ring[s + 1][1];
        const tris = [[A, Bv, Cv, ring[s][2], ring[s][2], ring[s + 1][2]], [Bv, D, Cv, ring[s][2], ring[s + 1][2], ring[s + 1][2]]];
        for (const tr of tris) for (let k = 0; k < 3; k++) {
          const v = tr[k]; pos.push(v[0], v[1], v[2]);
          nor.push(lx * 0.3, 1, lz * 0.3);
          const tt = tr[3 + k]; const c = base.clone().lerp(tip, Math.pow(tt, 0.8));
          col.push(c.r, c.g, c.b);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }
  function buildGrass(scene, q) {
    const geo = grassGeo();
    const mat = B.std({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }, 'grass', (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
          float bend = position.y*position.y*1.6;
          float w = 0.16 + 0.12*sin(uTime*1.9 + ip.x*0.35 + ip.z*0.21) + 0.06*sin(uTime*4.3 + ip.x*1.3);
          transformed.x += bend * w; transformed.z += bend * w * 0.4;
        #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + B.GLSL_TRANSLUCENT('0.55', 'vec3(1.05, 1.25, 0.55)'));
    });
    const patches = {};
    const defs = {
      mound: { cx: -150, cz: 14, rad: 46, n: q.grass * 0.8, avoid: null },
      column: { cx: -640, cz: 520, rad: 42, n: q.grass, avoid: 'road' },
      redoubt: { cx: RX + 8, cz: RZ, rad: 75, n: q.grass * 1.2, avoid: 'redoubt' },
      cold: { cx: L.cold.C[0] - 30, cz: L.cold.C[1] - 2, rad: 48, n: q.grass * 1.3, avoid: null, scale: 0.42 }
    };
    for (const name in defs) {
      const d = defs[name]; const rng = B.rng(name.length * 31);
      const list = [];
      let tries = 0;
      while (list.length < d.n && tries < d.n * 4) {
        tries++;
        const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * d.rad;
        const x = d.cx + Math.cos(a) * rr, z = d.cz + Math.sin(a) * rr;
        if (d.avoid === 'road' && distPoly(L.roadBattery, x, z) < 5.5 + rng() * 2) continue;
        if (d.avoid === 'redoubt') {
          const r = Math.hypot(x - RX, z - RZ);
          if (B.inLunette(x, z) || distPoly(L.lunette, x, z) < 11) continue;
          if (B.noise2(x / 7, z / 7) > 0.35) continue;
        }
        if (B.noise2(x / 4, z / 4) < -0.55) continue;
        const edge = B.smooth(d.rad, d.rad * 0.6, rr); if (rng() > edge) continue;
        list.push([x, z, (0.55 + rng() * 0.5) * (0.5 + 0.5 * edge) * (d.scale || 1), rng() * 6.28]);
      }
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      const m4 = new THREE.Matrix4();
      list.forEach((t, i) => {
        m4.compose(new THREE.Vector3(t[0], B.groundY(t[0], t[1]) - 0.02, t[1]),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t[3]), new THREE.Vector3(t[2], t[2], t[2]));
        mesh.setMatrixAt(i, m4);
      });
      mesh.receiveShadow = true;
      B.fitInstBounds(mesh);
      scene.add(mesh);
      patches[name] = mesh;
    }
    return patches;
  }

  /* ---------- gebouwen: izba's, de kerk van Borodino, schanskorven ---------- */
  function izba(P, x, z, rot, rng, big) {
    const y = B.groundY(x, z) - 0.25;
    const w = big ? 7 : 5.2 + rng() * 1.5, d = big ? 9 : 5.5 + rng() * 2, hw = 2.6 + rng() * 0.4;
    const base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1));
    const T = (m) => base.clone().multiply(m);
    const wall = rng() < 0.5 ? '#6b5a48' : '#5d4f41';
    P.add(new THREE.BoxGeometry(w, hw, d), wall, T(B.M(0, hw / 2, 0)), 5);
    // dak: driehoekig prisma
    const roofH = 2.2 + rng() * 0.6;
    const roof = new THREE.CylinderGeometry(1, 1, d + 0.8, 3, 1, false);
    const thatch = rng() < 0.6;
    P.add(roof, thatch ? '#6f6047' : '#4f4a44', T(B.M(0, hw + roofH / 3 - 0.05, 0, -Math.PI / 2, 0, 0).multiply(B.M(0, 0, 0, 0, 0, 0, (w / 2 + 0.5) / 0.866, 1, roofH / 1.5))), 6);
    // ramen met luiken
    for (let s = -1; s <= 1; s += 2) {
      P.add(new THREE.BoxGeometry(0.75, 0.8, 0.08), '#1a1612', T(B.M(s * w * 0.22, hw * 0.55, d / 2 + 0.02)));
      P.add(new THREE.BoxGeometry(0.95, 1.0, 0.05), '#b8ad94', T(B.M(s * w * 0.22, hw * 0.55, d / 2 + 0.005)));
    }
    P.add(new THREE.BoxGeometry(0.9, 1.9, 0.08), '#2a221b', T(B.M(w / 2 + 0.02, 0.95, d * 0.2, 0, Math.PI / 2)));
    // vlechtwerk-hek
    if (rng() < 0.7) {
      const fl = 8 + rng() * 6;
      P.add(new THREE.BoxGeometry(0.08, 1.1, fl), '#5b4c3a', T(B.M(w / 2 + 4, 0.55, d / 2 - fl / 2)));
    }
  }
  function church(P) {
    const [cx, cz] = L.church; const y = B.groundY(cx, cz) - 0.6;
    const base = new THREE.Matrix4().compose(new THREE.Vector3(cx, y, cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.35), new THREE.Vector3(1, 1, 1));
    const T = (m) => base.clone().multiply(m);
    const white = '#e6e1d6', roof = '#3e5a4a', gold = '#c9a24a', dark = '#2a2a2a';
    P.add(new THREE.BoxGeometry(14, 11, 14), white, T(B.M(0, 5.5, 0)));
    P.add(new THREE.BoxGeometry(14.6, 0.6, 14.6), white, T(B.M(0, 11, 0)));
    P.add(new THREE.CylinderGeometry(4.6, 4.8, 5, 16), white, T(B.M(0, 13.5, 0)));
    P.add(new THREE.SphereGeometry(4.8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), roof, T(B.M(0, 16, 0)));
    P.add(new THREE.CylinderGeometry(0.9, 1.0, 2.2, 10), white, T(B.M(0, 21.3, 0)));
    P.add(new THREE.SphereGeometry(1.0, 10, 6), gold, T(B.M(0, 22.8, 0, 0, 0, 0, 1, 1.3, 1)));
    P.add(new THREE.BoxGeometry(0.12, 2.6, 0.12), gold, T(B.M(0, 25, 0)));
    P.add(new THREE.BoxGeometry(1.2, 0.12, 0.12), gold, T(B.M(0, 25.4, 0)));
    // apsis en portiek
    P.add(new THREE.CylinderGeometry(5, 5, 9, 16, 1, false, 0, Math.PI), white, T(B.M(0, 4.5, -7)));
    P.add(new THREE.BoxGeometry(10, 9, 6), white, T(B.M(0, 4.5, 9.5)));
    for (let i = -1.5; i <= 1.5; i += 1) P.add(new THREE.CylinderGeometry(0.45, 0.5, 8, 10), white, T(B.M(i * 2.6, 4, 13.2)));
    P.add(new THREE.CylinderGeometry(1, 1, 10.6, 3), white, T(B.M(0, 9.3, 13.2, 0, 0, -Math.PI / 2).multiply(B.M(0, 0, 0, 0, 0, 0, 1.8, 1, 1.1))));
    // klokkentoren
    P.add(new THREE.BoxGeometry(6, 9, 6), white, T(B.M(0, 4.5, 16)));
    P.add(new THREE.BoxGeometry(5, 6, 5), white, T(B.M(0, 12, 16)));
    P.add(new THREE.BoxGeometry(3.8, 5, 3.8), white, T(B.M(0, 17.5, 16)));
    P.add(new THREE.ConeGeometry(2.6, 3, 8), roof, T(B.M(0, 21.5, 16)));
    P.add(new THREE.CylinderGeometry(0.25, 0.6, 9, 8), gold, T(B.M(0, 27, 16)));
    // ramen
    for (let s = -1; s <= 1; s += 2) for (let k = -1; k <= 1; k++) {
      P.add(new THREE.BoxGeometry(1.4, 3.2, 0.2), dark, T(B.M(k * 4, 6, s * 7.02)));
      P.add(new THREE.BoxGeometry(0.2, 3.2, 1.4), dark, T(B.M(s * 7.02, 6, k * 4)));
    }
    for (let s = -1; s <= 1; s += 2) P.add(new THREE.BoxGeometry(0.2, 2.4, 1.2), dark, T(B.M(s * 2.52, 12.5, 16)));
  }

  function buildBuildings(scene) {
    const P = new B.Parts(); const rng = B.rng(1812);
    const placeAlong = (pts, from, to, n, side, off) => {
      for (let i = 0; i < n; i++) {
        const t = from + (to - from) * (i + rng() * 0.4) / n;
        const seg = Math.min(pts.length - 2, Math.floor(t)); const f = t - seg;
        const a = pts[seg], b = pts[seg + 1];
        const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
        const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz);
        const s = side === 0 ? (rng() < 0.5 ? -1 : 1) : side;
        const o = off + rng() * 8;
        const hx = x - dz / l * o * s, hz = z + dx / l * o * s;
        if (distPoly(L.river, hx, hz) < 30) continue;
        izba(P, hx, hz, Math.atan2(dx, dz) + (s > 0 ? 0 : Math.PI) + (rng() - 0.5) * 0.15, rng);
        B.L.houses.push([hx, hz]);
      }
    };
    B.L.houses = [];
    // Borodino: langs de weg aan beide kanten van de rivier
    placeAlong(L.roadMain, 3.55, 4.9, 26, 0, 14);
    // Gorki: aan de grote weg ten noorden van de heuvel
    placeAlong(L.roadMain, 1.05, 2.35, 18, 0, 13);
    church(P);
    // brug over de Kolotsja
    {
      const bx = -1105, bz = -728; const y = 1.0;
      P.add(new THREE.BoxGeometry(34, 0.5, 6), '#5d5043', B.M(bx, y, bz, 0, -0.24 + Math.PI / 2 - Math.PI / 2, 0));
    }
    const g = P.geometry();
    const m = B.std({ vertexColors: true, roughness: 0.9 }, 'build', (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; varying float vPart;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = aPart;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPart;\n' + B.GLSL_NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if(vPart > 4.5 && vPart < 5.5){ float st = fract(vFogWorld.y/0.27);
            diffuseColor.rgb *= 0.62 + 0.38*smoothstep(0.0,0.2,st)*smoothstep(1.0,0.8,st);
            diffuseColor.rgb *= 0.85 + 0.3*vnoise(vec2(vFogWorld.x+vFogWorld.z, vFogWorld.y*3.0)*1.7); }
          if(vPart > 5.5){ diffuseColor.rgb *= 0.75 + 0.5*fbm3v(vec2(vFogWorld.x*3.0+vFogWorld.z*3.0, vFogWorld.y*14.0)); }`);
    });
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  }

  /* schanskorven (gevlochten manden met aarde) langs de borstwering */
  function buildGabions(scene) {
    const list = [];
    const P = L.lunette;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      const nx = -dz / l, nz = dx / l;
      for (let s2 = 0.6; s2 < l - 0.4; s2 += 0.74) {
        const wx = a[0] + dx * s2 / l, wz = a[1] + dz * s2 / l;
        let near = 1e9; for (const g of L.gunSpots) near = Math.min(near, Math.hypot(wx - g.wx, wz - g.wz));
        if (near < 1.9) continue;
        list.push([wx - nx * 2.2, wz - nz * 2.2]);
        
      }
    }
    const geo = new THREE.CylinderGeometry(0.36, 0.34, 0.85, 12, 1, false);
    const gpos = geo.attributes.position; // gevlochten rand bovenop

    const mat = B.std({ color: B.lin('#6a5a42'), roughness: 0.95 }, 'gabion', (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + B.GLSL_NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float wv = sin(vFogWorld.y*55.0 + sin((vFogWorld.x+vFogWorld.z)*9.0)*2.0);
          diffuseColor.rgb *= 0.7 + 0.3*wv*wv + 0.25*(vnoise(vFogWorld.xz*13.0)-0.5);`);
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(); const rng = B.rng(5);
    list.forEach((p, i) => {
      m4.compose(new THREE.Vector3(p[0], B.groundY(p[0], p[1]) + 0.35 + (p[2] ? 0 : 0.1), p[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.1, rng() * 6, (rng() - 0.5) * 0.1)), new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m4);
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    B.fitInstBounds(mesh);
    scene.add(mesh);
  }

  /* losse stenen, aardkluiten en plukjes stro rond de draaiplekken */
  function buildStones(scene, q) {
    const rng = B.rng(77);
    const geo = new THREE.IcosahedronGeometry(0.1, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.35 * B.noise2(p.getX(i) * 20 + p.getZ(i) * 13, p.getY(i) * 20); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); }
    geo.computeVertexNormals();
    const n = q.stones || 2600;
    const list = [];
    const areas = [[RX - 5, RZ, 70, 0.55], [-650, 520, 40, 0.25], [-150, 12, 30, 0.2]];
    for (const [cx, cz, rad, share] of areas) {
      for (let i = 0; i < n * share; i++) {
        const a = rng() * 6.28, r = Math.sqrt(rng()) * rad;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (cx === -650 && distPoly(L.roadBattery, x, z) > 6) { if (rng() < 0.7) continue; }
        list.push([x, z, 0.4 + Math.pow(rng(), 2.5) * 2.2, rng()]);
      }
    }
    const mat = B.std({ vertexColors: false, color: 0xffffff, roughness: 0.92 }, 'stone', (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + B.GLSL_NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= 0.75 + 0.5*vnoise(vFogWorld.xz*30.0 + vFogWorld.y*20.0);`);
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(), cl = new THREE.Color();
    const cols = ['#5d554b', '#4a4036', '#6b6458', '#3f362c', '#7a7064'].map(lin);
    list.forEach((s2, i) => {
      const y = B.groundY(s2[0], s2[1]);
      m4.compose(new THREE.Vector3(s2[0], y - 0.02 * s2[2], s2[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 0.6, rng() * 6.28, rng() * 0.6)),
        new THREE.Vector3(s2[2] * (0.7 + rng() * 0.6), s2[2], s2[2] * (0.7 + rng() * 0.6)));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, cl.copy(cols[Math.floor(s2[3] * cols.length)]));
    });
    mesh.receiveShadow = true; mesh.castShadow = true;
    B.fitInstBounds(mesh);
    scene.add(mesh);
  }

  B.World = {
    build(scene, q) {
      const t0 = performance.now();
      B.terrMul = q.terr || 1;
      makeGrid();
      this.terrain = buildTerrain(scene);
      this.sky = buildSky(scene);
      buildRiver(scene);
      this.trees = buildForests(scene, q);
      this.grass = buildGrass(scene, q);
      buildBuildings(scene);
      buildGabions(scene);
      buildStones(scene, q);
      B.log && B.log('wereld: ' + Math.round(performance.now() - t0) + ' ms, rooster ' + nx + '×' + nz + ', bomen ' + B.treeCount + ' (dichtbij ' + B.leafTrees + ')');
    }
  };
})();
