// 基础输入：键盘状态 + 鼠标拖拽视角
export class Input {
  constructor(el) {
    this.keys = new Set();
    this.pressed = new Set(); // 本帧按下
    this.dx = 0; this.dy = 0;
    this.dragging = false;
    this.mouse = { x: 0, y: 0, moved: 0 };
    window.addEventListener('keydown', (e) => {
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointerdown', (e) => { if (e.button === 0 || e.button === 2) this.dragging = true; });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    window.addEventListener('pointermove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      this.mouse.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.dragging) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  endFrame() { this.pressed.clear(); this.dx = 0; this.dy = 0; }
}
