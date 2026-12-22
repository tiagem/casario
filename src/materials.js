// Padrões procedimentais. Um material é "padrao:cor1:cor2".
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, MeshStandardMaterial, DoubleSide } from '../vendor/three.min.js';
import { shade, rng } from './geometry.js';
import { weatherize, ENV } from './weather.js';

export const PALETTE = [
  '#ffffff', '#f3efe6', '#e2d8c5', '#c9b99c', '#a58d6b', '#8a5a34', '#5d3b24', '#33251c',
  '#f7d56b', '#eeb02c', '#e58a2f', '#d4572f', '#b8392f', '#e98f86', '#f3c4c4', '#c65f86',
  '#8c4f8f', '#5a4a94', '#2456a6', '#4f8fd0', '#a9cfe8', '#2b8a8f', '#8ec9b8', '#3f7d4e',
  '#7fae4e', '#c3d59a', '#6f7f5a', '#d5d8db', '#9aa1a8', '#5f6770', '#34393f', '#15171a',
];

// s: tamanho do padrão em metros; use: onde aparece
const P = {};
const def = (id, n, use, s, c, draw) => (P[id] = { id, n, use, s, c, draw });
const fill = (x, c, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); };
const speck = (x, w, h, c, n, a, seed = 3, r = 1.5) => {
  const R = rng(seed);
  x.fillStyle = c;
  for (let i = 0; i < n; i++) { x.globalAlpha = a * R(); x.fillRect(R() * w, R() * h, r * (0.5 + R()), r * (0.5 + R())); }
  x.globalAlpha = 1;
};
const vary = (c, R, k = 0.1) => shade(c, 1 - k + R() * k * 1.6);

