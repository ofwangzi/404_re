# U1-01 · AI 贴图方案与「是否需要 API 调用模型」答复

> 对应反馈：「现在很多都是纯色填充，没有贴图生成。贴图要用 ai 生成，给我一个方案。是否需要 api 调用模型？」

## 0. 先给结论

| 问题 | 回答 |
| --- | --- |
| 现在还是纯色填充吗 | **不是了**。`game/src/ch1room/textures.js` 已提供 12 张零依赖程序化 CanvasTexture（灰盒白模 4 张 + 上色 8 张），地面石板、石墙、木纹、棚布、海报、终端屏、苔藓、棋盘格都有纹理，灰盒也不再是死纯色。 |
| 要 AI 贴图，必须调 API 吗 | **不必须**。两条路径：A 本地 ComfyUI 完全离线、零外部 API；B 云端图像模型才需要 API/模型调用与 credits。 |
| 3D 模型需要 API 吗 | **不需要**。四位 NPC 的 Tripo GLB 已在 `art/models/npc/`，运行时从 `game/public/npc/ch1/` 本地加载。 |
| 不生成 AI 贴图，场景能跑吗 | **能，且已完成**。`textures.js` 会自动 HEAD 探测 AI 贴图目录，文件不存在就静默保留程序化纹理，不报 404、不阻塞渲染。AI 贴图是「画质升级」，不是运行前提。 |

**建议**：这个仓库是私有项目、美术素材不宜外传，优先走 **路径 A（本地 ComfyUI）**；若只想快速验证 AI 画风方向，可先用路径 B 生成 2 张（`stone_purple_a.png` + `wall_warmstone.png`）看效果，再决定要不要装本地环境。

---

## 1. 本机环境实测（本会话）

| 项 | 值 |
| --- | --- |
| `comfy-cli` | 1.22.0（已装命令行） |
| Python | 3.12.10 |
| 默认工作区 | `C:\Users\ofwangzi\Documents\comfy\ComfyUI` |
| GPU | RTX 4070 Laptop 8GB |
| 内存 | 约 34 GB |
| `core.installed` | `null` —— **ComfyUI 主体尚未安装** |
| `server.running` | `false` —— **服务未启动** |

也就是说：命令行有了、硬件够用，但**模型权重和 ComfyUI 本体还缺**。8GB 显存建议用 SD 1.5（512 出图再放大到 1024），或 SDXL fp16 谨慎跑；不要用 Flux 全量。

---

## 2. 贴图清单与落位约定

AI 出图统一放到 **`game/public/textures/ch1/`**（Vite 的 public 根目录是 `game/public/`）。
文件名与 `game/src/ch1room/textures.js` 里的 `AI_TEXTURE_URLS` 一一对应，**放进去就自动生效，不用改任何业务代码**。

| key | 文件名 | 用途 | 建议尺寸 | 无缝 |
| --- | --- | --- | --- | --- |
| `stoneA` | `stone_purple_a.png` | 主地面紫色碎石板 | 1024² | 必须 |
| `stoneB` | `stone_purple_b.png` | 次地面石板（交错铺设） | 1024² | 必须 |
| `wall` | `wall_warmstone.png` | 暖灰石墙 / 背板 | 1024² | 必须 |
| `wood` | `wood_dark.png` | 摊位、木箱、长椅木纹 | 1024² | 必须 |
| `moss` | `moss_patch.png` | 苔藓斑块（**RGBA 透明底**） | 512² | 不需要 |
| `poster` | `poster.png` | 墙上海报 | 512×768 | 不需要 |
| `screen` | `terminal_ui.png` | 尼尔终端屏 `>_` | 512² | 不需要 |
| `cloth` | `awning_stripe.png` | 紫白条纹棚布 | 512² | 必须 |

> 无缝贴图请务必用 tiling 节点；非无缝的（海报 / 屏幕 / 苔藓）不要强行 tile，否则会出现重复图案。

---

## 3. 提示词模板（可直接复制）

**通用风格前缀**（所有贴图都加）：
```
stylized low-poly hand-painted game texture, flat matte shading, soft ambient occlusion in crevices,
clean color blocking, subtle surface noise, no strong directional highlight, top-down orthographic
```

**通用负向词**：
```
photorealistic, glossy, specular, harsh cast shadow, perspective distortion, characters, people,
text, watermark, border, vignette, UI frame
```

