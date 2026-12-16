// Run with:  node tests/run-tests.mjs
// Tests the shared gesture logic and the scent metaball model (no browser needed).
import assert from 'node:assert/strict';
import { HandGestureTracker, combineActions, pinchRatios, sampleFromMediaPipe, ACTIONS } from '../js/gestures.js';
import { FistDetector, curlRatio } from '../js/gestures.js';
import { brainAt, stateLabel, roofHeight, wallHeight, SCENTS, NODES, PRESETS, LEVELS, createLevels, setTarget, stepLevels, activations, blobs, fieldAt, brain, dominantNode, layersAt, crossesWall, isDoor } from '../js/scents.js';

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`  FAIL ${name}\n       ${e.message}`); process.exitCode = 1; }
};

// Palm length = 0.09 m (wrist at origin, knuckle 9 cm up). Fingertips 10 cm from the thumb when open.
const PALM = 0.09;
function hand({ index = 0.1, ring = 0.1, pinky = 0.1, middle = 0.1 } = {}) {
  const thumb = [0.05, 0.08, 0];
  const at = (d, dir) => [thumb[0] + d * dir[0], thumb[1] + d * dir[1], thumb[2] + d * dir[2]];
  return {
    wrist: [0, 0, 0], middleKnuckle: [0, PALM, 0], thumbTip: thumb,
    indexTip: at(index, [0, 1, 0]), ringTip: at(ring, [1, 0, 0]), pinkyTip: at(pinky, [0, 0, 1]), middleTip: at(middle, [-1, 0, 0])
  };
}
const make = () => new HandGestureTracker({ press: 0.2, release: 0.3, ambiguityMargin: 0.07, confirmMs: 40 });
// Feed a sample for a while (ms) at 10 ms steps and return the last action.
function hold(t, sample, startMs, durMs = 60) {
  let a; for (let ms = startMs; ms <= startMs + durMs; ms += 10) a = t.update(sample, ms); return a;
}

console.log('Gesture tests');
test('open hand -> NONE', () => assert.equal(hold(make(), hand(), 0), ACTIONS.NONE));
test('thumb+index pinch -> WALK', () => assert.equal(hold(make(), hand({ index: 0.01 }), 0), ACTIONS.WALK));
test('thumb+pinky pinch -> TURN_RIGHT', () => assert.equal(hold(make(), hand({ pinky: 0.01 }), 0), ACTIONS.TURN_RIGHT));
test('thumb+ring pinch -> TURN_LEFT', () => assert.equal(hold(make(), hand({ ring: 0.01 }), 0), ACTIONS.TURN_LEFT));
test('new pinch waits confirmMs before acting', () => {
  const t = make();
  assert.equal(t.update(hand({ index: 0.01 }), 0), ACTIONS.NONE);
  assert.equal(t.update(hand({ index: 0.01 }), 20), ACTIONS.NONE);
  assert.equal(t.update(hand({ index: 0.01 }), 45), ACTIONS.WALK);
});
test('hysteresis: stays active between press and release thresholds', () => {
  const t = make(); hold(t, hand({ index: 0.01 }), 0);
  assert.equal(t.update(hand({ index: 0.25 * PALM }), 100), ACTIONS.WALK); // ratio 0.25 (between 0.2 and 0.3)
});
test('release above threshold stops immediately', () => {
  const t = make(); hold(t, hand({ index: 0.01 }), 0);
  assert.equal(t.update(hand({ index: 0.35 * PALM }), 100), ACTIONS.NONE);
});
test('does not start between thresholds (no flicker on)', () => {
  assert.equal(hold(make(), hand({ index: 0.25 * PALM }), 0), ACTIONS.NONE);
});
test('normalised to hand size (same gesture on a 2x larger hand)', () => {
  const big = hand({ index: 0.01 });
  for (const k of Object.keys(big)) big[k] = big[k].map((v) => v * 2);
  assert.equal(hold(make(), big, 0), ACTIONS.WALK);
});
test('ring + pinky touching together -> ambiguous, NONE', () => {
  const t = make();
  assert.equal(hold(t, hand({ ring: 0.012, pinky: 0.014 }), 0), ACTIONS.NONE);
  assert.equal(t.state, 'ambiguous');
});
test('two pressed fingers, one clearly closer -> closer wins', () => {
  assert.equal(hold(make(), hand({ ring: 0.001, pinky: 0.016 }), 0), ACTIONS.TURN_LEFT);
});
test('sticky: active walk ignores accidental ring contact', () => {
  const t = make(); hold(t, hand({ index: 0.01 }), 0);
  assert.equal(t.update(hand({ index: 0.012, ring: 0.005 }), 100), ACTIONS.WALK);
});
test('tracking lost -> NONE and state reset', () => {
  const t = make(); hold(t, hand({ index: 0.01 }), 0);
  assert.equal(t.update(null, 100), ACTIONS.NONE);
  assert.equal(t.state, 'lost');
  assert.equal(t.update(hand({ index: 0.01 }), 110), ACTIONS.NONE); // must re-confirm
});
test('degenerate palm (zero length) counts as lost', () => {
  const s = hand(); s.middleKnuckle = [0, 0, 0];
  assert.equal(pinchRatios(s), null);
});
test('invalid thresholds rejected', () => {
  assert.throws(() => new HandGestureTracker({ press: 0.3, release: 0.2 }));
});

