#!/usr/bin/env node
// U1-02 §5.1（729b788）：第一章房间的运行时资源必须从
//   art/reference/第一章房间/贴图分层/  与  art/models/npc/
// 同步到 Vite 的 public 目录。这里不复制 _总览 / 预览图 / 说明文档，
// 也不把 24MB 二进制副本提交进 Git（见根目录 .gitignore）。
//
// 幂等：文件大小 + mtime 一致时跳过；由 npm 的 predev / prebuild 自动调用。
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(gameDir, '..');
const srcTex = path.join(repoRoot, 'art', 'reference', '第一章房间', '贴图分层');
const dstTex = path.join(gameDir, 'public', 'textures', 'ch1');
const srcNpc = path.join(repoRoot, 'art', 'models', 'npc');
const dstNpc = path.join(gameDir, 'public', 'npc', 'ch1');

const NPC_FILES = ['信仰尼尔.glb', '老张.glb', 'zwhy.glb', '稞子哥.glb'];

// 只同步游戏真正会读的 PNG：排除 _总览*.png、九宫格拼装预览、以及任何非 PNG。
const skip = (name) => (
  !name.toLowerCase().endsWith('.png')
  || name.startsWith('_总览')
  || name === 'bubble_9slice_预览.png'
);

function walk(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), rel));
    else if (!skip(entry.name)) out.push(rel);
  }
  return out;
}

function copyIfChanged(src, dst) {
  const s = fs.statSync(src);
  let same = false;
  try {
    const d = fs.statSync(dst);
    same = d.size === s.size && Math.abs(d.mtimeMs - s.mtimeMs) < 2;
  } catch { /* 目标不存在 */ }
  if (same) return false;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  // 把源文件的 mtime 带过去，下次 sync 才能稳定判定「未变化」
  try { fs.utimesSync(dst, s.atime, s.mtime); } catch { /* 只读文件系统时忽略 */ }
  return true;
}

function pruneStale(dst, expected) {
  if (!fs.existsSync(dst)) return 0;
  let n = 0;
  const walkDst = (dir, base = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { walkDst(path.join(dir, entry.name), rel); continue; }
      if (expected.has(rel.replace(/\\/g, '/'))) continue;
      fs.rmSync(path.join(dir, entry.name)); n++;
    }
  };
  walkDst(dst);
  return n;
}

if (!fs.existsSync(srcTex)) {
  console.error(`[sync:ch1tex] 找不到贴图源目录：${srcTex}`);
  process.exit(1);
}

const texRel = walk(srcTex).sort();
let copied = 0, unchanged = 0;
for (const rel of texRel) {
  const changed = copyIfChanged(path.join(srcTex, rel), path.join(dstTex, rel));
  if (changed) copied++; else unchanged++;
}
const pruned = pruneStale(dstTex, new Set(texRel));

let npcCopied = 0;
const npcExpected = new Set(NPC_FILES);
for (const file of NPC_FILES) {
  const src = path.join(srcNpc, file);
  if (!fs.existsSync(src)) {
    console.error(`[sync:ch1tex] 缺少 NPC 模型：${src}`);
    process.exit(1);
  }
  if (copyIfChanged(src, path.join(dstNpc, file))) npcCopied++;
}
const npcPruned = pruneStale(dstNpc, npcExpected);

console.log(`[sync:ch1tex] textures/ch1: ${texRel.length} 张（新增/更新 ${copied}、未变 ${unchanged}、清理 ${pruned}）`);
console.log(`[sync:ch1tex] npc/ch1: ${NPC_FILES.length} 个（更新 ${npcCopied}、清理 ${npcPruned}）`);
