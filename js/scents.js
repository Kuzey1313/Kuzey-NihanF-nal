// Scent data, the 6 + 1 node metaball layout, scent dynamics and the brain-state model.
// Pure JavaScript (no three.js) so it runs in Node tests.
//
// Two radii per scent (research summary, see README):
//   core  = PERCEIVED dominance (mint > lavender > sage). Mint also activates the trigeminal
//           cooling receptor TRPM8, and in mixtures the stronger odour suppresses the weaker one.
//   halo  = PHYSICAL spread. Measured evaporation: peppermint oil loses mass slowest, lavender
//           ~3x faster; sage (1,8-cineole + camphor, like rosemary) fastest. Molecules diffuse at
//           almost the same speed in air (D ≈ 5.2–5.6e-6 m²/s); the difference is how much evaporates.
//   rise / fall = how fast a scent fills the space and lingers (evaporation rate / tenacity).
//   habituation floor = how far it fades while you stay in it (EEG: sage and lavender spike in the
//           first 20 s and then drop; mint stays steady).

export const SCENTS = [
  { id: 'mint', name: 'Nane', core: 5.0, halo: 9.5, R: 5.8, rise: 5.0, fall: 9.0, habFloor: 1.0, habTau: 30, dominance: 1.0,
    att: 48.8, med: 44.4, colorLow: [52, 0.95, 0.58], colorHigh: [46, 1.0, 0.6], drift: 0.18, haloAlpha: 0.55 },
  { id: 'lav', name: 'Lavanta', core: 4.2, halo: 13.5, R: 7.4, rise: 2.5, fall: 3.5, habFloor: 0.8, habTau: 20, dominance: 0.7,
    att: 33.9, med: 42.4, colorLow: [272, 0.6, 0.55], colorHigh: [222, 0.8, 0.6], drift: 0.5, haloAlpha: 0.38 },
  { id: 'sage', name: 'Adaçayı', core: 3.4, halo: 16.5, R: 9.0, rise: 1.2, fall: 1.6, habFloor: 0.55, habTau: 12, dominance: 0.45,
    att: 37.7, med: 28.7, colorLow: [112, 0.5, 0.42], colorHigh: [28, 0.95, 0.58], drift: 0.85, haloAlpha: 0.26 }
];
export const IDX = { mint: 0, lav: 1, sage: 2 };
export const AVG = { att: 39.3, med: 38.2 }; // whole-recording mean (valid samples)

// 6 nodes on a hexagon (singles alternate with the pair between them) + the triple in the centre.
export const RING = 13; // metres
export const NODES = [
  { id: 'mint', set: [0], ang: 90, label: 'uyanık, rahat' },
  { id: 'mint+lav', set: [0, 1], ang: 150, label: 'rahat odak' },
  { id: 'lav', set: [1], ang: 210, label: 'gevşeme, bırakma' },
  { id: 'lav+sage', set: [1, 2], ang: 270, label: 'içe dönük, dingin' },
  { id: 'sage', set: [2], ang: 330, label: 'kısa uyanış, sonra düz' },
  { id: 'sage+mint', set: [2, 0], ang: 30, label: 'net, serin odak' }
].map((n) => {
  const a = n.ang === null ? 0 : (n.ang * Math.PI) / 180, r = n.ang === null ? 0 : RING;
  return { ...n, x: Math.cos(a) * r, z: -Math.sin(a) * r, name: n.set.map((i) => SCENTS[i].name).join(' + ') };
});
export const PRESETS = NODES.map((n) => ({ id: n.id, name: n.name, mix: [0, 1, 2].map((i) => (n.set.includes(i) ? 1 : 0)) }))
  .concat([{ id: 'all', name: 'Üçü', mix: [1, 1, 1] }]);

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- dynamics: slider target → level (rise/fall) × habituation ----------
export function createLevels() { return { target: [0, 0, 0], level: [0, 0, 0], hab: [1, 1, 1], eff: [0, 0, 0] }; }
export function setTarget(S, i, v) {
  v = clamp(v, 0, 1);
  if (v > S.target[i] + 0.05) S.hab[i] = Math.min(1, S.hab[i] + (v - S.target[i]) * 1.5); // a fresh dose is noticed again
  S.target[i] = v;
}
export function stepLevels(S, dt) {
  for (let i = 0; i < 3; i++) {
    const sc = SCENTS[i], up = S.target[i] > S.level[i], tau = up ? sc.rise : sc.fall;
    S.level[i] += (S.target[i] - S.level[i]) * (1 - Math.exp(-dt / tau));
    const steady = Math.abs(S.target[i] - S.level[i]) < 0.05 && S.target[i] > 0.05;
    const goal = steady ? sc.habFloor : 1;
    S.hab[i] += (goal - S.hab[i]) * (1 - Math.exp(-dt / (steady ? sc.habTau : 3)));
    S.eff[i] = S.level[i] * S.hab[i];
  }
  return S.eff;
}

