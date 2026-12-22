// Imagem final: alta gama dinâmica, oclusão ambiente, brilho, raios de sol, cor e tons.
// Guarda também a imagem anterior para os reflexos traçados no ecrã.
import * as T from '../vendor/three.min.js';
import { SSR } from './shading.js';

const VS = 'varying vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new T.Mesh(g);
    this.quad.frustumCulled = false;
    this.scene = new T.Scene();
    this.scene.add(this.quad);
    const pass = (fs, u) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    const LIN = 'uniform float nr, fr; float lin(float d){ float z = d * 2. - 1.; return 2. * nr * fr / (fr + nr - z * (fr - nr)); }';
    this.u = { tex: { value: null }, dep: { value: null }, nr: { value: 0.3 }, fr: { value: 900 }, px: { value: new T.Vector2() }, pr: { value: new T.Vector2() }, pc: { value: new T.Vector2() } };
    this.mSave = pass(`varying vec2 v; uniform sampler2D tex, dep; ${LIN} void main(){ gl_FragColor = vec4(min(texture2D(tex, v).rgb, vec3(12.)), lin(texture2D(dep, v).r)); }`, this.u);
    this.mAO = pass(`varying vec2 v; uniform sampler2D dep; ${LIN} uniform vec2 px, pr, pc; uniform float rad;
      vec3 P(vec2 u){ vec2 rs = vec2(textureSize(dep, 0)); u = (floor(u * rs) + .5) / rs; float z = lin(textureLod(dep, u, 0.).r); return vec3((u * 2. - 1. + pc) * pr * z, -z); }
      void main(){ vec3 p = P(v); if (-p.z > 160.) { gl_FragColor = vec4(1.); return; }
        vec3 a = P(v + vec2(px.x, 0.)) - p, b = p - P(v - vec2(px.x, 0.)), c = P(v + vec2(0., px.y)) - p, d = p - P(v - vec2(0., px.y));
        vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), o = 0.; float R = rad; float sr = R / (-p.z * pr.y) * .5;
        for (int i = 0; i < 14; i++) { float f = (float(i) + j) / 14., an = (float(i) + j) * 2.39996; vec2 u = v + vec2(cos(an) * pr.y / pr.x, sin(an)) * sr * sqrt(f + .02); vec3 q = P(u) - p; float l = length(q) + 1e-4; float cs = dot(q, n) / l; o += max(0., cs - .12) * smoothstep(R * 1.6, R * .35, l); }
        gl_FragColor = vec4(vec3(clamp(1. - o * 2.1 / 14. * 1.45, 0., 1.)), 1.); }`, { dep: this.u.dep, nr: this.u.nr, fr: this.u.fr, px: this.u.px, pr: this.u.pr, pc: this.u.pc, rad: { value: 0.5 } });
    this.mBlur = pass(`varying vec2 v; uniform sampler2D tex, sav; uniform vec2 px;
      void main(){ float z = textureLod(sav, v, 0.).a, s = 0., w = 0.; for (int i = -2; i < 2; i++) for (int j = -2; j < 2; j++) { vec2 u = v + (vec2(i, j) + .5) * px; float k = 1. / (.02 + abs(textureLod(sav, u, 0.).a - z) / max(.2, z * .03)); s += texture2D(tex, u).r * k; w += k; } gl_FragColor = vec4(vec3(s / w), 1.); }`, { tex: { value: null }, sav: { value: null }, px: this.u.px });
    this.mDown = pass(`varying vec2 v; uniform sampler2D tex; uniform vec2 px; uniform float th;
      void main(){ vec3 c = texture2D(tex, v).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.) * px; c += texture2D(tex, v + o).rgb; } c /= 8.; if (th > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(th, th * 2.2, l); c = min(c, vec3(6.)); } gl_FragColor = vec4(c, 1.); }`, { tex: { value: null }, px: { value: new T.Vector2() }, th: { value: 0 } });
    this.mUp = pass(`varying vec2 v; uniform sampler2D tex, add; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); c += texture2D(tex, v + vec2(-px.x*2., 0.)).rgb + texture2D(tex, v + vec2(px.x*2., 0.)).rgb + texture2D(tex, v + vec2(0., px.y*2.)).rgb + texture2D(tex, v - vec2(0., px.y*2.)).rgb; c += 2. * (texture2D(tex, v + px).rgb + texture2D(tex, v - px).rgb + texture2D(tex, v + vec2(px.x, -px.y)).rgb + texture2D(tex, v + vec2(-px.x, px.y)).rgb); gl_FragColor = vec4(c / 12. * .85 + texture2D(add, v).rgb, 1.); }`, { tex: { value: null }, add: { value: null }, px: { value: new T.Vector2() } });
    this.mEnd = pass(`varying vec2 v; uniform sampler2D tex, ao, bloom, sav; uniform float aoK, blK, shaft, ex, sat, vig, t; uniform vec2 sunp; uniform vec3 sunc, lift, aoTint;
      vec3 tone(vec3 c){ // curva filmica suave, preserva a cor
        const float a = 2.35, b = .055, c1 = 2.2, d = .62, e = .13; return clamp((c * (a * c + b)) / (c * (c1 * c + d) + e), 0., 1.); }
      void main(){ vec3 c = texture2D(tex, v).rgb; float o = mix(1., texture2D(ao, v).r, aoK); float lum = dot(c, vec3(.3, .6, .1));
        c *= mix(mix(aoTint, vec3(1.), o), vec3(1.), smoothstep(1.2, 4., lum) * .7);
        c += texture2D(bloom, v).rgb * blK;
        if (shaft > .001) { vec2 d = (sunp - v) / 18.; vec2 u = v + d * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); float s = 0., k = 1.; for (int i = 0; i < 18; i++) { s += step(400., textureLod(sav, u, 0.).a) * k; k *= .94; u += d; } c += sunc * s / 18. * shaft * smoothstep(1.1, 0., length((sunp - v) * vec2(1.6, 1.))); }
        c *= ex; c = tone(c); float g = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(g), c, sat); c = c + lift * (1. - c) * (1. - g);
        vec2 q = v - .5; c *= 1. - dot(q, q) * vig;
        c = pow(c, vec3(1. / 2.2)); float n = fract(sin(dot(gl_FragCoord.xy + t, vec2(12.9898, 78.233))) * 43758.5453); c += (n - .5) / 170.; gl_FragColor = vec4(c, 1.); }`, {
      tex: { value: null }, ao: { value: null }, bloom: { value: null }, sav: { value: null }, aoK: { value: 0.9 }, blK: { value: 0.16 }, shaft: { value: 0 }, ex: { value: 1 }, sat: { value: 1.1 }, vig: { value: 0.32 }, t: { value: 0 },
      sunp: { value: new T.Vector2() }, sunc: { value: new T.Color() }, lift: { value: new T.Color(0, 0, 0) }, aoTint: { value: new T.Color(0.12, 0.09, 0.1) },
    });
    this.key = '';
  }

  size(w, h, msaa) {
    const key = [w, h, msaa].join();
    if (key === this.key) return;
    this.key = key;
    this.free();
    const H = { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    const d = new T.DepthTexture(w, h, T.UnsignedInt248Type);
    d.format = T.DepthStencilFormat;
    this.main = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: msaa, stencilBuffer: true, depthTexture: d });
    const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2);
    this.save = new T.WebGLRenderTarget(w2, h2, { ...H, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    this.keep = new T.WebGLRenderTarget(w2, h2, { ...H, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    this.ao = [0, 1].map(() => new T.WebGLRenderTarget(w2, h2, { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }));
    this.dn = []; this.up = [];
    for (let i = 0, a = w2, b = h2; i < 5; i++) { this.dn.push(new T.WebGLRenderTarget(a, b, H)); if (i < 4) this.up.push(new T.WebGLRenderTarget(a, b, H)); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
  }
  free() { for (const t of [this.main, this.save, this.keep, ...(this.ao || []), ...(this.dn || []), ...(this.up || [])]) t?.dispose(); this.main?.depthTexture?.dispose(); SSR.tex.value = null; SSR.on.value = 0; }

  run(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }

  render(scene, camera, o) {
    const r = this.r, u = this.u, auto = r.autoClear;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    // esta imagem serve os reflexos da próxima
    [this.save, this.keep] = [this.keep, this.save];
    u.tex.value = this.main.texture; u.dep.value = this.main.depthTexture; u.nr.value = camera.near; u.fr.value = camera.far;
    u.px.value.set(1 / this.save.width, 1 / this.save.height);
    u.pr.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
    u.pc.value.set(camera.projectionMatrix.elements[8], camera.projectionMatrix.elements[9]);
    this.run(this.mSave, this.save);
    if (o.ao) {
      this.mAO.uniforms.rad.value = o.walking ? 0.42 : 0.6;
      this.run(this.mAO, this.ao[0]);
      this.mBlur.uniforms.tex.value = this.ao[0].texture; this.mBlur.uniforms.sav.value = this.save.texture;
      this.run(this.mBlur, this.ao[1]);
    }
    let src = this.save, th = o.glow;
    for (const t of this.dn) { this.mDown.uniforms.tex.value = src.texture; this.mDown.uniforms.px.value.set(1 / src.width, 1 / src.height); this.mDown.uniforms.th.value = th; this.run(this.mDown, t); src = t; th = 0; }
    for (let i = 3; i >= 0; i--) { this.mUp.uniforms.tex.value = src.texture; this.mUp.uniforms.add.value = this.dn[i].texture; this.mUp.uniforms.px.value.set(1 / src.width, 1 / src.height); this.run(this.mUp, this.up[i]); src = this.up[i]; }
    const e = this.mEnd.uniforms;
    e.tex.value = this.main.texture; e.ao.value = this.ao[1].texture; e.aoK.value = o.ao ? 0.9 : 0; e.bloom.value = src.texture; e.sav.value = this.save.texture;
    e.t.value = (performance.now() / 50) % 97 | 0; e.ex.value = o.ex; e.sat.value = o.sat; e.shaft.value = o.shaft; e.sunp.value.copy(o.sunp); e.sunc.value.copy(o.sunc); e.lift.value.copy(o.lift);
    this.run(this.mEnd, null);
    r.autoClear = auto;
    SSR.tex.value = this.save.texture;
    SSR.view.value.copy(camera.matrixWorldInverse);
    SSR.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    SSR.on.value = o.ssr ? 1 : 0;
    SSR.t.value = o.moving ? (SSR.t.value + 0.618) % 1 : 0;
  }
}
