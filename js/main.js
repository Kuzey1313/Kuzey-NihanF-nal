import * as THREE from 'three';
import { CONFIG } from './config.js';
import { SCENTS, NODES, PRESETS, LEVELS, createLevels, setTarget, stepLevels, blobs, fieldAt, brain, brainAt, stateLabel, dominantNode, activations, crossesWall, layersAt, wallHeight } from './scents.js';
import { createSpace } from './space.js';
import { createVoid } from './void.js';
import { HandPanel } from './handPanel.js';
import { Soundscape } from './audio.js';
import { XRHandInput, HandState, HandsView, webcamToWorld } from './hands.js';
import { combineActions } from './gestures.js';
import { Locomotion } from './locomotion.js';
import { WebcamHands } from './webcamHands.js';
import { setupVRButton } from './xrSession.js';
import { DesktopControls } from './desktopControls.js';
import { VRStatusPanel } from './ui.js';

const $ = (id) => document.getElementById(id);
const message = (t, err = false) => { $('message').textContent = t; $('message').classList.toggle('err', err); };

// ---------------------------------------------------------------- state
const L = createLevels();
const sound = new Soundscape(0.8);
const wake = () => { sound.start(); };

// ---------------------------------------------------------------- renderer + scene
const cv = $('cv');
const ren = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
ren.setPixelRatio(Math.min(devicePixelRatio, 2));
ren.toneMapping = THREE.NoToneMapping;
ren.xr.enabled = true; ren.xr.setFoveation(1);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(45, 1, 0.05, 700);
const rig = new THREE.Group(); rig.add(cam); scene.add(rig);
const space = createSpace(scene);
const voidP = createVoid(scene);
const panel = new HandPanel(scene);

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
const locomotion = new Locomotion(rig, cam, CONFIG);
const xrInput = new XRHandInput(ren, rig);
const handsView = new HandsView(scene, glowTexture());
const webcam = new WebcamHands($('video'), $('overlay'));
const vrPanel = new VRStatusPanel(cam);
const desktop = new DesktopControls(cv, cam, locomotion, { onReset: () => goToRoom() });
desktop.enabled = false;

// node labels (orbit view)
const LB = NODES.map((n) => { const d = document.createElement('div'); d.className = 'lab'; d.textContent = n.name; document.body.appendChild(d); return [d, n]; });

// ---------------------------------------------------------------- desktop mixer (same as the hand screen)
const sliders = SCENTS.map((sc, i) => {
  const w = document.createElement('div'); w.className = 'sl';
  w.innerHTML = `<label><span class="sw" style="background:hsl(${sc.colorLow[0]},${sc.colorLow[1] * 100}%,${sc.colorLow[2] * 100}%)"></span>${sc.name}<b></b></label><input type="range" min="0" max="100" value="0" aria-label="${sc.name}"><div class="eff"><i></i></div>`;
  $('mix').appendChild(w);
  const input = w.querySelector('input');
  input.oninput = () => { wake(); setTarget(L, i, input.value / 100); };
  return { input, b: w.querySelector('b'), eff: w.querySelector('.eff i') };
});
PRESETS.forEach((p) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = p.name; b.dataset.id = p.id;
  b.onclick = () => { wake(); applyPreset(p.id); };
  $('presets').appendChild(b);
});
function applyPreset(id) { const p = PRESETS.find((q) => q.id === id); p.mix.forEach((v, i) => setTarget(L, i, v)); }
function syncUI() {
  sliders.forEach((s, i) => { const v = Math.round(L.target[i] * 100); if (+s.input.value !== v && document.activeElement !== s.input) s.input.value = v; s.b.textContent = Math.round(L.eff[i] * 100) + '%'; s.eff.style.width = (L.eff[i] * 100) + '%'; });
  document.querySelectorAll('#presets button').forEach((b) => { const p = PRESETS.find((q) => q.id === b.dataset.id); b.classList.toggle('on', p.mix.every((v, i) => Math.abs(v - L.target[i]) < 0.02)); });
}

