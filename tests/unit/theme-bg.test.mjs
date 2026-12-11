import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  REM_THEME,
  DAY_SCENES,
  NIGHT_SCENES,
  DAY_FRONTISPIECE_SCENES,
  NIGHT_FRONTISPIECE_SCENES,
  ALL_SCENES,
  getDayScene,
  getNightScene,
} from '../../src/config/theme-bg.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const VALID_PARTICLE_TONES = new Set(['petal', 'sakura', 'frost', 'rose', 'moon', 'snow']);
const VALID_BOOKPLATE_STYLES = new Set(['multiply-paper', 'feathered-plate', 'cutout-stand']);

function assertPublicAssetExists(webPath, label) {
  assert.equal(typeof webPath, 'string', `${label} 应为字符串路径`);
  assert.ok(webPath.startsWith('/images/bg/'), `${label} 应位于 /images/bg/ 下，实际：${webPath}`);
  const absPath = path.join(PUBLIC_DIR, webPath.replace(/^\/+/, ''));
  assert.ok(fs.existsSync(absPath), `${label} 对应磁盘文件不存在：${absPath}`);
  const stat = fs.statSync(absPath);
  assert.ok(stat.isFile() && stat.size > 0, `${label} 文件为空或非常规文件：${absPath}`);
}

describe('theme-bg.ts 昼夜双画册配置完整性单测', () => {
  it('昼夜画册非空、ID 全局唯一且分组关系正确', () => {
    assert.ok(DAY_SCENES.length > 0, 'DAY_SCENES 不应为空');
    assert.ok(NIGHT_SCENES.length > 0, 'NIGHT_SCENES 不应为空');
    assert.equal(ALL_SCENES.length, DAY_SCENES.length + NIGHT_SCENES.length);

    const seenIds = new Set();
    for (const scene of ALL_SCENES) {
      assert.ok(scene.id && typeof scene.id === 'string', '场景 ID 不能为空');
      assert.ok(!seenIds.has(scene.id), `发现重复的场景 ID：${scene.id}`);
      seenIds.add(scene.id);
    }

    for (const s of DAY_SCENES) {
      assert.equal(s.album, 'day', `昼间场景 ${s.id} 的 album 应为 day`);
    }
    for (const s of NIGHT_SCENES) {
      assert.equal(s.album, 'night', `夜间场景 ${s.id} 的 album 应为 night`);
    }

    assert.deepEqual(
      DAY_FRONTISPIECE_SCENES.map((s) => s.id),
      DAY_SCENES.filter((s) => !s.bookplateOnly).map((s) => s.id)
    );
    assert.deepEqual(
      NIGHT_FRONTISPIECE_SCENES.map((s) => s.id),
      NIGHT_SCENES.filter((s) => !s.bookplateOnly).map((s) => s.id)
    );
  });

  it('REM_THEME.defaults、storageKeys 与 bookplateOpacity 全部合法', () => {
    const { defaults, storageKeys, bookplateOpacity, particles } = REM_THEME;

    assert.ok(['frontispiece', 'bookplate'].includes(defaults.style));
    assert.ok(['live', 'still'].includes(defaults.motion));
    assert.ok(['airy', 'comfort'].includes(defaults.clarity));
    assert.ok(['clear', 'subtle'].includes(defaults.density));

    assert.ok(
      DAY_SCENES.some((s) => s.id === defaults.dayScene),
      `默认昼间场景 ${defaults.dayScene} 必须存在于 DAY_SCENES`
    );
    assert.ok(
      DAY_FRONTISPIECE_SCENES.some((s) => s.id === defaults.fallbackDayFrontispiece),
      `昼间回退开屏场景 ${defaults.fallbackDayFrontispiece} 必须存在于 DAY_FRONTISPIECE_SCENES`
    );
    assert.ok(
      NIGHT_FRONTISPIECE_SCENES.some((s) => s.id === defaults.nightScene),
      `默认夜间场景 ${defaults.nightScene} 必须存在于 NIGHT_FRONTISPIECE_SCENES`
    );

    const keyValues = Object.values(storageKeys);
    assert.equal(new Set(keyValues).size, keyValues.length, 'storageKeys 不应有重复键名');
    for (const v of keyValues) {
      assert.ok(typeof v === 'string' && v.trim().length > 0);
    }

    for (const mode of ['light', 'dark']) {
      const { subtle, clear } = bookplateOpacity[mode];
      assert.ok(subtle > 0 && subtle <= 1, `${mode}.subtle 应在 (0, 1]`);
      assert.ok(clear > 0 && clear <= 1, `${mode}.clear 应在 (0, 1]`);
      assert.ok(subtle < clear, `${mode}.subtle 应小于 clear`);
    }

    assert.ok(particles.desktopCount > 0 && particles.mobileCount > 0);
    assert.ok(particles.iceMotesCount > 0);
  });

  it('每个场景元数据完整且引用的静图 / WebM / MP4 / Poster 文件在 public/ 中真实存在', () => {
    for (const scene of ALL_SCENES) {
      const tag = `场景 [${scene.id}]`;
      for (const field of ['label', 'title', 'plateNo', 'credit', 'caption', 'platePos', 'cornerPos']) {
        assert.ok(
          typeof scene[field] === 'string' && scene[field].trim().length > 0,
          `${tag} 缺少非空字段 ${field}`
        );
      }

      assert.ok(
        scene.frontispiecePos &&
          scene.frontispiecePos.desktop.trim().length > 0 &&
          scene.frontispiecePos.mobile.trim().length > 0,
        `${tag} 缺少完整的 frontispiecePos`
      );
      if (scene.frontispieceVideoPos) {
        assert.ok(
          scene.frontispieceVideoPos.desktop.trim().length > 0 &&
            scene.frontispieceVideoPos.mobile.trim().length > 0,
          `${tag} 的 frontispieceVideoPos 不完整`
        );
      }

      assert.ok(VALID_PARTICLE_TONES.has(scene.particleTone), `${tag} particleTone 非法：${scene.particleTone}`);
      assert.ok(VALID_BOOKPLATE_STYLES.has(scene.bookplateStyle), `${tag} bookplateStyle 非法：${scene.bookplateStyle}`);

      assertPublicAssetExists(scene.staticSrc, `${tag}.staticSrc`);

      if (scene.hasLiveVideo) {
        assert.ok(scene.liveVideoSrc?.endsWith('.webm'), `${tag} 开启动态视频必须配置 .webm 源`);
        assert.ok(scene.liveVideoMp4Src?.endsWith('.mp4'), `${tag} 开启动态视频必须配置 Safari H.264 .mp4 源`);
        assert.ok(scene.livePosterSrc, `${tag} 开启动态视频必须配置 livePosterSrc`);
        assert.ok(scene.liveCaption && scene.liveCaption.trim().length > 0, `${tag} 应配置 liveCaption`);

        assertPublicAssetExists(scene.liveVideoSrc, `${tag}.liveVideoSrc`);
        assertPublicAssetExists(scene.liveVideoMp4Src, `${tag}.liveVideoMp4Src`);
        assertPublicAssetExists(scene.livePosterSrc, `${tag}.livePosterSrc`);
      } else {
        assert.equal(scene.liveVideoSrc, undefined, `${tag} 未开启动态视频不应残留 liveVideoSrc`);
        assert.equal(scene.liveVideoMp4Src, undefined, `${tag} 未开启动态视频不应残留 liveVideoMp4Src`);
      }
    }

    // 纸纹底图也必须存在
    const paperGrain = path.join(PUBLIC_DIR, 'images/paper-grain.webp');
    assert.ok(fs.existsSync(paperGrain) && fs.statSync(paperGrain).size > 0, 'paper-grain.webp 应存在');
  });

  it('getDayScene / getNightScene 精确查找与安全回退行为正确', () => {
    assert.equal(getDayScene('sakura').id, 'sakura');
    assert.equal(getNightScene('winter').id, 'winter');
    assert.equal(getDayScene(/** @type {any} */ ('__unknown__')).id, DAY_SCENES[0].id);
    assert.equal(getNightScene(/** @type {any} */ ('__unknown__')).id, NIGHT_SCENES[0].id);
  });
});
