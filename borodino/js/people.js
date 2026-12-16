/* Borodino 1812 — soldaten, kanonnen, vaandels en Pierre. Alles geïnstantieerd,
 * met loop- en werkbewegingen in de vertex-shader (ook in de schaduw). */
'use strict';
(function () {
  const L = B.L;

  /* ---- vertex-animatie: benen (met knie), armen, voorover leunen, bouw en hoofdhouding ---- */
  const ANIM_PARS = /* glsl */`
    uniform float uTime;
    attribute float aPart; attribute float aIsCoat;
    attribute vec3 aCoat; attribute vec4 aAnim; attribute vec2 aPose;
    varying vec3 vObj; varying float vCoatF; varying float vSeed;
    vec3 rotX(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }
    vec3 rotY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
    float hsh(float x){ return fract(sin(x*91.7)*43758.55); }
    /* zet een punt (of met w=0 een normaal) van de rustpose om naar de bewegende pose */
    vec3 animate(vec3 p, bool isDir){
      float ph = uTime*6.2831*aAnim.y + aAnim.x;
      float walk = aAnim.z;
      float sw = sin(ph)*walk;
      float work = aAnim.w * (0.5+0.5*sin(uTime*2.2 + aAnim.x*3.0));
      vec3 o = isDir ? vec3(0.0) : vec3(1.0);
      // benen: eerst de knie (onderbeen buigt naar achteren als het been naar voren zwaait), dan de heup
      if(aPart > 0.5 && aPart < 2.5){
        float side = aPart < 1.5 ? 1.0 : -1.0;
        float hip = side * sw * 0.42;
        float knee = max(0.0, side * cos(ph)) * 0.75 * walk + 0.05;
        if(position.y < 0.5){ vec3 kv = vec3(0.0, 0.48, 0.0) * o; p = rotX(p - kv, knee) + kv; }
        vec3 hv = vec3(0.0, 0.92, 0.0) * o; p = rotX(p - hv, hip) + hv;
      }
      // armen
      if(aPart > 2.5 && aPart < 4.5){
        float a = aPart < 3.5 ? (-sw*0.10 - work*1.1 + aPose.x) : (sw*0.45 - work*1.3 + aPose.y);
        vec3 sv = vec3(0.0, 1.43, 0.0) * o; p = rotX(p - sv, a) + sv;
      }
      // hoofd: een beetje opzij of omlaag kijken
      if(aPart < 0.5 && abs(position.x) < 0.16 && position.y > 1.52){
        vec3 nv = vec3(0.0, 1.52, 0.0) * o;
        p = rotY(rotX(p - nv, (hsh(aAnim.x) - 0.35) * 0.25), (hsh(aAnim.x + 3.1) - 0.5) * 0.6) + nv;
      }
      // bovenlijf leunt voorover tijdens het marcheren
      float lean = (0.03 + 0.07*walk + 0.06*hsh(aAnim.x + 7.7) - 0.03) ;
      float wgt = smoothstep(0.82, 1.15, position.y) * (aPart > 0.5 && aPart < 2.5 ? 0.0 : 1.0);
      vec3 wv = vec3(0.0, 0.9, 0.0) * o;
      p = mix(p, rotX(p - wv, lean) + wv, wgt);
      // bouw: smaller of breder
      if(!isDir) p.xz *= 0.92 + 0.16*hsh(aAnim.x + 1.3);
      return p;
    }
    float bodyBob(){ float ph = uTime*6.2831*aAnim.y + aAnim.x; return abs(cos(ph))*0.035*aAnim.z + sin(uTime*1.3+aAnim.x)*0.006; }
  `;
  /* stof: plooien en weefsel als reliëf, vlekken, modder naar de voeten toe */
  const FABRIC = /* glsl */`
    varying vec3 vObj; varying float vCoatF; varying float vSeed;
    float fabricH(vec3 p){
      float ang = atan(p.z, p.x);
      float folds = sin(ang*11.0 + p.y*7.0 + sin(p.y*23.0)*0.8) * smoothstep(1.35, 0.5, p.y) * 0.6
                  + sin(p.y*46.0 + sin(ang*5.0)*3.0) * 0.25;
      return folds * 0.0045 + vnoise(vec2(ang*30.0, p.y*160.0)) * 0.0012;
    }`;
  function animMaterial(key) {
    const opts = { vertexColors: true, roughness: 0.88 };
    const sheen = B.Q && B.Q.sheen;
    const base = sheen ? new THREE.MeshPhysicalMaterial(Object.assign(opts, { sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.55, 0.55, 0.52), envMapIntensity: 0.55 }))
                       : new THREE.MeshStandardMaterial(Object.assign(opts, { envMapIntensity: 0.55 }));
    const m = B.mat(base, 'anim-' + key + (sheen ? '-s' : ''), (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + ANIM_PARS)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(animate(vec3(normal), true));`)
        .replace('#include <begin_vertex>', `vec3 transformed = animate(vec3(position), false);
          transformed.y += bodyBob();
          vObj = position; vCoatF = aIsCoat; vSeed = aAnim.x;`)
        .replace('#include <color_vertex>', `#include <color_vertex>
          vColor.rgb = mix(vColor.rgb, aCoat, aIsCoat);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + B.GLSL_NOISE + B.GLSL_BUMP + FABRIC)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float camD = length(vFogWorld - cameraPosition);
          float detail = smoothstep(60.0, 6.0, camD);
          // verschoten en vlekkerige stof
          diffuseColor.rgb *= 0.86 + 0.28 * vnoise(vObj.xy*7.0 + vSeed*13.0) * mix(0.4, 1.0, vCoatF);
          // modder: hoe lager, hoe vuiler; per soldaat anders
          float mud = (1.0 - smoothstep(0.08, 0.75, vObj.y)) * (0.35 + 0.5*fract(vSeed*7.31));
          mud *= 0.7 + 0.6*vnoise(vObj.xz*22.0 + vObj.y*9.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.065, 0.045), clamp(mud, 0.0, 0.85));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if(detail > 0.01) normal = bumpN(normal, -vViewPosition, fabricH(vObj) * detail * mix(0.3, 1.0, vCoatF));`);
    });
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, B.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + ANIM_PARS)
        .replace('#include <begin_vertex>', `vec3 transformed = animate(vec3(position), false);
          transformed.y += bodyBob();`);
    };
    depth.customProgramCacheKey = () => 'anim-depth2';
    return { m, depth };
  }

  /* ---- figuren ---- */
  const SKIN = ['#b98d74', '#a87e66', '#c29a80', '#9c735c'];
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 14);
  function soldierGeo(kind, lo) {
    const P = new B.Parts();
    const lth = (pts, seg) => lathe(pts, lo ? 5 : seg);
    const det = (fn) => { if (!lo) fn(); };
    const fr = kind === 'french';
    const art = kind === 'art';
    const boot = '#121110', belt = '#bdb7a8', shako = '#121212';
    const skin = SKIN[kind.length % 4];
    // benen (onder de jas): donkere broek en laarzen
    for (const s of [-1, 1]) {
      const part = s < 0 ? 1 : 2;
      P.add(lth([[0, 0.4], [0.075, 0.42], [0.085, 0.62], [0.09, 0.9], [0, 0.92]], 8), art ? '#2a2d27' : '#4a463e', B.M(s * 0.1, 0, 0), part);
      P.add(lth([[0, 0], [0.072, 0.0], [0.07, 0.12], [0.06, 0.3], [0.072, 0.45], [0, 0.46]], 8), boot, B.M(s * 0.1, 0, 0), part);
      P.add(new THREE.BoxGeometry(0.1, 0.06, 0.24), boot, B.M(s * 0.1, 0.03, 0.05), part);
    }
    // romp: lange kapotjas (infanterie) of korte uniformjas (artillerie)
    const hem = art ? 0.72 : 0.46;
    P.add(lth([[0.0, hem - 0.01], [art ? 0.2 : 0.27, hem], [art ? 0.19 : 0.235, hem + 0.12], [0.2, 0.86], [0.17, 0.97], [0.185, 1.12], [0.2, 1.3], [0.19, 1.4], [0.13, 1.47], [0.07, 1.5], [0, 1.5]], 14),
      '#ffffff', B.M(0, 0, 0, 0, 0, 0, 1, 1, 0.74), 0, 1);
    // kraag
    P.add(lth([[0.075, 1.44], [0.1, 1.45], [0.095, 1.53], [0.07, 1.53]], 10), art ? '#151515' : '#ffffff', B.M(0, 0, 0), 0, art ? 0 : 1);
    // witte kruisriemen over de jas
    P.add(new THREE.BoxGeometry(0.042, 0.66, 0.012), belt, B.M(0, 1.14, 0.15, 0.05, 0, 0.58));
    P.add(new THREE.BoxGeometry(0.042, 0.66, 0.012), belt, B.M(0, 1.14, 0.15, 0.05, 0, -0.58));
    det(() => P.add(new THREE.BoxGeometry(0.042, 0.66, 0.012), belt, B.M(0, 1.14, -0.15, -0.05, 0, 0.58)));
    det(() => P.add(new THREE.BoxGeometry(0.042, 0.66, 0.012), belt, B.M(0, 1.14, -0.15, -0.05, 0, -0.58)));
    if (!art) {
      P.add(new THREE.BoxGeometry(0.3, 0.32, 0.11), '#231a12', B.M(0, 1.18, -0.2, 0.08)); // ransel
      P.add(new THREE.BoxGeometry(0.15, 0.12, 0.07), '#15100b', B.M(0.2, 0.86, -0.08, 0, 0.5)); // patroontas
      det(() => P.add(lth([[0, 0], [0.05, 0.01], [0.05, 0.1], [0, 0.11]], 8), '#5a5a55', B.M(-0.2, 0.86, 0.02))); // veldfles
    }
    // armen in mouwen
    for (const s of [-1, 1]) {
      const part = s < 0 ? 3 : 4;
      P.add(lth([[0, 0.86], [0.05, 0.87], [0.06, 1.1], [0.07, 1.36], [0.06, 1.44], [0, 1.46]], 8), '#ffffff', B.M(s * 0.215, 0, 0, 0, 0, s * 0.05), part, 1);
      P.add(new THREE.SphereGeometry(0.043, lo ? 4 : 7, lo ? 3 : 5), skin, B.M(s * 0.225, 0.83, 0.01, 0, 0, 0, 0.9, 1.2, 0.8), part);
      P.add(new THREE.SphereGeometry(0.09, lo ? 5 : 9, lo ? 3 : 6), '#ffffff', B.M(s * 0.19, 1.4, 0, 0, 0, 0, 1, 0.75, 0.95), part, 1);
    }
    // hoofd
    P.add(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 7), skin, B.M(0, 1.55, 0.01));
    P.add(lth([[0, 1.53], [0.06, 1.55], [0.085, 1.6], [0.092, 1.66], [0.085, 1.71], [0.05, 1.745], [0, 1.75]], 12), skin, B.M(0, 0, 0.015, 0, 0, 0, 1, 1, 1.12));
    det(() => P.add(new THREE.BoxGeometry(0.03, 0.04, 0.03), skin, B.M(0, 1.64, 0.11))); // neus
    P.add(new THREE.SphereGeometry(0.093, lo ? 5 : 9, lo ? 3 : 6, 0, Math.PI * 2, 0, Math.PI * 0.55), '#2a2016', B.M(0, 1.66, -0.005, -0.35, 0, 0, 1, 1, 1.05)); // haar
    det(() => {
      for (const sx of [-1, 1]) {
        P.add(new THREE.SphereGeometry(0.011, 6, 4), '#1a1410', B.M(sx * 0.034, 1.668, 0.106)); // ogen
        P.add(new THREE.BoxGeometry(0.036, 0.009, 0.012), '#2a1f16', B.M(sx * 0.035, 1.688, 0.106, 0, 0, -sx * 0.12)); // wenkbrauwen
        P.add(new THREE.SphereGeometry(0.022, 6, 5), skin, B.M(sx * 0.092, 1.645, 0.01, 0, 0, 0, 0.5, 1, 0.8)); // oren
      }
      P.add(new THREE.BoxGeometry(0.075, 0.016, 0.02), '#2e2218', B.M(0, 1.612, 0.106, 0.15)); // snor
      P.add(new THREE.BoxGeometry(0.05, 0.03, 0.02), '#9c7462', B.M(0, 1.588, 0.1)); // kin
    });
    // sjako
    P.add(lth([[0, 1.72], [0.1, 1.72], [0.105, 1.8], [0.112, 1.92], [0.106, 1.93], [0.08, 1.915], [0, 1.915]], 14), shako, B.M(0, 0, 0));
    det(() => P.add(new THREE.CylinderGeometry(0.105, 0.105, 0.012, 12, 1, false, -1.1, 2.2), '#070707', B.M(0, 1.725, 0.035, 0.32, 0, 0, 1, 1, 1.35))); // klep
    P.add(new THREE.BoxGeometry(0.06, 0.07, 0.01), '#9c7d3c', B.M(0, 1.83, 0.108)); // plaat
    det(() => P.add(new THREE.SphereGeometry(0.022, 6, 4), fr ? '#902828' : '#cfcac0', B.M(0, 1.945, 0.08))); // pompon
    if (!art) {
      // musket met bajonet, geschouderd links
      const mus = B.M(-0.22, 1.24, 0.07, 0.06, 0, 0.04);
      P.add(new THREE.CylinderGeometry(0.016, 0.026, 1.45, 6), '#3d2a1b', mus);
      P.add(new THREE.CylinderGeometry(0.01, 0.01, 1.18, 5), '#5c5c5c', mus.clone().multiply(B.M(0, 0.16, -0.018)));
      P.add(new THREE.CylinderGeometry(0.003, 0.008, 0.44, 4), '#a8a8a8', mus.clone().multiply(B.M(0.0, 0.96, -0.018)));
    }
    return P.geometry();
  }

  function pierreGeo() {
    const P = new B.Parts();
    const coat = '#2b3a2b', trous = '#b8ae98', boot = '#141210', hat = '#ddd7c8', skin = '#cfa88e';
    for (const s of [-1, 1]) {
      const part = s < 0 ? 1 : 2;
      P.add(lathe([[0, 0.4], [0.09, 0.42], [0.105, 0.65], [0.12, 0.9], [0, 0.93]], 10), trous, B.M(s * 0.12, 0, 0), part);
      P.add(lathe([[0, 0], [0.085, 0], [0.08, 0.15], [0.07, 0.32], [0.088, 0.47], [0, 0.48]], 10), boot, B.M(s * 0.12, 0, 0), part);
      P.add(new THREE.BoxGeometry(0.115, 0.07, 0.27), boot, B.M(s * 0.12, 0.035, 0.06), part);
    }
    // forse romp in een groene rok (geklede jas) tot boven de knie
    P.add(lathe([[0, 0.56], [0.235, 0.56], [0.25, 0.7], [0.255, 0.86], [0.255, 1.0], [0.265, 1.14], [0.255, 1.3], [0.225, 1.4], [0.15, 1.47], [0.08, 1.51], [0, 1.51]], 18), coat, B.M(0, 0, 0, 0, 0, 0, 1, 1, 0.8));
    P.add(lathe([[0.09, 1.45], [0.13, 1.46], [0.135, 1.56], [0.1, 1.57]], 14), coat, B.M(0, 0, -0.01, 0, 0, 0, 1, 1, 0.9)); // opstaande kraag
    P.add(new THREE.SphereGeometry(0.085, 10, 6), '#e4dfd2', B.M(0, 1.5, 0.1, 0, 0, 0, 1.2, 0.7, 0.7)); // das
    P.add(new THREE.BoxGeometry(0.012, 0.5, 0.012), '#1d271d', B.M(0, 0.8, -0.205)); // split in de panden
    for (const s of [-1, 1]) {
      const part = s < 0 ? 3 : 4;
      P.add(lathe([[0, 0.86], [0.058, 0.87], [0.07, 1.1], [0.08, 1.33], [0.07, 1.42], [0, 1.44]], 10), coat, B.M(s * 0.265, 0, 0, 0, 0, s * 0.045), part);
      P.add(new THREE.SphereGeometry(0.05, 8, 6), skin, B.M(s * 0.275, 0.83, 0.02, 0, 0, 0, 0.9, 1.2, 0.8), part);
    }
    P.add(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), skin, B.M(0, 1.57, 0.01));
    P.add(lathe([[0, 1.54], [0.075, 1.57], [0.1, 1.63], [0.105, 1.69], [0.097, 1.75], [0.06, 1.785], [0, 1.79]], 14), skin, B.M(0, 0, 0.02, 0, 0, 0, 1, 1, 1.1));
    P.add(new THREE.SphereGeometry(0.108, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), '#3c2a1c', B.M(0, 1.69, -0.01, -0.3, 0, 0, 1, 1, 1.08));
    // de witte hoge hoed
    P.add(lathe([[0, 1.745], [0.21, 1.745], [0.225, 1.76], [0.2, 1.765], [0.125, 1.77], [0.118, 1.85], [0.122, 1.95], [0.127, 1.96], [0, 1.965]], 20), hat, B.M(0, 0, 0.0, -0.05, 0, 0, 1, 1, 1.08));
    P.add(lathe([[0.121, 1.77], [0.121, 1.8], [0.12, 1.8], [0.12, 1.77]], 18), '#2f2d28', B.M(0, 0, 0, -0.05));
    return P.geometry();
  }

  function cannonGeos() {
    const C = new B.Parts();
    const wood = '#3e5238', iron = '#262422';
    for (const s of [-1, 1]) {
      C.add(new THREE.BoxGeometry(0.1, 0.42, 2.6), wood, B.M(s * 0.24, 0.62, -0.7, -0.24));
      // wielen: velg, spaken, naaf
      C.add(new THREE.TorusGeometry(0.66, 0.05, 6, 22), iron, B.M(s * 0.52, 0.7, 0, 0, Math.PI / 2));
      C.add(new THREE.TorusGeometry(0.6, 0.06, 5, 22), wood, B.M(s * 0.52, 0.7, 0, 0, Math.PI / 2));
      for (let k = 0; k < 6; k++) C.add(new THREE.BoxGeometry(0.045, 1.2, 0.05), wood, B.M(s * 0.52, 0.7, 0, k * Math.PI / 6, 0, 0));
      C.add(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10), wood, B.M(s * 0.52, 0.7, 0, 0, 0, Math.PI / 2));
    }
    C.add(new THREE.CylinderGeometry(0.06, 0.06, 1.25, 8), iron, B.M(0, 0.7, 0, 0, 0, Math.PI / 2));
    C.add(new THREE.BoxGeometry(0.5, 0.14, 0.9), wood, B.M(0, 0.55, -0.9, -0.24));
    C.add(new THREE.BoxGeometry(0.36, 0.12, 0.5), wood, B.M(0, 0.15, -1.85));
    const carriage = C.geometry();
    // bronzen loop via draaiprofiel (langs z)
    const prof = [[0, -0.55], [0.11, -0.55], [0.12, -0.48], [0.07, -0.44], [0.17, -0.4], [0.2, -0.3], [0.19, 0.3], [0.165, 0.35], [0.165, 1.2], [0.14, 1.3], [0.135, 1.6], [0.15, 1.64], [0.15, 1.7], [0.06, 1.7], [0.06, 1.0]];
    const lathe = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 18);
    lathe.applyMatrix4(B.M(0, 0, 0, Math.PI / 2, 0, 0));
    const tr = new THREE.CylinderGeometry(0.06, 0.06, 0.55, 8); tr.applyMatrix4(B.M(0, 0, 0.05, 0, 0, Math.PI / 2));
    const Bp = new B.Parts();
    Bp.add(lathe, '#8a6a3a'); Bp.add(tr, '#8a6a3a');
    return { carriage, barrel: Bp.geometry() };
  }

  function flagGeo() {
    const g = new THREE.PlaneGeometry(1.4, 1.4, 16, 12);
    g.translate(0.7, 0, 0);
    return g;
  }

  /* ---- formaties ---- */
  const RUS_INF = ['#5b554a', '#514c43', '#625a4d', '#575247'];
  const RUS_ART = '#1f2a20';
  const FR = ['#1f2a44', '#252b3a', '#5a554c'];

  B.People = {
    build(scene) {
      const rng = B.rng(1812);
      this.groups = [];
      const anim = animMaterial('soldier');
      const geoInf = soldierGeo('inf'), geoArt = soldierGeo('art'), geoInfLo = soldierGeo('inf', true), geoArtLo = soldierGeo('art', true), geoFr = soldierGeo('french', true);

      const mk = (geo, list, coatPalette) => {
        const n = list.length;
        const mesh = new THREE.InstancedMesh(geo, anim.m, n);
        mesh.customDepthMaterial = anim.depth;
        const coat = new Float32Array(n * 3), an = new Float32Array(n * 4), pose = new Float32Array(n * 2);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
        list.forEach((s, i) => {
          const c = B.lin(coatPalette[i % coatPalette.length]).multiplyScalar(0.85 + rng() * 0.3);
          coat.set([c.r, c.g, c.b], i * 3);
          an.set([rng() * 6.28, s.freq || 0.95, s.walk || 0, s.work || 0], i * 4);
          pose.set([s.poseL || 0, s.poseR || 0], i * 2);
          q.setFromAxisAngle(up, s.rot);
          const sc = 0.94 + rng() * 0.12;
          m4.compose(new THREE.Vector3(s.x, s.y === undefined ? B.groundY(s.x, s.z) : s.y, s.z), q, new THREE.Vector3(sc, sc, sc));
          mesh.setMatrixAt(i, m4);
        });
        geo = mesh.geometry;
        // eigen geometrie-instantie per mesh zodat instantie-attributen niet botsen
        mesh.geometry = geo.clone();
        mesh.geometry.setAttribute('aCoat', new THREE.InstancedBufferAttribute(coat, 3));
        mesh.geometry.setAttribute('aAnim', new THREE.InstancedBufferAttribute(an, 4));
        mesh.geometry.setAttribute('aPose', new THREE.InstancedBufferAttribute(pose, 2));
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        scene.add(mesh);
        return mesh;
      };

      /* 1. marcherende colonne op de weg naar de batterij */
      const road = L.roadBattery;
      const a = road[2], b = road[3];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      this.colDir = [dx / len, dz / len];
      this.colStart = a; this.colLen = len;
      this.column = [];
      const ranks = 46, files = 6;
      for (let r = 0; r < ranks; r++) for (let f = 0; f < files; f++) {
        this.column.push({ r, f, x: 0, z: 0, rot: Math.atan2(dx, dz), walk: 1, freq: 0.95, jitter: (rng() - 0.5) * 0.25 });
      }
      this.columnMesh = mk(geoInf, this.column, RUS_INF);

      /* 2. stilstaande reserves achter de schans en op de helling bij Gorki */
      const blocks = [];
      const addBlock = (cx, cz, rot, w, d, kind) => {
        for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
          const ox = (i - w / 2) * 0.75, oz = (j - d / 2) * 1.1;
          const c = Math.cos(rot), s = Math.sin(rot);
          blocks.push({ x: cx + ox * c + oz * s + (rng() - 0.5) * 0.15, z: cz - ox * s + oz * c + (rng() - 0.5) * 0.15, rot: rot + (rng() - 0.5) * 0.1, kind, walk: 0 });
        }
      };
      addBlock(-860, 830, -1.3, 24, 6, 'r');
      addBlock(-840, 760, -1.3, 24, 6, 'r');
      addBlock(-900, 960, -1.2, 22, 6, 'r');
      addBlock(-700, 700, -1.15, 26, 5, 'r');
      addBlock(-560, 280, -1.0, 24, 6, 'r');
      addBlock(-420, 120, -1.0, 24, 6, 'r');
      addBlock(-1300, 980, -1.5, 30, 3, 'r');
      addBlock(-1350, 420, -1.7, 30, 3, 'r');
      addBlock(-1500, 1300, -1.6, 28, 4, 'r');
      addBlock(-1150, 1500, -1.5, 28, 4, 'r');
      [[-300, 420, -1.1], [-420, 560, -1.1], [-260, 250, -1.0], [-720, 380, -1.2], [-900, 480, -1.25], [-620, 820, -1.3], [-450, 720, -1.2], [-330, 640, -1.15], [-980, 1150, -1.4], [-760, 1050, -1.35]]
        .forEach(([x, z, r], i) => addBlock(x, z, r, 20 + (i % 3) * 4, 5, 'r'));
      this.reserveMesh = mk(geoInfLo, blocks, RUS_INF);

      /* 3. Franse colonnes in de verte, oprukkend over het veld */
      const fr = [];
      const addFr = (cx, cz, w, d) => {
        for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) fr.push({ x: cx + j * 1.1 + (rng() - 0.5) * 0.3, z: cz + (i - w / 2) * 0.75, rot: Math.PI / 2, walk: 1, freq: 0.9 });
      };
      addFr(-1360, 620, 24, 10); addFr(-1400, 860, 24, 10); addFr(-1450, 420, 24, 10); addFr(-1480, 1080, 24, 10);
      addFr(-1600, 700, 30, 10); addFr(-1650, 950, 30, 10); addFr(-1700, 400, 30, 10); addFr(-1900, -400, 30, 8); addFr(-2000, 1300, 34, 9); addFr(-1850, 1600, 30, 8);
      addFr(-1550, 280, 24, 10); addFr(-1530, 1260, 24, 10); addFr(-1760, 820, 28, 10); addFr(-1800, 1120, 28, 10); addFr(-1330, 1380, 20, 10); addFr(-1640, 560, 20, 8);
      this.frenchStart = fr.map(s => [s.x, s.z]);
      this.french = fr;
      this.frenchMesh = mk(geoFr, fr, FR);

      /* 4. kanonnen in de schans met bediening */
      const cg = cannonGeos();
      this.guns = [];
      L.gunSpots.forEach((g, i) => {
        this.guns.push({ x: g.x, z: g.z, rot: Math.atan2(g.nx, g.nz), y: B.groundY(g.x, g.z), redoubt: true, i });
      });
      // de lange geschutslinie naar het zuiden (fleches) en noorden
      const lineGuns = [[-1250, 1150, Math.PI], [-1300, 1600, Math.PI - 0.1], [-1350, 2000, Math.PI - 0.2], [-1420, 2300, Math.PI - 0.25], [-1050, 250, Math.PI + 0.2], [-1150, -200, Math.PI + 0.35], [-760, -420, Math.PI + 0.5]];
      lineGuns.forEach(([bx, bz, ga]) => {
        for (let k = 0; k < 6; k++) {
          const x = bx + Math.sin(ga) * (k - 2.5) * 14, z = bz - Math.cos(ga) * (k - 2.5) * 14;
          this.guns.push({ x, z, ang: ga, rot: Math.atan2(Math.cos(ga), Math.sin(ga)), y: B.groundY(x, z), redoubt: false });
        }
      });
      // Franse batterijen tegenover
      const frGuns = [[-2000, 700, 0], [-2050, 1250, 0.1], [-2100, 250, -0.1], [-2200, 1750, 0.15], [-2000, -250, -0.2]];
      frGuns.forEach(([bx, bz, ga]) => {
        for (let k = 0; k < 8; k++) {
          const x = bx + Math.sin(ga) * (k - 3.5) * 13, z = bz - Math.cos(ga) * (k - 3.5) * 13;
          this.guns.push({ x, z, ang: ga, rot: Math.atan2(Math.cos(ga), Math.sin(ga)), y: B.groundY(x, z), redoubt: false, french: true });
        }
      });
      const nG = this.guns.length;
      const carMat = B.std({ vertexColors: true, roughness: 0.8 }, 'carriage');
      const brMat = B.std({ vertexColors: true, roughness: 0.38, metalness: 0.85 }, 'bronze');
      this.carriages = new THREE.InstancedMesh(cg.carriage, carMat, nG);
      this.barrels = new THREE.InstancedMesh(cg.barrel, brMat, nG);
      [this.carriages, this.barrels].forEach(m => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); });

      // bediening: 6 man per kanon in de schans, 3 bij de rest
      const crew = [];
      this.guns.forEach((g, gi) => {
        const n = g.redoubt ? 6 : 3;
        const c = Math.cos(g.rot), s = Math.sin(g.rot);
        const spots = [[-1.1, -0.6], [1.1, -0.6], [-1.0, -2.6], [1.0, -2.6], [0.0, -3.6], [1.6, -1.8]];
        for (let k = 0; k < n; k++) {
          const [ox, oz] = spots[k];
          const x = g.x + ox * c + oz * s, z = g.z - ox * s + oz * c;
          crew.push({ x, z, rot: g.rot + (rng() - 0.5) * 0.6 + (k > 3 ? Math.PI * 0.5 : 0), work: k < 2 ? 0.7 : 0.25, walk: 0, poseL: k === 4 ? -0.3 : 0, poseR: 0, gun: gi });
        }
      });
      this.crewMesh = mk(geoArt, crew.filter(c => this.guns[c.gun].redoubt), [RUS_ART]);
      this.crewLineMesh = mk(geoArtLo, crew.filter(c => !this.guns[c.gun].redoubt && !this.guns[c.gun].french), [RUS_ART]);
      this.crewFrMesh = mk(geoArtLo, crew.filter(c => this.guns[c.gun].french), FR);

      /* 5. vaandels */
      const fg = flagGeo();
      const fmat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, vertexColors: false });
      const flagTex = (() => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
        g.fillStyle = '#e9e2cf'; g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#1d3d2a'; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.lineTo(64, 64); g.fill();
        g.beginPath(); g.moveTo(0, 128); g.lineTo(128, 128); g.lineTo(64, 64); g.fill();
        g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(64, 64, 18, 0, 7); g.fill();
        g.strokeStyle = '#2a2a2a'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 18, 0, 7); g.stroke();
        const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
      })();
      fmat.map = flagTex;
      B.mat(fmat, 'flag', (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
            float fx = position.x/1.4;
            transformed.z += fx * (0.18*sin(uTime*3.1 - position.x*3.0) + 0.08*sin(uTime*5.3 - position.x*5.0 + position.y*2.0));
            transformed.y -= fx*fx*0.08;`);
      });
      this.flags = [];
      const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 3.2, 6); poleGeo.translate(0, 1.6, 0);
      const poleMat = B.std({ color: B.lin('#3a2a1c') }, 'pole');
      const addFlag = (x, z, y) => {
        const grp = new THREE.Group();
        const pole = new THREE.Mesh(poleGeo, poleMat); pole.castShadow = true;
        const fl = new THREE.Mesh(fg, fmat); fl.position.set(0.02, 2.45, 0); fl.castShadow = true;
        grp.add(pole, fl);
        grp.position.set(x, y === undefined ? B.groundY(x, z) : y, z);
        scene.add(grp); this.flags.push(grp);
        return grp;
      };
      this.columnFlag = addFlag(0, 0, 0);
      addFlag(L.redoubt[0] - 27, L.redoubt[1] + 1);
      addFlag(-860, 830); addFlag(-700, 700); addFlag(-560, 280);

      /* 6. munitie: kogelpiramides en kisten bij de kanonnen */
      const balls = [], boxes = [];
      this.guns.filter(g => g.redoubt).forEach((g) => {
        const c = Math.cos(g.rot), s = Math.sin(g.rot);
        const bx = g.x + 1.8 * c - 3.2 * s, bz = g.z - 1.8 * s - 3.2 * c; const by = B.groundY(bx, bz);
        for (let l = 0; l < 3; l++) for (let i = 0; i < 3 - l; i++) for (let j = 0; j < 3 - l; j++)
          balls.push([bx + (i - (2 - l) / 2) * 0.24, by + 0.12 + l * 0.18, bz + (j - (2 - l) / 2) * 0.24]);
        boxes.push([g.x - 2.2 * c - 4 * s, g.z + 2.2 * s - 4 * c, g.rot]);
      });
      const ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 7), B.std({ color: B.lin('#1d1c1b'), roughness: 0.6, metalness: 0.6 }, 'iron'), balls.length);
      const m4 = new THREE.Matrix4();
      balls.forEach((b, i) => { m4.makeTranslation(b[0], b[1], b[2]); ballMesh.setMatrixAt(i, m4); });
      ballMesh.castShadow = true; scene.add(ballMesh);
      const boxMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.6, 1.4), B.std({ color: B.lin('#4a5a3e'), roughness: 0.85 }, 'box'), boxes.length);
      boxes.forEach((b, i) => { m4.compose(new THREE.Vector3(b[0], B.groundY(b[0], b[1]) + 0.3, b[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b[2]), new THREE.Vector3(1, 1, 1)); boxMesh.setMatrixAt(i, m4); });
      boxMesh.castShadow = true; boxMesh.receiveShadow = true; scene.add(boxMesh);

      /* 7. Pierre */
      const pa = animMaterial('pierre');
      const pg = pierreGeo();
      this.pierre = new THREE.InstancedMesh(pg, pa.m, 1);
      this.pierre.customDepthMaterial = pa.depth;
      this.pierre.geometry = pg;
      pg.setAttribute('aCoat', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0]), 3));
      this.pierreAnim = new THREE.InstancedBufferAttribute(new Float32Array([0, 0.8, 0, 0]), 4);
      pg.setAttribute('aAnim', this.pierreAnim);
      pg.setAttribute('aPose', new THREE.InstancedBufferAttribute(new Float32Array([0, 0]), 2));
      this.pierre.castShadow = true; this.pierre.receiveShadow = true; this.pierre.frustumCulled = false;
      scene.add(this.pierre);
      this.pierreState = { x: 0, z: 0, rot: 0 };
    },

    /* terugslag van een kanon: snel naar achter, langzaam teruggeduwd */
    recoil(gi, t) {
      const fires = B.FX.gunFires[gi];
      if (!fires) return 0;
      let best = 0;
      for (let k = fires.length - 1; k >= 0; k--) {
        const dt = t - fires[k];
        if (dt < 0) continue;
        if (dt > 6) break;
        best = dt < 0.12 ? dt / 0.12 * 1.3 : dt < 1.2 ? 1.3 : Math.max(0, 1.3 * (1 - (dt - 1.2) / 3.5));
        break;
      }
      return best;
    },

    update(t) {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
      const v = new THREE.Vector3();
      // colonne
      const speed = 1.35;
      const [dx, dz] = this.colDir; const [sx, sz] = this.colStart;
      const head = (t - 32) * speed + 40;
      this.column.forEach((s, i) => {
        const along = head - s.r * 1.15 + s.jitter;
        const side = (s.f - 2.5) * 0.72;
        const x = sx + dx * along - dz * side, z = sz + dz * along + dx * side;
        q.setFromAxisAngle(up, s.rot);
        v.set(x, B.groundY(x, z), z);
        m4.compose(v, q, one);
        this.columnMesh.setMatrixAt(i, m4);
      });
      this.columnMesh.instanceMatrix.needsUpdate = true;
      {
        const along = head - 3 * 1.15 + 0.4, side = -2.6;
        const x = sx + dx * along - dz * side, z = sz + dz * along + dx * side;
        this.columnFlag.position.set(x, B.groundY(x, z) + 0.6, z);
        this.columnFlag.rotation.y = Math.atan2(-dz, dx) + Math.PI;
      }
      // Fransen rukken op
      const adv = Math.max(0, t - 36) * 1.0;
      this.french.forEach((s, i) => {
        const x = this.frenchStart[i][0] + adv, z = this.frenchStart[i][1];
        q.setFromAxisAngle(up, s.rot); v.set(x, B.groundY(x, z), z);
        m4.compose(v, q, one); this.frenchMesh.setMatrixAt(i, m4);
      });
      this.frenchMesh.instanceMatrix.needsUpdate = true;
      // kanonnen
      this.guns.forEach((g, i) => {
        const rc = this.recoil(i, t);
        const c = Math.sin(g.rot), s = Math.cos(g.rot);
        const x = g.x - c * rc, z = g.z - s * rc;
        q.setFromAxisAngle(up, g.rot); v.set(x, g.y, z);
        m4.compose(v, q, one); this.carriages.setMatrixAt(i, m4);
        const bq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.04, g.rot, 0, 'YXZ'));
        v.set(x, g.y + 1.02, z);
        m4.compose(v, bq, one); this.barrels.setMatrixAt(i, m4);
      });
      this.carriages.instanceMatrix.needsUpdate = true; this.barrels.instanceMatrix.needsUpdate = true;
      // Pierre
      const p = this.pierreState;
      q.setFromAxisAngle(up, p.rot); v.set(p.x, B.groundY(p.x, p.z), p.z);
      m4.compose(v, q, new THREE.Vector3(1.04, 1.04, 1.04)); this.pierre.setMatrixAt(0, m4);
      this.pierre.instanceMatrix.needsUpdate = true;
      this.pierreAnim.needsUpdate = true;
    }
  };
})();
