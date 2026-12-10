import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SOURCE_DIR = process.env.BLOG_CONTENT_DIR || path.join(os.homedir(), 'blog-content');
const TARGET_DIR = path.join(PROJECT_ROOT, 'src', 'content', 'notes');

const IGNORED_NAMES = new Set(['.git', '.gitignore', '.DS_Store', 'publish.sh', 'node_modules']);
const ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);

function formatLocalIso(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(absMin / 60))}:${pad(absMin % 60)}`;
}

function hasFrontmatter(raw) {
  return /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.test(raw);
}

function inferTitle(raw, filePath) {
  const h1Match = raw.match(/^#\s+(.+)$/m);
  if (h1Match) return h1Match[1].trim();
  const base = path.basename(filePath, path.extname(filePath));
  if (base.toLowerCase() === 'index') {
    return path.basename(path.dirname(filePath));
  }
  return base;
}

function escapeYamlString(str) {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function writeIfChanged(dstPath, nextContent) {
  if (fs.existsSync(dstPath)) {
    const prevContent = fs.readFileSync(dstPath, 'utf8');
    if (prevContent === nextContent) return false;
  }
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.writeFileSync(dstPath, nextContent, 'utf8');
  return true;
}

function copyAssetIfChanged(srcPath, dstPath) {
  const srcStat = fs.statSync(srcPath);
  if (fs.existsSync(dstPath)) {
    const dstStat = fs.statSync(dstPath);
    if (dstStat.size === srcStat.size && Math.abs(dstStat.mtimeMs - srcStat.mtimeMs) < 1000) {
      return false;
    }
  }
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.copyFileSync(srcPath, dstPath);
  fs.utimesSync(dstPath, srcStat.atime, srcStat.mtime);
  return true;
}

function walkAndSync(srcDir, dstDir, expectedFiles, stats) {
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name) || entry.name.startsWith('.')) continue;

    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);

    if (entry.isDirectory()) {
      walkAndSync(srcPath, dstPath, expectedFiles, stats);
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (ext === '.md' || ext === '.mdx') {
      if (entry.name.toLowerCase() === '_index.md') {
        stats.skippedIndex += 1;
        continue;
      }

      const raw = fs.readFileSync(srcPath, 'utf8');
      if (raw.trim().length === 0) {
        stats.skippedEmpty.push(path.relative(SOURCE_DIR, srcPath));
        continue;
      }

      let finalContent = raw;
      if (!hasFrontmatter(raw)) {
        const fileStat = fs.statSync(srcPath);
        const fallbackTitle = inferTitle(raw, srcPath);
        const fallbackDate = formatLocalIso(fileStat.mtime);
        finalContent = [
          '---',
          `title: "${escapeYamlString(fallbackTitle)}"`,
          `date: ${fallbackDate}`,
          'draft: true',
          'tags: []',
          '---',
          '',
          raw,
        ].join('\n');
        stats.synthesized.push(path.relative(SOURCE_DIR, srcPath));
      }

      expectedFiles.add(dstPath);
      if (writeIfChanged(dstPath, finalContent)) stats.updated += 1;
      stats.notes += 1;
    } else if (ASSET_EXTS.has(ext)) {
      expectedFiles.add(dstPath);
      if (copyAssetIfChanged(srcPath, dstPath)) stats.updated += 1;
      stats.assets += 1;
    }
  }
}

function pruneStale(dir, expectedFiles, stats) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      pruneStale(fullPath, expectedFiles, stats);
      if (fs.readdirSync(fullPath).length === 0) {
        fs.rmdirSync(fullPath);
      }
    } else if (!expectedFiles.has(fullPath)) {
      fs.unlinkSync(fullPath);
      stats.removed += 1;
    }
  }
}

export function syncContent({ quiet = false } = {}) {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Blog content directory not found: ${SOURCE_DIR}`);
  }

  fs.mkdirSync(TARGET_DIR, { recursive: true });

  const expectedFiles = new Set();
  const stats = {
    notes: 0,
    assets: 0,
    updated: 0,
    removed: 0,
    skippedIndex: 0,
    skippedEmpty: [],
    synthesized: [],
  };

  walkAndSync(SOURCE_DIR, TARGET_DIR, expectedFiles, stats);
  pruneStale(TARGET_DIR, expectedFiles, stats);

  if (!quiet) {
    console.log(
      `[sync-content] synced ${stats.notes} notes & ${stats.assets} assets (${stats.updated} updated, ${stats.removed} removed)`
    );
    if (stats.skippedEmpty.length > 0) {
      console.log(`[sync-content] skipped empty files: ${stats.skippedEmpty.join(', ')}`);
    }
    if (stats.synthesized.length > 0) {
      console.log(`[sync-content] synthesized draft frontmatter (excluded in prod build): ${stats.synthesized.join(', ')}`);
    }
  }

  return stats;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  syncContent();
}
