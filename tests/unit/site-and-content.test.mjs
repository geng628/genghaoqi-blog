import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { SITE, NAV_ITEMS, SERIES_MAP, getSeriesMeta } from '../../src/config/site.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

const VALID_ACCENTS = new Set(['terracotta', 'sage', 'indigo']);

/**
 * 从 Nginx 配置文件提取各 location 块的 Cache-Control 策略值
 */
function parseNginxCacheControlMap(confText) {
  const withoutComments = confText
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*#.*$/, ''))
    .join('\n');
  const map = new Map();
  const blockRe = /\blocation\s+([^{]+?)\s*\{([\s\S]*?)\}/g;
  for (const match of withoutComments.matchAll(blockRe)) {
    const loc = match[1].trim().replace(/\s+/g, ' ');
    const body = match[2];
    const ccMatch = /add_header\s+Cache-Control\s+"([^"]+)"/i.exec(body);
    if (ccMatch) {
      map.set(loc, ccMatch[1].trim());
    }
  }
  return map;
}

/**
 * 从 apply-nginx-perf.sh 提取每个检查目标的 Cache-Control 断言规则
 */
function parseScriptCacheControlAssertions(scriptText) {
  const map = new Map();
  const re =
    /assert_header\s+"([^"]+)"\s+"[^"]+"\s+'\^cache-control:\[\[:space:\]\]\*([^']+)'/g;
  for (const match of scriptText.matchAll(re)) {
    map.set(match[1].trim(), match[2].trim());
  }
  return map;
}

describe('site.ts 配置与 Nginx 部署校验脚本同步守卫', () => {
  it('SITE 与 NAV_ITEMS 结构合法且包含全部 5 个核心顶栏入口', () => {
    assert.ok(SITE.title && SITE.description && SITE.locale);
    assert.match(SITE.url, /^https:\/\/[^/]+$/);

    assert.equal(NAV_ITEMS.length, 5);
    const hrefs = NAV_ITEMS.map((item) => item.href);
    const labels = NAV_ITEMS.map((item) => item.label);
    assert.equal(new Set(hrefs).size, hrefs.length, 'NAV_ITEMS href 不能重复');
    assert.equal(new Set(labels).size, labels.length, 'NAV_ITEMS label 不能重复');

    for (const required of ['/', '/posts/', '/series/', '/works/', '/tags/']) {
      assert.ok(hrefs.includes(required), `NAV_ITEMS 必须包含入口 ${required}`);
    }
    for (const item of NAV_ITEMS) {
      assert.ok(item.href.startsWith('/') && item.href.endsWith('/'), `导航路径应以 / 开头和结尾：${item.href}`);
      assert.ok(item.label.trim().length > 0);
    }
  });

  it('SERIES_MAP 元数据完整且 getSeriesMeta 行为正确', () => {
    const entries = Object.entries(SERIES_MAP);
    assert.ok(entries.length >= 2, 'SERIES_MAP 应至少包含 2 个专栏');

    for (const [key, meta] of entries) {
      assert.equal(meta.id, key, `专栏键名 ${key} 必须与 meta.id 一致`);
      assert.ok(meta.title.trim().length > 0);
      assert.ok(meta.shortTitle.trim().length > 0);
      assert.ok(meta.badge.trim().length > 0);
      assert.ok(meta.description.trim().length > 0);
      assert.ok(VALID_ACCENTS.has(meta.accent), `专栏 ${key} accent 非法：${meta.accent}`);
      assert.deepEqual(getSeriesMeta(key), meta);
    }

    assert.equal(getSeriesMeta('non-existent-series'), undefined);
  });

  it('ops/nginx-genghaoqi.conf 与 ops/apply-nginx-perf.sh 全部缓存头断言严格同步（防漂移）', () => {
    const confPath = path.join(ROOT_DIR, 'ops/nginx-genghaoqi.conf');
    const scriptPath = path.join(ROOT_DIR, 'ops/apply-nginx-perf.sh');

    const confText = fs.readFileSync(confPath, 'utf8');
    const scriptText = fs.readFileSync(scriptPath, 'utf8');

    // 验证关键端口与 HTTP/2 拓扑约束未被误改
    assert.match(confText, /\blisten\s+8443\s+ssl;/, 'HTTPS server 必须监听 8443（避免与 443 stream SNI 冲突）');
    assert.match(confText, /\bhttp2\s+on;/, '必须启用现代 http2 on; 语法');
    assert.match(confText, /\bport_in_redirect\s+off;/, '必须开启 port_in_redirect off 避免泄露 :8443');

    const nginxMap = parseNginxCacheControlMap(confText);
    const scriptMap = parseScriptCacheControlAssertions(scriptText);

    // 核心 location 与校验脚本目标一一映射对齐
    const pairs = [
      { nginxLoc: '/', scriptTarget: '/' },
      { nginxLoc: '~* \\.html$', scriptTarget: '/' },
      { nginxLoc: '= /search-index.json', scriptTarget: '/search-index.json' },
      { nginxLoc: '= /index.xml', scriptTarget: '/index.xml' },
      { nginxLoc: '= /robots.txt', scriptTarget: '/robots.txt' },
      { nginxLoc: '= /404.html', scriptTarget: '/404' },
      { nginxLoc: '^~ /_astro/', scriptTarget: '$CSS_REL_PATH' },
      { nginxLoc: '^~ /fonts/', scriptTarget: '$FONT_REL_PATH' },
      { nginxLoc: '^~ /images/bg/', scriptTarget: '$BG_REL_PATH' },
      { nginxLoc: '= /images/paper-grain.webp', scriptTarget: '/images/paper-grain.webp' },
    ];

    for (const { nginxLoc, scriptTarget } of pairs) {
      const confPolicy = nginxMap.get(nginxLoc);
      const scriptExpected = scriptMap.get(scriptTarget);
      assert.ok(confPolicy, `nginx-genghaoqi.conf 缺少 location "${nginxLoc}" 的 Cache-Control`);
      assert.ok(scriptExpected, `apply-nginx-perf.sh 缺少目标 "${scriptTarget}" 的 Cache-Control 断言`);
      assert.equal(
        scriptExpected,
        confPolicy,
        `Cache-Control 漂移！nginx location "${nginxLoc}"="${confPolicy}"，但 apply-nginx-perf.sh 对 "${scriptTarget}" 断言 "${scriptExpected}"`
      );
    }

    // 校验 apply-nginx-perf.sh 语法零错误
    execFileSync('bash', ['-n', scriptPath], { stdio: 'pipe' });
  });
});
