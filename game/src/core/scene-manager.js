// 场景管理：每个场景是一个对象 { id, enter(ctx), update(dt, ctx), exit(ctx) }
// enter 可以是 async 剧情脚本，脚本结束时调用 ctx.go('下一个场景id')。
export class SceneManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.scenes = new Map();
    this.current = null;
    ctx.go = (id, data) => this.go(id, data);
  }
  register(scene) { this.scenes.set(scene.id, scene); return this; }
  async go(id, data) {
    const next = this.scenes.get(id);
    if (!next) throw new Error('未知场景 ' + id);
    if (this.current?.exit) await this.current.exit(this.ctx);
    this.current = next;
    this.ctx.sceneId = id;
    console.info('[scene]', id);
    window.dispatchEvent(new CustomEvent('scene', { detail: id }));
    next.enter?.(this.ctx, data);
  }
  update(dt) { this.current?.update?.(dt, this.ctx); }
}
