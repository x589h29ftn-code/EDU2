/* Borodino 1812 — kern: ruis, atmosfeer, materialen en nabewerking.
 * Alles is procedureel: er worden geen afbeeldingen of modellen geladen. */
'use strict';
const B = window.B = {};

/* ---------- deterministische toeval & ruis ---------- */
B.rng = function (seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

(function () {
  const g = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const perm = new Uint8Array(512);
  const r = B.rng(1812);
  const p = []; for (let i = 0; i < 256; i++) p.push(i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  B.noise2 = function (xin, yin) {
    let n0 = 0, n1 = 0, n2 = 0;
    const s = (xin + yin) * F2; const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2; const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let t0 = 0.5 - x0 * x0 - y0 * y0; if (t0 > 0) { const q = g[perm[ii + perm[jj]] & 7]; t0 *= t0; n0 = t0 * t0 * (q[0] * x0 + q[1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1; if (t1 > 0) { const q = g[perm[ii + i1 + perm[jj + j1]] & 7]; t1 *= t1; n1 = t1 * t1 * (q[0] * x1 + q[1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2; if (t2 > 0) { const q = g[perm[ii + 1 + perm[jj + 1]] & 7]; t2 *= t2; n2 = t2 * t2 * (q[0] * x2 + q[1] * y2); }
    return 70 * (n0 + n1 + n2);
  };
  B.fbm2 = function (x, y, oct) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += a * B.noise2(x * f + o * 17.3, y * f - o * 9.1); n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  };
})();

B.clamp = (x, a, b) => Math.max(a, Math.min(b, x));
B.smooth = (a, b, x) => { const t = B.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
B.lerp = (a, b, t) => a + (b - a) * t;

/* ---------- gedeelde uniforms (zon, lucht, nevel) ---------- */
B.U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.75, 0.12, 0.45).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.8, 0.6) },
  uRayleigh: { value: 3.0 },
  uTurbidity: { value: 6.0 },
  uMieCoef: { value: 0.005 },
  uMieG: { value: 0.82 },
  uFogDensity: { value: 0.004 },
  uFogFalloff: { value: 0.06 },
  uFogBase: { value: 0 },
  uHaze: { value: 0.00018 },
  uFogTint: { value: new THREE.Color(1, 1, 1) },
  uCloud: { value: 0.45 },
  uSkyGain: { value: 1.0 },
  uWind: { value: new THREE.Vector2(0.45, -1.4) },
  tSmokeSh: { value: null },
  uSmokeMat: { value: new THREE.Matrix4() },
  uSmokeOn: { value: 0 },
  uRays: { value: 0 },
  uCloudScale: { value: 1 },
  uSkyBlue: { value: 0 },
  uCloudDark: { value: 0 }
};

B.GLSL_NOISE = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1.,0.)),u.x), mix(hash12(i+vec2(0.,1.)),hash12(i+vec2(1.,1.)),u.x),u.y); }
float fbmv(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=.5;} return s; }
float fbm3v(vec2 p){ float s=0., a=.5; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.07+vec2(5.3,1.1); a*=.5;} return s; }
`;

/* Preetham-achtige hemel + exponentiële hoogtenevel die dezelfde hemelkleur gebruikt,
 * zodat de horizon naadloos in het landschap overloopt. */
B.GLSL_ATMOS = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uRayleigh; uniform float uTurbidity;
uniform float uMieCoef; uniform float uMieG; uniform float uFogDensity; uniform float uFogFalloff;
uniform float uFogBase; uniform float uHaze; uniform vec3 uFogTint; uniform float uSkyGain;
uniform sampler2D tSmokeSh; uniform mat4 uSmokeMat; uniform float uSmokeOn;
/* doorlaatbaarheid van de kruitdamp richting de zon (rookschaduwkaart) */
float smokeT(vec3 p){
  if(uSmokeOn < 0.5) return 1.0;
  vec4 c = uSmokeMat * vec4(p, 1.0);
  if(c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) return 1.0;
  return exp(-texture2D(tSmokeSh, c.xy).r * 0.3);
}
vec3 skyCore(vec3 direction, float withSun){
  const float pi=3.141592653589793;
  const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
  const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
  float zc = clamp(uSunDir.y, -1., 1.);
  float sunE = 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(zc)) / 1.5)));
  float sunfade = 1.0 - clamp(1.0 - exp(uSunDir.y*0.889), 0.0, 1.0);
  vec3 betaR = totalRayleigh * (uRayleigh - (1.0 - sunfade));
  vec3 betaM = 0.434 * (0.2*uTurbidity)*10E-18 * MieConst * uMieCoef;
  float zenithAngle = acos(max(0.0, direction.y));
  float inv = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - (zenithAngle*180.0/pi), -1.253));
  vec3 Fex = exp(-(betaR*8.4E3*inv + betaM*1.25E3*inv));
  float cosTheta = dot(direction, uSunDir);
  float c2 = cosTheta*0.5+0.5;
  float rPhase = 0.05968310365946075 * (1.0 + c2*c2);
  float g=uMieG; float g2=g*g;
  float mPhase = 0.07957747154594767*((1.0-g2)/pow(max(1.0-2.0*g*cosTheta+g2,1e-4),1.5));
  vec3 bRT = betaR*rPhase, bMT = betaM*mPhase;
  vec3 ratio = (bRT+bMT)/(betaR+betaM);
  vec3 Lin = pow(sunE*ratio*(1.0-Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(max(sunE*ratio*Fex,vec3(0.)), vec3(0.5)), clamp(pow(1.0-uSunDir.y,5.0),0.0,1.0));
  vec3 L0 = vec3(0.1)*Fex;
  float sundisk = smoothstep(0.99993, 0.99997, cosTheta);
  L0 += sunE*19000.0*Fex*sundisk*withSun;
  vec3 tex = (Lin+L0)*0.04 + vec3(0.0,0.0003,0.00075);
  return pow(tex, vec3(1.0/(1.2+1.2*sunfade))) * uSkyGain;
}
vec3 fogColorDir(vec3 rd){
  vec3 hd = normalize(vec3(rd.x, max(rd.y,0.0)*0.6+0.035, rd.z));
  vec3 fc = skyCore(hd, 0.0) * uFogTint;
  float mu = max(dot(rd,uSunDir),0.0);
  fc += uSunColor * (0.12*pow(mu, 6.0) + 0.45*pow(mu, 40.0));
  return fc;
}
vec3 applyFog(vec3 col, vec3 wp){
  vec3 rd = wp - cameraPosition; float dist = length(rd); rd /= max(dist,1e-3);
  float b = uFogFalloff;
  float a = uFogDensity * exp(-b*(cameraPosition.y - uFogBase));
  float k = rd.y*b;
  float od = abs(k) > 1e-4 ? a*(1.0-exp(-dist*k))/k : a*dist;
  od = max(od,0.0) + uHaze*dist;
  float f = 1.0 - exp(-od);
  return mix(col, fogColorDir(rd), f);
}
`;