// ---------- paredes ----------
def('liso', 'Tinta lisa', 'w', [1, 1], ['#f6f1e7'], (x, w, h, a) => fill(x, a, w, h));
def('estuque', 'Estuque', 'w', [1.5, 1.5], ['#f7f4ee'], (x, w, h, a) => {
  fill(x, a, w, h);
  speck(x, w, h, shade(a, 0.86), 900, 0.5, 4, 3);
  speck(x, w, h, shade(a, 1.6), 700, 0.5, 9, 3);
});
def('barra', 'Barra pintada', 'w', [1, 3], ['#fbfaf6', '#2456a6'], (x, w, h, a, b) => {
  fill(x, a, w, h);
  x.fillStyle = b;
  x.fillRect(0, h * (1 - 0.6 / 3), w, h);
  x.fillStyle = shade(b, 1.3);
  x.fillRect(0, h * (1 - 0.62 / 3), w, h * 0.007);
});
def('lambrim', 'Lambrim', 'w', [0.75, 3], ['#dfe8e4', '#ffffff'], (x, w, h, a, b) => {
  fill(x, a, w, h);
  const y = h * (1 - 1.05 / 3);
  x.fillStyle = b; x.fillRect(0, y, w, h);
  x.fillStyle = shade(b, 0.86); x.fillRect(0, y + h * 0.018, w, h * 0.004);
  x.fillRect(0, h * 0.955, w, h * 0.004);
  x.strokeStyle = shade(b, 0.84); x.lineWidth = 3;
  x.strokeRect(w * 0.14, y + h * 0.05, w * 0.72, h * 0.23);
  x.strokeStyle = shade(b, 0.93); x.strokeRect(w * 0.14 + 4, y + h * 0.05 + 4, w * 0.72 - 8, h * 0.23 - 8);
});
const tileMotif = (x, X, Y, s, a, b) => {
  x.fillStyle = a; x.fillRect(X, Y, s, s);
  x.save(); x.translate(X + s / 2, Y + s / 2);
  x.fillStyle = b; x.strokeStyle = b; x.lineWidth = s * 0.05;
  for (let i = 0; i < 4; i++) {
    x.beginPath(); x.ellipse(0, -s * 0.2, s * 0.075, s * 0.16, 0, 0, 7); x.fill();
    x.beginPath(); x.arc(-s / 2, -s / 2, s * 0.27, 0, Math.PI / 2); x.stroke();
    x.beginPath(); x.arc(-s / 2, -s / 2, s * 0.12, 0, Math.PI / 2); x.fill();
    x.rotate(Math.PI / 2);
  }
  x.fillStyle = a; x.beginPath(); x.arc(0, 0, s * 0.05, 0, 7); x.fill();
  x.restore();
  x.strokeStyle = shade(a, 0.82); x.lineWidth = 1.2; x.strokeRect(X + 0.5, Y + 0.5, s - 1, s - 1);
};
def('azulejo', 'Azulejo', 'wf', [0.6, 0.6], ['#fbfbf8', '#2456a6'], (x, w, h, a, b) => {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) tileMotif(x, (i * w) / 2, (j * h) / 2, w / 2, a, b);
});
def('silhar', 'Silhar de azulejo', 'w', [0.6, 3], ['#fbfbf8', '#2456a6'], (x, w, h, a, b) => {
  fill(x, shade(a, 0.985), w, h);
  const s = w / 2, top = h - s * 4;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) tileMotif(x, i * s, top + j * s, s, a, b);
  x.fillStyle = b; x.fillRect(0, top - s * 0.28, w, s * 0.28);
  x.fillStyle = a; for (let i = 0; i < 8; i++) x.fillRect((i * w) / 8 + w / 32, top - s * 0.2, w / 16, s * 0.12);
});
def('metro', 'Azulejo metro', 'w', [0.6, 0.4], ['#ffffff', '#cfd4d6'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(5), g = 2.5;
  for (let j = 0; j < 4; j++) for (let i = -1; i < 3; i++) {
    const X = (i * w) / 2 + (j % 2 ? w / 4 : 0), Y = (j * h) / 4;
    x.fillStyle = i < 2 ? vary(a, R, 0.025) : a;
    x.fillRect(X + g / 2, Y + g / 2, w / 2 - g, h / 4 - g);
    x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(X + g, Y + g, w / 2 - g * 2, 3);
  }
});
def('quadrados', 'Mosaico', 'wf', [0.8, 0.8], ['#bfdcd8', '#f4f6f4'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(8), n = 8, s = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = vary(a, R, 0.12); x.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3); }
});
def('tijolo', 'Tijolo', 'w', [1, 0.6], ['#b5603f', '#d9cdbd'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(12), rows = 8, n = 4, bh = h / rows, bw = w / n, g = 3;
  for (let j = 0; j < rows; j++) {
    const cs = Array.from({ length: n }, () => vary(a, R, 0.2));
    for (let i = 0; i <= n; i++) { x.fillStyle = cs[i % n]; x.fillRect(i * bw - (j % 2 ? bw / 2 : 0) + g / 2, j * bh + g / 2, bw - g, bh - g); }
  }
});
def('pedra', 'Pedra rústica', 'wf', [2, 2], ['#b9ad98', '#8d8371'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(21), rows = 7, rh = h / rows;
  for (let j = 0; j < rows; j++) {
    const o = R() * w, n = 4 + (j % 2);
    let X = 0;
    const ws = Array.from({ length: n }, () => 0.6 + R()), sum = ws.reduce((p, q) => p + q, 0);
    for (const q of ws) {
      const bw = (q / sum) * w; x.fillStyle = vary(a, R, 0.2);
      for (const d of [0, -w]) { x.beginPath(); x.roundRect(((X + o) % w) + d + 2, j * rh + 2, bw - 4, rh - 4, 9); x.fill(); }
      X += bw;
    }
  }
  speck(x, w, h, shade(b, 0.8), 500, 0.3, 2, 2);
});
def('ripas', 'Ripas', 'w', [2, 0.8], ['#e9e4d6'], (x, w, h, a) => {
  fill(x, a, w, h);
  for (let j = 0; j < 4; j++) {
    const y = (j * h) / 4, g = x.createLinearGradient(0, y, 0, y + h / 4);
    g.addColorStop(0, shade(a, 1.25)); g.addColorStop(0.86, shade(a, 0.95)); g.addColorStop(0.93, shade(a, 0.7)); g.addColorStop(1, shade(a, 0.62));
    x.fillStyle = g; x.fillRect(0, y, w, h / 4);
  }
});
const woodGrain = (x, X, Y, w, h, c, R, vert) => {
  x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip();
  x.fillStyle = c; x.fillRect(X, Y, w, h);
  x.strokeStyle = shade(c, 0.8);
  const L = vert ? h : w, T = vert ? w : h;
  for (let i = 0; i < 5; i++) {
    x.globalAlpha = 0.15 + R() * 0.25; x.lineWidth = 0.6 + R();
    const t = R() * T, k = (R() - 0.5) * T * 0.5;
    x.beginPath();
    if (vert) { x.moveTo(X + t, Y); x.bezierCurveTo(X + t + k, Y + L * 0.3, X + t - k, Y + L * 0.7, X + t, Y + L); }
    else { x.moveTo(X, Y + t); x.bezierCurveTo(X + L * 0.3, Y + t + k, X + L * 0.7, Y + t - k, X + L, Y + t); }
    x.stroke();
  }
  x.restore();
};
def('tabuas', 'Tábuas ao alto', 'w', [1.2, 3], ['#b98b5b'], (x, w, h, a) => {
  const R = rng(31), n = 8, s = w / n;
  for (let i = 0; i < n; i++) { woodGrain(x, i * s, 0, s, h, vary(a, R, 0.1), R, true); x.fillStyle = shade(a, 0.55); x.fillRect(i * s, 0, 1.6, h); }
});
def('riscas', 'Riscas', 'w', [0.5, 0.5], ['#f7f3ea', '#a9c4d8'], (x, w, h, a, b) => {
  fill(x, a, w, h); x.fillStyle = b; x.fillRect(0, 0, w / 2, h);
});
def('risquinhas', 'Risca fina', 'w', [0.5, 0.5], ['#e8ecdf', '#8ea583'], (x, w, h, a, b) => {
  fill(x, a, w, h); x.fillStyle = b; for (let i = 0; i < 4; i++) x.fillRect((i * w) / 4 + 6, 0, 3, h);
});
def('bolinhas', 'Bolinhas', 'w', [0.6, 0.6], ['#f6e3dc', '#ffffff'], (x, w, h, a, b) => {
  fill(x, a, w, h); x.fillStyle = b;
  for (const [i, j] of [[0.25, 0.25], [0.75, 0.75]]) { x.beginPath(); x.arc(i * w, j * h, w * 0.09, 0, 7); x.fill(); }
});
def('floral', 'Papel floral', 'w', [0.9, 0.9], ['#f2ebdd', '#7d9a74'], (x, w, h, a, b) => {
  fill(x, a, w, h);
  for (const [i, j, r] of [[0.25, 0.28, 0.3], [0.75, 0.78, -0.5]]) {
    x.save(); x.translate(i * w, j * h); x.rotate(r);
    x.strokeStyle = b; x.fillStyle = b; x.lineWidth = 3;
    x.beginPath(); x.moveTo(0, h * 0.2); x.quadraticCurveTo(w * 0.05, 0, 0, -h * 0.14); x.stroke();
    for (const s of [-1, 1]) for (const y of [0.12, 0.03, -0.06]) { x.beginPath(); x.ellipse(s * w * 0.06, y * h, w * 0.055, w * 0.022, -s * 0.6, 0, 7); x.fill(); }
    x.fillStyle = shade(b, 1.45);
    for (let p = 0; p < 5; p++) { x.beginPath(); x.ellipse(0, -h * 0.16, w * 0.025, w * 0.055, (p * Math.PI * 2) / 5, 0, 7); x.fill(); }
    x.restore();
  }
});
def('leque', 'Leques', 'w', [0.6, 0.6], ['#1f4a4d', '#c9a45c'], (x, w, h, a, b) => {
  fill(x, a, w, h); x.strokeStyle = b; x.lineWidth = 2.5;
  const r = w / 4;
  for (let j = 5; j >= -1; j--) for (let i = -1; i < 4; i++) {
    const X = i * r * 2 + (j & 1 ? r : 0), Y = j * r + r;
    x.fillStyle = a; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill();
    for (const k of [1, 0.66, 0.33]) { x.beginPath(); x.arc(X, Y, r * k - 1, Math.PI, 0); x.stroke(); }
  }
});
def('betao', 'Betão', 'wf', [2.4, 2.4], ['#b9bbb9'], (x, w, h, a) => {
  fill(x, a, w, h);
  const R = rng(44);
  for (let i = 0; i < 26; i++) {
    const X = R() * w, Y = R() * h, r = 20 + R() * 60, g = x.createRadialGradient(X, Y, 0, X, Y, r);
    const k = shade(a, R() > 0.5 ? 1.18 : 0.94); g.addColorStop(0, k); g.addColorStop(1, k + '00');
    x.globalAlpha = 0.45; x.fillStyle = g; x.fillRect(X - r, Y - r, r * 2, r * 2);
  }
  x.globalAlpha = 1; x.strokeStyle = shade(a, 0.84); x.lineWidth = 1.5; x.strokeRect(0, 0, w, h);
});

