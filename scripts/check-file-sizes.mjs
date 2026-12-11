#!/usr/bin/env node
/**
 * 源码单文件体量检查脚本（架构局部性与防代码膨胀守卫）
 *
 * 默认检查 `src/` 下所有非内容源码文件（排除 `src/content/`），确认每文件行数 <= 450。
 *
 * 用法：
 *   node scripts/check-file-sizes.mjs              # 严格模式：超过 450 行返回非零退出码
 *   node scripts/check-file-sizes.mjs --max=450    # 自定义阈值
 *   node scripts/check-file-sizes.mjs --report-only # 仅输出统计报告（退出码恒为 0）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');
export const DEFAULT_MAX_LINES = 450;

const SOURCE_EXT_RE = /\.(?:astro|ts|tsx|js|mjs|cjs|css|scss)$/i;

function walkSrcFiles(dir, rootDir, out) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const absPath = path.join(dir, entry.name);
    const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (relPath === 'src/content' || relPath.startsWith('src/content/')) {
        continue;
      }
      walkSrcFiles(absPath, rootDir, out);
    } else if (entry.isFile() && SOURCE_EXT_RE.test(entry.name)) {
      const content = fs.readFileSync(absPath, 'utf8');
      const lines =
        content.length === 0 ? 0 : content.replace(/\r?\n$/, '').split(/\r?\n/).length;
      out.push({ relPath, absPath, lines });
    }
  }
}

export function analyzeSrcFileSizes({
  rootDir = DEFAULT_ROOT_DIR,
  maxLines = DEFAULT_MAX_LINES,
} = {}) {
  const srcDir = path.join(rootDir, 'src');
  const files = [];
  walkSrcFiles(srcDir, rootDir, files);
  files.sort((a, b) => b.lines - a.lines || a.relPath.localeCompare(b.relPath));

  const totalLines = files.reduce((sum, item) => sum + item.lines, 0);
  const violations = files.filter((item) => item.lines > maxLines);
  const maxFile = files[0] ?? null;

  return {
    rootDir,
    maxLines,
    totalFiles: files.length,
    totalLines,
    maxFile,
    files,
    violations,
  };
}

function parseArgs(argv) {
  let maxLines = DEFAULT_MAX_LINES;
  let reportOnly = false;
  for (const arg of argv) {
    if (arg === '--report-only') {
      reportOnly = true;
    } else if (arg.startsWith('--max=')) {
      const parsed = Number.parseInt(arg.slice('--max='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        maxLines = parsed;
      }
    }
  }
  return { maxLines, reportOnly };
}

function runCli() {
  const { maxLines, reportOnly } = parseArgs(process.argv.slice(2));
  const report = analyzeSrcFileSizes({ maxLines });

  console.log('=== 源码单文件体量报告（src/，不含 src/content/）===');
  console.log(
    `文件总数：${report.totalFiles} ｜ 总行数：${report.totalLines} ｜ 红线阈值：<= ${report.maxLines} 行`
  );
  console.log('');
  console.log('Top 10 最大文件：');
  for (const item of report.files.slice(0, 10)) {
    const flag = item.lines > report.maxLines ? ' [超标]' : '';
    console.log(`  ${String(item.lines).padStart(5, ' ')} 行  ${item.relPath}${flag}`);
  }
  console.log('');

  if (report.violations.length === 0) {
    console.log(`[PASS] 全部 ${report.totalFiles} 个源码文件均 <= ${report.maxLines} 行！`);
    process.exit(0);
  }

  const label = reportOnly ? '[WARN]' : '[FAIL]';
  console.log(
    `${label} 发现 ${report.violations.length} 个文件超过 ${report.maxLines} 行红线：`
  );
  for (const item of report.violations) {
    console.log(
      `  - ${item.relPath}：${item.lines} 行（超出 +${item.lines - report.maxLines} 行）`
    );
  }
  process.exit(reportOnly ? 0 : 1);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  runCli();
}
