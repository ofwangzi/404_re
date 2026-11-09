import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const $ = (id) => document.getElementById(id);
const labels = { idle: '待机', walk: '走路', run: '跑步', jump: '跳跃' };
const cache = new Map();
let current = null, sex = 'male', clipName = 'idle', playing = true, request = 0;
let renderer, scene, camera, controls, skeleton, key, fill, floor;
function notice(message) { $('notice').textContent = message; $('notice').hidden = !message; }
try { init(); } catch (error) { console.error(error); notice('三维预览初始化失败，请使用支持 WebGL 的浏览器重新打开。'); }

function init() {
  renderer = new THREE.WebGLRenderer({ canvas: $('viewport'), antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#d8d4db');
  camera = new THREE.PerspectiveCamera(32, 1, .01, 100);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.minDistance = 1; controls.maxDistance = 14;
  scene.add(new THREE.HemisphereLight('#fff5e7', '#91879e', 2));
  key = new THREE.DirectionalLight('#fff3e3', 3);
  key.position.set(3, 6, 5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0002;
  key.shadow.normalBias = .02;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .1, far: 20 });
  scene.add(key);
  fill = new THREE.DirectionalLight('#c6c1df', 1.2); fill.position.set(-4, 3, -3); scene.add(fill);
  floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#d8d4db', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.012; floor.receiveShadow = true; scene.add(floor);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.06, 96), new THREE.MeshBasicMaterial({ color: '#a99cb4', side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = -.008; scene.add(ring);
  const resize = () => { const box = $('viewport').parentElement.getBoundingClientRect(); renderer.setSize(box.width, box.height, false); camera.aspect = box.width / box.height; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe($('viewport').parentElement); resize();
  bind(); setView('three'); loadCharacter('male');
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    if (now - last < 1000 / 30) return;
    const dt = Math.min((now - last) / 1000, .1); last = now;
    if (current && playing) current.mixer.update(dt * Number($('speed').value));
    controls.update(); renderer.render(scene, camera); updateTime();
  });
}