// ---------- chãos ----------
def('soalho', 'Soalho', 'f', [1.2, 2.4], ['#c08c57'], (x, w, h, a) => {
  const R = rng(51), n = 6, s = w / n;
  for (let i = 0; i < n; i++) {
    const cut = [0.1, 0.55, 0.3, 0.8, 0.42, 0.95][i] * h;
    const c1 = vary(a, R, 0.13), c2 = vary(a, R, 0.13);
    woodGrain(x, i * s, 0, s, cut, c1, R, true); woodGrain(x, i * s, cut, s, h - cut, c2, R, true);
    x.fillStyle = shade(a, 0.62); x.fillRect(i * s, 0, 1.5, h); x.fillRect(i * s, cut, s, 1.5);
  }
});
def('espinha', 'Espinha', 'f', [1.2, 1.2], ['#b9824d'], (x, w, h, a) => {
  const R = rng(62), n = 8, u = w / n; // tacos 1x4 em espinha ortogonal
  fill(x, a, w, h);
  const cs = Array.from({ length: 64 }, () => vary(a, R, 0.16));
  for (let k = -8; k < 16; k++) for (let m = -2; m < 3; m++) {
    const X = (k + m * 8) * u, Y = k * u;
    const c = cs[((k % 8) + 8) % 8 + 8 * 0], d = cs[((k % 8) + 8) % 8 + 16];
    x.fillStyle = c; x.fillRect(X, Y, u * 4, u);
    x.fillStyle = d; x.fillRect(X, Y + u, u, u * 4);
    x.strokeStyle = shade(a, 0.62); x.lineWidth = 1.2; x.strokeRect(X, Y, u * 4, u); x.strokeRect(X, Y + u, u, u * 4);
  }
});
def('taco', 'Taco', 'f', [1, 1], ['#a8713f'], (x, w, h, a) => {
  const R = rng(71);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 4; k++) {
    const s = w / 2, t = s / 4, v = (i + j) % 2;
    const X = i * s + (v ? k * t : 0), Y = j * s + (v ? 0 : k * t);
    woodGrain(x, X, Y, v ? t : s, v ? s : t, vary(a, R, 0.15), R, !!v);
    x.strokeStyle = shade(a, 0.65); x.lineWidth = 1; x.strokeRect(X, Y, v ? t : s, v ? s : t);
  }
});
def('ladrilho', 'Ladrilho', 'f', [1, 1], ['#e9e6df', '#c3beb4'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(81), s = w / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { x.fillStyle = vary(a, R, 0.03); x.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3); }
});
def('tijoleira', 'Tijoleira', 'f', [1.2, 1.2], ['#c4693f', '#e0c9ae'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(83), s = w / 4;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = vary(a, R, 0.15); x.beginPath(); x.roundRect(i * s + 2.5, j * s + 2.5, s - 5, s - 5, 4); x.fill(); }
});
def('xadrez', 'Xadrez', 'f', [1, 1], ['#f5f3ee', '#2b2f36'], (x, w, h, a, b) => {
  fill(x, a, w, h); x.fillStyle = b; x.fillRect(0, 0, w / 2, h / 2); x.fillRect(w / 2, h / 2, w / 2, h / 2);
});
def('hexagonal', 'Hexagonal', 'wf', [0.6, 1.0392], ['#f2f2ee', '#8f979c'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(91), nx = 3, dx = w / nx, ny = 6, dy = h / ny, r = dx / Math.sqrt(3);
  for (let j = -1; j <= ny; j++) {
    for (let i = -1; i <= nx; i++) {
      const X = i * dx + (((j % 2) + 2) % 2 ? dx / 2 : 0), Y = j * dy;
      x.fillStyle = vary(a, R, 0.02); x.beginPath();
      for (let k = 0; k < 6; k++) x.lineTo(X + (r - 1.6) * Math.sin((k * Math.PI) / 3), Y + (r - 1.6) * Math.cos((k * Math.PI) / 3));
      x.fill();
    }
  }
});
def('marmore', 'Mármore', 'wf', [2, 2], ['#f3f2f0', '#a3a7ad'], (x, w, h, a, b) => {
  fill(x, a, w, h);
  const R = rng(97);
  for (let i = 0; i < 12; i++) {
    x.strokeStyle = b; x.globalAlpha = 0.12 + R() * 0.3; x.lineWidth = 0.7 + R() * 2.5;
    let X = R() * w, Y = R() * h; x.beginPath(); x.moveTo(X, Y);
    for (let k = 0; k < 7; k++) { X += 15 + R() * 30; Y += (R() - 0.35) * 45; x.lineTo(X, Y); }
    x.stroke();
  }
  x.globalAlpha = 1; x.strokeStyle = shade(a, 0.86); x.lineWidth = 1.6;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) x.strokeRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
});
def('hidraulico', 'Mosaico hidráulico', 'f', [0.8, 0.8], ['#efe9db', '#3c6f74'], (x, w, h, a, b) => {
  const s = w / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    x.save(); x.translate(i * s + s / 2, j * s + s / 2);
    x.fillStyle = a; x.fillRect(-s / 2, -s / 2, s, s);
    x.fillStyle = b;
    x.beginPath(); for (let k = 0; k < 16; k++) { const r = k % 2 ? s * 0.19 : s * 0.42, t = (k * Math.PI) / 8; x.lineTo(Math.cos(t) * r, Math.sin(t) * r); } x.fill();
    x.fillStyle = shade(b, 1.55); x.beginPath(); x.arc(0, 0, s * 0.13, 0, 7); x.fill();
    x.fillStyle = b; for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(-s / 2, -s / 2); x.arc(-s / 2, -s / 2, s * 0.17, 0, Math.PI / 2); x.fill(); x.rotate(Math.PI / 2); }
    x.strokeStyle = shade(a, 0.8); x.lineWidth = 1; x.strokeRect(-s / 2, -s / 2, s, s);
    x.restore();
  }
});
def('alcatifa', 'Alcatifa', 'f', [1, 1], ['#b9b4c6'], (x, w, h, a) => {
  fill(x, a, w, h); speck(x, w, h, shade(a, 0.8), 2600, 0.5, 5, 2.5); speck(x, w, h, shade(a, 1.4), 2000, 0.5, 6, 2.5);
});

