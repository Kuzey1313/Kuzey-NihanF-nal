// The half-cut metaball: black void, layered wall rings (marching squares over the plan field,
// one ring per iso-level, extruded), glowing cut lines on top, small floating scent particles,
// and touch bursts.
import * as THREE from 'three';
import { SCENTS, LEVELS, fieldAt, scentAt, doorLift, wallHeight, roofHeight } from './scents.js';

export const HALF = 25;
const GRID = 200, STEP = (2 * HALF) / GRID;
const _c = new THREE.Color();
function scentColor(i, t, out) {
  const a = SCENTS[i].colorLow, b = SCENTS[i].colorHigh; t = Math.min(1, Math.max(0, t));
  let dh = b[0] - a[0]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
  return out.setHSL((((a[0] + dh * t) % 360) + 360) % 360 / 360, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}
// blend in HUE (rainbow-like, never grey): weighted circular mean of the scents' hues
const _hsl = { h: 0, s: 0, l: 0 };
function mixColor(mix, t, out) {
  let x = 0, y = 0, S = 0, L = 0;
  for (let i = 0; i < 3; i++) if (mix[i] > 0) {
    scentColor(i, t, _c).getHSL(_hsl); const w = mix[i] * mix[i];
    x += Math.cos(_hsl.h * 6.2832) * w; y += Math.sin(_hsl.h * 6.2832) * w; S += _hsl.s * w; L += _hsl.l * w;
  }
  const W = mix[0] * mix[0] + mix[1] * mix[1] + mix[2] * mix[2] || 1;
  return out.setHSL(((Math.atan2(y, x) / 6.2832) + 1) % 1, Math.min(1, S / W * 1.1), L / W);
}
function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
}

