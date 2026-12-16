// The black void: only drifting particles fill the room (no sky, no stars).
import * as THREE from 'three';
function dot() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
}
export function createVoid(scene) {
  const N = 3500, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), ph = new Float32Array(N), sp = new Float32Array(N);
  const c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(Math.random()) * 38, a = Math.random() * 6.283;
    pos.set([Math.cos(a) * r, 0.1 + Math.random() * 7, Math.sin(a) * r], i * 3);
    const t = Math.random(); c.setHSL(t < 0.6 ? 0.66 : t < 0.8 ? 0.13 : 0.78, t < 0.6 ? 0.05 : 0.4, 0.55 + Math.random() * 0.3);
    const b = 0.15 + Math.random() * 0.45; col.set([c.r * b, c.g * b, c.b * b], i * 3);
    ph[i] = Math.random() * 6.283; sp[i] = 0.03 + Math.random() * 0.08;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.035, map: dot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false; scene.add(pts);
  let t = 0;
  return {
    update(now, dt) {
      t += dt;
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        pos[o] += Math.sin(t * 0.2 + ph[i]) * sp[i] * dt; pos[o + 2] += Math.cos(t * 0.17 + ph[i]) * sp[i] * dt;
        pos[o + 1] += sp[i] * 0.5 * dt; if (pos[o + 1] > 7.2) pos[o + 1] = 0.1;
      }
      g.attributes.position.needsUpdate = true;
    }
  };
}