// ---------- exterior ----------
def('calcada', 'Calçada portuguesa', 'x', [2.4, 2.4], ['#f0ede5', '#3c3f45'], (x, w, h, a, b) => {
  const R = rng(101), n = 32, s = w / n;
  fill(x, shade(a, 0.78), w, h);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const u = (i + 0.5) / n, v = (j + 0.5) / n;
    const t = (v * 2 + Math.sin(u * Math.PI * 2) * 0.17 + 2) % 1;
    x.fillStyle = vary(t < 0.42 ? b : a, R, 0.14);
    x.fillRect(i * s + R() * 0.9, j * s + R() * 0.9, s - 1.4, s - 1.4);
  }
});
def('lajes', 'Lajes', 'x', [2, 2], ['#c9c2b3', '#7d9a5a'], (x, w, h, a, b) => {
  fill(x, b, w, h); speck(x, w, h, shade(b, 0.7), 900, 0.6, 3, 3);
  const R = rng(111);
  for (const [X, Y, W, H] of [[0, 0, 0.5, 0.3], [0.5, 0, 0.5, 0.5], [0, 0.3, 0.3, 0.4], [0.3, 0.3, 0.2, 0.4], [0, 0.7, 0.5, 0.3], [0.5, 0.5, 0.28, 0.5], [0.78, 0.5, 0.22, 0.5]]) {
    x.fillStyle = vary(a, R, 0.1); x.beginPath(); x.roundRect(X * w + 4, Y * h + 4, W * w - 8, H * h - 8, 7); x.fill();
  }
});
def('deck', 'Deck', 'xf', [1.2, 2.4], ['#a97b50'], (x, w, h, a) => {
  const R = rng(121), n = 8, s = w / n;
  fill(x, shade(a, 0.4), w, h);
  for (let i = 0; i < n; i++) woodGrain(x, i * s + 2, 0, s - 4, h, vary(a, R, 0.12), R, true);
});
def('gravilha', 'Gravilha', 'x', [1.2, 1.2], ['#cfc8ba', '#8f887b'], (x, w, h, a, b) => {
  fill(x, shade(b, 1.2), w, h);
  const R = rng(131);
  for (let i = 0; i < 1300; i++) { x.fillStyle = vary(R() > 0.75 ? b : a, R, 0.2); x.beginPath(); x.ellipse(R() * w, R() * h, 2 + R() * 3, 2 + R() * 2.4, R() * 3, 0, 7); x.fill(); }
});
def('relva', 'Relva aparada', 'x', [2, 2], ['#7cb356'], (x, w, h, a) => {
  fill(x, a, w, h); x.fillStyle = shade(a, 0.93); x.fillRect(0, 0, w / 2, h);
  speck(x, w, h, shade(a, 0.75), 1500, 0.5, 13, 2.5); speck(x, w, h, shade(a, 1.3), 1300, 0.5, 14, 2.5);
});
def('prado', 'Prado florido', 'x', [2, 2], ['#79ad50', '#f5e06a'], (x, w, h, a, b) => {
  fill(x, a, w, h); speck(x, w, h, shade(a, 0.7), 2000, 0.6, 15, 4); speck(x, w, h, shade(a, 1.25), 1500, 0.5, 16, 3);
  const R = rng(141); for (let i = 0; i < 60; i++) { x.fillStyle = [b, '#ffffff', '#e58fb0'][i % 3]; x.beginPath(); x.arc(R() * w, R() * h, 2.2 + R() * 1.5, 0, 7); x.fill(); }
});
def('terra', 'Terra', 'x', [1.6, 1.6], ['#7a5638'], (x, w, h, a) => {
  fill(x, a, w, h); speck(x, w, h, shade(a, 0.65), 1500, 0.6, 17, 4); speck(x, w, h, shade(a, 1.3), 900, 0.5, 18, 4);
});
def('areia', 'Areia', 'x', [2, 2], ['#ecd9a8'], (x, w, h, a) => {
  fill(x, a, w, h); x.strokeStyle = shade(a, 0.93); x.lineWidth = 3;
  for (let j = 0; j < 8; j++) { x.beginPath(); for (let i = 0; i <= 32; i++) x.lineTo((i / 32) * w, (j + 0.5) * (h / 8) + Math.sin((i / 32) * Math.PI * 4 + j) * 5); x.stroke(); }
  speck(x, w, h, shade(a, 0.8), 900, 0.4, 19, 2);
});
def('asfalto', 'Asfalto', 'x', [2, 2], ['#5a5e63'], (x, w, h, a) => {
  fill(x, a, w, h); speck(x, w, h, shade(a, 1.3), 1800, 0.4, 20, 2); speck(x, w, h, shade(a, 0.7), 1400, 0.5, 22, 2);
});
def('agua', 'Piscina', 'p', [1, 1], ['#a8dcea', '#ffffff'], (x, w, h, a, b) => {
  fill(x, b, w, h);
  const R = rng(151), n = 8, s = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = vary(a, R, 0.12); x.fillRect(i * s + 1, j * s + 1, s - 2, s - 2); }
});