/* Reliëf uit een procedurele hoogte (bump mapping, Mikkelsen): geen textuur nodig. */
B.GLSL_BUMP = /* glsl */`
vec3 bumpN(vec3 n, vec3 pos, float h){
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - g);
}`;
/* Doorschijnend: gras en blad laten zonlicht door als je tegen de zon in kijkt.
 * Komt na de lichtberekening; gebruikt dezelfde zonneschaduw en de rookschaduw. */
B.GLSL_TRANSLUCENT = (k, tint) => /* glsl */`
  {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      float trSh = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
    #else
      float trSh = 1.0;
    #endif
    vec3 Vw = normalize(vFogWorld - cameraPosition);
    float back = pow(max(dot(Vw, uSunDir), 0.0), 3.0);
    reflectedLight.directDiffuse += diffuseColor.rgb * ${tint} * uSunColor * (0.06 + back) * ${k} * trSh * smokeT(vFogWorld);
  }`;

/* Nevel in alle standaardmaterialen: three's eigen fog-chunks worden vervangen. */
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogWorld;\n#endif';
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vec4 fogWP = vec4(transformed,1.0);
  #ifdef USE_INSTANCING
    fogWP = instanceMatrix * fogWP;
  #endif
  vFogWorld = (modelMatrix * fogWP).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vFogWorld;\n' + B.GLSL_ATMOS + '\n#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogWorld);\n#endif';
/* de zon wordt ook door de rook tegengehouden: haak in op de schaduw van het zonlicht */
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'vDirectionalShadowCoord[ i ] ) : 1.0;',
  'vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#ifdef USE_FOG\n\t\tdirectLight.color *= smokeT(vFogWorld);\n\t\t#endif');

/* Materiaalhulp: voegt de gedeelde uniforms toe en optioneel shader-aanpassingen.
 * key moet uniek zijn per soort aanpassing (three cachet programma's anders verkeerd). */
B.mat = function (material, key, patch) {
  material.onBeforeCompile = function (shader) {
    Object.assign(shader.uniforms, B.U);
    if (patch) patch(shader);
  };
  material.customProgramCacheKey = () => 'bor-' + (key || 'plain');
  return material;
};
B.std = function (opts, key, patch) {
  return B.mat(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0, envMapIntensity: 0.55 }, opts)), key, patch);
};
/* r149 kent geen begrenzing per instantie: zelf een bol om alle instanties leggen,
 * zodat het wegsnijden buiten beeld (ook voor schaduwen) klopt. */