// ---------- node activation: geometric mean of members, suppressed by strong non-members ----------
export function activations(E) {
  return NODES.map((n) => {
    const gm = Math.pow(n.set.reduce((p, i) => p * Math.max(0, E[i]), 1), 1 / n.set.length);
    let other = 0; for (let i = 0; i < 3; i++) if (!n.set.includes(i)) other = Math.max(other, E[i]);
    return gm * (1 - 0.5 * other);
  });
}
// share of each member scent inside a node (perceived dominance × level)
export function shares(set, E) {
  const w = set.map((i) => SCENTS[i].dominance * Math.max(0.05, E[i])), s = w.reduce((a, b) => a + b, 0);
  return set.map((i, k) => [i, w[k] / s]);
}
// core radius of a node = dominance-weighted mean of its scents' core radii
export function nodeRadius(set, E) { return shares(set, E).reduce((r, [i, s]) => r + s * SCENTS[i].core, 0); }

// ---------- the half-cut metaball: 6 balls, layered walls ----------
// Diameter of a ball = physical SPREAD of its scents (sage widest), growing as the scent spreads.
// Number of layers   = AMOUNT × perceived DOMINANCE (mint: most layers, densest).
// The 3D metaball is cut in half: each iso-level becomes a wall ring in plan → a half labyrinth.
export const LEVELS = [0.22, 0.42, 0.62, 0.82, 1.02, 1.22, 1.42];
export const ISO = LEVELS[0], VSTRETCH = 1;
export function blobs(E) {
  const A = activations(E);
  return NODES.map((n, k) => {
    const sh = shares(n.set, E);
    const dom = sh.reduce((d, [i, s]) => d + s * SCENTS[i].dominance, 0);
    const spread = sh.reduce((r, [i, s]) => r + s * SCENTS[i].R * (0.55 + 0.45 * Math.min(1, E[i] * 1.2)), 0);
    return { node: n, k, amp: A[k] * (0.6 + 1.1 * dom), R: spread, x: n.x, z: n.z, sh };
  }).filter((b) => b.amp > 0.05);
}
export function fieldAt(B, x, y, z) { // plan field (height ignored: walls are vertical)
  let f = 0;
  for (const b of B) { const dx = x - b.x, dz = z - b.z; f += b.amp * Math.exp(-(dx * dx + dz * dz) / (b.R * b.R)); }
  return f;
}
export const layersAt = (f) => LEVELS.filter((c) => f > c).length;
// wall height of a layer: outer rings low, inner rings tall (section through a ball)
export const H_LOW = 2.4, H_HIGH = 3.8; // every curtain is above eye height: a real labyrinth
export const roofHeight = (f) => H_LOW + (H_HIGH - H_LOW) * Math.min(1, Math.max(0, (f - LEVELS[0]) / (LEVELS[LEVELS.length - 1] - LEVELS[0])));
export const wallHeight = (li) => roofHeight(LEVELS[li]);
// doors: the same openings as before (two per ring, rotated layer by layer), but the curtain is no
// longer cut: it lifts smoothly into an arch over the passage (0 = hanging, 1 = fully lifted).
export function doorLift(B, x, z, li) {
  let best = null, bd = 1e9;
  for (const b of B) { const d = Math.hypot(x - b.x, z - b.z); if (d < bd) { bd = d; best = b; } }
  if (!best || bd < 0.3) return 0;
  const ang = Math.atan2(z - best.z, x - best.x), core = 0.65 / bd;          // ~1.3 m clear passage (as before)
  const g = li * 2.4 + best.k * 1.1;
  let lift = 0;
  for (const c of [g, g + Math.PI]) {
    const d = Math.abs(((ang - c) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    const t = Math.min(1, Math.max(0, (d - core) / (core * 1.6)));           // smooth flare on both sides
    lift = Math.max(lift, 1 - t * t * (3 - 2 * t));
  }
  return lift;
}
export const isDoor = (B, x, z, li) => doorLift(B, x, z, li) > 0.6;
// does a step from a to b cross a wall (not a door)?
export function crossesWall(B, ax, az, bx, bz) {
  const fa = fieldAt(B, ax, 0, az), fb = fieldAt(B, bx, 0, bz);
  for (let li = 0; li < LEVELS.length; li++) {
    const c = LEVELS[li];
    if ((fa - c) * (fb - c) < 0) { const t = (c - fa) / (fb - fa), x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!isDoor(B, x, z, li)) return true; }
  }
  return false;
}
export function scentAt(B, x, y, z) {
  const c = [0, 0, 0];
  for (const b of B) { const dx = x - b.x, dz = z - b.z, g = b.amp * Math.exp(-(dx * dx + dz * dz) / (b.R * b.R)); for (const [i, s] of b.sh) c[i] += g * s; }
  const sum = c[0] + c[1] + c[2] || 1;
  return { mix: c.map((v) => v / sum), main: c.indexOf(Math.max(...c)) };
}

// ---------- brain-state prediction (Student_A window means, weighted by perceived dominance) ----------
export function brain(E) {
  let w = 0, a = 0, m = 0;
  for (let i = 0; i < 3; i++) { const k = SCENTS[i].dominance * E[i]; w += k; a += k * SCENTS[i].att; m += k * SCENTS[i].med; }
  if (w < 0.02) return { att: null, med: null, label: 'koku yok', node: null };
  const A = activations(E), best = A.indexOf(Math.max(...A));
  const all = Math.min(...E) > 0.3 && Math.min(...E) > 0.6 * Math.max(...E);
  return { att: a / w, med: m / w, label: all ? 'nötr denge' : NODES[best].label, node: NODES[best] };
}
// brain state WHERE YOU STAND: the local scent mix (inside the labyrinth) weights the single-scent means;
// outside the rooms it falls back to the whole-recording mean.
export function brainAt(B, E, x, z) {
  const f = fieldAt(B, x, 0, z), s = scentAt(B, x, 0, z);
  let w = 0, a = 0, m = 0;
  for (let i = 0; i < 3; i++) { const k = SCENTS[i].dominance * E[i] * s.mix[i]; w += k; a += k * SCENTS[i].att; m += k * SCENTS[i].med; }
  const inside = Math.min(1, f / LEVELS[0]);
  if (w < 1e-4) return { att: AVG.att, med: AVG.med, inside: 0, mix: s.mix };
  return { att: AVG.att + (a / w - AVG.att) * inside, med: AVG.med + (m / w - AVG.med) * inside, inside, mix: s.mix };
}
// label from the values themselves (so it follows the live signal)
export function stateLabel(att, med) {
  if (att >= 44 && med >= 42) return 'rahat odak';
  if (att >= 44) return 'net, uyanık odak';
  if (med >= 42) return 'gevşeme, bırakma';
  if (att < 37 && med < 37) return 'içe dönük, ağır';
  if (med < 33) return 'düz, nötr';
  return 'denge';
}
export function dominantNode(E) { const A = activations(E); const k = A.indexOf(Math.max(...A)); return A[k] > 0.1 ? NODES[k] : null; }