function assetUrl(s) { return new URL(`${import.meta.env.BASE_URL}review/v2/${s}.glb?rev=20261105`, location.href).href; }
async function loadCharacter(nextSex) {
  const token = ++request; sex = nextSex; notice('正在加载角色…');
  for (const button of document.querySelectorAll('[data-sex]')) button.setAttribute('aria-pressed', String(button.dataset.sex === sex));
  $('character-label').textContent = sex === 'male' ? '男性基础身体' : '女性基础身体';
  setReady(false);
  try {
    if (!cache.has(sex)) cache.set(sex, new GLTFLoader().loadAsync(assetUrl(sex)).catch((e) => { cache.delete(nextSex); throw e; }));
    const gltf = await cache.get(sex); if (token !== request) return;
    if (current) { current.mixer.stopAllAction(); scene.remove(current.wrapper); }
    if (skeleton) { scene.remove(skeleton); skeleton.dispose(); }
    const model = gltf.scene, wrapper = new THREE.Group(); wrapper.add(model); model.updateMatrixWorld(true);
    const bounds = gltf.reviewBounds ??= new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y <= 0) throw new Error('模型尺寸异常');
    const k = 2.4 / size.y;
    wrapper.scale.setScalar(k); wrapper.position.set(-(bounds.min.x + bounds.max.x) * .5 * k, -bounds.min.y * k, -(bounds.min.z + bounds.max.z) * .5 * k);
    let triangles = 0;
    model.traverse((o) => { if (o.isMesh && !o.userData.previewHelper) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; } });
    const mixer = new THREE.AnimationMixer(model), actions = Object.fromEntries(gltf.animations.map((c) => [c.name, mixer.clipAction(c)]));
    if (!gltf.reviewMarkers) {
      const sockets = []; model.traverse((o) => { if (o.userData.socket) sockets.push(o); });
      gltf.reviewMarkers = sockets.map((o) => { const marker = new THREE.AxesHelper(.06); marker.userData.previewHelper = true; marker.material.depthTest = false; marker.renderOrder = 11; o.add(marker); return marker; });
    }
    current = { wrapper, model, mixer, actions, action: null, markers: gltf.reviewMarkers };
    scene.add(wrapper); wrapper.updateMatrixWorld(true);
    skeleton = new THREE.SkeletonHelper(model); skeleton.visible = $('skeleton').checked; skeleton.material.depthTest = false; skeleton.renderOrder = 10; scene.add(skeleton);
    const bones = new Set(); model.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.bones.forEach((b) => bones.add(b)); });
    const zones = []; model.traverse((o) => { if (o.userData.hideZone) zones.push(o); });
    $('stats').textContent = `${Math.round(triangles).toLocaleString()} 三角面 · ${bones.size} 骨骼 · ${gltf.animations.length} 动作 · ${zones.length} 分区`;
    const download = $('download'); download.href = assetUrl(sex); download.download = `${sex}_base_v2.glb`;
    document.querySelectorAll('[data-clip]').forEach((b) => { b.disabled = !actions[b.dataset.clip]; });
    setWireframe(); setCoverage(); setSockets(); setReady(true); playClip(actions[clipName] ? clipName : 'idle', true); notice('');
  } catch (error) { if (token !== request) return; console.error(error); notice('角色加载失败。请刷新页面重试，或切换另一个角色。'); $('stats').textContent = '模型未加载'; }
}
function setReady(ready) { for (const id of ['play', 'restart', 'timeline', 'capture']) $(id).disabled = !ready; document.querySelectorAll('[data-clip]').forEach((b) => { b.disabled = !ready || !current?.actions[b.dataset.clip]; }); }
function playClip(name, immediate = false) {
  if (!current?.actions[name]) return;
  const next = current.actions[name], previous = current.action;
  clipName = name; next.reset(); next.enabled = true; next.setEffectiveWeight(1);
  next.setLoop($('loop').checked ? THREE.LoopRepeat : THREE.LoopOnce, $('loop').checked ? Infinity : 1);
  next.clampWhenFinished = true; next.play();
  if (previous && previous !== next) { if (immediate || !playing) { previous.stop(); } else { next.crossFadeFrom(previous, .18, false); } }
  current.action = next; current.mixer.update(0); $('clip-label').textContent = labels[name] || name;
  document.querySelectorAll('[data-clip]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.clip === name)));
  updateTime();
}
function updateTime() {
  const a = current?.action; if (!a) return;
  const duration = a.getClip().duration; $('timeline').value = duration ? Math.min(a.time / duration, 1) : 0;
  $('time').textContent = `${a.time.toFixed(2)} / ${duration.toFixed(2)} 秒`;
}
function setView(view) {
  const positions = { front: [0, 1.4, 5.7], side: [5.7, 1.4, 0], back: [0, 1.4, -5.7], three: [3.8, 2.1, 4.7] };
  camera.position.set(...positions[view]); controls.target.set(0, 1.2, 0); controls.update();
}
function setWireframe() { current?.model.traverse((o) => { if (o.isMesh && !o.userData.previewHelper) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.wireframe = $('wireframe').checked; }); }
function setSockets() { current?.markers.forEach((m) => { m.visible = $('sockets').checked; }); }
function setCoverage() {
  const groups = { all: [], top: ['body_chest', 'body_upper_arm_L', 'body_upper_arm_R', 'body_lower_arm_L', 'body_lower_arm_R'], bottom: ['body_pelvis', 'body_upper_leg_L', 'body_upper_leg_R', 'body_lower_leg_L', 'body_lower_leg_R'], shoes: ['body_foot_L', 'body_foot_R'] };
  const hidden = new Set(groups[$('coverage').value]);
  current?.model.traverse((o) => { if (o.userData.hideZone) o.visible = !hidden.has(o.userData.hideZone); });
}
function bind() {
  $('characters').addEventListener('click', (e) => { const s = e.target.closest('[data-sex]')?.dataset.sex; if (s && s !== sex) loadCharacter(s); });
  $('actions').addEventListener('click', (e) => { const b = e.target.closest('[data-clip]'); if (b && !b.disabled) playClip(b.dataset.clip); });
  $('views').addEventListener('click', (e) => { const v = e.target.closest('[data-view]')?.dataset.view; if (v) setView(v); });
  $('play').onclick = () => { playing = !playing; if (playing && current?.action?.paused) current.action.reset().play(); $('play').textContent = playing ? '暂停' : '播放'; };
  $('restart').onclick = () => playClip(clipName, true);
  $('timeline').oninput = () => { if (!current?.action) return; current.mixer.stopAllAction(); const a = current.action; a.reset().play(); const duration = a.getClip().duration; a.time = Math.min(Number($('timeline').value) * duration, Math.max(0, duration - .000001)); current.mixer.update(0); playing = false; $('play').textContent = '播放'; updateTime(); };
  $('loop').onchange = () => { if (current?.action) { current.action.setLoop($('loop').checked ? THREE.LoopRepeat : THREE.LoopOnce, $('loop').checked ? Infinity : 1); current.action.paused = false; } };
  $('speed').onchange = () => { $('speed-label').textContent = `${$('speed').value}×`; };
  $('skeleton').onchange = () => { if (skeleton) skeleton.visible = $('skeleton').checked; };
  $('wireframe').onchange = setWireframe;
  $('sockets').onchange = setSockets;
  $('coverage').onchange = setCoverage;
  $('lighting').onchange = () => { const planet = $('lighting').value === 'planet'; scene.background.set(planet ? '#aaa2b7' : '#d8d4db'); floor.material.color.set(planet ? '#aaa2b7' : '#d8d4db'); key.color.set(planet ? '#c8b8e3' : '#fff3e3'); fill.color.set(planet ? '#a7bbe3' : '#c6c1df'); };
  $('reset').onclick = () => setView('three');
  $('capture').onclick = () => { renderer.render(scene, camera); renderer.domElement.toBlob((blob) => { if (!blob) return; const u = URL.createObjectURL(blob), link = document.createElement('a'); link.href = u; link.download = `404_${sex}_${clipName}.png`; link.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }); };
}
