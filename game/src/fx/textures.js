import * as THREE from 'three';

// 用 canvas 现场画的占位贴图。等美术素材到位后，把对应函数换成加载 /美术/ 下的 PNG 即可。
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

export function spriteFrom(tex, scale = 1, { additive = false, opacity = 1 } = {}) {
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true });
  const s = new THREE.Sprite(m);
  const img = tex.image;
  s.scale.set(scale * img.width / img.height, scale, 1);
  return s;
}

export function textTex(text, { px = 48, color = '#e8e6e0', font = 'bold', pad = 6, bg = null, border = null } = {}) {
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${font} ${px}px "Courier New", monospace`;
  const w = Math.ceil(probe.measureText(text).width) + pad * 2;
  const h = Math.ceil(px * 1.25) + pad * 2;
  return canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    if (border) { g.strokeStyle = border; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); }
    g.font = `${font} ${px}px "Courier New", monospace`;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.fillText(text, pad, h / 2 + 1);
  });
}

export const checkerTex = () => canvasTex(32, 32, (g, w, h) => {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = (x + y) % 2 ? 'rgba(200,200,200,.55)' : 'rgba(120,120,120,.55)';
    g.fillRect(x * 8, y * 8, 8, 8);
  }
  // 损坏的透明 PNG 边缘：随机啃掉一些像素
  g.clearRect(0, 24 + Math.random() * 8, 32, 8);
  for (let i = 0; i < 14; i++) g.clearRect(Math.random() * 32, Math.random() * 32, 4, 4);
});

export const brokenImageTex = () => canvasTex(48, 48, (g) => {
  g.strokeStyle = '#bdbab2'; g.lineWidth = 3;
  g.strokeRect(6, 8, 36, 32);
  g.fillStyle = '#8fbf7a'; g.beginPath(); g.moveTo(10, 36); g.lineTo(20, 24); g.lineTo(28, 32); g.lineTo(34, 26); g.lineTo(38, 36); g.fill();
  g.fillStyle = '#d06060'; g.fillRect(30, 12, 8, 8);
  g.clearRect(22, 0, 6, 48); // 撕裂
});

export const glowTex = () => canvasTex(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.15, 'rgba(255,255,255,.85)');
  r.addColorStop(0.4, 'rgba(220,235,255,.25)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});

// —— 坠落途中掠过的"被删除的东西" ——
export const debrisTex = {
  button: () => canvasTex(140, 44, (g) => {
    g.fillStyle = '#c9c6be'; g.fillRect(0, 0, 140, 44);
    g.fillStyle = '#efede7'; g.fillRect(0, 0, 140, 3); g.fillRect(0, 0, 3, 44);
    g.fillStyle = '#6d6a63'; g.fillRect(0, 41, 140, 3); g.fillRect(137, 0, 3, 44);
    g.fillStyle = '#2a2a2a'; g.font = '20px "Courier New"'; g.fillText('提 交 ▸', 34, 29);
    g.strokeStyle = '#a03040'; g.lineWidth = 3; g.beginPath(); g.moveTo(4, 40); g.lineTo(136, 4); g.stroke();
  }),
  halfMap: () => canvasTex(120, 120, (g) => {
    g.fillStyle = '#b9b3a2'; g.fillRect(0, 0, 70, 120);
    g.strokeStyle = '#7d776a'; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 22); g.lineTo(70, i * 22 + 10); g.stroke(); }
    g.fillStyle = '#7f9aa8'; g.beginPath(); g.arc(30, 70, 18, 0, 6.3); g.fill();
    for (let y = 0; y < 120; y += 6) g.clearRect(66 + Math.random() * 8, y, 20, 6); // 撕开的边
  }),
  eye: () => canvasTex(96, 64, (g) => {
    g.fillStyle = '#e6e2d8'; g.beginPath(); g.ellipse(48, 32, 44, 22, 0, 0, 6.3); g.fill();
    g.fillStyle = '#4a5c66'; g.beginPath(); g.arc(48, 32, 16, 0, 6.3); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(48, 32, 7, 0, 6.3); g.fill();
    // 下半部分"没加载完"：马赛克 + 透明格
    for (let y = 34; y < 64; y += 8) for (let x = 0; x < 96; x += 8) {
      g.clearRect(x, y, 8, 8);
      if ((x + y) % 16 === 0) { g.fillStyle = 'rgba(150,150,150,.5)'; g.fillRect(x, y, 8, 8); }
    }
  }),
  chat: () => canvasTex(150, 70, (g) => {
    g.fillStyle = '#d7e3c8'; g.fillRect(4, 4, 140, 46);
    g.beginPath(); g.moveTo(20, 50); g.lineTo(14, 66); g.lineTo(36, 50); g.fill();
    g.fillStyle = '#333'; g.font = '20px "Courier New"'; g.fillText('在吗？今天…', 14, 34);
  }),
  bones: () => canvasTex(64, 120, (g) => {
    g.fillStyle = '#e8e6e0';
    const P = (x, y) => g.fillRect(x, y, 4, 4);
    for (let y = 10; y < 70; y += 4) P(30, y);           // 脊柱
    for (let x = 14; x < 50; x += 4) P(x, 20);           // 肩
    for (let y = 20; y < 60; y += 4) { P(12 + (y % 8), y); P(48, y + 10); } // 歪掉的手臂
    for (let y = 70; y < 116; y += 4) { P(22, y); P(40 + ((y / 4) % 3), y); }
    g.fillRect(24, 0, 12, 10);
  }),
  south: () => canvasTex(150, 110, (g) => {
    g.fillStyle = '#6d6a63'; g.fillRect(70, 40, 8, 70);
    g.fillStyle = '#c9c4b5'; g.beginPath(); g.moveTo(10, 10); g.lineTo(120, 10); g.lineTo(142, 28); g.lineTo(120, 46); g.lineTo(10, 46); g.fill();
    g.fillStyle = '#2b2b2b'; g.font = 'bold 26px "Courier New"'; g.fillText('SOUTH', 22, 37);
  }),
  // 一帧极短的金色乱发人物背影（只出现 0.2 秒）
  goldHair: () => canvasTex(90, 160, (g) => {
    g.fillStyle = '#1c1c1e';
    g.beginPath(); g.moveTo(10, 160); g.quadraticCurveTo(14, 70, 45, 64); g.quadraticCurveTo(76, 70, 80, 160); g.fill();
    g.fillStyle = '#26262a'; g.beginPath(); g.arc(45, 44, 22, 0, 6.3); g.fill();
    g.fillStyle = '#d9b24c';
    for (let i = 0; i < 26; i++) {
      const a = Math.PI + (i / 25) * Math.PI;
      g.beginPath(); g.moveTo(45, 40);
      g.lineTo(45 + Math.cos(a) * (24 + Math.random() * 14), 40 + Math.sin(a) * (20 + Math.random() * 14));
      g.lineTo(45 + Math.cos(a + 0.12) * 18, 40 + Math.sin(a + 0.12) * 16); g.fill();
    }
    g.beginPath(); g.arc(45, 40, 21, Math.PI, 0); g.fill();
    g.fillRect(25, 40, 40, 14);
  }),
};

// 地面：浅浅的像素网格，越远越淡
export const gridTex = () => {
  const t = canvasTex(64, 64, (g) => {
    g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(210,208,200,.35)';
    g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
    g.fillStyle = 'rgba(210,208,200,.12)';
    g.fillRect(31, 31, 2, 2);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