console.log('Combination tests');
test('both hands idle -> STOP', () => assert.deepEqual(combineActions([ACTIONS.NONE, ACTIONS.NONE]), { forward: 0, turn: 0, label: 'STOP' }));
test('walk + turn right on two hands -> curve', () => {
  const c = combineActions([ACTIONS.WALK, ACTIONS.TURN_RIGHT]);
  assert.equal(c.forward, 1); assert.equal(c.turn, -1);
});
test('opposite turns cancel', () => {
  const c = combineActions([ACTIONS.TURN_LEFT, ACTIONS.TURN_RIGHT]);
  assert.equal(c.turn, 0); assert.match(c.label, /CONFLICT/);
});
test('turn left is +1 (counter-clockwise around +Y)', () => assert.equal(combineActions([ACTIONS.TURN_LEFT]).turn, 1));

console.log('Adapter tests');
test('MediaPipe adapter maps landmark indices', () => {
  const lm = Array.from({ length: 21 }, (_, i) => ({ x: i, y: 0, z: 0 }));
  const s = sampleFromMediaPipe(lm);
  assert.deepEqual([s.wrist[0], s.thumbTip[0], s.indexTip[0], s.middleKnuckle[0], s.ringTip[0], s.pinkyTip[0]], [0, 4, 8, 9, 16, 20]);
  assert.equal(sampleFromMediaPipe(lm.slice(0, 10)), null);
});

console.log('Fist / open hand tests');
// 21-joint hand: wrist at origin, knuckles 9 cm up, fingertips extended or curled.
function hand21(curl) {
  const J = Array.from({ length: 21 }, () => [0, 0, 0]);
  J[9] = [0, 0.09, 0];
  const tipY = curl ? 0.07 : 0.18;
  for (const [t, x] of [[8, -0.03], [12, 0], [16, 0.02], [20, 0.04]]) J[t] = [x, tipY, curl ? 0.03 : 0];
  J[4] = [-0.05, 0.06, 0.02];
  return J;
}
test('open hand curl ≈ 2, fist curl < 1.08', () => {
  assert.ok(curlRatio(hand21(false)) > 1.55);
  assert.ok(curlRatio(hand21(true)) < 1.08);
});
test('fist needs several frames (debounce) and blocks pinches', () => {
  const f = new FistDetector({ frames: 3 });
  assert.equal(f.update(hand21(true)), false);
  f.update(hand21(true)); f.update(hand21(true));
  assert.equal(f.fist, true);
  assert.equal(f.pinchAllowed, false);
});
test('open hand is open and allows pinches', () => {
  const f = new FistDetector(); f.update(hand21(false));
  assert.equal(f.open, true); assert.equal(f.pinchAllowed, true);
});
test('lost hand resets fist', () => {
  const f = new FistDetector({ frames: 1 }); f.update(hand21(true)); f.update(hand21(true));
  f.update(null); assert.equal(f.fist, false);
});

