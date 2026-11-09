import * as THREE from 'three';

export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...o });
// 自发光材质；userData.bloom 让 main.js 的选择性 bloom 只处理这些面
export const glow = (color, intensity = 1.5) => {
  // 用不受光照的 Basic 材质：避免近处点光在黑色 PBR 面上打出白色高光，屏幕保持本色
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
  m.userData.bloom = true; return m;
};

export function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// 极坐标：theta=0 在正后方(-z)，顺时针为正（向右 +x）
export const polar = (r, thetaDeg, y = 0) => {
  const t = THREE.MathUtils.degToRad(thetaDeg);
  return new THREE.Vector3(Math.sin(t) * r, y, -Math.cos(t) * r);
};

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 稳定的伪随机，保证每次刷新布局一致
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// 两点之间下垂的电缆
export function cable(a, b, sag, radius, m) {
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 6, false), m);
  mesh.castShadow = true;
  return mesh;
}