| 贴图 | 主体 prompt |
| --- | --- |
| stoneA | `seamless tileable purple-grey cracked flagstone, irregular polygon slabs, thin dark cracks, chipped edges, faint moss in seams` |
| stoneB | `seamless tileable muted violet stone tiles, slightly darker than the previous set, varied slab sizes, fine grit` |
| wall | `seamless tileable warm grey-purple rough stone wall, large irregular blocks, shallow mortar lines, mottled patches` |
| wood | `seamless tileable dark brown wooden planks, visible grain and knots, matte, low contrast` |
| moss | `isolated cluster of dark green moss on transparent background, irregular soft edge, small leaves, flat color` |
| poster | `small retro game poster, abstract character silhouette, purple and coral palette, no readable text` |
| screen | `dark teal CRT terminal interface, glowing cyan ">_" prompt and a few code bars, scanlines, no real text` |
| cloth | `seamless tileable canopy fabric with vertical purple and off-white stripes, slight weave` |

---

## 4. 路径 A：本地 ComfyUI（推荐，零外部 API）

1. 安装本体与权重（一次性）：
   ```bash
   comfy install
   # 下载 SD 1.5 或 SDXL-Turbo .safetensors 到 ComfyUI/models/checkpoints/
   ```
2. 工作流：`Load Checkpoint → CLIP Text Encode（上面的 prompt）→ KSampler → VAE Decode → Save Image`。
   无缝贴图额外接 `Seamless Tile` / `ControlNet Tile`，或在采样节点开启 `tiling`；出 512² 后用 `Image Upscale` 放大到 1024²。
   `moss_patch.png` 需要 RGBA：生成后用 `Remove Background` 节点或本地抠图保存带 alpha 的 PNG。
3. 导出到 `game/public/textures/ch1/`，按第 2 节表格命名。
4. 刷新页面即可。`applyAiTextures()` 会先发 `HEAD` 探测，只有 `content-type: image/*` 且返回 200 才替换。

**优点**：完全离线、无 API 费用、素材不出本机、可批量重跑迭代。
**代价**：要下载几 GB 模型权重、首次调 prompt / 无缝需要几轮试错。

---

## 5. 路径 B：云端图像模型（需要 API / 模型调用）

- WorkBuddy 内置的图像生成能力会**调用云端额外模型**，并**消耗单独 credits**（约 5–10 credits / 张；上面 8 张约 40–80 credits）。
- 这类调用需要**先告知并取得你的同意**，我不会未经确认就发起。
- 生成后仍按第 2 节表格命名落位，替换机制与路径 A 完全相同。
- 无缝贴图云端出图通常不自带 tiling，需要在 ComfyUI 里过一次 `Seamless Tile`，或用程序化方式做边缘混合。

**优点**：零本地配置、单张画质高、见效快。
**代价**：有费用、素材要出本机、8 张需逐张生成。

---

## 6. 代码里已经接好的自动替换链路

```
game/src/ch1room/textures.js
  ├─ makeTextures()          程序生成 12 张 CanvasTexture（当前生效的兜底）
  ├─ AI_TEXTURE_URLS         8 个 AI 贴图文件名约定
  └─ applyAiTextures(SURF)   HEAD 探测 → 存在则替换 map，保留原 repeat 缩放

game/src/ch1room/room.js
  └─ buildCh1Room() → bindTextures() → applyAiTextures(SURF) → texturesReady

game/src/ch1room/main.js
  └─ window.__ch1.textures() / texturesReady   验收接口，不产生任何可见 UI
```

验收：
```bash
cd game && npm run dev
# 浏览器打开 http://127.0.0.1:5173/?ch1room=1&tint=all
# 控制台执行：
window.__ch1.textures()      // [] = 程序化兜底；['stoneA','wall',...] = AI 贴图已生效
```

---

## 7. 建议的下一步

1. **先定方向**：如果只想看 AI 贴图能带来多少提升，让我用云端生成 2 张（`stone_purple_a.png`、`wall_warmstone.png`）做 A/B 对比；这一步会产生 credits，需要你点头。
2. **要长期可控**：安装本地 ComfyUI + SD 1.5，我帮你把 8 张图的工作流和 prompt 固化成一个批量脚本，之后换风格只要改 prompt 重跑。
3. **不急着做**：当前程序化贴图已经消除了纯色填充，U1-01 的功能与视觉交付可以照常验收，AI 贴图作为后续美术卡推进。

> 无论选哪条，都不需要改动 `room.js` / `main.js` 的业务逻辑，也不需要为 3D 模型调用任何 API。