// ---------- telhados ----------
def('telha', 'Telha', 'r', [1, 1.2], ['#c8623c'], (x, w, h, a) => {
  const R = rng(161), n = 5, rows = 3, s = w / n, t = h / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const c = vary(a, R, 0.13), g = x.createLinearGradient(i * s, 0, (i + 1) * s, 0);
    g.addColorStop(0, shade(c, 0.6)); g.addColorStop(0.2, shade(c, 0.95)); g.addColorStop(0.5, shade(c, 1.22)); g.addColorStop(0.8, shade(c, 0.93)); g.addColorStop(1, shade(c, 0.6));
    x.fillStyle = g; x.fillRect(i * s, j * t, s + 0.5, t + 0.5);
    x.fillStyle = 'rgba(40,10,0,.32)'; x.beginPath(); x.ellipse(i * s + s / 2, (j + 1) * t - 1, s * 0.47, 5, 0, 0, Math.PI, true); x.lineTo(i * s + s, (j + 1) * t); x.lineTo(i * s, (j + 1) * t); x.fill();
  }
});
def('ardosia', 'Ardósia', 'r', [1.2, 1.2], ['#59626e'], (x, w, h, a) => {
  const R = rng(171), n = 6, rows = 6, s = w / n, t = h / rows;
  fill(x, shade(a, 0.6), w, h);
  for (let j = 0; j < rows; j++) { const cs = Array.from({ length: n }, () => vary(a, R, 0.2)); for (let i = 0; i <= n; i++) { x.fillStyle = cs[i % n]; x.fillRect(i * s - (j % 2 ? s / 2 : 0) + 1, j * t, s - 2, t - 3); } }
});
def('escama', 'Escama', 'r', [1.2, 1.2], ['#6d8f86'], (x, w, h, a) => {
  const R = rng(173), n = 6, rows = 6, s = w / n, t = h / rows;
  fill(x, shade(a, 0.6), w, h);
  for (let j = rows; j >= -1; j--) { const cs = Array.from({ length: n }, () => vary(a, R, 0.14)); for (let i = 0; i <= n; i++) { x.fillStyle = cs[i % n]; x.strokeStyle = shade(a, 0.62); x.lineWidth = 2; x.beginPath(); const X = i * s + (j % 2 ? 0 : s / 2); x.moveTo(X - s / 2, j * t - 2); x.lineTo(X - s / 2, j * t + t * 0.5); x.arc(X, j * t + t * 0.5, s / 2, Math.PI, 0, true); x.lineTo(X + s / 2, j * t - 2); x.fill(); x.stroke(); } }
});
def('zinco', 'Zinco', 'r', [1.2, 1.2], ['#9fb0b8'], (x, w, h, a) => {
  fill(x, a, w, h);
  for (let i = 0; i < 3; i++) { const X = (i * w) / 3; x.fillStyle = shade(a, 0.7); x.fillRect(X + 5, 0, 4, h); x.fillStyle = shade(a, 1.5); x.fillRect(X, 0, 5, h); }
});
def('colmo', 'Colmo', 'r', [1.2, 1.2], ['#c4a263'], (x, w, h, a) => {
  fill(x, shade(a, 0.8), w, h);
  const R = rng(181); for (let j = 0; j < 4; j++) for (let i = 0; i < 260; i++) { x.strokeStyle = vary(a, R, 0.3); x.lineWidth = 1.5; const X = R() * w, Y = (j * h) / 4 + R() * 8; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + (R() - 0.5) * 8, Y + h / 4); x.stroke(); }
});
def('telhaliso', 'Lona lisa', 'r', [1, 1], ['#f4f1ea'], (x, w, h, a) => fill(x, a, w, h));
def('verde', 'Cobertura verde', 'r', [2, 2], ['#86a94f'], (x, w, h, a) => P.prado.draw(x, w, h, a, '#e9d36a'));