export function createSpace(scene) {
  const tex = dotTexture();
  scene.background = new THREE.Color(0x000000);
  scene.fog = null;
  // a floor under your feet: almost black, fading into the void at the edge
  const fc = document.createElement('canvas'); fc.width = fc.height = 256;
  const fx = fc.getContext('2d'), fgr = fx.createRadialGradient(128, 128, 0, 128, 128, 128);
  fgr.addColorStop(0, 'rgba(30,30,34,1)'); fgr.addColorStop(0.55, 'rgba(18,18,22,1)'); fgr.addColorStop(1, 'rgba(0,0,0,1)');
  fx.fillStyle = fgr; fx.fillRect(0, 0, 256, 256);
  const ftex = new THREE.CanvasTexture(fc); ftex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ftex }));
  floor.position.y = -0.005; scene.add(floor);

  // ---- curtains (walls) + roof: one fabric shader -------------------------------------------
  // folds along the curtain, a slow sway (bottom moves more, like cloth hanging from a rail),
  // ripples where you touch. Attention → sway speed, meditation → softness/amplitude.
  const touches = [0, 1, 2, 3].map(() => new THREE.Vector4(0, -99, 0, -99));
  const uniforms = { uTime: { value: 0 }, uFreq: { value: 1 }, uSway: { value: 0.08 }, uTouch: { value: touches } };
  const fabric = (opacityK) => new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 col4; attribute vec3 nrm; attribute float hv;
      uniform float uTime, uFreq, uSway; uniform vec4 uTouch[4];
      varying vec4 vCol; varying float vFold, vHv;
      void main(){
        vec3 p = position;
        float fold = sin(p.x*2.7 + 0.6*sin(p.z*1.3)) * cos(p.z*2.4 - 0.5*sin(p.x*1.1)) + 0.6*sin((p.x - p.z)*1.9);
        float hang = 1.0 - hv;
        float sway = sin(uTime*uFreq + p.x*0.31 + p.z*0.27) + 0.5*sin(uTime*uFreq*1.7 - p.x*0.53 + p.z*0.41);
        float d = fold*0.06*(0.35 + 0.65*hang) + sway*uSway*(0.15 + hang);
        for (int i = 0; i < 4; i++) {
          float t = uTime - uTouch[i].w;
          if (t > 0.0 && t < 3.5) { float r = distance(p, uTouch[i].xyz); d += 0.22*sin(r*5.0 - t*7.0)*exp(-r*0.8)*exp(-t*1.1); }
        }
        p += nrm * d;
        vCol = col4; vFold = fold; vHv = hv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec4 vCol; varying float vFold, vHv;
      void main(){
        float shade = 0.78 + 0.22*vFold*0.6;                // folds: lighter crests, darker valleys
        float hem = smoothstep(0.06, 0.0, vHv) * 0.5;       // a brighter hem at the bottom
        gl_FragColor = vec4(vCol.rgb*shade + hem*vCol.rgb, vCol.a*${opacityK.toFixed(2)}*(0.75 + 0.25*abs(vFold)) + hem*0.2);
        #include <colorspace_fragment>
      }`
  });
  const ROWS = 5, MAXS = 16000;                      // segments; each = ROWS vertical strips
  const VPS = ROWS * 6;
  const wPos = new Float32Array(MAXS * VPS * 3), wCol = new Float32Array(MAXS * VPS * 4), wNrm = new Float32Array(MAXS * VPS * 3), wHv = new Float32Array(MAXS * VPS);
  const wG = new THREE.BufferGeometry();
  wG.setAttribute('position', new THREE.BufferAttribute(wPos, 3).setUsage(THREE.DynamicDrawUsage));
  wG.setAttribute('col4', new THREE.BufferAttribute(wCol, 4).setUsage(THREE.DynamicDrawUsage));
  wG.setAttribute('nrm', new THREE.BufferAttribute(wNrm, 3).setUsage(THREE.DynamicDrawUsage));
  wG.setAttribute('hv', new THREE.BufferAttribute(wHv, 1).setUsage(THREE.DynamicDrawUsage));
  const walls = new THREE.Mesh(wG, fabric(1)); walls.frustumCulled = false; walls.renderOrder = 2; scene.add(walls);
  // rails on top of every curtain (the cut line of the metaball)
  const lPos = new Float32Array(MAXS * 2 * 3), lCol = new Float32Array(MAXS * 2 * 3);
  const lG = new THREE.BufferGeometry();
  lG.setAttribute('position', new THREE.BufferAttribute(lPos, 3).setUsage(THREE.DynamicDrawUsage));
  lG.setAttribute('color', new THREE.BufferAttribute(lCol, 3).setUsage(THREE.DynamicDrawUsage));
  const cuts = new THREE.LineSegments(lG, new THREE.LineBasicMaterial({ vertexColors: true }));
  cuts.frustumCulled = false; cuts.renderOrder = 3; scene.add(cuts);
  const fPos = new Float32Array(MAXS * 2 * 3), fCol = new Float32Array(MAXS * 2 * 3), fG = new THREE.BufferGeometry();
  fG.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
  fG.setAttribute('color', new THREE.BufferAttribute(fCol, 3).setUsage(THREE.DynamicDrawUsage));
  const traces = new THREE.LineSegments(fG, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6 }));
  traces.frustumCulled = false; scene.add(traces);
  // roof: a fabric canopy over the whole labyrinth, its height follows the metaball (higher over the cores)
  const MAXR = (GRID + 1) * (GRID + 1);
  const rPos = new Float32Array(MAXR * 3), rCol = new Float32Array(MAXR * 4), rNrm = new Float32Array(MAXR * 3), rHv = new Float32Array(MAXR).fill(1);
  for (let i = 0; i < MAXR; i++) rNrm[i * 3 + 1] = 1;
  const rIdx = new Uint32Array(GRID * GRID * 6);
  const rG = new THREE.BufferGeometry();
  rG.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
  rG.setAttribute('col4', new THREE.BufferAttribute(rCol, 4).setUsage(THREE.DynamicDrawUsage));
  rG.setAttribute('nrm', new THREE.BufferAttribute(rNrm, 3)); rG.setAttribute('hv', new THREE.BufferAttribute(rHv, 1));
  rG.setIndex(new THREE.BufferAttribute(rIdx, 1).setUsage(THREE.DynamicDrawUsage));
  const roof = new THREE.Mesh(rG, fabric(0.8)); roof.frustumCulled = false; roof.renderOrder = 1; scene.add(roof);

  const F = new Float32Array((GRID + 1) * (GRID + 1));
  const grad = (x, z) => { const h = 0.12, gx = fieldAt(B, x + h, 0, z) - fieldAt(B, x - h, 0, z), gz = fieldAt(B, x, 0, z + h) - fieldAt(B, x, 0, z - h), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
  const X = (i) => -HALF + i * STEP;
  let B = [];
  const col = new THREE.Color(), colTop = new THREE.Color();
  function build() {
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) F[j * (GRID + 1) + i] = fieldAt(B, X(i), 0, X(j));
    let q = 0;
    const seg = (li, x1, z1, x2, z2) => {
      if (q >= MAXS) return;
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      const lift1 = doorLift(B, x1, z1, li), lift2 = doorLift(B, x2, z2, li);
      const h = wallHeight(li), s = scentAt(B, mx, 0, mz), inner = li / (LEVELS.length - 1);
      mixColor(s.mix, 0, col); mixColor(s.mix, 1, colTop);
      // smooth normal from the field gradient at each end → neighbouring strips move together (no tears)
      const g1 = grad(x1, z1), g2 = grad(x2, z2);
      const aB = 0.2 + 0.08 * inner, aT = 0.34 + 0.1 * inner;
      for (let r = 0; r < ROWS; r++) {
        const v0 = r / ROWS, v1 = (r + 1) / ROWS;
        const b1 = h * 0.8 * lift1, b2 = h * 0.8 * lift2;                 // curtain bottom lifted into an arch at the door
        const Y = (b, v) => b + (h - b) * v;
        const P = [[x1, Y(b1, v0), z1, v0], [x2, Y(b2, v0), z2, v0], [x2, Y(b2, v1), z2, v1], [x1, Y(b1, v0), z1, v0], [x2, Y(b2, v1), z2, v1], [x1, Y(b1, v1), z1, v1]];
        for (let k = 0; k < 6; k++) {
          const vi = q * VPS + r * 6 + k, p = P[k], t = p[3];
          wPos[vi * 3] = p[0]; wPos[vi * 3 + 1] = p[1]; wPos[vi * 3 + 2] = p[2];
          wCol[vi * 4] = col.r + (colTop.r - col.r) * t; wCol[vi * 4 + 1] = col.g + (colTop.g - col.g) * t; wCol[vi * 4 + 2] = col.b + (colTop.b - col.b) * t; wCol[vi * 4 + 3] = aB + (aT - aB) * t;
          const g = (k === 1 || k === 2 || k === 4) ? g2 : g1;
          wNrm[vi * 3] = g[0]; wNrm[vi * 3 + 1] = 0; wNrm[vi * 3 + 2] = g[1]; wHv[vi] = t;
        }
      }
      const lo = q * 6; lPos[lo] = x1; lPos[lo + 1] = h; lPos[lo + 2] = z1; lPos[lo + 3] = x2; lPos[lo + 4] = h; lPos[lo + 5] = z2;
      for (let k = 0; k < 2; k++) { lCol[lo + k * 3] = Math.min(1, colTop.r * 1.3); lCol[lo + k * 3 + 1] = Math.min(1, colTop.g * 1.3); lCol[lo + k * 3 + 2] = Math.min(1, colTop.b * 1.3); }
      const fy = (lift1 + lift2) / 2 > 0.4 ? -50 : 0.01;                 // no floor line across the passage
      fPos[lo] = x1; fPos[lo + 1] = fy; fPos[lo + 2] = z1; fPos[lo + 3] = x2; fPos[lo + 4] = fy; fPos[lo + 5] = z2;
      for (let k = 0; k < 2; k++) { fCol[lo + k * 3] = col.r; fCol[lo + k * 3 + 1] = col.g; fCol[lo + k * 3 + 2] = col.b; }
      q++;
    };
    for (let li = 0; li < LEVELS.length; li++) {
      const c = LEVELS[li];
      for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
        const a = F[j * (GRID + 1) + i], b = F[j * (GRID + 1) + i + 1], d = F[(j + 1) * (GRID + 1) + i], e = F[(j + 1) * (GRID + 1) + i + 1];
        const idx = (a > c ? 1 : 0) | (b > c ? 2 : 0) | (e > c ? 4 : 0) | (d > c ? 8 : 0);
        if (idx === 0 || idx === 15) continue;
        const x0 = X(i), z0 = X(j);
        const top = () => [x0 + STEP * (c - a) / (b - a), z0], right = () => [x0 + STEP, z0 + STEP * (c - b) / (e - b)];
        const bot = () => [x0 + STEP * (c - d) / (e - d), z0 + STEP], left = () => [x0, z0 + STEP * (c - a) / (d - a)];
        const S = (p, r) => seg(li, p[0], p[1], r[0], r[1]);
        switch (idx) {
          case 1: case 14: S(left(), top()); break;
          case 2: case 13: S(top(), right()); break;
          case 3: case 12: S(left(), right()); break;
          case 4: case 11: S(right(), bot()); break;
          case 6: case 9: S(top(), bot()); break;
          case 7: case 8: S(left(), bot()); break;
          case 5: S(left(), top()); S(right(), bot()); break;
          case 10: S(top(), right()); S(left(), bot()); break;
        }
      }
    }
    wG.setDrawRange(0, q * VPS); lG.setDrawRange(0, q * 2); fG.setDrawRange(0, q * 2);
    for (const g of [wG, lG, fG]) for (const k in g.attributes) g.attributes[k].needsUpdate = true;
    wG.computeBoundingSphere();
    // roof vertices (only where the labyrinth is), outside points are pulled in to the outer edge height
    const L0 = LEVELS[0];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
      const v = j * (GRID + 1) + i, f = F[v], x = X(i), z = X(j);
      rPos[v * 3] = x; rPos[v * 3 + 1] = roofHeight(Math.max(f, L0)); rPos[v * 3 + 2] = z;
      if (f > L0 * 0.6) { const s = scentAt(B, x, 0, z); mixColor(s.mix, 1, col); rCol[v * 4] = col.r; rCol[v * 4 + 1] = col.g; rCol[v * 4 + 2] = col.b; rCol[v * 4 + 3] = 0.42; }
    }
    let n = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const a = j * (GRID + 1) + i, b = a + 1, d = a + GRID + 1, e = d + 1;
      if (Math.min(F[a], F[b], F[d], F[e]) > L0 || (Math.max(F[a], F[b], F[d], F[e]) > L0 && (F[a] + F[b] + F[d] + F[e]) / 4 > L0)) { rIdx[n++] = a; rIdx[n++] = d; rIdx[n++] = b; rIdx[n++] = b; rIdx[n++] = d; rIdx[n++] = e; }
    }
    rG.setDrawRange(0, n); rG.index.needsUpdate = true; rG.attributes.position.needsUpdate = true; rG.attributes.col4.needsUpdate = true;
  }
  let tI = 0;
  function rippleAt(p) { touches[tI].set(p.x, p.y, p.z, uniforms.uTime.value); tI = (tI + 1) % 4; }

  // ---- floating particles: each scent drifts out of the balls that hold it (spread = halo) ----
  const HP = 1400, halos = SCENTS.map((sc, i) => {
    const pos = new Float32Array(HP * 3), colA = new Float32Array(HP * 3), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(colA, 3).setUsage(THREE.DynamicDrawUsage));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.045, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; pts.renderOrder = 4; scene.add(pts);
    const p = []; for (let k = 0; k < HP; k++) p.push({ age: Math.random() * 8, life: 1, on: false });
    return { pos, colA, g, p, sc, i };
  });
  const tc = new THREE.Color();
  function pickBall(h) {
    let tot = 0; const opts = [];
    for (const b of B) for (const [i, s] of b.sh) if (i === h.i) { const w = b.amp * s; opts.push([b, w]); tot += w; }
    if (tot < 0.01) return null;
    let r = Math.random() * tot; for (const [b, w] of opts) { r -= w; if (r <= 0) return b; } return opts[0][0];
  }
  function stepHalos(dt, E, eye) {
    for (const h of halos) {
      const sc = h.sc, R = sc.halo * (0.4 + 0.6 * E[h.i]), life = R / sc.drift;
      for (let k = 0; k < HP; k++) {
        const q = h.p[k]; q.age += dt;
        if (q.age >= q.life) {
          const b = E[h.i] > 0.02 ? pickBall(h) : null; q.on = !!b && Math.random() < 0.3 + 0.7 * E[h.i];
          if (q.on) {
            const a = Math.random() * 6.283, r0 = Math.random() * b.R * 0.8;
            q.dx = Math.cos(a); q.dz = Math.sin(a); q.dy = (Math.random() - 0.3) * 0.25;
            q.ox = b.x + q.dx * r0; q.oz = b.z + q.dz * r0; q.oy = 0.2 + Math.random() * 3.6; q.ph = Math.random() * 6.28;
          }
          q.age = 0; q.life = life * (0.5 + Math.random() * 0.8);
        }
        const o = k * 3;
        if (!q.on) { h.pos[o + 1] = -99; continue; }
        const t = q.age / q.life, d = R * 0.55 * t;
        h.pos[o] = q.ox + q.dx * d + Math.sin(q.age * 0.5 + q.ph) * 0.25;
        h.pos[o + 1] = q.oy + q.dy * d + Math.sin(q.age * 0.8 + q.ph) * 0.15;
        h.pos[o + 2] = q.oz + q.dz * d + Math.cos(q.age * 0.45 + q.ph) * 0.25;
        const near = Math.min(1, Math.max(0, (Math.hypot(h.pos[o] - eye.x, h.pos[o + 1] - eye.y, h.pos[o + 2] - eye.z) - 0.4) / 1.6)); // fade next to the eyes
        const a = near * sc.haloAlpha * 1.4 * Math.sin(Math.PI * Math.min(1, t)) * Math.max(0.2, E[h.i]);
        scentColor(h.i, h.pos[o + 1] / 4, tc); h.colA[o] = tc.r * a; h.colA[o + 1] = tc.g * a; h.colA[o + 2] = tc.b * a;
      }
      h.g.attributes.position.needsUpdate = true; h.g.attributes.color.needsUpdate = true;
    }
  }

  // ---- touch bursts: a small cloud leaves the wall, spread out (no bright core) ----
  const BP = 1200, bPos = new Float32Array(BP * 3), bCol = new Float32Array(BP * 3), bG = new THREE.BufferGeometry(), bp = [];
  bG.setAttribute('position', new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
  bG.setAttribute('color', new THREE.BufferAttribute(bCol, 3).setUsage(THREE.DynamicDrawUsage));
  const bursts = new THREE.Points(bG, new THREE.PointsMaterial({ size: 0.04, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  bursts.frustumCulled = false; bursts.renderOrder = 5; scene.add(bursts);
  for (let k = 0; k < BP; k++) bp.push({ age: 9, life: 1 });
  let bNext = 0;
  function burst(p, normal, E, count = 60) {
    const s = scentAt(B, p.x, p.y, p.z);
    for (let k = 0; k < count; k++) {
      const q = bp[bNext]; bNext = (bNext + 1) % BP;
      let r = Math.random(), i = 0; while (i < 2 && r > s.mix[i]) { r -= s.mix[i]; i++; }
      const sc = SCENTS[i], sp = 0.25 + sc.drift * (0.5 + Math.random());
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(0.8).add(normal).normalize().multiplyScalar(sp);
      Object.assign(q, { x: p.x + (Math.random() - 0.5) * 0.5, y: p.y + (Math.random() - 0.5) * 0.5, z: p.z + (Math.random() - 0.5) * 0.5, vx: v.x, vy: v.y, vz: v.z, age: 0, life: 1.5 + Math.random() * (i === 0 ? 3 : i === 1 ? 2 : 1.2), i });
    }
    rippleAt(p);
    return s;
  }
  function stepBursts(dt, eye) {
    for (let k = 0; k < BP; k++) {
      const q = bp[k], o = k * 3;
      if (q.age >= q.life) { bPos[o + 1] = -99; continue; }
      q.age += dt; const damp = Math.exp(-dt * 0.8);
      q.vx *= damp; q.vy = q.vy * damp + 0.04 * dt; q.vz *= damp;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      bPos[o] = q.x; bPos[o + 1] = q.y; bPos[o + 2] = q.z;
      const near = Math.min(1, Math.max(0, (Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z) - 0.3) / 1.2));
      const a = near * 0.7 * (1 - q.age / q.life) * Math.min(1, q.age * 3); scentColor(q.i, q.y / 4, tc); bCol[o] = tc.r * a; bCol[o + 1] = tc.g * a; bCol[o + 2] = tc.b * a;
    }
    bG.attributes.position.needsUpdate = true; bG.attributes.color.needsUpdate = true;
  }

  let lastBuild = 0, sig = '';
  let drift = 1;
  function setMood(att, med) { // attention → faster, nervous sway; meditation → wider, softer waves
    uniforms.uFreq.value = 0.35 + att * 0.022; uniforms.uSway.value = 0.03 + med * 0.0022; drift = 0.6 + att / 70;
  }
  function update(now, dt, blobsNow, E, eye) {
    B = blobsNow; uniforms.uTime.value = now / 1000; dt *= drift;
    const s = B.map((b) => `${b.amp.toFixed(3)}:${b.R.toFixed(2)}`).join('|');
    if (s !== sig && now - lastBuild > 100) { sig = s; lastBuild = now; build(); }
    stepHalos(dt, E, eye); stepBursts(dt, eye);
  }
  return { mesh: walls, roof, update, burst, setMood, setRoof(on) { roof.visible = on; }, setVR() {}, get blobs() { return B; } };
}
