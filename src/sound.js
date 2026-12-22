// Sons curtos sintetizados; só começam depois de um toque.
let ctx;
export const sound = { on: true };
const tone = (f, t, d, type = 'sine', v = 0.12, to) => {
  const o = ctx.createOscillator(), g = ctx.createGain(), n = ctx.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f, n);
  if (to) o.frequency.exponentialRampToValueAtTime(to, n + d);
  g.gain.setValueAtTime(0, n);
  g.gain.linearRampToValueAtTime(v, n + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0008, n + d);
  o.connect(g).connect(ctx.destination);
  o.start(n);
  o.stop(n + d + 0.02);
};
const S = {
  tick: () => tone(880, 0, 0.05, 'triangle', 0.05),
  put: () => { tone(300, 0, 0.09, 'sine', 0.16, 170); tone(620, 0.02, 0.07, 'triangle', 0.05); },
  build: () => { [0, 0.07, 0.14].forEach((t, i) => tone(230 + i * 70, t, 0.1, 'triangle', 0.13, 170 + i * 60)); },
  paint: () => tone(520, 0, 0.16, 'sine', 0.08, 820),
  del: () => tone(330, 0, 0.14, 'triangle', 0.11, 110),
  land: () => tone(120, 0, 0.13, 'sine', 0.2, 55),
  kick: () => { tone(190, 0, 0.09, 'sine', 0.2, 80); tone(900, 0, 0.03, 'triangle', 0.05); },
  photo: () => { tone(1500, 0, 0.03, 'square', 0.03); tone(900, 0.06, 0.04, 'square', 0.03); },
};
export function play(n) {
  if (!sound.on || !S[n]) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    S[n]();
    if (n !== 'tick') navigator.vibrate?.(n === 'build' ? 18 : 9);
  } catch { /* sem áudio */ }
}
