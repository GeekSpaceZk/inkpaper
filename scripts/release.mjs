import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const rawArg = (process.argv[2] || '').trim();
const version = rawArg.replace(/^v/, '');

if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error('用法: npm run release <版本号>，例如: npm run release 0.1.2');
  process.exit(1);
}

const tag = `v${version}`;
const files = [
  'package.json',
  'src-tauri/tauri.conf.json',
  'src-tauri/Cargo.toml',
];

function git(args, options = {}) {
  return execFileSync('git', args, { stdio: 'inherit', ...options });
}

function gitQuiet(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

// 1. 确保暂存区干净，避免把未审批的业务改动混入发版提交
try {
  execFileSync('git', ['diff', '--cached', '--quiet'], { stdio: 'ignore' });
} catch {
  console.error('错误：暂存区已有未提交的改动，请先完成业务代码的 git commit 后再发版。');
  process.exit(1);
}

// 2. 确保本地不存在同名 tag
if (gitQuiet(['tag', '-l', tag]) === tag) {
  console.error(`错误：本地已存在 tag ${tag}，请先确认版本号或删除旧 tag。`);
  process.exit(1);
}

// 3. 更新三个文件中的版本号（保留原有换行符）
function updateJsonVersion(relPath) {
  const fullPath = resolve(relPath);
  const raw = readFileSync(fullPath, 'utf8');
  const next = raw.replace(/("version"\s*:\s*)"[^"]+"/, `$1"${version}"`);
  if (raw === next) {
    throw new Error(`未在 ${relPath} 中找到 version 字段`);
  }
  writeFileSync(fullPath, next, 'utf8');
}

function updateCargoVersion(relPath) {
  const fullPath = resolve(relPath);
  const raw = readFileSync(fullPath, 'utf8');
  const next = raw.replace(
    /(\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m,
    `$1"${version}"`
  );
  if (raw === next) {
    throw new Error(`未在 ${relPath} 的 [package] 中找到 version 字段`);
  }
  writeFileSync(fullPath, next, 'utf8');
}

console.log(`正在更新版本号至 ${version}...`);
updateJsonVersion('package.json');
updateJsonVersion('src-tauri/tauri.conf.json');
updateCargoVersion('src-tauri/Cargo.toml');

// 4. 仅提交这三个版本文件，打 tag 并推送
git(['add', ...files]);
git(['commit', '-m', `chore: 版本号更新至 ${version}`]);
git(['tag', tag]);
git(['push']);
git(['push', 'origin', tag]);

console.log(`\n发布完成：${tag} 已推送，GitHub Actions 将自动构建。`);