// ---------------------------------------------------------------- modes
let mode = 'orbit';
function setMode(m) {
  mode = m;
  $('mo').classList.toggle('on', m === 'orbit'); $('mw').classList.toggle('on', m === 'walk');
  desktop.enabled = m === 'walk' && !ren.xr.isPresenting;
  if (m === 'orbit') { rig.position.set(0, 0, 0); rig.quaternion.identity(); cam.fov = 45; }
  else { cam.fov = 72; cam.position.set(0, CONFIG.eyeHeight, 0); cam.quaternion.identity(); desktop.resetPitch(); goToRoom(); }
  cam.updateProjectionMatrix();
}
// stand in the middle of the strongest room, looking towards the centre of the flower
function goToRoom() {
  const n = dominantNode(L.eff.some((e) => e > 0.05) ? L.eff : L.target) || NODES[0];
  const d = Math.hypot(n.x, n.z);
  locomotion.start = { x: n.x, z: n.z };
  locomotion.startYaw = d > 0.1 ? Math.atan2(n.x, n.z) : 0; // face the centre
  locomotion.verticalOffset = ren.xr.isPresenting && !vr.hasFloor ? CONFIG.eyeHeight : 0;
  locomotion.reset(); if (!ren.xr.isPresenting) desktop.resetPitch();
  message(`${n.name} topunun ortasındasın — ${n.label}.`); prevHead = null;
}
$('mo').onclick = () => setMode('orbit');
$('mw').onclick = () => { wake(); setMode('walk'); };
$('go').onclick = () => { wake(); if (mode !== 'walk' && !ren.xr.isPresenting) setMode('walk'); else goToRoom(); };
$('mute').onclick = (e) => { wake(); const m = sound.toggleMute(); e.currentTarget.textContent = m ? '🔇 Ses kapalı' : '🔊 Ses açık'; };

// orbit camera
let th = 0.6, ph = 0.72, rad = 62; const tg = { th, ph, rad }; const P = new Map(); let pd = 0, downAt = null;
cv.addEventListener('pointerdown', (e) => { wake(); downAt = [e.clientX, e.clientY]; if (mode !== 'orbit') return; cv.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); });
cv.addEventListener('pointerup', (e) => {
  if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 6) touchByMouse(e);
  P.delete(e.pointerId); pd = 0; downAt = null;
});
cv.addEventListener('pointercancel', (e) => { P.delete(e.pointerId); pd = 0; downAt = null; });
cv.addEventListener('pointermove', (e) => {
  if (mode !== 'orbit' || !P.has(e.pointerId)) return; const o = P.get(e.pointerId);
  if (P.size === 1) { tg.th -= (e.clientX - o[0]) * 0.008; tg.ph = Math.min(1.45, Math.max(0.12, tg.ph - (e.clientY - o[1]) * 0.006)); }
  P.set(e.pointerId, [e.clientX, e.clientY]);
  if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) tg.rad = Math.min(120, Math.max(10, tg.rad * pd / d)); pd = d; }
});
cv.addEventListener('wheel', (e) => { if (mode !== 'orbit') return; e.preventDefault(); tg.rad = Math.min(120, Math.max(10, tg.rad * (1 + e.deltaY * 0.001))); }, { passive: false });

