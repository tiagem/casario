// Cena 3D: luz, terreno, câmara e sincronização da casa com o ecrã.
import * as T from '../vendor/three.min.js';
import { Buckets, CEIL, LH, FT, CUT_H, HALF_H, TH, buildWalls, buildFloors, buildRoof, openEdges, stairCells } from './house.js';
import { computeRooms, roomAt } from './rooms.js';
import { wk, fk, parseKey } from './store.js';
import { material, pruneMaterials } from './materials.js';
import { ITEMS, OPENS, FENCES, geometryOf, defOf } from './catalog.js';
import { Terrain, LAKE } from './terrain.js';
import { ENV, TYPICAL, AUTUMN, Falling, weatherize } from './weather.js';
import { rng, shade, toGeometry } from './geometry.js';
import { pieceMaterial, blobTexture, edgeTexture, Grass } from './surfaces.js';

const TIMES = {
  dia: { top: '#4f9fe0', hor: '#d9eef7', hill: '#9fc79a', sun: '#fff1d6', si: 3.1, hs: '#d6eaff', hg: '#c2b48c', hi: 0.62, env: 0.55, cloud: 0.85, dir: [-0.55, 1, 0.5], glow: 0.55, lamp: 0, star: 0 },
  tarde: { top: '#5d6fb3', hor: '#ffc48a', hill: '#8f8f8a', sun: '#ffbf86', si: 3.1, hs: '#ffd2bd', hg: '#8a7a70', hi: 0.55, env: 0.55, cloud: 0.7, dir: [-0.9, 0.55, 0.35], glow: 0.9, lamp: 0.6, star: 0 },
  noite: { top: '#0b1430', hor: '#2c4374', hill: '#1b2c46', sun: '#9db8ff', si: 0.7, hs: '#6f8bd0', hg: '#2c3a4d', hi: 0.62, env: 0.6, cloud: 0.12, dir: [0.5, 1, 0.35], glow: 1.35, lamp: 1, star: 1 },
};
const LAMPS = 6;
const _m = new T.Matrix4();
const _q = new T.Quaternion();
const _v = new T.Vector3();
const _one = new T.Vector3(1, 1, 1);
const UP = new T.Vector3(0, 1, 0);