B.fitInstBounds = function (mesh) {
  const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
  const r0 = g.boundingSphere.radius + g.boundingSphere.center.length();
  const box = new THREE.Box3(); const m = new THREE.Matrix4(); const v = new THREE.Vector3();
  let smax = 1;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m); v.setFromMatrixPosition(m); box.expandByPoint(v);
    smax = Math.max(smax, m.getMaxScaleOnAxis());
  }
  const sph = new THREE.Sphere(); box.getBoundingSphere(sph); sph.radius += r0 * smax;
  g.boundingSphere = sph;
};

/* ---------- geometrie-hulp: delen samenvoegen met kleur en lichaamsdeel ---------- */
B.Parts = class {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.part = []; this.coat = []; }
  add(geo, color, mtx, part, coat) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (mtx) g.applyMatrix4(mtx);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const fn = typeof color === 'function' ? color : null;
    const c = fn ? new THREE.Color() : new THREE.Color(color).convertSRGBToLinear();
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i], p[i + 1], p[i + 2]);
      this.nor.push(n[i], n[i + 1], n[i + 2]);
      if (fn) fn(c, p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2]);
      this.col.push(c.r, c.g, c.b);
      this.part.push(part || 0);
      this.coat.push(coat || 0);
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aIsCoat', new THREE.Float32BufferAttribute(this.coat, 1));
    g.computeBoundingSphere();
    return g;
  }
};
B.M = function (x, y, z, rx, ry, rz, sx, sy, sz) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x || 0, y || 0, z || 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')),
    new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? (sx === undefined ? 1 : sx) : sy, sz === undefined ? (sx === undefined ? 1 : sx) : sz));
  return m;
};


/* ---------- nabewerking ----------
 * hoofdbeeld (HDR + diepte) → AO & contactschaduw (½) → lichtbundels (½) → rook (½)
 * → samenvoegen → TAA (temporele anti-aliasing) → bewegingsonscherpte → bloei
 * → scherptediepte, tonemapping, kleur, korrel, breedbeeld. */