// ---------------------------------------------------------------- touching the walls
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function normalAt(p) { // outward normal = −gradient of the field
  const B = space.blobs, h = 0.15, f = (x, y, z) => fieldAt(B, x, y, z);
  return new THREE.Vector3(f(p.x - h, p.y, p.z) - f(p.x + h, p.y, p.z), f(p.x, p.y - h, p.z) - f(p.x, p.y + h, p.z), f(p.x, p.y, p.z - h) - f(p.x, p.y, p.z + h)).normalize();
}
function release(p, strength = 1) {
  const s = space.burst(p, normalAt(p), L.eff, Math.round(50 + 50 * strength));
  const tone = s.main === 0 ? 0.9 : s.main === 1 ? 0.15 : 0.5;
  sound.puff(0.35 * strength, tone, 0);
  const n = SCENTS[s.main].name;
  $('touch').textContent = `Dokundun: ${n} %${Math.round(s.mix[s.main] * 100)}` + s.mix.map((v, i) => (i !== s.main && v > 0.1 ? ` · ${SCENTS[i].name} %${Math.round(v * 100)}` : '')).join('');
  return s;
}
function touchByMouse(e) {
  const b = cv.getBoundingClientRect(); ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  ray.setFromCamera(ndc, cam); const hit = ray.intersectObject(space.mesh, false)[0];
  if (hit) release(hit.point, 1);
}
const prevTip = [null, null], tipT = [0, 0];
function touchByHands(slots, now) {
  slots.forEach((s, k) => {
    if (!s.present || !s.world) { prevTip[k] = null; return; }
    const [x, y, z] = s.world[8], pv = prevTip[k]; prevTip[k] = [x, y, z];
    if (!pv || now - tipT[k] < 250 || y > wallHeight(LEVELS.length - 1)) return;
    if (crossesWall(space.blobs, pv[0], pv[2], x, z)) { tipT[k] = now; release(new THREE.Vector3(x, y, z), 0.8); }
  });
}
// walls of the labyrinth stop walking (doors let you through)
let prevHead = null;
function collide() {
  cam.getWorldPosition(head);
  if (prevHead) {
    const B = space.blobs;
    let x = head.x, z = head.z;
    if (crossesWall(B, prevHead.x, prevHead.z, x, prevHead.z)) x = prevHead.x;
    if (crossesWall(B, x, prevHead.z, x, z)) z = prevHead.z;
    rig.position.x += x - head.x; rig.position.z += z - head.z;
    rig.updateMatrixWorld(true); cam.getWorldPosition(head);
  }
  prevHead = head.clone();
}

// ---------------------------------------------------------------- webcam + VR
const btnStart = $('camstart'), btnStop = $('camstop'), camBox = $('cam');
btnStart.onclick = async () => {
  btnStart.disabled = true; wake();
  try { await webcam.start(message); camBox.hidden = false; btnStop.disabled = false; if (mode !== 'walk') setMode('walk'); }
  catch (e) { message(e.message || String(e), true); btnStart.disabled = false; }
};
btnStop.onclick = stopCamera;
function stopCamera() { webcam.stop(); states.clear(); camBox.hidden = true; btnStop.disabled = true; btnStart.disabled = false; }

