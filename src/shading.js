// Uniformes e funções de sombreamento partilhados por todos os materiais.
import * as T from '../vendor/three.min.js';

const blank = () => { const t = new T.Data3DTexture(new Uint16Array(4), 1, 1, 1); t.format = T.RGBAFormat; t.type = T.HalfFloatType; t.needsUpdate = true; return t; };
export const GI = {
  up: { value: blank() }, dn: { value: blank() }, lo: { value: new T.Vector3() }, size: { value: new T.Vector3(1, 1, 1) }, on: { value: 0 },
};


// clima, vento, relógio e luz ambiente fora do volume de iluminação global
export const ENV = {
  snow: { value: 0 }, wet: { value: 0 }, tint: { value: new T.Color('#ffffff') }, t: { value: 0 }, wind: { value: 1 }, pom: { value: 1 },
  eUp: { value: new T.Color(1, 1, 1) }, eDn: { value: new T.Color(0.4, 0.4, 0.4) },
};

export const GI_PARS = `
  uniform highp sampler3D giUp, giDn; uniform vec3 giLo, giSize; uniform float giOn;
  // luz indireta num ponto: devolve cor e abertura para o céu; peso em w
  vec4 giAt(vec3 p, vec3 n, out float w) {
    vec3 q = p + n * vec3(.24, .3, .24) - giLo, u = q / giSize;
    vec3 e = min(q, giSize - q); w = giOn * smoothstep(0., 1.6, min(e.x, e.z)) * smoothstep(-.2, .1, e.y + .35);
    if (w < .001) return vec4(0.);
    // não mistura sondas separadas por uma parede ou um piso
    vec3 N = vec3(textureSize(giDn, 0)), g = clamp(u, 0., 1.).xzy * N, c = clamp(floor(g), vec3(0.), N - 1.), d = g - c - .5;
    int b = int(texelFetch(giDn, ivec3(c), 0).a + .5);
    if ((b & (d.x < 0. ? 1 : 2)) != 0) d.x = 0.;
    if ((b & (d.y < 0. ? 4 : 8)) != 0) d.y = 0.;
    if ((b & (d.z < 0. ? 16 : 32)) != 0) d.z = 0.;
    g = (c + .5 + d) / N;
    vec4 hi = texture(giUp, g);
    return vec4(mix(texture(giDn, g).rgb, hi.rgb, n.y * .5 + .5), hi.a);
  }`;

export const SSR = { tex: { value: null }, vp: { value: new T.Matrix4() }, view: { value: new T.Matrix4() }, on: { value: 0 }, t: { value: 0 } };

export const SSR_PARS = `
  uniform sampler2D ssrTex; uniform mat4 ssrVP, ssrView; uniform float ssrOn, ssrT;
  // segue o raio refletido pela imagem até bater em alguma superfície
  vec4 ssrTrace(vec3 p, vec3 r, float rough) {
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + ssrT);
    float st = .09, t = .05 + jit * st; vec4 hit = vec4(0.);
    for (int i = 0; i < 26; i++) {
      vec3 q = p + r * t; vec4 c = ssrVP * vec4(q, 1.); if (c.w <= 0.) break;
      vec2 uv = c.xy / c.w * .5 + .5; if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) break;
      float z = -(ssrView * vec4(q, 1.)).z, s = textureLod(ssrTex, uv, 0.).a, d = z - s;
      if (d > .015 && d < st * 1.6 + .12) {
        float a = t - st, b = t; vec2 h = uv;
        for (int k = 0; k < 5; k++) { float m = (a + b) * .5; vec3 w = p + r * m; vec4 e = ssrVP * vec4(w, 1.); h = e.xy / e.w * .5 + .5; if (-(ssrView * vec4(w, 1.)).z > textureLod(ssrTex, h, 0.).a + .01) b = m; else a = m; }
        vec2 f = smoothstep(vec2(0.), vec2(.09), h) * smoothstep(vec2(0.), vec2(.09), 1. - h);
        hit = vec4(min(textureLod(ssrTex, h, 0.).rgb, vec3(2.2)), f.x * f.y * smoothstep(7., 2.5, t)); break;
      }
      st *= 1.13; t += st;
    }
    return hit;
  }`;

