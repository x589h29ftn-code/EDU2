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
  uWind: { value: new THREE.Vector2(0.45, -1.4) }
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

/* ---------- nabewerking: rook-pass, bloei, scherptediepte, kleurcorrectie ---------- */
B.Post = class {
  constructor(renderer, quality) {
    this.r = renderer; this.q = quality;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry(), null);
    this.quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene(); this.qScene.add(this.quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const vs = 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';
    this.vs = vs;

    this.matCombine = new THREE.ShaderMaterial({
      vertexShader: vs, depthTest: false, depthWrite: false,
      uniforms: { tMain: { value: null }, tSmoke: { value: null }, uTexel: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D tMain, tSmoke; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tMain, vUv).rgb; vec4 s = texture2D(tSmoke, vUv);
          gl_FragColor = vec4(c*(1.0-s.a) + s.rgb, 1.0); }`
    });
    this.matDown = new THREE.ShaderMaterial({
      vertexShader: vs, depthTest: false, depthWrite: false,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uPre: { value: 0 } },
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uPre; varying vec2 vUv;
        vec3 s(vec2 o){ vec3 c = texture2D(tSrc, vUv+o*uTexel).rgb; return c; }
        void main(){
          vec3 c = s(vec2(0.))*0.25 + (s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*0.125
                 + (s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*0.0625;
          if(uPre>0.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(0.6, 3.0, l); c = min(c, vec3(60.0)); }
          gl_FragColor = vec4(c,1.0); }`
    });
    this.matUp = new THREE.ShaderMaterial({
      vertexShader: vs, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ vec3 c=vec3(0.);
          c += texture2D(tSrc, vUv+vec2(-1.,-1.)*uTexel).rgb; c += texture2D(tSrc, vUv+vec2(0.,-1.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv+vec2(1.,-1.)*uTexel).rgb;  c += texture2D(tSrc, vUv+vec2(-1.,0.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv).rgb*4.;                   c += texture2D(tSrc, vUv+vec2(1.,0.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv+vec2(-1.,1.)*uTexel).rgb;  c += texture2D(tSrc, vUv+vec2(0.,1.)*uTexel).rgb*2.;
          c += texture2D(tSrc, vUv+vec2(1.,1.)*uTexel).rgb;
          gl_FragColor = vec4(c/16.0, 1.0); }`
    });
    this.matFinal = new THREE.ShaderMaterial({
      vertexShader: vs, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, tBloom: { value: null },
        uTexel: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
        uNear: { value: 0.5 }, uFar: { value: 16000 }, uFocus: { value: 10 }, uAperture: { value: 0 },
        uExposure: { value: 1.0 }, uBloom: { value: 0.06 }, uTime: { value: 0 }, uFade: { value: 1 },
        uLetterbox: { value: 0.12 }, uGrade: { value: 1 }, uDof: { value: quality.dof ? 1 : 0 }, uShake: { value: 0 }
      },
      fragmentShader: /* glsl */`
        uniform sampler2D tColor, tDepth, tBloom; uniform vec2 uTexel, uRes;
        uniform float uNear, uFar, uFocus, uAperture, uExposure, uBloom, uTime, uFade, uLetterbox, uGrade, uDof, uShake;
        varying vec2 vUv;
        float linZ(float d){ return (uNear*uFar)/(uFar - d*(uFar-uNear)); }
        float coc(float z){ return clamp(uAperture * abs(z-uFocus)/max(z,0.01) * uRes.y/1080.0, 0.0, 14.0); }
        vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.,1.); }
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec2 uv = vUv;
          vec3 col = texture2D(tColor, uv).rgb;
          if(uDof > 0.5 && uAperture > 0.0){
            float zc = linZ(texture2D(tDepth, uv).x);
            float cc = coc(zc);
            vec3 acc = col; float wsum = 1.0;
            const int N = 28;
            float ga = 2.39996323;
            for(int i=1;i<N;i++){
              float r = sqrt(float(i)/float(N)) * 14.0;
              float an = float(i)*ga;
              vec2 o = vec2(cos(an), sin(an)) * r;
              vec2 suv = uv + o*uTexel;
              float zs = linZ(texture2D(tDepth, suv).x);
              float cs = coc(zs);
              float use = zs < zc ? cs : min(cs, cc);
              float w = clamp(use - r + 1.0, 0.0, 1.0);
              acc += texture2D(tColor, suv).rgb * w; wsum += w;
            }
            col = acc / wsum;
          }
          // lichte chromatische aberratie aan de randen
          vec2 dc = (uv-0.5);
          float ca = dot(dc,dc)*0.004 * (uAperture > 0.0 ? 0.0 : 1.0);
          if(ca > 0.0){
            col.r = mix(col.r, texture2D(tColor, uv - dc*ca*2.0).r, 0.6);
            col.b = mix(col.b, texture2D(tColor, uv + dc*ca*2.0).b, 0.6);
          }
          col += texture2D(tBloom, uv).rgb * uBloom;
          col *= uExposure;
          col = aces(col);
          col = pow(col, vec3(1.0/2.2));
          // kleurgradatie: koele schaduwen, warme hoge tonen, iets ontzadigd
          float l = dot(col, vec3(0.299,0.587,0.114));
          vec3 g = mix(vec3(l), col, 0.82);
          g += vec3(-0.012, 0.004, 0.018) * (1.0-l) + vec3(0.02,0.008,-0.018)*l;
          g = mix(g, smoothstep(0.0,1.0,g), 0.42);
          col = mix(col, g, uGrade);
          // vignet
          float v = smoothstep(0.95, 0.25, length(dc*vec2(1.0, uRes.y/uRes.x)*1.35));
          col *= mix(0.55, 1.0, v);
          // filmkorrel
          float n = h(uv*uRes + fract(uTime*7.31)*vec2(113.0, 71.0)) - 0.5;
          col += n * 0.035 * (1.0 - l*0.6);
          col *= uFade;
          // breedbeeld
          float bars = step(uLetterbox, uv.y) * step(uv.y, 1.0-uLetterbox);
          col *= bars;
          gl_FragColor = vec4(max(col,0.0), 1.0);
        }`
    });
    this.setSize(1, 1);
  }
  makeRT(w, h, opts) {
    return new THREE.WebGLRenderTarget(w, h, Object.assign({
      type: THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false
    }, opts || {}));
  }
  setSize(w, h) {
    w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
    this.w = w; this.h = h;
    [this.rtMain, this.rtSmoke, this.rtComb].forEach(rt => rt && rt.dispose());
    (this.bloomRTs || []).forEach(rt => rt.dispose());
    const dt = new THREE.DepthTexture(w, h);
    dt.type = THREE.UnsignedIntType;
    this.rtMain = this.makeRT(w, h, { depthBuffer: true, depthTexture: dt, samples: this.q.msaa ? 4 : 0 });
    this.rtSmoke = this.makeRT(Math.ceil(w / 2), Math.ceil(h / 2));
    this.rtComb = this.makeRT(w, h);
    this.bloomRTs = [];
    let bw = w, bh = h;
    for (let i = 0; i < 6; i++) { bw = Math.max(1, Math.ceil(bw / 2)); bh = Math.max(1, Math.ceil(bh / 2)); this.bloomRTs.push(this.makeRT(bw, bh)); }
    this.matFinal.uniforms.uRes.value.set(w, h);
    this.matFinal.uniforms.uTexel.value.set(1 / w, 1 / h);
  }
  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.qScene, this.qCam);
  }
  render(scene, smokeScene, camera, smokeMat) {
    const r = this.r;
    r.setRenderTarget(this.rtMain);
    r.setClearColor(0x000000, 1); r.clear();
    r.render(scene, camera);

    smokeMat.uniforms.tDepth.value = this.rtMain.depthTexture;
    smokeMat.uniforms.uRes.value.set(this.rtSmoke.width, this.rtSmoke.height);
    smokeMat.uniforms.uNear.value = camera.near; smokeMat.uniforms.uFar.value = camera.far;
    r.setRenderTarget(this.rtSmoke);
    r.setClearColor(0x000000, 0); r.clear();
    r.render(smokeScene, camera);
    r.setClearColor(0x000000, 1);

    this.matCombine.uniforms.tMain.value = this.rtMain.texture;
    this.matCombine.uniforms.tSmoke.value = this.rtSmoke.texture;
    this.pass(this.matCombine, this.rtComb);

    let src = this.rtComb;
    for (let i = 0; i < this.bloomRTs.length; i++) {
      this.matDown.uniforms.tSrc.value = src.texture;
      this.matDown.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.matDown.uniforms.uPre.value = i === 0 ? 1 : 0;
      this.pass(this.matDown, this.bloomRTs[i]);
      src = this.bloomRTs[i];
    }
    for (let i = this.bloomRTs.length - 1; i > 0; i--) {
      const s = this.bloomRTs[i];
      this.matUp.uniforms.tSrc.value = s.texture;
      this.matUp.uniforms.uTexel.value.set(1 / s.width, 1 / s.height);
      this.r.autoClear = false;
      this.pass(this.matUp, this.bloomRTs[i - 1]);
      this.r.autoClear = true;
    }
    const f = this.matFinal.uniforms;
    f.tColor.value = this.rtComb.texture;
    f.tDepth.value = this.rtMain.depthTexture;
    f.tBloom.value = this.bloomRTs[0].texture;
    f.uNear.value = camera.near; f.uFar.value = camera.far;
    this.pass(this.matFinal, null);
  }
};