export class World {
  constructor(canvas, store) {
    this.canvas = canvas;
    this.store = store;
    this.level = 0;
    this.view = 'cut'; // full | cut | low
    this.forceRoofs = false;
    this.walking = false;
    this.time = 'dia';
    this.season = 'verao';
    this.weather = 'limpo';
    this.lakes = true;
    this.terrain = new Terrain(store);
    this.chunks = new Map();
    this.snowT = this.wetT = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.need = true;
    this.hidden = new Set(); // "coll:id" desenhados à parte (seleção)
    this.rooms = new Map();
    this.levels = new Map();
    this.padLeft = 0;

    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = T.NeutralToneMapping;
    r.toneMappingExposure = 1;

    const s = (this.scene = new T.Scene());
    s.fog = new T.Fog('#d9eef7', 90, 330);
    this.camera = new T.PerspectiveCamera(32, 1, 0.3, 900);
    this.cam = { x: 0, y: 0, z: 0, yaw: 0.65, pitch: 0.72, dist: 22 };
    this.goal = { ...this.cam };

    this.sun = new T.DirectionalLight('#fff', 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.hemi = new T.HemisphereLight('#fff', '#888', 1);
    s.add(this.sun, this.sun.target, this.hemi);
    this.lamps = Array.from({ length: LAMPS }, () => new T.PointLight('#ffd9a0', 0, 7.5, 1.6));

    // materiais das peças
    this.mats = {
      o: pieceMaterial(),
      out: pieceMaterial(true),
      g: new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, roughness: 0.04, metalness: 0.1 }),
      e: new T.MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.3 }),
    };
    this.mats.e.onBeforeCompile = (sh) => { // brilho com a cor do vértice
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
    };
    this.shadeMat = new T.MeshBasicMaterial({ color: '#0d0a14', map: null, alphaMap: null, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.shadeMat.map = edgeTexture();
    this.blobMat = this.shadeMat.clone();
    this.blobMat.map = blobTexture();
    this.blobMat.opacity = 0.42;
    this.blobGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.ceilMat = new T.MeshLambertMaterial({ color: '#fbfaf7', vertexColors: true, emissive: '#f2efe9' }); // tetos recebem luz refletida
    this.waterMat = new T.MeshStandardMaterial({ color: '#46b4d2', transparent: true, opacity: 0.6, roughness: 0.07, metalness: 0.05, emissive: '#1a6f8f', emissiveIntensity: 0.2 });
    this.waterT = { value: 0 };
    this.waterMat.onBeforeCompile = (sh) => { // ondulação
      sh.uniforms.wt = this.waterT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform float wt;')
        .replace('#include <normal_fragment_maps>', `vec2 q = vW * 3.1; vec2 w = vec2(sin(q.x*1.7+wt*1.3+sin(q.y*1.1+wt))+.6*sin(q.y*3.1-q.x*1.3+wt*1.9), cos(q.y*1.9-wt*1.1+sin(q.x*1.4))+.6*cos(q.x*3.3+q.y*.9+wt*1.6));
          normal = normalize(normal + (viewMatrix * vec4(w.x, 0., w.y, 0.)).xyz * .055);`);
    };
    this.maskMat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: T.AlwaysStencilFunc, stencilZPass: T.ReplaceStencilOp });

    this._sky();
    this._ground();
    this._grid();
    this.grass = new Grass();
    this.litter = { folhas: new Grass(1500, 'folhas'), flores: new Grass(900, 'flores') };
    this.fall = new Falling();
    this.lakeMat = this.waterMat.clone();
    this.lakeMat.onBeforeCompile = this.waterMat.onBeforeCompile;
    this.lakeMat.color.set('#3a93a8');
    this.lakeMat.opacity = 0.72;
    this.iceMat = new T.MeshStandardMaterial({ color: '#cfe6f2', roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.93 });
    this.ground3d = new T.Group();
    s.add(this.grass.mesh, this.litter.folhas.mesh, this.litter.flores.mesh, this.fall.mesh, this.ground3d);
    this.pmrem = new T.PMREMGenerator(r);
    this.envs = {};
    this.roofGroup = new T.Group();
    this.overlay = new T.Group(); // pré-visualizações e seleção
    s.add(this.roofGroup, this.overlay);
    this.ray = new T.Raycaster();
    this.setTime('dia');
    this.resize();
  }

  // ---------------------------------------------------------------- ambiente
  _sky() {
    this.skyMat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
      uniforms: { top: { value: new T.Color() }, hor: { value: new T.Color() }, hill: { value: new T.Color() }, star: { value: 0 }, cloud: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, hor, hill; uniform float star, cloud;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y); }
        float fbm(vec2 p){ float s=0., q=.5; for(int i=0;i<5;i++){ s+=q*vn(p); p=p*2.03+7.1; q*=.5; } return s; }
        void main(){ vec3 n = normalize(d); float a = atan(n.z, n.x);
          vec3 c = mix(hor, top, smoothstep(0., .55, n.y));
          if (star > 0.) { vec2 g = vec2(a*38., n.y*46.); vec2 i = floor(g); float s = h(i); vec2 o = vec2(h(i+3.), h(i+7.))*.6+.2;
            c += star * step(.9, s) * smoothstep(.09, .0, length(fract(g)-o)) * smoothstep(.04,.3,n.y); }
          if (n.y > .02) { vec2 p = n.xz / (n.y + .16) * 1.15; float f = fbm(p + 3.); float m = smoothstep(.5, .74, f) * smoothstep(.02, .2, n.y);
            float lit = smoothstep(.9, .35, fbm(p * 1.02 + vec2(3.12, 2.94))); c = mix(c, mix(mix(hor, top, .35), vec3(1.) * max(hor.r, .2) * 1.05 + hor * .1, lit), m * cloud); }
          float h1 = .035 + .018*sin(a*3.+1.) + .012*sin(a*7.) + .006*sin(a*17.);
          float h2 = .018 + .012*sin(a*4.+4.) + .008*sin(a*9.+2.);
          float fw = .0025;
          c = mix(c, mix(hor, hill, .45), smoothstep(h1+fw, h1-fw, n.y));
          c = mix(c, mix(hor, hill, .8), smoothstep(h2+fw, h2-fw, n.y));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new T.Mesh(new T.SphereGeometry(1, 24, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }

  _ground() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const x = cv.getContext('2d');
    const base = '#83ad5c';
    x.fillStyle = shade(base, 0.86);
    x.fillRect(0, 0, 512, 512);
    const R = rng(77);
    for (let i = 0; i < 15000; i++) {
      x.globalAlpha = 0.2 + R() * 0.45;
      x.fillStyle = [shade(base, 0.66), shade(base, 0.82), base, shade(base, 1.18), '#a9b862'][Math.floor(R() * 4.35)];
      const px = R() * 512, py = R() * 512, l = 4 + R() * 7, dx = (R() - 0.5) * 4;
      for (const ox of [0, 512, -512]) for (const oy of [0, 512, -512]) {
        if (px + ox < -9 || px + ox > 521 || py + oy < -9 || py + oy > 521) continue;
        x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + dx, py + oy - l); x.lineTo(px + ox + 1.8, py + oy); x.fill();
      }
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    this.groundStep = 4;
    const size = 1200;
    t.repeat.set(size / this.groundStep, size / this.groundStep);
    const m = new T.MeshLambertMaterial({ map: t, bumpMap: t, bumpScale: 4, stencilWrite: true, stencilRef: 1, stencilFunc: T.NotEqualStencilFunc });
    m.stencilZPass = T.KeepStencilOp;
    const prep = (sh) => {
      sh.uniforms.uTint = ENV.tint; // manchas largas para a relva não parecer repetida
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying vec2 vS;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 q = modelMatrix * vec4(position,1.); vW = q.xz; vS = vec2(normal.y, q.y); }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vW; varying vec2 vS; uniform vec3 uTint;
        float hh(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x*7.); }
        float nn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat pn = nn(vW*.09)*.65 + nn(vW*.31)*.35; diffuseColor.rgb *= mix(vec3(.74,.86,.74), vec3(1.2,1.09,.92), pn) * (.88 + .24 * nn(vW * 1.7)) * uTint;\nfloat det = nn(vW*2.3)*.6 + nn(vW*7.)*.4; float steep = smoothstep(.84, .66, vS.x + (det-.5)*.16); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.19,.135,.085), vec3(.36,.33,.29), smoothstep(.35,.65,det)), steep); float shore = smoothstep(-.12, -.34, vS.y + (det-.5)*.12); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55,.45,.28) * (.8+det*.4) * mix(1., .55, smoothstep(-.4,-1.8,vS.y)), shore);');
    };
    prep.key = 'chao';
    weatherize(m, { always: true, prev: prep });
    this.hillMat = new T.MeshLambertMaterial({ map: t, bumpMap: t, bumpScale: 4 });
    weatherize(this.hillMat, { always: true, prev: prep });
    this.ground = new T.Mesh(new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2), m);
    this.ground.receiveShadow = true;
    this.ground.renderOrder = -1;
    this.scene.add(this.ground);
  }

  _grid() {
    this.gridMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { c: { value: new T.Vector2() }, r: { value: 18 }, col: { value: new T.Color('#ffffff') }, a: { value: 0.55 } },
      vertexShader: 'varying vec2 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xz; gl_Position = projectionMatrix*viewMatrix*p; }',
      fragmentShader: `varying vec2 w; uniform vec2 c; uniform float r, a; uniform vec3 col;
        float g(vec2 p, float k){ vec2 f = fwidth(p); vec2 q = abs(fract(p-.5)-.5)/f; return 1.-min(min(q.x,q.y)/k,1.); }
        void main(){ float l = max(g(w,1.2), g(w/5.,1.8)); float f = 1.-smoothstep(r*.45, r, distance(w,c)); gl_FragColor = vec4(col, l*f*a); }`,
    });
    this.grid = new T.Mesh(new T.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), this.gridMat);
    this.grid.visible = false;
    this.grid.renderOrder = 3;
    this.scene.add(this.grid);
  }

  setTime(t) {
    this.time = t;
    const o = TIMES[t];
    // céu carregado quando chove ou neva
    const g = { chuva: 0.6, neve: 0.75 }[this.weather] || 0, grey = new T.Color(t === 'noite' ? '#1c2436' : t === 'tarde' ? '#b3a5a8' : '#c3ccd4');
    this.skyMat.uniforms.top.value.set(o.top).lerp(grey, g * 0.9);
    this.skyMat.uniforms.hor.value.set(o.hor).lerp(grey, g * 0.6);
    this.skyMat.uniforms.hill.value.set(o.hill).lerp(new T.Color(this.season === 'inverno' ? '#e8eff6' : this.season === 'outono' ? '#b98a52' : o.hill), t === 'noite' ? 0.15 : 0.7);
    this.fall.u.lum.value = { dia: 1, tarde: 0.85, noite: 0.4 }[t];
    this.skyMat.uniforms.star.value = o.star;
    this.scene.fog.color.copy(this.skyMat.uniforms.hor.value).lerp(this.skyMat.uniforms.hill.value, 0.35);
    this.scene.fog.near = 90 - g * 40;
    this.scene.fog.far = 330 - g * 150;
    this.sun.color.set(o.sun);
    this.sun.intensity = o.si * (1 - g * 0.55);
    this.sunDir = new T.Vector3(...o.dir).normalize();
    this.hemi.color.set(o.hs);
    this.hemi.groundColor.set(o.hg);
    this.hemi.intensity = o.hi * (1 + g * 0.45);
    this.mats.e.emissiveIntensity = o.glow;
    this.skyMat.uniforms.cloud.value = Math.min(1, o.cloud * (1 + g));
    this.scene.environment = this._env(t);
    this.scene.environmentIntensity = o.env;
    this.ceilMat.emissiveIntensity = { dia: 0.42, tarde: 0.26, noite: 0.1 }[t];
    this.waterMat.emissiveIntensity = t === 'noite' ? 0.9 : 0.25;
    for (const l of this.lamps) {
      if (o.lamp) this.scene.add(l);
      else this.scene.remove(l);
    }
    this.shadowKey = '';
    this.invalidate();
  }

  // ---------------------------------------------------------------- estações
  setSeason(s, weather = TYPICAL[s], instant) {
    this.season = s;
    ENV.tint.value.set({ primavera: '#f2fff0', verao: '#ffffff', outono: '#ffe3a6', inverno: '#e9e2c8' }[s]);
    if (s === 'outono') ENV.tint.value.multiplyScalar(1.05);
    for (const g of [this.grass, this.litter.folhas]) g.key = '';
    this.grass.mesh.material.color.copy(ENV.tint.value);
    this.store.markAll();
    this.setWeather(weather, instant);
  }
  setWeather(w, instant) {
    this.weather = w;
    this.snowT = this.season === 'inverno' ? 1 : w === 'neve' ? 0.62 : 0;
    this.wetT = w === 'chuva' ? 1 : 0;
    if (instant) { ENV.snow.value = this.snowT; ENV.wet.value = this.wetT; }
    this.fall.set(w);
    this.fall.key = '';
    this.grass.key = '';
    this.setTime(this.time);
  }
  // a neve vai-se juntando aos poucos
  _settle(dt) {
    for (const [u, t, sp] of [[ENV.snow, this.snowT, 0.5], [ENV.wet, this.wetT, 0.7]]) {
      if (u.value === t) continue;
      const d = t - u.value, st = sp * dt;
      u.value = Math.abs(d) <= st ? t : u.value + Math.sign(d) * st;
      this.need = true;
    }
  }

  // tapado por telhado, piso de cima ou paredes à volta?
  _cover() {
    const top = new Map(), up = (k, h) => { if (h > (top.get(k) || 0)) top.set(k, h); };
    for (const k of this.store.floors.keys()) { const [l, x, z] = parseKey(k); if (l) up(x + ',' + z, l * LH); }
    for (const [l, R] of this.rooms) for (const c of R.cells.keys()) up(c, (l + 1) * LH);
    for (const r of this.store.roofs.values()) for (let x = r.x0; x < r.x1; x++) for (let z = r.z0; z < r.z1; z++) up(x + ',' + z, (r.l + 1) * LH + r.h * 0.4);
    this.cover = top;
    this.coverStamp = (this.coverStamp || 0) + 1;
  }
  dry(l, x, z) { return (this.cover?.get(Math.floor(x) + ',' + Math.floor(z)) || 0) > l * LH + 0.5; }

  // ---------------------------------------------------------------- relevo
  _chunks(keys, all) {
    const T0 = this.terrain, C = 16, todo = new Set();
    if (all) { for (const k of this.chunks.keys()) todo.add(k); keys = this.store.terra.keys(); }
    for (const k of keys) {
      const [x, z] = k.split(',').map(Number);
      // o nó mexe nos quatro quadrados vizinhos e nas normais ao lado
      for (const a of [-2, 1]) for (const b of [-2, 1]) todo.add(Math.floor((x + a) / C) + ',' + Math.floor((z + b) / C));
    }
    for (const id of todo) {
      const old = this.chunks.get(id);
      if (old) { for (const m of old) { m.geometry.dispose(); this.ground3d.remove(m); } this.chunks.delete(id); }
      const [cx, cz] = id.split(',').map(Number), ox = cx * C, oz = cz * C;
      let any = false;
      for (let i = -1; i <= C + 1 && !any; i++) for (let j = -1; j <= C + 1; j++) if (T0.node(ox + i, oz + j)) { any = true; break; }
      if (!any) continue;
      const p = [], n = [], c = [], uv = [], ix = [], wp = [], wn = [], wi = [];
      for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) {
        const x = ox + i, z = oz + j;
        p.push(x, T0.node(x, z), z);
        const gx = (T0.node(x - 1, z) - T0.node(x + 1, z)) / 2, gz = (T0.node(x, z - 1) - T0.node(x, z + 1)) / 2, m = Math.hypot(gx, 1, gz);
        n.push(gx / m, 1 / m, gz / m);
        c.push(1, 1, 1);
        uv.push(x / 1200, -z / 1200);
      }
      const W = C + 1;
      for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
        const f = this.store.floors.get(fk(0, ox + i, oz + j));
        if (f?.startsWith('agua')) continue;
        const a = j * W + i;
        ix.push(a, a + W + 1, a + 1, a, a + W, a + W + 1);
        if (this.lakes && Math.min(p[a * 3 + 1], p[a * 3 + 4], p[(a + W) * 3 + 1], p[(a + W + 1) * 3 + 1]) < LAKE) {
          const k = wp.length / 3, x = ox + i, z = oz + j;
          wp.push(x, LAKE, z, x + 1, LAKE, z, x + 1, LAKE, z + 1, x, LAKE, z + 1);
          for (let q = 0; q < 4; q++) wn.push(0, 1, 0);
          wi.push(k, k + 2, k + 1, k, k + 3, k + 2);
        }
      }
      const hill = new T.Mesh(toGeometry(p, n, c, ix, uv), this.hillMat);
      hill.receiveShadow = hill.castShadow = true;
      hill.userData = { kind: 'terra', l: 0 };
      // o plano infinito não se desenha onde há relevo
      const mask = new T.Mesh(toGeometry([ox, 0.001, oz, ox + C, 0.001, oz, ox + C, 0.001, oz + C, ox, 0.001, oz + C], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], Array(12).fill(1), [0, 2, 1, 0, 3, 2]), this.maskMat);
      mask.renderOrder = -2;
      const list = [hill, mask];
      if (wi.length) {
        const w = new T.Mesh(toGeometry(wp, wn, Array(wp.length).fill(1), wi), this.season === 'inverno' ? this.iceMat : this.lakeMat);
        w.receiveShadow = true;
        w.renderOrder = 1;
        w.userData = { kind: 'lake' };
        list.push(w);
      }
      this.ground3d.add(...list);
      this.chunks.set(id, list);
    }
    this.floorStamp = (this.floorStamp || 0) + 1;
    this.fall.key = '';
  }

  // reflexos: um céu simples com janelas de luz, convertido uma vez por hora do dia
  _env(t) {
    if (this.envs[t]) return this.envs[t].texture;
    const o = TIMES[t], s = new T.Scene(), n = t === 'noite';
    const mat = new T.ShaderMaterial({
      side: T.BackSide, uniforms: { a: { value: new T.Color(o.top) }, b: { value: new T.Color(o.hor) }, c: { value: new T.Color(o.hg) } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec3 d; uniform vec3 a,b,c; void main(){ float y = normalize(d).y; vec3 k = mix(b, a, smoothstep(0.,.8,y)); k = mix(k, c*.55, smoothstep(.04,-.12,y)); gl_FragColor = vec4(k,1.); }',
    });
    s.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), mat));
    const lamp = (x, y, z, w, h, k, col) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    lamp(-9, 10, 8, 7, 7, n ? 1.2 : 7, o.sun);
    lamp(11, 6, 3, 3, 7, n ? 1.5 : 2.4, n ? '#ffcf8a' : '#ffffff');
    lamp(2, 7, -12, 8, 3, n ? 0.8 : 2, '#ffffff');
    this.envs[t] = this.pmrem.fromScene(s, 0.02);
    s.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });
    return this.envs[t].texture;
  }

  invalidate() { this.need = true; }
  shadows() { this.renderer.shadowMap.needsUpdate = true; this.need = true; }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this._offset();
    this.need = true;
  }

  setPad(px) { // desloca o centro quando o painel lateral está aberto
    this.padGoal = px;
    this.need = true;
  }

  _offset() {
    const p = this.walking ? 0 : this.padLeft;
    if (p > 0.5) this.camera.setViewOffset(this.w, this.h, -p / 2, 0, this.w, this.h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- casa
  lvl(l) {
    let g = this.levels.get(l);
    if (!g) {
      const mk = () => new T.Group();
      g = { l, root: mk(), walls: mk(), ao: mk(), floors: mk(), objs: mk(), roofObjs: mk(), inst: new Map() };
      g.root.add(g.walls, g.ao, g.floors, g.objs, g.roofObjs);
      this.scene.add(g.root);
      this.levels.set(l, g);
    }
    return g;
  }

  get maxShown() { return this.walking || this.view === 'full' ? Infinity : this.level; }
  get roofsShown() { return this.walking || this.view === 'full' || this.forceRoofs; }

  isCut(l, key) {
    if (this.walking || l < this.level || this.view === 'full') return false;
    if (this.forceRoofs) return false;
    if (l > this.level) return false;
    if (this.view === 'low') return true;
    const [, x, z, d] = parseKey(key);
    const vx = Math.sin(this.goal.yaw), vz = Math.cos(this.goal.yaw); // para onde está a câmara
    const f = d ? vx : vz;
    if (Math.abs(f) < 0.22) return false;
    const R = this.rooms.get(l);
    if (!R) return false;
    // corta se o quadrado escondido por trás da parede for interior
    return roomAt(R, d ? (f > 0 ? x - 1 : x) : x, d ? z : f > 0 ? z - 1 : z) >= 0;
  }

  viewKey() {
    const q = (v) => (Math.abs(v) < 0.22 ? 0 : Math.sign(v));
    return [this.view, this.level, this.walking, this.forceRoofs, this.view === 'cut' ? q(Math.sin(this.goal.yaw)) + ',' + q(Math.cos(this.goal.yaw)) : ''].join('|');
  }

  sync(force) {
    const d = this.store.takeDirty();
    const vk = this.viewKey();
    const viewChanged = vk !== this.lastView;
    this.lastView = vk;
    const all = d.all || force;
    const touched = all || ['walls', 'floors', 'objs', 'opens', 'roofs', 'terra'].some((c) => d[c].size);
    if (!touched && !viewChanged && !(this.terraLate && !this.store.tx)) return;
    const max = this.store.maxLevel();
    if (all) for (const l of [...this.levels.keys()]) if (l > max) this._dropLevel(l);
    // enquanto se esculpe, só o terreno se redesenha; o resto acompanha no fim
    if (d.terra.size) this.terraLate = true;
    const settled = this.terraLate && !this.store.tx;
    if (settled) this.terraLate = false;
    const base = all || d.walls.has(0) || d.floors.has(0);
    if (base) this.terrain.relock();
    if (all || (base && this.terrain.any)) this._chunks([], true);
    else if (d.terra.size) this._chunks(d.terra);
    for (let l = 0; l <= Math.max(max, this.level); l++) if (all || d.walls.has(l)) this.rooms.set(l, computeRooms(this.store.walls, l));
    const cov = all || d.walls.size || d.floors.size || d.roofs.size;
    if (cov) this._cover();
    for (let l = 0; l <= Math.max(max, this.level); l++) {
      const w = all || d.walls.has(l), f = all || d.floors.has(l) || (settled && !l) || (cov && (ENV.snow.value || this.snowT || this.wetT || this.season !== 'verao')), o = all || d.objs.has(l), op = all || d.opens.has(l);
      const fUp = all || d.floors.has(l + 1), oDown = all || d.objs.has(l - 1);
      const vis = l <= this.maxShown;
      const G = this.lvl(l);
      G.root.visible = vis;
      if (w || f || op || viewChanged) this._walls(G);
      if (w || f || fUp || o || oDown) this._floors(G);
      if (w || f || o || op || viewChanged) this._objs(G);
      G.roofObjs.visible = this.roofsShown;
    }
    if (all || d.roofs.size) this._roofs();
    this.roofGroup.visible = this.roofsShown;
    for (const m of this.roofGroup.children) m.visible = m.userData.l <= this.maxShown;
    if (all || d.floors.has(0)) this.floorStamp = (this.floorStamp || 0) + 1;
    if (all) this._prune();
    this.lampKey = '';
    this.shadows();
  }

  _dropLevel(l) {
    const g = this.levels.get(l);
    this.scene.remove(g.root);
    for (const k of ['walls', 'ao', 'floors']) this._clear(g[k]);
    g.blobs?.dispose();
    for (const e of g.inst.values()) for (const m of e.meshes) m.dispose();
    this.levels.delete(l);
  }

  _clear(g) {
    for (const m of [...g.children]) { m.geometry.dispose(); g.remove(m); }
  }

  _prune() {
    const used = new Set();
    for (const g of [this.roofGroup, ...[...this.levels.values()].flatMap((l) => [l.walls, l.floors])]) for (const m of g.children) if (m.material.userData.mat) used.add(m.material.userData.mat);
    pruneMaterials(used);
  }

  _addAll(group, map, kind, mat, o = {}) {
    for (const [m, geo] of map) {
      const mesh = new T.Mesh(geo, mat || (m === CEIL ? this.ceilMat : material(m)));
      mesh.userData = { kind, l: o.l };
      mesh.castShadow = o.cast ?? true;
      mesh.receiveShadow = o.recv ?? true;
      if (o.order) mesh.renderOrder = o.order;
      group.add(mesh);
    }
  }

  _walls(G) {
    this._clear(G.walls);
    this._clear(G.ao);
    const cut = (G.cut = new Set()), ao = new Buckets();
    const map = buildWalls(this.store, G.l, (k, w) => {
      if (w.k === 'w' && this.isCut(G.l, k)) { cut.add(k); return CUT_H; }
      return w.k === 'w' ? LH : HALF_H;
    }, this.rooms.get(G.l), ao);
    this._addAll(G.walls, map, 'wall', null, { l: G.l });
    this._addAll(G.ao, ao.build(), 'ao', this.shadeMat, { l: G.l, cast: false, recv: false, order: 1 });
  }

  _floors(G) {
    this._clear(G.floors);
    const r = buildFloors(this.store, G.l, this.rooms.get(G.l) || { cells: new Map() }, (x, z) => this.dry(G.l, x, z), this.terrain);
    this._addAll(G.floors, r.floor, 'floor', null, { l: G.l });
    this._addAll(G.floors, r.ceil, 'ceil', null, { l: G.l, cast: false });
    this._addAll(G.floors, r.water, 'water', this.waterMat, { l: G.l, cast: false, order: 1 });
    this._addAll(G.floors, r.mask, 'mask', this.maskMat, { l: G.l, cast: false, recv: false, order: -2 });
    G.holes = stairCells(this.store.objs, G.l - 1);
  }

  _roofs() {
    this._clear(this.roofGroup);
    for (const [id, r] of this.store.roofs) {
      for (const [m, geo] of buildRoof(r)) {
        const mesh = new T.Mesh(geo, material(m));
        mesh.userData = { kind: 'roof', id, l: r.l };
        mesh.castShadow = mesh.receiveShadow = true;
        this.roofGroup.add(mesh);
      }
    }
  }

  // cor da folhagem ao ar livre conforme a estação
  seasonal(def, colors, id, out) {
    if (!out || !def.dec || this.season !== 'outono' || (colors?.[0] && colors[0] !== def.c[0])) return colors;
    let h = 7;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 9973;
    return [AUTUMN[h % AUTUMN.length], ...(colors || def.c).slice(1)];
  }

  // vedações inclinam-se com o terreno
  _slope(k, m) {
    if (!k.startsWith('0,') || !this.terrain.any) return m;
    const [, x, z, d] = parseKey(k), a = this.terrain.node(x, z), b = d ? this.terrain.node(x, z + 1) : this.terrain.node(x + 1, z);
    m.elements[13] += (a + b) / 2;
    m.elements[1] += d ? a - b : b - a; // o eixo X da peça aponta para -Z quando roda 90°
    return m;
  }

  floorAt(l, x, z) {
    const cx = Math.floor(x), cz = Math.floor(z);
    const f = this.store.floors.get(fk(l, cx, cz));
    if (!f || f.startsWith('agua')) return 0;
    if (l > 0 && this.levels.get(l)?.holes?.has(cx + ',' + cz)) return 0;
    return FT;
  }

  // posição no mundo de um objeto ou vão
  place(coll, v) {
    if (coll === 'opens') return v.d ? { x: v.p, y: v.l * LH + (v.y || 0), z: v.u, r: 90 + (v.f ? 180 : 0) } : { x: v.u, y: v.l * LH + (v.y || 0), z: v.p, r: v.f ? 180 : 0 };
    const def = ITEMS[v.t];
    let y = v.l * LH + (v.y || 0);
    if (!def.mount && !def.roof) y += this.floorAt(v.l, v.x, v.z) + (v.l ? 0 : this.terrain.at(v.x, v.z));
    return { x: v.x, y, z: v.z, r: v.r };
  }

  matrixOf(coll, v, out = new T.Matrix4()) {
    const p = this.place(coll, v);
    _q.setFromAxisAngle(UP, (p.r * Math.PI) / 180);
    return out.compose(_v.set(p.x, p.y, p.z), _q, _one);
  }

  // parede onde uma peça está pendurada
  backWall(v) {
    const r = ((Math.round(v.r / 90) % 4) + 4) % 4;
    const [bx, bz] = [[0, -1], [-1, 0], [0, 1], [1, 0]][r]; // direção das costas
    const x = v.x + bx * 0.15, z = v.z + bz * 0.15;
    return bz ? wk(v.l, Math.floor(v.x), Math.round(z), 0) : wk(v.l, Math.round(x), Math.floor(v.z), 1);
  }

  hiddenByCut(coll, v, G) {
    if (!G.cut?.size) return false;
    if (coll === 'opens') return openEdges(v).every((k) => G.cut.has(k));
    return ITEMS[v.t].mount === 'wall' && G.cut.has(this.backWall(v));
  }

  // vistas de cima, as peças de teto só atrapalham
  hiddenCeil(v, G) {
    return ITEMS[v.t]?.mount === 'ceil' && !this.walking && this.view === 'low' && G.l === this.level;
  }

  _objs(G) {
    const groups = new Map();
    const add = (coll, id, def, colors, m, roof, out) => {
      const geo = geometryOf(def, this.seasonal(def, colors, id, out), this.walking, !!(out && def.dec && this.season === 'inverno'));
      const k = (roof ? 'r' : '') + (out ? 'x' : '') + geo.key;
      let e = groups.get(k);
      if (!e) groups.set(k, (e = { geo, roof, out, ids: [], ms: [], sig: '' }));
      e.ids.push(coll + ':' + id);
      e.ms.push(m);
      e.sig += id + m.elements.map((q) => q.toFixed(3)).join();
    };
    for (const coll of ['objs', 'opens']) for (const [id, v] of this.store[coll]) {
      if (v.l !== G.l || this.hidden.has(coll + ':' + id)) continue;
      const def = defOf(coll, v);
      if (!def || this.hiddenByCut(coll, v, G) || (coll === 'objs' && this.hiddenCeil(v, G))) continue;
      const p = coll === 'objs' ? v : null;
      add(coll, id, def, v.c, this.matrixOf(coll, v), def.roof, p ? def.roof || (def.mount !== 'ceil' && def.mount !== 'wall' && !this.dry(v.l, p.x, p.z)) : false);
    }
    this._blobs(G);
    const pre = G.l + ',';
    for (const [k, w] of this.store.walls) {
      if (!k.startsWith(pre) || !FENCES[w.k]) continue;
      const [, x, z, d] = parseKey(k);
      const mid = d ? [x, z + 0.5] : [x + 0.5, z];
      _q.setFromAxisAngle(UP, d ? Math.PI / 2 : 0);
      add('walls', k, FENCES[w.k], w.c, this._slope(k, new T.Matrix4().compose(_v.set(mid[0], G.l * LH + (G.l ? this.floorAt(G.l, mid[0] + 0.01, mid[1] + 0.01) || this.floorAt(G.l, mid[0] - 0.01, mid[1] - 0.01) : 0), mid[1]), _q, _one)), false, !this.dry(G.l, mid[0] - 0.1, mid[1] - 0.1) || !this.dry(G.l, mid[0] + 0.1, mid[1] + 0.1));
    }
    for (const [k, e] of G.inst) if (groups.get(k)?.sig !== e.sig) { for (const m of e.meshes) { m.parent.remove(m); m.dispose(); } G.inst.delete(k); }
    for (const [k, e] of groups) {
      if (G.inst.has(k)) continue;
      const meshes = [];
      for (const lay of ['o', 'g', 'e']) {
        if (!e.geo[lay]) continue;
        const im = new T.InstancedMesh(e.geo[lay], lay === 'o' && e.out ? this.mats.out : this.mats[lay], e.ms.length);
        e.ms.forEach((m, i) => im.setMatrixAt(i, m));
        im.computeBoundingSphere();
        im.castShadow = lay === 'o';
        im.receiveShadow = lay === 'o';
        if (lay === 'g') im.renderOrder = 2;
        im.userData = { kind: 'inst', ids: e.ids, l: G.l };
        (e.roof ? G.roofObjs : G.objs).add(im);
        meshes.push(im);
      }
      G.inst.set(k, { sig: e.sig, meshes });
    }
  }

  // sombra difusa debaixo de cada peça pousada
  _blobs(G) {
    if (G.blobs) { G.objs.remove(G.blobs); G.blobs.dispose(); G.blobs = null; }
    const L = [];
    for (const v of this.store.objs.values()) {
      const def = ITEMS[v.t];
      if (v.l !== G.l || !def || def.mount || def.roof || def.flat || def.stairs || v.y > 0.3 || v.y < 0) continue;
      L.push(this.blobMatrix(v, def));
    }
    if (!L.length) return;
    const m = (G.blobs = new T.InstancedMesh(this.blobGeo, this.blobMat, L.length));
    L.forEach((q, i) => m.setMatrixAt(i, q));
    m.computeBoundingSphere();
    m.renderOrder = 1;
    m.raycast = () => {};
    G.objs.add(m);
  }
  blobMatrix(v, def) {
    const p = this.place('objs', v), k = def.cat === 'arvores' ? 0.5 : 1, e = def.small ? 0.1 : 0.3;
    _q.setFromAxisAngle(UP, (p.r * Math.PI) / 180);
    return new T.Matrix4().compose(_v.set(p.x, p.y + 0.024, p.z), _q, new T.Vector3(def.s[0] * k + e, 1, def.s[1] * k + e));
  }

  // malha avulsa (seleção, arrasto)
  meshOf(def, colors) {
    const g = new T.Group();
    const geo = geometryOf(def, colors, false);
    for (const lay of ['o', 'g', 'e']) if (geo[lay]) {
      const m = new T.Mesh(geo[lay], this.mats[lay]);
      m.castShadow = lay === 'o';
      m.receiveShadow = lay === 'o';
      if (lay === 'g') m.renderOrder = 2;
      g.add(m);
    }
    return g;
  }

  setHidden(list) {
    const next = new Set(list);
    if (next.size === this.hidden.size && [...next].every((k) => this.hidden.has(k))) return;
    const ls = new Set();
    for (const k of [...next, ...this.hidden]) {
      const [c, id] = k.split(':');
      const v = this.store[c].get(id);
      if (v) ls.add(v.l);
    }
    this.hidden = next;
    for (const l of ls) this._objs(this.lvl(l));
    this.shadows();
  }

  // ---------------------------------------------------------------- câmara
  tick(dt) {
    const c = this.cam, g = this.goal;
    let moving = false;
    const k = 1 - Math.exp(-dt * 14);
    for (const p of ['x', 'y', 'z', 'yaw', 'pitch', 'dist']) {
      const d = g[p] - c[p];
      if (Math.abs(d) > (p === 'dist' ? 0.004 : 0.0006)) { c[p] += d * k; moving = true; } else c[p] = g[p];
    }
    const pg = this.padGoal || 0;
    if (Math.abs(pg - this.padLeft) > 0.5) { this.padLeft += (pg - this.padLeft) * Math.min(1, dt * 14); this._offset(); moving = true; } else if (this.padLeft !== pg) { this.padLeft = pg; this._offset(); moving = true; }
    if (moving) this.need = true;
    this.sync();
    this._settle(dt);
    // com neve ou folhas a cair basta metade dos fotogramas
    if (this.fall.on && !this.need && (this.fallT = (this.fallT || 0) + dt) > 0.03) { this.fallT = 0; this.need = true; }
    if (!this.need) return false;
    this.need = false;
    this._camera();
    this.render();
    return true;
  }

  _camera() {
    const c = this.cam, cam = this.camera;
    if (!this.walking) {
      const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      cam.position.set(c.x + Math.sin(c.yaw) * cp * c.dist, c.y + sp * c.dist, c.z + Math.cos(c.yaw) * cp * c.dist);
      if (this.terrain.any) cam.position.y = Math.max(cam.position.y, this.terrain.at(cam.position.x, cam.position.z) + 0.8);
      cam.lookAt(c.x, c.y, c.z);
    }
    const s = this.groundStep;
    this.ground.position.set(Math.round(c.x / s) * s, 0, Math.round(c.z / s) * s);
    // sombras: caixa à volta do alvo, em passos para não tremer
    const half = this.walking ? 16 : Math.min(48, Math.max(12, c.dist * 0.85));
    const h = Math.ceil(half / 6) * 6;
    const st = h / 4;
    const tx = Math.round(c.x / st) * st, tz = Math.round(c.z / st) * st, ty = Math.round(c.y / 3) * 3;
    const key = [h, tx, ty, tz, this.time].join();
    if (key !== this.shadowKey) {
      this.shadowKey = key;
      const sc = this.sun.shadow.camera;
      sc.left = sc.bottom = -h; sc.right = sc.top = h; sc.near = 1; sc.far = 160;
      sc.updateProjectionMatrix();
      this.sun.target.position.set(tx, ty, tz);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 80);
      this.renderer.shadowMap.needsUpdate = true;
    }
    this._lamps();
    this.waterT.value = performance.now() / 1000;
    const busy = (x, z) => this.store.floors.has(fk(0, Math.floor(x), Math.floor(z))) || (this.lakes && this.terrain.at(x, z) < LAKE + 0.1);
    const gy = (x, z) => this.terrain.at(x, z), gd = this.walking ? 8 : c.dist, inv = this.snowT > 0.5;
    this.grass.update(c.x, c.z, gd, busy, this.floorStamp, !this.light, gy, inv ? 0.25 : 1);
    this.litter.folhas.update(c.x, c.z, gd, busy, this.floorStamp, this.season === 'outono' && !inv, gy);
    this.litter.flores.update(c.x, c.z, gd, busy, this.floorStamp, this.season === 'primavera' && !inv, gy);
    this.camera.updateMatrixWorld();
    this.fall.update(this, c, c.dist, (x, z) => this.cover?.get(x + ',' + z) || 0, this.coverStamp);
    if (this.grid.visible) {
      this.grid.position.set(Math.round(c.x), this.level * LH + (this.level ? FT : 0.012) + 0.008, Math.round(c.z));
      this.gridMat.uniforms.c.value.set(c.x, c.z);
      this.gridMat.uniforms.r.value = Math.max(14, Math.min(60, c.dist * 0.95));
    }
  }

  // só os candeeiros mais próximos iluminam a sério
  _lamps() {
    const k0 = TIMES[this.time].lamp;
    if (!k0) return;
    const c = this.cam;
    const key = [Math.round(c.x), Math.round(c.y), Math.round(c.z), this.time, this.lastView].join();
    if (key === this.lampKey) return;
    this.lampKey = key;
    const L = [];
    for (const v of this.store.objs.values()) {
      const li = ITEMS[v.t]?.light;
      if (!li || v.l > this.maxShown) continue;
      const p = this.place('objs', v), a = (p.r * Math.PI) / 180;
      const x = p.x + li[0] * Math.cos(a) + li[2] * Math.sin(a), z = p.z - li[0] * Math.sin(a) + li[2] * Math.cos(a), y = p.y + li[1];
      L.push([(x - c.x) ** 2 + (z - c.z) ** 2 + (y - c.y - 1) ** 2 * 4, x, y, z, li[3], li[4]]);
    }
    L.sort((a, b) => a[0] - b[0]);
    this.lamps.forEach((l, i) => {
      const q = L[i];
      l.intensity = q ? q[4] * 9 * k0 : 0;
      if (q) { l.position.set(q[1], q[2], q[3]); l.color.set(q[5]); }
    });
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  zoom(f, px, py) {
    const g = this.goal;
    const flat = this.level * LH, before = px === undefined ? null : this.groundPoint(px, py, g, flat);
    g.dist = Math.max(4, Math.min(120, g.dist * f));
    if (before) {
      const after = this.groundPoint(px, py, g, flat);
      if (after) { g.x += before.x - after.x; g.z += before.z - after.z; }
    }
    this.need = true;
  }
  orbit(dyaw, dpitch) {
    this.goal.yaw += dyaw;
    this.goal.pitch = Math.max(0.12, Math.min(1.54, this.goal.pitch + dpitch));
    this.need = true;
  }
  pan(dx, dy) { // píxeis
    const g = this.goal;
    const k = (2 * g.dist * Math.tan((this.camera.fov * Math.PI) / 360)) / this.h;
    const sx = Math.cos(g.yaw), sz = -Math.sin(g.yaw), fy = k / Math.max(0.35, Math.sin(g.pitch));
    g.x -= dx * k * sx + dy * fy * Math.sin(g.yaw);
    g.z -= dx * k * sz + dy * fy * Math.cos(g.yaw);
    this.need = true;
  }

  // ponto no plano do piso atual, para a câmara 'c' (atual ou de destino)
  groundPoint(px, py, c = this.cam, y) {
    const relief = y === undefined && this.level === 0;
    y ??= this.level * LH + (this.level ? FT : 0);
    const cam = this.camera;
    const nx = ((px + (this.padLeft ? -this.padLeft / 2 : 0)) / this.w) * 2 - 1, ny = 1 - (py / this.h) * 2;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    const ox = c.x + sy * cp * c.dist, oy = c.y + sp * c.dist, oz = c.z + cy * cp * c.dist;
    const f = [-sy * cp, -sp, -cy * cp], r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp];
    const a = nx * t * cam.aspect, b = ny * t;
    const d = [f[0] + r[0] * a + u[0] * b, f[1] + u[1] * b, f[2] + r[2] * a + u[2] * b];
    if (d[1] > -0.02) return null;
    let k = (y - oy) / d[1];
    if (k < 0 || k > 500) return null;
    if (relief && this.terrain.any) { // percorre o raio até bater no relevo
      const f = (t) => oy + d[1] * t - this.terrain.at(ox + d[0] * t, oz + d[2] * t);
      let a = Math.max(0, (16 - oy) / d[1]), b = (-6.2 - oy) / d[1], st = Math.max(0.12, (b - a) / 160), t = a;
      while (t < b && f(t) > 0) t += st;
      if (t < b) { a = Math.max(0, t - st); b = t; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; f(m) > 0 ? (a = m) : (b = m); } k = b; }
    }
    return { x: ox + d[0] * k, z: oz + d[2] * k };
  }

  project(x, y, z) {
    _v.set(x, y, z).project(this.camera);
    return { x: ((_v.x + 1) / 2) * this.w, y: ((1 - _v.y) / 2) * this.h, ok: _v.z < 1 };
  }

  // o que está debaixo do dedo
  pick(px, py, want = {}) {
    const rayAt = (x, y) => {
      this.ray.setFromCamera(new T.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.camera);
      const list = [];
      for (const G of this.levels.values()) {
        if (!G.root.visible) continue;
        if (want.level && G.l !== this.level) continue;
        list.push(...G.walls.children, ...G.floors.children.filter((m) => m.userData.kind !== 'mask' && m.userData.kind !== 'water'), ...G.objs.children);
        if (G.roofObjs.visible) list.push(...G.roofObjs.children);
      }
      if (this.roofGroup.visible) list.push(...this.roofGroup.children.filter((m) => m.visible));
      list.push(...this.ground3d.children.filter((m) => m.userData.kind === 'terra'));
      const hits = this.ray.intersectObjects(list, false);
      for (const h of hits) {
        const u = h.object.userData;
        if (u.kind === 'ceil') { if (this.walking) return null; continue; }
        const r = { kind: u.kind, l: u.l, point: h.point, normal: h.face?.normal, id: u.id };
        if (u.kind === 'inst') {
          const [c, id] = u.ids[h.instanceId].split(':');
          Object.assign(r, { kind: c === 'walls' ? 'fence' : c, id });
        }
        if (u.kind === 'wall') Object.assign(r, this.edgeAt(u.l, h.point, r.normal));
        if (want.skip?.(r)) continue;
        return r;
      }
      return null;
    };
    const first = rayAt(px, py);
    if (!want.fat || (first && want.fat(first))) return first;
    for (const R of [9, 18]) for (let i = 0; i < 6; i++) {
      const h = rayAt(px + Math.cos((i * Math.PI) / 3) * R, py + Math.sin((i * Math.PI) / 3) * R);
      if (h && want.fat(h)) return h;
    }
    return first;
  }

  // aresta e lado de parede a partir de um ponto na malha
  edgeAt(l, p, n) {
    const { walls } = this.store;
    const tries = [];
    const add = (d) => {
      const x = d ? Math.round(p.x) : Math.floor(p.x), z = d ? Math.floor(p.z) : Math.round(p.z);
      const off = d ? p.x - x : p.z - z;
      const s = d ? n?.x : n?.z;
      tries.push({ key: wk(l, x, z, d), side: Math.abs(s || 0) > 0.5 ? (s > 0 ? 'b' : 'a') : off > 0 ? 'b' : 'a' });
    };
    if (Math.abs(n?.x || 0) > 0.5) { add(1); add(0); } else { add(0); add(1); }
    for (const t of tries) if (walls.has(t.key)) return t;
    const cx = Math.round(p.x), cz = Math.round(p.z);
    for (const [x, z, d] of [[cx, cz, 0], [cx - 1, cz, 0], [cx, cz, 1], [cx, cz - 1, 1]]) if (walls.has(wk(l, x, z, d))) return { key: wk(l, x, z, d), side: n && (d ? n.x : n.z) < 0 ? 'a' : 'b' };
    return {};
  }

  // ---------------------------------------------------------------- imagens
  addMeshes(g, map) { this._addAll(g, map, 'demo'); }

  thumb(g, def, px = 132) {
    const r = this.renderer;
    if (!this.thumbScene) {
      this.thumbScene = new T.Scene();
      const s = new T.DirectionalLight('#fff4e0', 2.6);
      s.position.set(-2, 4, 3);
      this.thumbScene.add(s, new T.HemisphereLight('#ffffff', '#c9cfd6', 1.1));
      this.thumbScene.environment = this._env('dia');
      this.thumbScene.environmentIntensity = 0.9;
      this.thumbCam = new T.PerspectiveCamera(22, 1, 0.1, 100);
    }
    const box = new T.Box3();
    g.traverse((m) => { if (m.geometry) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); } });
    const sp = box.getBoundingSphere(new T.Sphere());
    const flat = def?.mount === 'wall' || def?.mount === 'open';
    const dir = new T.Vector3(flat ? 0.35 : 0.62, def?.mount === 'ceil' ? 0.15 : flat ? 0.22 : 0.55, 1).normalize();
    this.thumbCam.position.copy(sp.center).addScaledVector(dir, (sp.radius * 1.04) / Math.sin((11 * Math.PI) / 180));
    this.thumbCam.lookAt(sp.center);
    this.thumbScene.add(g);
    const pr = r.getPixelRatio();
    const s = Math.min(px, this.h, this.w);
    r.setViewport(0, 0, s / pr, s / pr);
    r.setScissor(0, 0, s / pr, s / pr);
    r.setScissorTest(true);
    r.setClearColor(0x000000, 0);
    const e = this.mats.e.emissiveIntensity;
    this.mats.e.emissiveIntensity = 0.5;
    const su = r.shadowMap.needsUpdate;
    r.shadowMap.needsUpdate = false;
    r.clear();
    r.render(this.thumbScene, this.thumbCam);
    r.shadowMap.needsUpdate = su;
    this.mats.e.emissiveIntensity = e;
    const cv = document.createElement('canvas');
    cv.width = cv.height = s;
    cv.getContext('2d').drawImage(this.canvas, 0, this.canvas.height - s, s, s, 0, 0, s, s);
    this.thumbScene.remove(g);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.w, this.h);
    this.need = true;
    return cv;
  }

  snapshot(w, h, type = 'image/jpeg', q = 0.85) {
    const ov = this.overlay.visible, gr = this.grid.visible;
    this.overlay.visible = this.grid.visible = false;
    const pad = this.padLeft;
    this.padLeft = 0;
    this._offset();
    this._camera();
    this.render();
    const src = this.canvas, cv = document.createElement('canvas');
    cv.width = w || src.width;
    cv.height = h || src.height;
    const k = Math.max(cv.width / src.width, cv.height / src.height);
    const sw = cv.width / k, sh = cv.height / k;
    cv.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, cv.width, cv.height);
    this.overlay.visible = ov;
    this.grid.visible = gr;
    this.padLeft = pad;
    this._offset();
    this.need = true;
    return w ? cv.toDataURL(type, q) : new Promise((res) => cv.toBlob(res, 'image/png'));
  }

  bounds() {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const add = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
    for (const k of this.store.walls.keys()) { const [, x, z] = parseKey(k); add(x, z); add(x + 1, z + 1); }
    for (const k of this.store.floors.keys()) { const [, x, z] = parseKey(k); add(x, z); add(x + 1, z + 1); }
    if (x0 === Infinity) for (const o of this.store.objs.values()) add(o.x, o.z);
    return x0 === Infinity ? null : { x0, z0, x1, z1 };
  }

  frameHouse(instant) {
    const b = this.bounds();
    const g = this.goal;
    if (b) {
      g.x = (b.x0 + b.x1) / 2; g.z = (b.z0 + b.z1) / 2;
      g.dist = Math.max(16, Math.min(70, Math.hypot(b.x1 - b.x0, b.z1 - b.z0) * 1.3));
    } else Object.assign(g, { x: 0, z: 0, dist: 24 });
    g.y = this.level * LH;
    if (instant) Object.assign(this.cam, g);
    this.need = true;
  }
}

export { TH };