console.log('Edit gesture tests');
test('thumb + middle pinch -> GRAB (edit), not walking', () => {
  const t = make(); assert.equal(hold(t, hand({ middle: 0.01 }), 0), ACTIONS.GRAB);
  assert.equal(combineActions([ACTIONS.GRAB]).forward, 0);
});
test('index + middle together: closer one wins or ambiguous', () => {
  assert.equal(hold(make(), hand({ index: 0.012, middle: 0.014 }), 0), ACTIONS.NONE);
});

console.log('Scent labyrinth tests');
const E = (m, l, s) => [m, l, s];
const near = (a, b, e = 0.15) => Math.abs(a - b) < e;
const layersOf = (e, id) => layersAt(blobs(e).find((b) => b.node.id === id).amp);
const ringR = (e, n, li) => { const B = blobs(e); let r = 0; while (fieldAt(B, n.x + r, 0, n.z) > LEVELS[li] && r < 20) r += 0.02; return r; };
test('6 balls on a hexagon (3 singles alternating with 3 pairs) + 7 presets', () => {
  assert.equal(NODES.length, 6); assert.equal(NODES.filter((n) => n.set.length === 2).length, 3); assert.equal(PRESETS.length, 7);
  NODES.forEach((n) => assert.ok(near(Math.hypot(n.x, n.z), 13, 1e-6)));
});
test('layers = amount × perceived dominance: mint 7 > lavender 6 > sage 5', () => {
  assert.equal(layersOf(E(1, 0, 0), 'mint'), 7); assert.equal(layersOf(E(0, 1, 0), 'lav'), 6); assert.equal(layersOf(E(0, 0, 1), 'sage'), 5);
});
test('less scent → fewer layers', () => { assert.ok(layersOf(E(0.4, 0, 0), 'mint') < layersOf(E(1, 0, 0), 'mint')); });
test('diameter = spread: the outer ring of sage is wider than of mint', () => {
  assert.ok(ringR(E(0, 0, 1), NODES[4], 0) > ringR(E(1, 0, 0), NODES[0], 0) + 1);
});
test('the ring grows while the scent spreads (level rising)', () => { assert.ok(ringR(E(0, 0, 1), NODES[4], 0) > ringR(E(0, 0, 0.3), NODES[4], 0)); });
test('mint alone → one ball; mint + lavender → the arc of 3 balls', () => {
  assert.deepEqual(blobs(E(1, 0, 0)).map((b) => b.node.id), ['mint']);
  assert.deepEqual(blobs(E(1, 1, 0)).filter((b) => b.amp > 0.5).map((b) => b.node.id).sort(), ['lav', 'mint', 'mint+lav']);
  assert.equal(dominantNode(E(1, 1, 0)).id, 'mint+lav');
});
test('all three → all 6 balls', () => assert.equal(blobs(E(1, 1, 1)).length, 6));
test('every ring has doors, and walls block everywhere else', () => {
  const B = blobs(E(1, 0, 0)), n = NODES[0]; let doors = 0, walls = 0;
  for (let a = 0; a < 360; a += 2) { const t = a * Math.PI / 180; if (crossesWall(B, n.x, n.z, n.x + Math.cos(t) * 3, n.z + Math.sin(t) * 3)) walls++; else doors++; }
  assert.ok(doors > 0 && walls > doors);
});
test('brain model reproduces the table', () => {
  const b1 = brain(E(1, 0, 0)); assert.ok(near(b1.att, 48.8) && near(b1.med, 44.4));
  const b2 = brain(E(1, 1, 0)); assert.ok(near(b2.att, 42.7) && near(b2.med, 43.6));
  const b3 = brain(E(0, 1, 1)); assert.ok(near(b3.att, 35.4) && near(b3.med, 37.0));
  const b4 = brain(E(1, 1, 1)); assert.ok(near(b4.att, 41.6) && near(b4.med, 40.5)); assert.equal(b4.label, 'nötr denge');
  assert.equal(brain(E(0, 0, 0)).att, null);
});
test('dynamics: sage spreads fastest, mint slowest', () => {
  const S = createLevels(); [0, 1, 2].forEach((i) => setTarget(S, i, 1));
  for (let t = 0; t < 2; t += 0.05) stepLevels(S, 0.05);
  assert.ok(S.level[2] > S.level[1] && S.level[1] > S.level[0]);
});
test('dynamics: after 90 s sage has faded most, mint not at all', () => {
  const S = createLevels(); [0, 1, 2].forEach((i) => setTarget(S, i, 1));
  for (let t = 0; t < 90; t += 0.05) stepLevels(S, 0.05);
  assert.ok(S.eff[0] > 0.95 && S.eff[2] < 0.7 && S.eff[1] > S.eff[2]);
});
test('dynamics: mint lingers longest after it is turned off', () => {
  const S = createLevels(); [0, 1, 2].forEach((i) => { setTarget(S, i, 1); S.level[i] = 1; });
  [0, 1, 2].forEach((i) => setTarget(S, i, 0)); for (let t = 0; t < 3; t += 0.05) stepLevels(S, 0.05);
  assert.ok(S.level[0] > S.level[1] && S.level[1] > S.level[2]);
});

