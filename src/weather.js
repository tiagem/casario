// Estações e tempo: neve acumulada, chão molhado e o que cai do céu.
import * as T from '../vendor/three.min.js';
import { ENV, GI, GI_PARS, SSR, SSR_PARS } from './shading.js';

export const SEASONS = { primavera: 'Primavera', verao: 'Verão', outono: 'Outono', inverno: 'Inverno' };
export const WEATHER = { limpo: 'Limpo', petalas: 'Pétalas', folhas: 'Folhas', chuva: 'Chuva', neve: 'Neve', pirilampos: 'Pirilampos' };
export const TYPICAL = { primavera: 'petalas', verao: 'limpo', outono: 'folhas', inverno: 'neve' };
export const AUTUMN = ['#d9822b', '#c4512a', '#e0a52e', '#a83a2a', '#cf9a3a', '#8f7a35'];

export { ENV };

// Material do mundo: neve, chuva, iluminação global e reflexos traçados no ecrã.
// outside: 'attr' usa o atributo 'sn' por vértice, 1 ao ar livre, 0 abrigado.
export function weatherize(m, { outside = 'attr', prev, ssr = true } = {}) {
  const attr = outside === 'attr';
  m.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    Object.assign(sh.uniforms, { uSnow: ENV.snow, uWet: ENV.wet, uEup: ENV.eUp, uEdn: ENV.eDn, giUp: GI.up, giDn: GI.dn, giLo: GI.lo, giSize: GI.size, giOn: GI.on, ssrTex: SSR.tex, ssrVP: SSR.vp, ssrView: SSR.view, ssrOn: SSR.on, ssrT: SSR.t });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying float vSn;${attr ? ' attribute float sn;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          q = instanceMatrix * q;
        #endif
        vWp = (modelMatrix * q).xyz; vSn = ${attr ? 'sn' : outside ? '1.' : '0.'}; }`);
    const std = m.isMeshStandardMaterial;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying float vSn; uniform float uSnow, uWet; uniform vec3 uEup, uEdn;
        float wh(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x*7.); }
        float wn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); }
        ${GI_PARS} ${std ? SSR_PARS : ''}`)
      .replace(/#include <lights_(physical|lambert)_fragment>/, (inc) => `
        float skirtWet = 0.;
        if (vSn > .5 && (uSnow > .001 || uWet > .001)) {
          float up = inverseTransformDirection(nonPerturbedNormal, viewMatrix).y;
          float nz = wn(vWp.xz*1.3)*.6 + wn(vWp.xz*4.7)*.4;
          float s = smoothstep(.0, .22, up*.95 + nz*.3 - 1.22 + uSnow*.8) * step(.001, uSnow);
          float fine = wn(vWp.xz*38.);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.76,.81,.88) * (.9 + nz*.09 + fine*.05), s);
          normal = normalize(mix(normal, nonPerturbedNormal, s*.75));
          float w = uWet * smoothstep(.2, .9, up) * (1.-s);
          float pud = w * smoothstep(.45,.62,nz);
          diffuseColor.rgb *= 1. - .36*w - .1*uWet;
          normal = normalize(mix(normal, nonPerturbedNormal, pud));
          ${std ? 'roughnessFactor = mix(mix(roughnessFactor, .06, pud), .75 - .35*step(.93, fine), s); metalnessFactor *= 1.-s;' : ''}
        }
        ${inc}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { vec3 wN = inverseTransformDirection(geometryNormal, viewMatrix);
          vec3 amb = mix(uEdn, uEup, wN.y*.5+.5); float gw; vec4 gi = giAt(vWp, wN, gw);
          irradiance = mix(amb, gi.rgb * 1.25 + dot(uEup, vec3(.33)) * vec3(.105, .1, .092), gw);
          #if defined( RE_IndirectSpecular )
            float open = mix(1., clamp(gi.a*2.1, 0., 1.), gw);
            vec3 inner = irradiance * .32;
            radiance = mix(inner, radiance, open);
            ${ssr && std ? `if (ssrOn > .5 && material.roughness < .5) {
              vec3 vw = normalize(vWp - cameraPosition), rf = reflect(vw, wN);
              if (dot(rf, wN) > .01) { vec4 h = ssrTrace(vWp + wN*.02, rf, material.roughness); radiance = mix(radiance, h.rgb, h.a * smoothstep(.5, .3, material.roughness)); } }` : ''}
          #endif
        }`);
  };
  m.customProgramCacheKey = () => 'w' + outside + ssr + (prev ? prev.key || 'p' : '');
  return m;
}

const N = 96;
export class Falling {
  constructor(max = 2400) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(max * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4));
    this.data = new Uint8Array(N * N * 4);
    this.tex = new T.DataTexture(this.data, N, N, T.RGBAFormat);
    this.u = {
      t: { value: 0 }, c: { value: new T.Vector3() }, box: { value: new T.Vector3(40, 16, 40) }, k: { value: 0 }, sz: { value: 1 }, cov: { value: this.tex },
      o: { value: new T.Vector2() }, lum: { value: 1 }, right: { value: new T.Vector3() }, up: { value: new T.Vector3() },
    };
    this.mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 seed; uniform float t, sz; uniform int k; uniform vec3 c, box, right, up; uniform vec2 o; uniform sampler2D cov;
        varying vec2 q; varying vec3 col; varying float al;
        void main(){ vec3 p = seed.xyz * box; float f = seed.w, a = f*6.283;
          if (k == 3) p += vec3(-.8, -15.-4.*f, .3)*t;
          else if (k == 4) p += vec3(sin(t*.7+a)*.45 + t*.22, -(.9+f*.7)*t, cos(t*.55+a*2.)*.45);
          else if (k == 5) p += vec3(sin(t*.5+a)*1.6, sin(t*.8+a*3.)*.5, cos(t*.43+a*2.)*1.6);
          else p += vec3(sin(t*.9+a)*.8 + t*.5, -(.65+f*.5)*t, cos(t*.7+a*2.)*.7);
          vec3 b = box; if (k == 5) b.y = 2.6;
          p = mod(p - c, b) - b*.5; p.xz += c.xz; p.y = k == 5 ? p.y + 1.5 : p.y + b.y*.5 - .3;
          vec2 uv = (p.xz - o + .0001) / ${N}.; float hid = 0.;
          if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) hid = step(p.y, texture2D(cov, uv).r * 63.75 - .02);
          vec3 v = position; vec3 w; float s = sz;
          if (k == 3) { w = right * v.x * .018 * s + vec3(.05,1.,-.02) * v.y * .62; col = vec3(.78,.86,.96); al = .42; }
          else if (k == 4) { w = (right*v.x + up*v.y) * (.05+.05*f) * s; col = vec3(1.); al = .95; }
          else if (k == 5) { w = (right*v.x + up*v.y) * .22 * s; col = vec3(1.,.93,.45); al = .5+.5*sin(t*2.6+a*5.); al *= al; }
          else { float r1 = t*(1.1+f)+a, r2 = t*.8+a*2.; vec3 e = vec3(cos(r1), sin(r1)*sin(r2), sin(r1)*cos(r2)); vec3 h = normalize(cross(e, vec3(.3,cos(r2),.8)));
            w = (e*v.x*(k == 1 ? .8 : .62) + h*v.y) * (k == 1 ? .085 : .17) * s;
            col = k == 1 ? mix(vec3(1.,.8,.87), vec3(1.,.93,.95), f) : mix(mix(vec3(.72,.22,.07), vec3(.9,.5,.1), fract(f*7.)), vec3(.85,.7,.2), step(.72, fract(f*13.))); al = 1.; }
          q = position.xy * 2.; al *= 1. - hid;
          vec4 vp = viewMatrix * vec4(p + w, 1.); if (-vp.z < 2.2 && k != 5) al = 0.; gl_Position = al < .01 ? vec4(2.,2.,2.,1.) : projectionMatrix * vp; }`,
      fragmentShader: `varying vec2 q; varying vec3 col; varying float al; uniform int k; uniform float lum;
        void main(){ float a = al; float d = length(q); vec3 c = col * (k == 5 ? 1. : lum);
          if (k == 3) a *= 1.-abs(q.x);
          else if (k == 4) a *= smoothstep(1., .35, d);
          else if (k == 5) a *= pow(max(0., 1.-d), 2.2) + smoothstep(.22,.1,d);
          else { float l = abs(q.x) - (1.-q.y*q.y)*.75; if (l > 0.) discard; c *= .86 + .2*step(0., q.x) - .3*step(abs(q.x), .05)*float(k == 2); }
          if (a < .01) discard; gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new T.InstancedMesh(g, this.mat, max);
    const id = new T.Matrix4();
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, id);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
    this.max = max;
    this.key = '';
  }
  set(w) {
    const i = Object.keys(WEATHER).indexOf(w);
    this.on = i > 0;
    this.mesh.visible = this.on;
    this.u.k.value = i;
    this.base = [0, 380, 300, 2000, 2400, 90][i];
  }
  // cover(x,z): altura do que tapa cada quadrado (telhado, piso de cima)
  update(world, cam, dist, cover, stamp) {
    if (!this.on) return;
    const u = this.u, x = cam.x, z = cam.z;
    const b = world.walking ? 26 : Math.max(26, Math.min(92, dist * 1.9));
    u.box.value.set(b, world.walking ? 12 : Math.max(13, Math.min(34, dist * 0.7)), b);
    u.c.value.set(x, 0, z);
    u.t.value = (performance.now() / 1000) % 5000;
    u.sz.value = world.walking ? 0.7 : Math.max(1, (dist / 20) ** 0.75);
    this.mesh.count = Math.min(this.max, Math.round(this.base * (world.light ? 0.5 : 1)));
    u.right.value.setFromMatrixColumn(world.camera.matrixWorld, 0);
    u.up.value.setFromMatrixColumn(world.camera.matrixWorld, 1);
    const ox = Math.round(x / 8) * 8 - N / 2, oz = Math.round(z / 8) * 8 - N / 2, key = [ox, oz, stamp].join();
    if (key === this.key) return;
    this.key = key;
    u.o.value.set(ox, oz);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.data[(j * N + i) * 4] = Math.min(255, cover(ox + i, oz + j) * 4);
    this.tex.needsUpdate = true;
  }
}
