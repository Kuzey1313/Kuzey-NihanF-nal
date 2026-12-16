// The screen in your hand (VR): floats above the LEFT wrist, faces you, and is operated with the
// RIGHT index fingertip. Three scent sliders, 7 room presets, "go to room", and the predicted brain state.
import * as THREE from 'three';
import { SCENTS, PRESETS } from './scents.js';

const W = 640, H = 500, PW = 0.22, PH = PW * H / W;
const SL = SCENTS.map((s, i) => ({ i, x: 40 + i * 120, y: 96, w: 70, h: 230 }));
const PR = PRESETS.map((p, k) => ({ ...p, x: 20 + k * 87, y: 352, w: 80, h: 52 }));
const GO = { x: 20, y: 420, w: 600, h: 60 };
const css = (hsl) => `hsl(${hsl[0]},${hsl[1] * 100}%,${hsl[2] * 100}%)`;
const inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export class HandPanel {
  constructor(scene) {
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, fog: false }));
    this.mesh.renderOrder = 1000; this.mesh.visible = false; scene.add(this.mesh);
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
    this.dot.renderOrder = 1001; this.mesh.add(this.dot);
    this.pos = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.ready = false;
    this.drag = null; this.pressed = null; this.lastDraw = 0; this.cursor = null; this.flash = 0;
  }
  // left: 21 joints (world) or null; tip: right index tip [x,y,z] or null; head: Vector3
  update(now, left, tip, head, state) {
    const events = [];
    if (!left) { this.mesh.visible = false; this.drag = null; return events; }
    const w = new THREE.Vector3(...left[0]), k = new THREE.Vector3(...left[9]);
    const toHead = head.clone().sub(w); toHead.y = 0; toHead.normalize();
    const target = w.clone().lerp(k, 0.5).addScaledVector(toHead, 0.04).add(new THREE.Vector3(0, 0.11, 0));
    const m = new THREE.Matrix4().lookAt(head, target, new THREE.Vector3(0, 1, 0)); // −z towards the head
    const tq = new THREE.Quaternion().setFromRotationMatrix(m);
    if (!this.ready) { this.pos.copy(target); this.q.copy(tq); this.ready = true; }
    this.pos.lerp(target, 0.35); this.q.slerp(tq, 0.35);
    this.mesh.position.copy(this.pos); this.mesh.quaternion.copy(this.q); this.mesh.visible = true;
    this.mesh.updateMatrixWorld(true);
    // fingertip in panel space
    this.cursor = null; this.dot.visible = false;
    if (tip) {
      const l = this.mesh.worldToLocal(new THREE.Vector3(...tip));
      const u = l.x / PW + 0.5, v = 0.5 - l.y / PH;
      if (u > -0.05 && u < 1.05 && v > -0.05 && v < 1.05 && Math.abs(l.z) < 0.05) {
        const x = u * W, y = v * H, touching = l.z < 0.012 && l.z > -0.04;
        this.cursor = { x, y, touching }; this.dot.position.set(l.x, l.y, 0.002); this.dot.visible = true;
        this.dot.material.color.set(touching ? 0xffe066 : 0xffffff);
        if (touching) {
          if (this.drag === null) {
            const s = SL.find((r) => inside({ ...r, x: r.x - 15, w: r.w + 30, y: r.y - 20, h: r.h + 40 }, x, y));
            if (s) this.drag = s.i;
            else if (!this.pressed) {
              const p = PR.find((r) => inside(r, x, y));
              if (p) { this.pressed = p.id; events.push({ preset: p.id }); this.flash = now; }
              else if (inside(GO, x, y)) { this.pressed = 'go'; events.push({ go: true }); this.flash = now; }
            }
          }
          if (this.drag !== null) { const r = SL[this.drag]; events.push({ slider: this.drag, value: Math.min(1, Math.max(0, 1 - (y - r.y) / r.h)) }); }
        } else { this.drag = null; this.pressed = null; }
      } else { this.drag = null; this.pressed = null; }
    } else { this.drag = null; this.pressed = null; }
    if (now - this.lastDraw > 90) { this.lastDraw = now; this.draw(state, now); }
    return events;
  }
  draw(st, now) {
    const c = this.ctx; c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(14,12,32,.88)'; rr(c, 0, 0, W, H, 26); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2; rr(c, 1, 1, W - 2, H - 2, 26); c.stroke();
    c.fillStyle = '#fff'; c.font = '700 26px system-ui,sans-serif'; c.fillText('KOKU KARIŞTIRICI', 24, 42);
    c.fillStyle = '#c9c2ff'; c.font = '600 20px system-ui,sans-serif'; c.fillText(st.label || '', 24, 72);
    SL.forEach((r) => {
      const sc = SCENTS[r.i], t = st.target[r.i], e = st.eff[r.i];
      c.fillStyle = 'rgba(255,255,255,.08)'; rr(c, r.x, r.y, r.w, r.h, 14); c.fill();
      c.fillStyle = css(sc.colorLow); c.globalAlpha = 0.35; rr(c, r.x, r.y + r.h * (1 - e), r.w, r.h * e, 14); c.fill(); c.globalAlpha = 1;
      c.fillStyle = css(sc.colorHigh); rr(c, r.x - 6, r.y + r.h * (1 - t) - 9, r.w + 12, 18, 9); c.fill();
      c.fillStyle = '#fff'; c.font = '700 19px system-ui,sans-serif'; c.textAlign = 'center';
      c.fillText(sc.name, r.x + r.w / 2, r.y + r.h + 22); c.textAlign = 'left';
    });
    // brain readout
    const bx = 400, by = 110;
    c.fillStyle = '#fff'; c.font = '700 18px system-ui,sans-serif'; c.fillText('Beyin (tahmin)', bx, by - 12);
    [['Dikkat', st.att, '#ffd166'], ['Meditasyon', st.med, '#8ecbff']].forEach(([n, v, col], k) => {
      const y = by + k * 70; c.fillStyle = 'rgba(255,255,255,.1)'; rr(c, bx, y + 22, 220, 22, 11); c.fill();
      if (v !== null) { c.fillStyle = col; rr(c, bx, y + 22, 220 * v / 100, 22, 11); c.fill(); }
      c.fillStyle = '#ddd'; c.font = '600 17px system-ui,sans-serif'; c.fillText(`${n} ${v === null ? '–' : v.toFixed(0)}`, bx, y + 16);
    });
    c.fillStyle = '#aaa'; c.font = '15px system-ui,sans-serif'; c.fillText('ölçülen tek kokulardan', bx, by + 160); c.fillText('karışım = tahmin', bx, by + 180);
    PR.forEach((p) => {
      const on = p.mix.every((v, i) => Math.abs(v - st.target[i]) < 0.02);
      c.fillStyle = on ? 'rgba(255,224,102,.35)' : 'rgba(255,255,255,.09)'; rr(c, p.x, p.y, p.w, p.h, 10); c.fill();
      c.fillStyle = '#fff'; c.font = '600 14px system-ui,sans-serif'; c.textAlign = 'center';
      const parts = p.name.split(' + '); parts.forEach((s, k) => c.fillText(s, p.x + p.w / 2, p.y + (parts.length === 1 ? 32 : 22 + k * 18)));
      c.textAlign = 'left';
    });
    c.fillStyle = now - this.flash < 300 && this.pressed === 'go' ? 'rgba(255,224,102,.6)' : 'rgba(255,224,102,.22)'; rr(c, GO.x, GO.y, GO.w, GO.h, 14); c.fill();
    c.fillStyle = '#fff'; c.font = '700 22px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('Odaya git  →  ' + (st.room || ''), W / 2, GO.y + 39); c.textAlign = 'left';
    if (this.cursor) { c.fillStyle = this.cursor.touching ? '#ffe066' : 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(this.cursor.x, this.cursor.y, 9, 0, 7); c.fill(); }
    this.tex.needsUpdate = true;
  }
}
function rr(c, x, y, w, h, r) { r = Math.min(r, h / 2, w / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