let vr = { hasFloor: true, frames: 0, placed: true, startedAt: 0, prevMode: 'orbit' };
$('vr').addEventListener('click', wake);
setupVRButton($('vr'), ren, {
  onMessage: message,
  onStart({ hasFloor, handTrackingGranted }) {
    if (webcam.running) stopCamera();
    states.clear();
    vr = { hasFloor, frames: 0, placed: false, startedAt: performance.now(), prevMode: mode };
    mode = 'walk'; desktop.enabled = false; desktop.keys.clear(); space.setVR(true); vrPanel.visible = true;
    rig.position.set(0, 0, 0); rig.quaternion.identity();
    message(handTrackingGranted ? 'VR açık. Sol elini kaldır: koku ekranı orada.' : 'VR açık ama el takibi izni yok: Quest Ayarlar → Hareket takibi → El takibi.');
  },
  onEnd() {
    space.setVR(false); vrPanel.visible = false; states.clear();
    cam.position.set(0, CONFIG.eyeHeight, 0); cam.quaternion.identity(); cam.scale.set(1, 1, 1);
    setMode(vr.prevMode); onResize(); message('VR kapandı.');
  }
});
function onResize() { if (ren.xr.isPresenting) return; ren.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', onResize); onResize();

// ---------------------------------------------------------------- per frame
const states = new Map();
const stateFor = (key, source) => {
  if (!states.has(key)) { const g = CONFIG.gestures; states.set(key, new HandState({ ...g[source], ambiguityMargin: g.ambiguityMargin, confirmMs: g.confirmMs })); }
  return states.get(key);
};
const slotOf = (id) => (/right/i.test(id) ? 1 : 0);
const clock = new THREE.Clock(), head = new THREE.Vector3(), pr = new THREE.Vector3();
let fps = 0, fpsN = 0, fpsT = performance.now(), lastLabel = 'STOP', lastUI = 0;
const live = { att: 39.3, med: 38.2 };
const look = new THREE.Vector3(0, 1, 0);

ren.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(clock.getDelta(), 0.1), presenting = ren.xr.isPresenting;
  if (presenting && !vr.placed && ++vr.frames > 30) { vr.placed = true; goToRoom(); }

  // 1. scents → rooms
  const E = stepLevels(L, dt), B = blobs(E);
  cam.getWorldPosition(head); space.update(now, dt, B, E, head);
  sound.setLevels({ sea: E[1], forest: E[2] });
  const br = brain(E), dn = dominantNode(E);
  // live brain signal: where you stand (walk / VR) or the whole mix (overview) + EEG-like wobble, smoothed
  cam.getWorldPosition(head);
  const local = mode === 'walk' || presenting;
  const tgt = local ? brainAt(B, E, head.x, head.z) : { att: br.att ?? 39.3, med: br.med ?? 38.2, inside: 1 };
  const ts = now / 1000, wob = (a, b, c) => 2.2 * Math.sin(ts * a) + 1.6 * Math.sin(ts * b + 1.3) + 1.1 * Math.sin(ts * c + 2.1);
  live.att += (tgt.att + wob(0.37, 0.91, 2.3) - live.att) * (1 - Math.exp(-dt / 1.8));
  live.med += (tgt.med + wob(0.29, 0.71, 1.9) - live.med) * (1 - Math.exp(-dt / 2.4));
  space.setMood(live.att, live.med);

  if (mode === 'orbit' && !presenting) {
    th += (tg.th - th) * 0.1; ph += (tg.ph - ph) * 0.1; rad += (tg.rad - rad) * 0.1;
    cam.position.set(look.x + rad * Math.sin(ph) * Math.sin(th), look.y + rad * Math.cos(ph), look.z + rad * Math.sin(ph) * Math.cos(th)); cam.lookAt(look.x, look.y, look.z);
  }

  // 2. hands: walking pinches (same as before), the screen in the left hand, touching walls
  const source = presenting ? 'xr' : 'webcam';
  let raw = [];
  if (presenting) raw = xrInput.read();
  else if (window.__fakeRaw && mode === 'walk') raw = window.__fakeRaw();
  else if (webcam.running && mode === 'walk') raw = webcam.process(now).map((s) => ({ id: s.id, gesture: s.gesture, world: webcamToWorld(s.image, cam) }));
  const slots = [{ present: false, world: null }, { present: false, world: null }], actions = [], seen = new Set();
  for (const r of raw) {
    const key = source + ':' + r.id, st = stateFor(key, source); seen.add(key);
    const action = st.update(r.gesture, now, dt); actions.push(action);
    if (r.world) slots[slotOf(r.id)] = { present: true, world: r.world, action, fist: st.fist };
  }
  for (const [key, st] of states) if (!seen.has(key)) st.update(null, now, dt);

  // hand screen (VR): left hand holds it, right index presses
  cam.getWorldPosition(head);
  const pState = { target: L.target, eff: E, att: live.att, med: live.med, label: stateLabel(live.att, live.med), room: dn ? dn.name : '' };
  let onPanel = false;
  if (presenting || window.__fakeRaw) {
    const ev = panel.update(now, slots[0].present ? slots[0].world : null, slots[1].present ? slots[1].world[8] : null, head, pState);
    onPanel = !!panel.cursor;
    for (const e of ev) { wake(); if ('slider' in e) setTarget(L, e.slider, e.value); if (e.preset) applyPreset(e.preset); if (e.go) goToRoom(); }
  }

  if (mode === 'walk' || presenting) {
    const hand = combineActions(onPanel ? [actions[0] || 0] : actions), kb = desktop.command();
    locomotion.update(dt, { forward: hand.forward || kb.forward, turn: hand.turn || kb.turn, speedMultiplier: hand.forward || hand.turn ? 1 : kb.speedMultiplier });
    locomotion.verticalOffset = presenting && !vr.hasFloor ? CONFIG.eyeHeight : 0; rig.position.y = locomotion.verticalOffset;
    lastLabel = hand.label;
    if ($('walls').checked) collide(); else prevHead = null;
    touchByHands(onPanel ? [slots[0], { present: false }] : slots, now);
  }
  space.setRoof($('roof').checked);
  handsView.update(slots);
  if (!presenting && webcam.running) { webcam.draw(Object.fromEntries(raw.map((r, i) => [r.id, actions[i]]))); $('cam-gesture').textContent = lastLabel; }

  // 3. readouts
  fpsN++; if (now - fpsT >= 1000) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
  if (now - lastUI > 120) {
    lastUI = now; syncUI();
    $('att').style.width = live.att + '%'; $('med').style.width = live.med + '%';
    $('attv').textContent = live.att.toFixed(1); $('medv').textContent = live.med.toFixed(1);
    $('bwhere').textContent = local ? (tgt.inside > 0.5 ? '📍 bulunduğun yerdeki karışıma göre' : '📍 labirentin dışında: ortalama') : 'tüm karışıma göre';
    $('hud').hidden = !(mode === 'walk' && !presenting);
    $('hud').innerHTML = `<b>Dikkat ${live.att.toFixed(0)}</b> · <b>Meditasyon ${live.med.toFixed(0)}</b> — ${stateLabel(live.att, live.med)}` + (local && tgt.inside > 0.5 ? `<br><span>${SCENTS.map((sc, i) => tgt.mix[i] > 0.05 ? sc.name + ' %' + Math.round(tgt.mix[i] * 100) : '').filter(Boolean).join(' · ')}</span>` : '');
    $('state').textContent = dn ? `${br.label === 'nötr denge' ? 'Üç koku' : dn.name} · ${B.length} top — ${stateLabel(live.att, live.med)}` : 'Bir koku seç';
    const ly = layersAt(fieldAt(B, head.x, 0, head.z));
    $('where').textContent = (mode === 'walk' || presenting ? (ly ? `${ly}. katmandasın · ` : 'labirentin dışındasın · ') + lastLabel + ' · ' : '') + fps + ' fps';
  }
  if (presenting) {
    const nh = slots.filter((s) => s.present).length;
    let l3 = slots[0].present ? 'Sağ işaret parmağıyla ekrana dokun' : 'Sol elini kaldır: koku ekranı';
    if (!nh && now - vr.startedAt > 4000) l3 = xrInput.controllerCount ? 'Kumandaları bırak, ellerini kullan' : 'El yok: Quest ayarlarından el takibini aç';
    vrPanel.update(now, `Dikkat ${live.att.toFixed(0)} · Meditasyon ${live.med.toFixed(0)}`, stateLabel(live.att, live.med) + ' · ' + lastLabel, l3);
  }
  LB.forEach(([d, n]) => {
    const A = activations(E)[NODES.indexOf(n)], show = mode === 'orbit' && !presenting && A > 0.15;
    if (!show) { d.style.display = 'none'; return; }
    pr.set(n.x, 5, n.z).project(cam); d.style.display = pr.z < 1 ? 'block' : 'none';
    d.style.opacity = Math.min(1, A * 1.5);
    d.style.transform = `translate(${(pr.x * 0.5 + 0.5) * innerWidth - 40}px,${(-pr.y * 0.5 + 0.5) * innerHeight}px)`;
  });
  voidP.update(now, dt);
  ren.render(scene, cam);
});

applyPreset('all');
message('Hazır. Kokuları karıştır, mekan değişsin. Duvara tıkla ya da dokun: koku sisi çıkar. Quest 3’te VR’a gir.');
window.__meta = { tg, look, panel, L, setTarget, applyPreset, setMode, goToRoom, rig, cam, space, release, get blobs() { return space.blobs; } };