test('every curtain is above eye height; roof meets the curtains', () => {
  assert.ok(wallHeight(0) > 2.2); assert.ok(near(roofHeight(LEVELS[3]), wallHeight(3), 1e-9)); assert.ok(wallHeight(6) > wallHeight(0));
});
test('corridors are walkable (≥ 0.7 m between mint rings)', () => {
  const B = blobs(E(1, 0, 0)), n = NODES[0], r = LEVELS.map((c) => { let x = 0; while (fieldAt(B, n.x + x, 0, n.z) > c) x += 0.01; return x; });
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1] - r[i] >= 0.7, `${r[i - 1]} - ${r[i]}`);
});
test('brain changes with where you stand: mint core vs lavender core', () => {
  const e = E(1, 1, 0), B = blobs(e), m = NODES[0], l = NODES[2];
  const a = brainAt(B, e, m.x, m.z), b = brainAt(B, e, l.x, l.z);
  assert.ok(a.att > b.att + 4); assert.ok(a.inside > 0.9);
  const out = brainAt(B, e, 40, 40); assert.ok(near(out.att, 39.3, 0.01));
});
test('the centre is reachable from outside through the passages', () => {
  const B = blobs(E(1, 0, 0)), n = NODES[0], st = 0.25, N = 90, idx = (i, j) => j * N + i;
  const P = (i, j) => [n.x - 11 + i * st, n.z - 11 + j * st];
  const dist = new Int32Array(N * N).fill(-1), q = [idx(0, 0)]; dist[q[0]] = 0;
  while (q.length) {
    const c = q.shift(), i = c % N, j = (c / N) | 0, [x, z] = P(i, j);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N || dist[idx(a, b)] >= 0) continue;
      const [x2, z2] = P(a, b); if (crossesWall(B, x, z, x2, z2)) continue;
      dist[idx(a, b)] = dist[c] + 1; q.push(idx(a, b));
    }
  }
  const centre = dist[idx(44, 44)];
  assert.ok(centre > 0, 'centre reachable');
});
test('labels follow the values', () => { assert.equal(stateLabel(48, 44), 'rahat odak'); assert.equal(stateLabel(34, 42), 'gevşeme, bırakma'); assert.equal(stateLabel(35, 33), 'içe dönük, ağır'); });

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ', all good'}`);