export const PATTERNS = P;
export const patternsFor = (use) => Object.values(P).filter((p) => p.use.includes(use));

export const matOf = (id, c1, c2) => {
  const p = P[id];
  const c = [c1 || p.c[0], c2 || p.c[1]].filter((v, i) => i < p.c.length);
  return [id, ...c].join(':');
};
export const parseMat = (m) => {
  const [id, ...c] = String(m).split(':');
  const p = P[id] || P.liso;
  return { p, c: p.c.map((d, i) => (/^#[0-9a-f]{6}$/i.test(c[i] || '') ? c[i] : d)) };
};

// Acabamento: r = rugosidade, b = relevo, w = desgaste, h = cores com que se desenha
// o mapa de altura (claro = saliente), reutilizando o próprio desenho do padrão.
const FIN = {
  liso: { r: 0.92, b: 0.5, w: 0.028 }, estuque: { r: 0.96, b: 1, w: 0.045 }, barra: { r: 0.9, b: 0.6, w: 0.035, h: ['#999999', '#aaaaaa'] },
  lambrim: { r: 0.6, b: 3, w: 0.04, h: ['#909090', '#e0e0e0'] }, azulejo: { r: 0.16, b: 2, w: 0.05, h: ['#d8d8d8', '#d8d8d8'] }, silhar: { r: 0.2, b: 2, w: 0.05, h: ['#d8d8d8', '#d8d8d8'] },
  metro: { r: 0.14, b: 3, w: 0.03, h: ['#e0e0e0', '#404040'] }, quadrados: { r: 0.18, b: 2.6, w: 0.04, h: ['#dddddd', '#505050'] }, tijolo: { r: 0.94, b: 5, w: 0.16, h: ['#cccccc', '#303030'] },
  pedra: { r: 0.95, b: 6, w: 0.2, h: ['#c4c4c4', '#202020'] }, ripas: { r: 0.7, b: 4, w: 0.08, h: ['#c8c8c8'] }, tabuas: { r: 0.62, b: 3, w: 0.09, h: ['#c0c0c0'] },
  riscas: { r: 0.9, b: 0.4, w: 0.04, h: ['#aaaaaa', '#aaaaaa'] }, risquinhas: { r: 0.9, b: 0.4, w: 0.04, h: ['#aaaaaa', '#aaaaaa'] }, bolinhas: { r: 0.9, b: 0.4, w: 0.04, h: ['#aaaaaa', '#aaaaaa'] },
  floral: { r: 0.9, b: 0.7, w: 0.05, h: ['#aaaaaa', '#bbbbbb'] }, leque: { r: 0.55, b: 1, w: 0.05, h: ['#aaaaaa', '#d0d0d0'] }, betao: { r: 0.72, b: 1.6, w: 0.16, h: ['#b0b0b0'] },
  soalho: { r: 0.4, b: 2, w: 0.09, h: ['#c0c0c0'] }, espinha: { r: 0.36, b: 2, w: 0.1, h: ['#c0c0c0'] }, taco: { r: 0.4, b: 2, w: 0.09, h: ['#c0c0c0'] },
  ladrilho: { r: 0.26, b: 2, w: 0.06, h: ['#d8d8d8', '#505050'] }, tijoleira: { r: 0.66, b: 3.4, w: 0.16, h: ['#cccccc', '#404040'] }, xadrez: { r: 0.12, b: 0.3, w: 0.06, h: ['#c0c0c0', '#c0c0c0'] },
  hexagonal: { r: 0.24, b: 2.4, w: 0.05, h: ['#dddddd', '#505050'] }, marmore: { r: 0.09, b: 0.3, w: 0.05, h: ['#c0c0c0', '#c0c0c0'] }, hidraulico: { r: 0.46, b: 1.2, w: 0.09, h: ['#c8c8c8', '#c8c8c8'] },
  alcatifa: { r: 1, b: 5, w: 0.08, h: ['#a0a0a0'] }, calcada: { r: 0.7, b: 5, w: 0.12, h: ['#c8c8c8', '#c8c8c8'] }, lajes: { r: 0.85, b: 6, w: 0.18, h: ['#cccccc', '#303030'] },
  deck: { r: 0.66, b: 5, w: 0.12, h: ['#c0c0c0'] }, gravilha: { r: 0.95, b: 7, w: 0.12, h: ['#c0c0c0', '#707070'] }, relva: { r: 1, b: 5, w: 0.14, h: ['#909090'] }, prado: { r: 1, b: 5, w: 0.14, h: ['#909090', '#bbbbbb'] },
  terra: { r: 1, b: 6, w: 0.22, h: ['#909090'] }, areia: { r: 1, b: 4, w: 0.08, h: ['#a0a0a0'] }, asfalto: { r: 0.92, b: 4, w: 0.12, h: ['#909090'] }, agua: { r: 0.2, b: 1.5, w: 0.04, h: ['#d8d8d8', '#606060'] },
  telha: { r: 0.82, b: 7, w: 0.22, h: ['#a8a8a8'] }, ardosia: { r: 0.6, b: 5, w: 0.16, h: ['#b0b0b0'] }, escama: { r: 0.6, b: 5, w: 0.14, h: ['#b0b0b0'] }, zinco: { r: 0.34, b: 3, w: 0.08, h: ['#a0a0a0'], m: 0.75 },
  colmo: { r: 1, b: 7, w: 0.2, h: ['#a0a0a0'] }, telhaliso: { r: 0.85, b: 0.6, w: 0.05 }, verde: { r: 1, b: 5, w: 0.16, h: ['#909090', '#bbbbbb'] },
};

// Ruído que se repete sem costuras: manchas largas + grão fino.
const N = 256;
let noise;
export function noiseField() {
  if (noise) return noise;
  noise = new Float32Array(N * N);
  let sum = 0;
  for (const [cells, amp, seed] of [[3, 0.42, 5], [7, 0.26, 6], [17, 0.14, 7], [48, 0.09, 8], [128, 0.09, 9]]) {
    const R = rng(seed), g = Float32Array.from({ length: cells * cells }, R), k = cells / N;
    sum += amp;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v);
      let a = u - i, b = v - j;
      a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const i1 = (i + 1) % cells, j1 = (j + 1) % cells;
      noise[x + y * N] += amp * ((g[i + j * cells] * (1 - a) + g[i1 + j * cells] * a) * (1 - b) + (g[i + j1 * cells] * (1 - a) + g[i1 + j1 * cells] * a) * b);
    }
  }
  for (let i = 0; i < noise.length; i++) noise[i] = noise[i] / sum - 0.5;
  return noise;
}

const canvasFor = (mat, px, { height, plain } = {}) => {
  const { p, c } = parseMat(mat);
  const f = FIN[p.id] || {};
  const cv = document.createElement('canvas');
  const k = p.s[1] / p.s[0];
  cv.width = Math.round(k > 2 ? px / 2 : px);
  cv.height = Math.round(Math.min(px * 2, k > 2 ? cv.width * k : px * k));
  const x = cv.getContext('2d', { willReadFrequently: true });
  // os traços foram pensados para 256 px: desenha nessa escala e amplia
  const q = Math.max(1, cv.width / (k > 2 ? 128 : 256));
  x.scale(q, q);
  p.draw(x, cv.width / q, cv.height / q, ...(height ? f.h || ['#a0a0a0', '#a0a0a0'] : c));
  if (plain) return cv;
  x.setTransform(1, 0, 0, 1, 0, 0);
  const n = noiseField(), im = x.getImageData(0, 0, cv.width, cv.height), d = im.data;
  // sujidade e sombra acumuladas nas juntas, tiradas do próprio mapa de relevo
  let cav = null;
  if (!height && f.h && (f.b ?? 0) > 1.4) { const c2 = canvasFor(matOf(p.id), px, { height: true }); cav = c2.getContext('2d').getImageData(0, 0, c2.width, c2.height).data; }
  const amp = height ? 0.3 : (f.w ?? 0.08) * 2, w = cv.width, h = cv.height, rep = Math.max(1, Math.round(h / w));
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const o = (y * w + i) * 4;
    const v = (cav ? 0.7 + 0.3 * Math.min(1, cav[o] / 150) : 1) * (1 + n[(Math.floor((i * N) / w) % N) + (Math.floor((y * N * rep) / h) % N) * N] * amp);
    d[o] *= v; d[o + 1] *= v; d[o + 2] *= v;
  }
  x.putImageData(im, 0, 0);
  return cv;
};