B.Post = class {
  constructor(renderer, q) {
    this.r = renderer; this.q = q;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry(), null);
    this.quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene(); this.qScene.add(this.quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.frame = 0; this.reset = true; this.scale = 1;
    this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.invVP = new THREE.Matrix4();
    this.halton = []; for (let i = 1; i <= 8; i++) this.halton.push([this.hal(i, 2) - 0.5, this.hal(i, 3) - 0.5]);
    const vs = 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';
    const M = (u, fs, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }, extra || {}));
    const V2 = () => ({ value: new THREE.Vector2() }), M4 = () => ({ value: new THREE.Matrix4() }), F = (v) => ({ value: v || 0 }), T = () => ({ value: null });
    const RECON = `
      uniform mat4 uInvVP; uniform mat4 uPrevVP;
      vec3 worldAt(vec2 uv, float d){ vec4 w = uInvVP * vec4(uv*2.0-1.0, d*2.0-1.0, 1.0); return w.xyz / w.w; }
      vec2 prevUv(vec3 w){ vec4 p = uPrevVP * vec4(w, 1.0); return p.xy / p.w * 0.5 + 0.5; }`;

    /* AO + contactschaduw (halve resolutie) */
    this.matAO = M({ tDepth: T(), uProj: M4(), uInvProj: M4(), uTexel: V2(), uFrame: F(), uSunV: { value: new THREE.Vector3() }, uRadius: F(0.9) }, /* glsl */`
      uniform sampler2D tDepth; uniform mat4 uProj, uInvProj; uniform vec2 uTexel; uniform float uFrame, uRadius; uniform vec3 uSunV;
      varying vec2 vUv;
      vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = uInvProj * vec4(uv*2.0-1.0, d*2.0-1.0, 1.0); return p.xyz/p.w; }
      vec2 proj(vec3 p){ vec4 c = uProj * vec4(p, 1.0); return c.xy/c.w*0.5+0.5; }
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){
        float d = texture2D(tDepth, vUv).x;
        if(d > 0.99999){ gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); return; }
        vec3 P = vpos(vUv);
        vec3 px = vpos(vUv + vec2(uTexel.x, 0.0)), nx = vpos(vUv - vec2(uTexel.x, 0.0));
        vec3 py = vpos(vUv + vec2(0.0, uTexel.y)), ny = vpos(vUv - vec2(0.0, uTexel.y));
        vec3 dx = abs(px.z-P.z) < abs(nx.z-P.z) ? px-P : P-nx;
        vec3 dy = abs(py.z-P.z) < abs(ny.z-P.z) ? py-P : P-ny;
        vec3 N = normalize(cross(dx, dy));
        float nz = ign(gl_FragCoord.xy + uFrame*5.588238);
        vec3 T = normalize(abs(N.y) < 0.9 ? cross(N, vec3(0.0,1.0,0.0)) : cross(N, vec3(1.0,0.0,0.0)));
        vec3 Bt = cross(N, T);
        float R = uRadius * (1.0 + max(0.0, -P.z - 20.0)*0.02);
        float occ = 0.0;
        for(int i = 0; i < AO_N; i++){
          float fi = (float(i) + nz) / float(AO_N);
          float an = (float(i) + nz) * 2.39996 + nz * 6.2831;
          float r = sqrt(fi);
          vec3 h = T*cos(an)*r + Bt*sin(an)*r + N*sqrt(max(0.0, 1.0 - r*r));
          vec3 S = P + h * R * mix(0.25, 1.0, fi);
          vec2 su = proj(S);
          float sz = vpos(su).z;
          float rc = smoothstep(0.0, 1.0, R / max(abs(P.z - sz), 1e-3));
          occ += (sz >= S.z + 0.02 ? 1.0 : 0.0) * rc;
        }
        float ao = 1.0 - occ / float(AO_N);
        float sh = 0.0;
        if(dot(N, uSunV) > 0.05){
          for(int j = 0; j < CS_N; j++){
            float tt = (float(j) + nz) / float(CS_N);
            vec3 Q = P + N*0.03 + uSunV * (tt*tt*1.6 + 0.04);
            float sz = vpos(proj(Q)).z;
            float df = sz - Q.z;
            if(df > 0.015 && df < 0.45){ sh = 1.0; break; }
          }
        }
        float dist = -P.z;
        gl_FragColor = vec4(mix(1.0, ao, smoothstep(160.0, 50.0, dist)), sh * smoothstep(70.0, 15.0, dist), 0.0, 1.0);
      }`, { defines: { AO_N: q.ao || 8, CS_N: q.cs || 8 } });

    /* lichtbundels: door de nevel naar de zon kijken, met zonneschaduw en rookschaduw */
    this.matShaft = M(Object.assign({ tDepth: T(), tShadow: T(), uShadowMat: M4(), uHasShadow: F(), uCam: { value: new THREE.Vector3() }, uFrame: F(), uDens: F(0.004), uMaxDist: F(220) }, B.U, { uInvVP: M4(), uPrevVP: M4() }),
      '#include <packing>\n' + B.GLSL_ATMOS + RECON + /* glsl */`
      uniform sampler2D tDepth, tShadow; uniform mat4 uShadowMat; uniform float uHasShadow, uFrame, uDens, uMaxDist; uniform vec3 uCam;
      varying vec2 vUv;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){
        float d = texture2D(tDepth, vUv).x;
        vec3 W = worldAt(vUv, min(d, 0.99999));
        vec3 rd = W - uCam; float L = length(rd); rd /= L; L = min(L, d > 0.99999 ? 70.0 : uMaxDist);
        float nz = ign(gl_FragCoord.xy + uFrame*5.588238);
        float acc = 0.0;
        for(int i = 0; i < SH_N; i++){
          float t = (float(i) + nz) / float(SH_N);
          vec3 X = uCam + rd * (t*t*L);
          float vis = 1.0;
          if(uHasShadow > 0.5){
            vec4 sc = uShadowMat * vec4(X, 1.0); sc.xyz /= sc.w;
            if(sc.x > 0.0 && sc.y > 0.0 && sc.x < 1.0 && sc.y < 1.0 && sc.z < 1.0)
              vis = step(sc.z - 0.0015, unpackRGBAToDepth(texture2D(tShadow, sc.xy)));
          }
          vis *= smokeT(X);
          acc += vis;
        }
        acc /= float(SH_N);
        float mu = dot(rd, uSunDir); float g = 0.72;
        float ph = min((1.0 - g*g) / pow(1.0 + g*g - 2.0*g*mu, 1.5), 12.0) * 0.03;
        float fogAmt = 1.0 - exp(-uDens * L);
        gl_FragColor = vec4(uSunColor * ph * fogAmt * acc, 1.0);
      }`, { defines: { SH_N: q.shaft || 12 } });

    this.matCombine = M({ tMain: T(), tSmoke: T(), tAO: T(), tShaft: T(), tDepth: T(), uAOTexel: V2(), uAO: F(q.ao ? 0.8 : 0), uShafts: F(q.shaft ? 1 : 0) }, /* glsl */`
      uniform sampler2D tMain, tSmoke, tAO, tShaft, tDepth; uniform vec2 uAOTexel; uniform float uAO, uShafts;
      varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tMain, vUv).rgb;
        if(uAO > 0.0){
          vec2 a = texture2D(tAO, vUv).rg * 0.4;
          a += texture2D(tAO, vUv + vec2(uAOTexel.x, 0.0)).rg * 0.15; a += texture2D(tAO, vUv - vec2(uAOTexel.x, 0.0)).rg * 0.15;
          a += texture2D(tAO, vUv + vec2(0.0, uAOTexel.y)).rg * 0.15; a += texture2D(tAO, vUv - vec2(0.0, uAOTexel.y)).rg * 0.15;
          c *= mix(1.0, a.r, uAO) * (1.0 - a.g * 0.55);
        }
        vec4 s = texture2D(tSmoke, vUv);
        vec3 col = c*(1.0-s.a) + s.rgb;
        if(uShafts > 0.0) col += texture2D(tShaft, vUv).rgb;
        gl_FragColor = vec4(col, 1.0);
      }`);

    /* TAA: geschiedenis terugprojecteren, begrenzen tot de buren (YCoCg), mengen */
    this.matTAA = M({ tCur: T(), tHist: T(), tDepth: T(), uTexel: V2(), uReset: F(1), uInvVP: M4(), uPrevVP: M4() }, RECON + /* glsl */`
      uniform sampler2D tCur, tHist, tDepth; uniform vec2 uTexel; uniform float uReset;
      varying vec2 vUv;
      vec3 toY(vec3 c){ return vec3(0.25*c.r+0.5*c.g+0.25*c.b, 0.5*c.r-0.5*c.b, -0.25*c.r+0.5*c.g-0.25*c.b); }
      vec3 fromY(vec3 y){ return vec3(y.x+y.y-y.z, y.x+y.z, y.x-y.y-y.z); }
      vec3 tm(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b))); }
      vec3 itm(vec3 c){ return c / max(1e-4, 1.0 - max(c.r, max(c.g, c.b))); }
      vec3 hist(vec2 uv){
        // Catmull-Rom met vijf monsters voor een scherpe geschiedenis
        vec2 sp = uv / uTexel; vec2 tc = floor(sp - 0.5) + 0.5; vec2 f = sp - tc;
        vec2 w0 = f*(-0.5 + f*(1.0 - 0.5*f)), w1 = 1.0 + f*f*(-2.5 + 1.5*f), w2 = f*(0.5 + f*(2.0 - 1.5*f)), w3 = f*f*(-0.5 + 0.5*f);
        vec2 w12 = w1 + w2; vec2 o12 = w2 / w12;
        vec2 t0 = (tc - 1.0)*uTexel, t3 = (tc + 2.0)*uTexel, t12 = (tc + o12)*uTexel;
        vec3 r = texture2D(tHist, vec2(t12.x, t0.y)).rgb * w12.x*w0.y
               + texture2D(tHist, vec2(t0.x, t12.y)).rgb * w0.x*w12.y
               + texture2D(tHist, t12).rgb * w12.x*w12.y
               + texture2D(tHist, vec2(t3.x, t12.y)).rgb * w3.x*w12.y
               + texture2D(tHist, vec2(t12.x, t3.y)).rgb * w12.x*w3.y;
        float ws = w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y;
        return max(r / ws, 0.0);
      }
      void main(){
        vec3 c = texture2D(tCur, vUv).rgb;
        float d = texture2D(tDepth, vUv).x;
        vec2 pu = prevUv(worldAt(vUv, d));
        if(uReset > 0.5 || pu.x < 0.0 || pu.y < 0.0 || pu.x > 1.0 || pu.y > 1.0){ gl_FragColor = vec4(c, 1.0); return; }
        vec3 m1 = vec3(0.0), m2 = vec3(0.0);
        for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){
          vec3 s = toY(tm(texture2D(tCur, vUv + vec2(float(x), float(y))*uTexel).rgb));
          m1 += s; m2 += s*s;
        }
        m1 /= 9.0; vec3 sd = sqrt(max(m2/9.0 - m1*m1, 0.0));
        vec3 h = toY(tm(hist(pu)));
        vec3 lo = m1 - sd*1.25, hi = m1 + sd*1.25;
        vec3 ctr = 0.5*(hi+lo), ext = 0.5*(hi-lo) + 1e-4;
        vec3 v = h - ctr; vec3 a = abs(v/ext); float ma = max(a.x, max(a.y, a.z));
        if(ma > 1.0) h = ctr + v/ma;
        vec3 cur = toY(tm(c));
        float sp = length((pu - vUv) / uTexel);
        float alpha = mix(0.1, 0.25, clamp(sp/8.0, 0.0, 1.0));
        gl_FragColor = vec4(itm(fromY(mix(h, cur, alpha))), 1.0);
      }`);

    /* bewegingsonscherpte uit de camerabeweging */
    this.matMB = M({ tSrc: T(), tDepth: T(), uScale: F(0), uInvVP: M4(), uPrevVP: M4() }, RECON + /* glsl */`
      uniform sampler2D tSrc, tDepth; uniform float uScale; varying vec2 vUv;
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){
        float d = texture2D(tDepth, vUv).x;
        vec2 v = (vUv - prevUv(worldAt(vUv, d))) * uScale;
        float l = length(v); if(l > 0.035) v *= 0.035 / l;
        vec3 c = texture2D(tSrc, vUv).rgb;
        if(l < 0.0006){ gl_FragColor = vec4(c, 1.0); return; }
        float nz = ign(gl_FragCoord.xy) - 0.5;
        vec3 acc = c;
        for(int i = 1; i < 8; i++){ float t = (float(i) + nz) / 7.0 - 0.5; acc += texture2D(tSrc, vUv + v*t).rgb; }
        gl_FragColor = vec4(acc / 8.0, 1.0);
      }`);

    this.matDown = M({ tSrc: T(), uTexel: V2(), uPre: F() }, /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uPre; varying vec2 vUv;
        vec3 s(vec2 o){ return texture2D(tSrc, vUv+o*uTexel).rgb; }
        void main(){
          vec3 c = s(vec2(0.))*0.25 + (s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*0.125
                 + (s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*0.0625;
          if(uPre>0.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(0.6, 3.0, l); c = min(c, vec3(60.0)); }
          gl_FragColor = vec4(c,1.0); }`);
    this.matUp = M({ tSrc: T(), uTexel: V2() }, /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ vec3 c=vec3(0.);
          c += texture2D(tSrc, vUv+vec2(-1.,-1.)*uTexel).rgb; c += texture2D(tSrc, vUv+vec2(0.,-1.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv+vec2(1.,-1.)*uTexel).rgb;  c += texture2D(tSrc, vUv+vec2(-1.,0.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv).rgb*4.;                   c += texture2D(tSrc, vUv+vec2(1.,0.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv+vec2(-1.,1.)*uTexel).rgb;  c += texture2D(tSrc, vUv+vec2(0.,1.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv+vec2(1.,1.)*uTexel).rgb;
          gl_FragColor = vec4(c/16.0, 1.0); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.matFinal = M({
      tColor: T(), tDepth: T(), tBloom: T(), uTexel: V2(), uRes: V2(),
      uNear: F(0.5), uFar: F(16000), uFocus: F(10), uAperture: F(), uExposure: F(1), uBloom: F(0.06), uTime: F(), uFade: F(1),
      uLetterbox: F(0.12), uGrade: F(1), uDof: F(q.dof ? 1 : 0), uToneAgx: F(1), uSunUV: V2(), uFlare: F(0)
    }, /* glsl */`
        uniform sampler2D tColor, tDepth, tBloom; uniform vec2 uTexel, uRes;
        uniform float uNear, uFar, uFocus, uAperture, uExposure, uBloom, uTime, uFade, uLetterbox, uGrade, uDof, uToneAgx, uFlare; uniform vec2 uSunUV;
        varying vec2 vUv;
        float linZ(float d){ return (uNear*uFar)/(uFar - d*(uFar-uNear)); }
        float coc(float z){ return clamp(uAperture * abs(z-uFocus)/max(z,0.01) * uRes.y/1080.0, 0.0, 14.0); }
        vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.,1.); }
        /* AgX: zachtere overgang naar wit, kleuren lopen niet door naar geel/cyaan in het felle licht */
        vec3 agxCurve(vec3 x){ vec3 x2 = x*x; vec3 x4 = x2*x2;
          return 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + 0.4298*x2 + 0.1191*x - 0.00232; }
        vec3 agx(vec3 v){
          const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                              0.0784335999999992, 0.878468636469772, 0.0784336,
                              0.0792237451477643, 0.0791661274605434, 0.879142973793104);
          const mat3 mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                               -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                               -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
          const float lo = -12.47393, hi = 4.026069;
          v = m * max(v, vec3(1e-10));
          v = clamp(log2(v), lo, hi); v = (v - lo) / (hi - lo);
          v = agxCurve(v);
          // 'punchy' look: iets meer contrast en verzadiging
          float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
          v = pow(max(v, 0.0), vec3(1.18)); l = dot(v, vec3(0.2126, 0.7152, 0.0722));
          v = l + 1.12 * (v - l);
          v = mi * v;
          return clamp(v, 0.0, 1.0);
        }
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec2 uv = vUv;
          vec3 col = texture2D(tColor, uv).rgb;
          if(uDof > 0.5 && uAperture > 0.0){
            float zc = linZ(texture2D(tDepth, uv).x);
            float cc = coc(zc);
            vec3 acc = col; float wsum = 1.0;
            for(int i=1;i<DOF_N;i++){
              float r = sqrt(float(i)/float(DOF_N)) * 14.0;
              float an = float(i)*2.39996323;
              vec2 suv = uv + vec2(cos(an), sin(an)) * r * uTexel;
              float zs = linZ(texture2D(tDepth, suv).x);
              float cs = coc(zs);
              float use = zs < zc ? cs : min(cs, cc);
              float w = clamp(use - r + 1.0, 0.0, 1.0);
              acc += texture2D(tColor, suv).rgb * w; wsum += w;
            }
            col = acc / wsum;
          }
          vec2 dc = (uv-0.5);
          float ca = dot(dc,dc)*0.004 * (uAperture > 0.0 ? 0.0 : 1.0);
          if(ca > 0.0){
            col.r = mix(col.r, texture2D(tColor, uv - dc*ca*2.0).r, 0.6);
            col.b = mix(col.b, texture2D(tColor, uv + dc*ca*2.0).b, 0.6);
          }
          col += texture2D(tBloom, uv).rgb * uBloom;
          // lensflare: spookbeelden van de zon langs de as door het midden, alleen als de zon vrij staat
          if(uFlare > 0.0){
            vec2 su = clamp(uSunUV, 0.002, 0.998);
            float sb = dot(texture2D(tColor, su).rgb, vec3(0.333));
            float inside = step(0.0, uSunUV.x) * step(uSunUV.x, 1.0) * step(0.0, uSunUV.y) * step(uSunUV.y, 1.0);
            float vis = smoothstep(1.5, 9.0, sb) * mix(0.35, 1.0, inside);
            vec2 asp = vec2(uRes.x / uRes.y, 1.0);
            vec2 ax = vec2(0.5) - uSunUV;
            vec3 fl = vec3(0.0);
            for(int i = 0; i < 5; i++){
              float k = i == 0 ? 0.42 : i == 1 ? 0.78 : i == 2 ? 1.18 : i == 3 ? 1.5 : -0.28;
              float r = i == 0 ? 0.04 : i == 1 ? 0.085 : i == 2 ? 0.17 : i == 3 ? 0.055 : 0.03;
              vec2 g = uSunUV + ax * 2.0 * k;
              float d = length((uv - g) * asp);
              float disc = smoothstep(r, r * 0.55, d);
              vec3 tint = 0.55 + 0.45 * cos(6.2831 * (k * 0.6 + d * 5.0 + vec3(0.0, 0.33, 0.67)));
              fl += disc * tint * (i == 2 ? 0.07 : 0.05);
            }
            col += fl * vis * uFlare;
          }
          col *= uExposure;
          col = uToneAgx > 0.5 ? agx(col) : pow(aces(col), vec3(1.0/2.2));
          float l = dot(col, vec3(0.299,0.587,0.114));
          vec3 g = mix(vec3(l), col, 0.82);
          g += vec3(-0.012, 0.004, 0.018) * (1.0-l) + vec3(0.02,0.008,-0.018)*l;
          g = mix(g, smoothstep(0.0,1.0,g), 0.42);
          col = mix(col, g, uGrade);
          float v = smoothstep(0.95, 0.25, length(dc*vec2(1.0, uRes.y/uRes.x)*1.35));
          col *= mix(0.55, 1.0, v);
          float n = h(uv*uRes + fract(uTime*7.31)*vec2(113.0, 71.0)) - 0.5;
          col += n * 0.035 * (1.0 - l*0.6);
          col *= uFade;
          col *= step(uLetterbox, uv.y) * step(uv.y, 1.0-uLetterbox);
          gl_FragColor = vec4(max(col,0.0), 1.0);
        }`, { defines: { DOF_N: q.dofN || 28 } });
    this.setSize(1, 1);
  }
  hal(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  makeRT(w, h, opts) {
    return new THREE.WebGLRenderTarget(w, h, Object.assign({
      type: B.hdrType || THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false
    }, opts || {}));
  }
  setSize(w, h) {
    this.fullW = w; this.fullH = h;
    w = Math.max(1, Math.floor(w * this.scale)); h = Math.max(1, Math.floor(h * this.scale));
    this.w = w; this.h = h;
    [this.rtMain, this.rtSmoke, this.rtAO, this.rtShaft, this.rtComb, this.rtMB].concat(this.rtHist || [], this.bloomRTs || []).forEach(rt => rt && rt.dispose());
    const dt = new THREE.DepthTexture(w, h); dt.type = THREE.UnsignedIntType;
    this.rtMain = this.makeRT(w, h, { depthBuffer: true, depthTexture: dt, samples: this.q.msaa ? 4 : 0 });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.rtSmoke = this.makeRT(hw, hh);
    this.rtAO = this.makeRT(hw, hh, { type: THREE.UnsignedByteType });
    this.rtShaft = this.makeRT(hw, hh);
    this.rtComb = this.makeRT(w, h);
    this.rtHist = [this.makeRT(w, h), this.makeRT(w, h)];
    this.rtMB = this.makeRT(w, h);
    this.bloomRTs = [];
    let bw = w, bh = h;
    for (let i = 0; i < 6; i++) { bw = Math.max(1, Math.ceil(bw / 2)); bh = Math.max(1, Math.ceil(bh / 2)); this.bloomRTs.push(this.makeRT(bw, bh)); }
    this.matFinal.uniforms.uRes.value.set(w, h);
    this.matFinal.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.reset = true;
  }
  setScale(s) { if (Math.abs(s - this.scale) < 0.01) return; this.scale = s; this.setSize(this.fullW, this.fullH); }
  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.qScene, this.qCam);
  }
  /* sub-pixel verschuiving van de camera voor TAA */
  jitter(camera) {
    camera.updateMatrixWorld();
    this.curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.reset) this.prevVP.copy(this.curVP);
    const j = this.halton[this.frame % 8];
    const e = camera.projectionMatrix.elements;
    e[8] += j[0] * 2 / this.w; e[9] += j[1] * 2 / this.h;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.invVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
  }
  render(scene, smokeScene, camera, smokeMat, info) {
    const r = this.r, q = this.q;
    this.jitter(camera);
    r.setRenderTarget(this.rtMain);
    r.setClearColor(0x000000, 1); r.clear();
    r.render(scene, camera);
    const depth = this.rtMain.depthTexture;

    if (q.ao) {
      const u = this.matAO.uniforms;
      u.tDepth.value = depth; u.uProj.value.copy(camera.projectionMatrix); u.uInvProj.value.copy(camera.projectionMatrixInverse);
      u.uTexel.value.set(1 / this.w, 1 / this.h); u.uFrame.value = this.frame % 64;
      u.uSunV.value.copy(B.U.uSunDir.value).transformDirection(camera.matrixWorldInverse);
      this.pass(this.matAO, this.rtAO);
    }
    if (q.shaft) {
      const u = this.matShaft.uniforms;
      u.tDepth.value = depth; u.uInvVP.value.copy(this.invVP); u.uCam.value.copy(camera.position); u.uFrame.value = this.frame % 64;
      const sm = info.sun.shadow.map;
      u.uHasShadow.value = sm ? 1 : 0;
      if (sm) { u.tShadow.value = sm.texture; u.uShadowMat.value.copy(info.sun.shadow.matrix); }
      u.uDens.value = info.shaftDens;
      this.pass(this.matShaft, this.rtShaft);
    }
    smokeMat.uniforms.tDepth.value = depth;
    smokeMat.uniforms.uRes.value.set(this.rtSmoke.width, this.rtSmoke.height);
    smokeMat.uniforms.uNear.value = camera.near; smokeMat.uniforms.uFar.value = camera.far;
    r.setRenderTarget(this.rtSmoke);
    r.setClearColor(0x000000, 0); r.clear();
    r.render(smokeScene, camera);
    r.setClearColor(0x000000, 1);

    const cu = this.matCombine.uniforms;
    cu.tMain.value = this.rtMain.texture; cu.tSmoke.value = this.rtSmoke.texture;
    cu.tAO.value = this.rtAO.texture; cu.tShaft.value = this.rtShaft.texture;
    cu.uAOTexel.value.set(1 / this.rtAO.width, 1 / this.rtAO.height);
    this.pass(this.matCombine, this.rtComb);

    // TAA
    const hi = this.frame % 2, src = this.rtHist[1 - hi], dst = this.rtHist[hi];
    const tu = this.matTAA.uniforms;
    tu.tCur.value = this.rtComb.texture; tu.tHist.value = src.texture; tu.tDepth.value = depth;
    tu.uTexel.value.set(1 / this.w, 1 / this.h); tu.uReset.value = this.reset ? 1 : 0;
    tu.uInvVP.value.copy(this.invVP); tu.uPrevVP.value.copy(this.prevVP);
    this.pass(this.matTAA, dst);

    // bewegingsonscherpte (sluiter van 180° bij 24 beelden/s)
    let img = dst;
    if (q.mb && !this.reset) {
      const mu = this.matMB.uniforms;
      mu.tSrc.value = dst.texture; mu.tDepth.value = depth;
      mu.uInvVP.value.copy(this.invVP); mu.uPrevVP.value.copy(this.prevVP);
      mu.uScale.value = info.dt > 0 ? Math.min(2.5, (1 / 48) / info.dt) : 0;
      this.pass(this.matMB, this.rtMB);
      img = this.rtMB;
    }

    let s = img;
    for (let i = 0; i < this.bloomRTs.length; i++) {
      this.matDown.uniforms.tSrc.value = s.texture;
      this.matDown.uniforms.uTexel.value.set(1 / s.width, 1 / s.height);
      this.matDown.uniforms.uPre.value = i === 0 ? 1 : 0;
      this.pass(this.matDown, this.bloomRTs[i]);
      s = this.bloomRTs[i];
    }
    r.autoClear = false;
    for (let i = this.bloomRTs.length - 1; i > 0; i--) {
      const b = this.bloomRTs[i];
      this.matUp.uniforms.tSrc.value = b.texture;
      this.matUp.uniforms.uTexel.value.set(1 / b.width, 1 / b.height);
      this.pass(this.matUp, this.bloomRTs[i - 1]);
    }
    r.autoClear = true;
    const f = this.matFinal.uniforms;
    f.tColor.value = img.texture; f.tDepth.value = depth; f.tBloom.value = this.bloomRTs[0].texture;
    f.uNear.value = camera.near; f.uFar.value = camera.far;
    this.pass(this.matFinal, null);

    this.prevVP.copy(this.curVP);
    this.frame++; this.reset = false;
    camera.updateProjectionMatrix();
  }
};
