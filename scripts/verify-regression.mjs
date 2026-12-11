#!/usr/bin/env node
/**
 * 一键可重复执行的浏览器功能回归与性能门禁脚本（基于 ego-browser nodejs）
 *
 * 用法：
 *   node scripts/verify-regression.mjs                       # 默认验收 http://127.0.0.1:4323/
 *   node scripts/verify-regression.mjs http://127.0.0.1:4323/
 *   VERIFY_BASE_URL=http://127.0.0.1:4323/ npm run test:e2e
 *
 * 覆盖 9 项核心门禁断言，退出前自动调用 task.finish({ keep: [] }) 释放浏览器空间。
 */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const RESULT_START_MARKER = '__VERIFY_REGRESSION_JSON_START__';
const RESULT_END_MARKER = '__VERIFY_REGRESSION_JSON_END__';

function resolveBaseUrl() {
  const cliArg = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const raw = cliArg || process.env.VERIFY_BASE_URL || 'http://127.0.0.1:4323/';
  const parsed = new URL(raw);
  if (!parsed.pathname.endsWith('/')) {
    parsed.pathname += '/';
  }
  return parsed.toString();
}

function buildEgoHarness(baseUrl) {
  const probeUrl = pathToFileURL(path.join(ROOT_DIR, 'tests/e2e/probe-source.mjs')).href;
  const shellSuiteUrl = pathToFileURL(path.join(ROOT_DIR, 'tests/e2e/shell-and-nav.mjs')).href;
  const articleSuiteUrl = pathToFileURL(
    path.join(ROOT_DIR, 'tests/e2e/article-and-interactions.mjs')
  ).href;

  return `
const BASE_URL = ${JSON.stringify(baseUrl)};
const RESULT_START = ${JSON.stringify(RESULT_START_MARKER)};
const RESULT_END = ${JSON.stringify(RESULT_END_MARKER)};

const { PROBE_SOURCE } = await import(${JSON.stringify(probeUrl)});
const { runShellAndNavSuite } = await import(${JSON.stringify(shellSuiteUrl)});
const { runArticleAndInteractionsSuite } = await import(${JSON.stringify(articleSuiteUrl)});

const results = [];
function record(id, name, passed, detail) {
  results.push({ id, name, passed: Boolean(passed), detail });
}

let task = null;
let fatalError = null;

try {
  task = await taskSpace("blog regression gate " + Date.now());
  const page = task.page("p1");

  await page.cdp("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: PROBE_SOURCE });

  await page.goto(BASE_URL, { waitUntil: "load" });
  await page.evaluate(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.reload({ waitUntil: "load" });

  await page.waitForFunction(
    () => Boolean(window.__instantRouter && window.__instantRouter.getCacheSize() >= 4),
    undefined,
    { timeout: 8000 }
  );
  await page.evaluate(() => (document.fonts ? document.fonts.ready : Promise.resolve()));
  await page
    .waitForFunction(
      () => {
        const v = document.querySelector(
          '#rem-fullscreen-backdrop .backdrop-scene.is-active video[data-fs-video]'
        );
        return Boolean(v && v.readyState >= 2 && !v.paused && v.currentTime > 0);
      },
      undefined,
      { timeout: 6000 }
    )
    .catch(() => {});
  await page.waitForTimeout(250);

  await runShellAndNavSuite(page, record);
  await runArticleAndInteractionsSuite(page, record);

  const finalErrors = await page.evaluate(() => ({
    consoleErrors: window.__regProbe.consoleErrors.slice(),
    pageErrors: window.__regProbe.pageErrors.slice(),
  }));
  record(
    1,
    '全链路 0 console.error、0 uncaught pageerror',
    finalErrors.consoleErrors.length === 0 && finalErrors.pageErrors.length === 0,
    finalErrors
  );
} catch (err) {
  fatalError = err && err.stack ? err.stack : String(err);
} finally {
  if (task) {
    try {
      await task.finish({ keep: [] });
    } catch (finishErr) {
      if (!fatalError) {
        fatalError =
          'task.finish failed: ' +
          (finishErr && finishErr.message ? finishErr.message : String(finishErr));
      }
    }
  }
}

results.sort((a, b) => a.id - b.id);
console.log(RESULT_START);
console.log(JSON.stringify({ baseUrl: BASE_URL, fatalError, results }));
console.log(RESULT_END);
`;
}

function main() {
  let baseUrl;
  try {
    baseUrl = resolveBaseUrl();
  } catch (err) {
    console.error(`[FAIL] 目标 URL 非法：${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }

  console.log('=== 浏览器回归与性能门禁（ego-browser）===');
  console.log(`目标地址：${baseUrl}`);

  const proc = spawnSync('ego-browser', ['nodejs'], {
    input: buildEgoHarness(baseUrl),
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });

  if (proc.error) {
    console.error(`[FAIL] 启动 ego-browser 失败：${proc.error.message}`);
    process.exit(1);
  }

  const combined = `${proc.stdout || ''}\n${proc.stderr || ''}`;
  const startIdx = combined.indexOf(RESULT_START_MARKER);
  const endIdx = combined.indexOf(RESULT_END_MARKER, startIdx + RESULT_START_MARKER.length);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    console.error('[FAIL] 未收到 ego-browser 结构化回归输出！');
    if (proc.stdout?.trim()) console.error('--- stdout ---\n' + proc.stdout.trim());
    if (proc.stderr?.trim()) console.error('--- stderr ---\n' + proc.stderr.trim());
    process.exit(1);
  }

  const rawJson = combined.slice(startIdx + RESULT_START_MARKER.length, endIdx).trim();
  const payload = JSON.parse(rawJson);

  console.log('');
  let failCount = 0;
  for (const item of payload.results) {
    const tag = item.passed ? '[PASS]' : '[FAIL]';
    console.log(`${tag} 断言 ${item.id}：${item.name}`);
    if (!item.passed) {
      failCount += 1;
      console.log(`       详情：${JSON.stringify(item.detail)}`);
    }
  }

  if (payload.fatalError) {
    failCount += 1;
    console.error(`\n[FATAL] 脚本运行期间发生异常：\n${payload.fatalError}`);
  }

  const expectedCount = 9;
  if (payload.results.length !== expectedCount) {
    failCount += 1;
    console.error(
      `\n[FAIL] 断言执行数量不足：预期 ${expectedCount} 项，实际 ${payload.results.length} 项`
    );
  }

  const passCount = payload.results.filter((r) => r.passed).length;
  console.log('');
  console.log(`汇总：${passCount}/${expectedCount} PASS，${failCount} 项失败。`);

  if (failCount > 0 || proc.status !== 0) {
    if (proc.status !== 0) {
      console.error(`[FAIL] ego-browser 进程退出码非零：${proc.status}`);
    }
    process.exit(1);
  }

  console.log('全部 9 项浏览器回归与性能门禁 100% PASS！');
  process.exit(0);
}

main();
