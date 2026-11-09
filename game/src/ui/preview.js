import * as THREE from 'three';
import { makeHero, makePartModel } from '../room/hero.js';
import { PRESETS, getPreset, presetAppearance } from '../sys/appearance.js';
import { getSettings } from '../sys/settings.js';

// 共用的角色预览：一个小 WebGL 渲染器，canvas 在登记表 / 外观 / 身份确认之间挪来挪去。
// 缓慢自转；按住拖动可手动转（松开后继续自转）。
let P = null;
function init() {
  const canvas = document.createElement('canvas'); canvas.className = 'pv-canvas';
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#c9c2da', '#2a263d', 2.2));
  const dl = new THREE.DirectionalLight('#ffffff', 1.6); dl.position.set(2, 3, 4); scene.add(dl);
  const rim = new THREE.DirectionalLight('#7fb8ff', 1.2); rim.position.set(-3, 2, -3); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(28, 0.75, 0.1, 50); cam.position.set(0, 1.5, 7.6); cam.lookAt(0, 0.95, 0);
  const hero = makeHero(); scene.add(hero.group);
  // 和初始房间同款的小石台 + 分段 holo_cyan 光环（界面参考说明 §2 预览台）
  const disc = new THREE.Group(); scene.add(disc);
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.86, 0.16, 10), new THREE.MeshStandardMaterial({ color: '#A79DB8', roughness: 0.9, flatShading: true }));
  stone.position.y = -0.08; disc.add(stone);
  for (let i = 0; i < 12; i++) { const seg = new THREE.Mesh(new THREE.RingGeometry(0.92, 0.98, 8, 1, (i / 12) * Math.PI * 2 + 0.06, Math.PI * 2 / 12 - 0.12), new THREE.MeshBasicMaterial({ color: '#7FB8FF', transparent: true, opacity: 0.8, side: THREE.DoubleSide })); seg.rotation.x = -Math.PI / 2; seg.position.y = -0.15; disc.add(seg); }
  let yaw = 0.35, drag = null, w = 0, h = 0, host = null, last = performance.now();
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y0: yaw }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag) yaw = drag.y0 + (e.clientX - drag.x) * 0.012 * getSettings().mouse_sensitivity; });
  const up = () => { drag = null; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  function size() { const W = host?.clientWidth || 200, H = host?.clientHeight || 260; if (W !== w || H !== h) { w = W; h = H; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } }
  function loop(now) {
    requestAnimationFrame(loop);
    if (!host || !canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!drag && !P.frozen) yaw += dt * 0.6;
    size(); hero.group.rotation.y = yaw; hero.animate(dt, { speed: 0 }); r.render(scene, cam);
  }
  requestAnimationFrame(loop);
  // 缩略图：每套渲一张静帧（数据 URL）
  const thumbs = {};
  function shot(app, size = [120, 150]) {
    const thumbPath = getPreset(app.basePreset).thumb;
    if (thumbPath) return import.meta.env.BASE_URL + thumbPath;
    const keep = hero.appearance; r.setSize(size[0], size[1], false); cam.aspect = size[0] / size[1]; cam.updateProjectionMatrix();
    hero.setAppearance(app); hero.group.rotation.y = 0.35; cam.position.set(0, 1.3, 5.4); cam.lookAt(0, 0.92, 0); r.render(scene, cam); const url = canvas.toDataURL('image/png');
    cam.position.set(0, 1.5, 7.6); cam.lookAt(0, 0.95, 0); hero.setAppearance(keep); w = h = 0; return url; // 缩略图取景更近，带石台
  }
  const thumb = (id) => thumbs[id] || (thumbs[id] = shot(presetAppearance(id), [150, 170]));
  // 组件图标（07 那种单件展示）：单独一个小场景，按包围盒自动取景
  const iconScene = new THREE.Scene();
  iconScene.add(new THREE.HemisphereLight('#d9d2ea', '#2a263d', 2.4)); const il = new THREE.DirectionalLight('#ffffff', 1.8); il.position.set(2, 3, 4); iconScene.add(il);
  const icam = new THREE.PerspectiveCamera(24, 1.2, 0.05, 50), icons = {};
  function partIcon(id, hex, size = [120, 100]) {
    const key = `${id}|${hex || ''}`; if (icons[key]) return icons[key];
    const m = makePartModel(id, hex); iconScene.add(m.group); m.group.rotation.y = 0.5;
    const box = new THREE.Box3().setFromObject(m.group), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const R = Math.max(sz.x, sz.y, sz.z) * 0.5 + 0.02;
    icam.aspect = size[0] / size[1]; icam.position.set(c.x, c.y + R * 0.9, c.z + R / Math.tan((icam.fov * Math.PI) / 360) * 1.05); icam.lookAt(c); icam.updateProjectionMatrix();
    r.setSize(size[0], size[1], false); r.setClearColor(0x000000, 0); r.render(iconScene, icam);
    icons[key] = canvas.toDataURL('image/png'); iconScene.remove(m.group); m.dispose(); w = h = 0; return icons[key];
  }
  P = {
    partIcon,
    canvas, frozen: new URLSearchParams(location.search).has('t'),
    attach(el, app) { host = el; el.prepend(canvas); if (app) P.set(app); w = h = 0; size(); },
    set(app) { hero.setAppearance(app); },
    shot, // 当前外观的小头像（Esc 菜单）
    thumbs() { return Object.fromEntries(PRESETS.map((p) => [p.id, thumb(p.id)])); },
  };
  return P;
}
export const getPreview = () => P || init();