const wrap = (t, srgb) => {
  t.wrapS = t.wrapT = RepeatWrapping;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
};
// Relevo: o raio de visão entra na textura (oclusão de paralaxe) e as juntas ficam mais baças
const relief = (deep) => {
  const f = (sh) => {
    sh.uniforms.uDeep = { value: deep };
    sh.uniforms.uPom = ENV.pom;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDeep, uPom;')
      .replace('#include <map_fragment>', `
        vec2 pUv = vMapUv, dX = dFdx(vMapUv), dY = dFdy(vMapUv); float hh = 1.;
        if (uDeep > 0. && uPom > .5 && vViewPosition.z < 14.) {
          vec3 N = normalize(vNormal), V = normalize(vViewPosition), p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition), a = cross(p2, N), b = cross(N, p1);
          float det = dot(p1, a); vec3 gu = (a * dX.x + b * dY.x) / det, gv = (a * dX.y + b * dY.y) / det;
          float k = uDeep * smoothstep(14., 8., vViewPosition.z) / max(.22, dot(V, N)); vec2 stp = -vec2(dot(V, gu), dot(V, gv)) * k / 12.;
          float lay = 1., h = textureGrad(bumpMap, pUv, dX, dY).r, ph = h, pl = 1.;
          for (int i = 0; i < 12; i++) { if (h >= lay) break; pl = lay; ph = h; lay -= 1. / 12.; pUv += stp; h = textureGrad(bumpMap, pUv, dX, dY).r; }
          float d1 = h - lay, d0 = pl - ph; pUv -= stp * clamp(d1 / max(1e-4, d1 + d0), 0., 1.);
        }
        hh = textureGrad(bumpMap, pUv, dX, dY).r;
        float mic = textureGrad(bumpMap, pUv * 5.17 + .37, dX * 5.17, dY * 5.17).r;
        diffuseColor *= textureGrad(map, pUv, dX, dY); diffuseColor.rgb *= .955 + mic * .09;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(min(1., roughness + .4), roughness, smoothstep(.22, .55, hh)) + (mic - .6) * .12; roughnessFactor = clamp(roughnessFactor, .04, 1.);')
      .replace('#include <normal_fragment_maps>', `{ float s = bumpScale; vec2 g = vec2(textureGrad(bumpMap, pUv + dX, dX, dY).r - hh, textureGrad(bumpMap, pUv + dY, dX, dY).r - hh) * s;
        g += vec2(textureGrad(bumpMap, (pUv + dX) * 5.17 + .37, dX * 5.17, dY * 5.17).r - mic, textureGrad(bumpMap, (pUv + dY) * 5.17 + .37, dX * 5.17, dY * 5.17).r - mic) * s * .22;
        normal = perturbNormalArb(-vViewPosition, normal, g, faceDirection); }`);
  };
  f.key = 'relevo';
  return f;
};
const heights = new Map(); // um mapa de relevo por padrão, seja qual for a cor
const mats = new Map();
export function material(mat) {
  let m = mats.get(mat);
  if (!m) {
    const { p } = parseMat(mat), f = FIN[p.id] || {};
    const px = p.id === 'liso' || p.id === 'telhaliso' ? 256 : 512;
    if (!heights.has(p.id)) heights.set(p.id, wrap(new CanvasTexture(canvasFor(matOf(p.id), px, { height: true }))));
    m = new MeshStandardMaterial({ map: wrap(new CanvasTexture(canvasFor(mat, px)), true), bumpMap: heights.get(p.id), bumpScale: f.b ?? 1, roughness: f.r ?? 0.8, metalness: f.m || 0, vertexColors: true, shadowSide: DoubleSide });
    const deep = (f.b ?? 0) >= 4.5 ? 0.012 + (f.b - 4.5) * 0.004 : (f.b ?? 0) >= 2.4 && f.r < 0.7 ? 0.004 : 0;
    weatherize(m, { prev: relief(deep) });
    m.userData.mat = mat;
    mats.set(mat, m);
  }
  return m;
}
// liberta texturas que já não estão na casa
export function pruneMaterials(used) {
  if (mats.size < 80) return;
  for (const [k, m] of mats) if (!used.has(k)) { m.map?.dispose(); m.dispose(); mats.delete(k); }
}

const sw = new Map();
export function swatch(mat) {
  if (!sw.has(mat)) {
    if (sw.size > 400) sw.clear();
    const { p } = parseMat(mat);
    let cv = canvasFor(mat, 128, { plain: true });
    if (p.s[1] > p.s[0] * 2) { // padrões da altura da parede: mostra a metade de baixo
      const c2 = document.createElement('canvas');
      c2.width = c2.height = 96;
      const s = cv.height * 0.55, x = c2.getContext('2d');
      x.fillStyle = x.createPattern(cv, 'repeat');
      const k = 96 / s;
      x.scale(k, k); x.translate(0, -(cv.height - s)); x.fillRect(0, 0, s, cv.height);
      cv = c2;
    }
    sw.set(mat, cv.toDataURL('image/png'));
  }
  return sw.get(mat);
}
