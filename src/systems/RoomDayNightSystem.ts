/**
 * 房屋昼夜光照与氛围系统（ShopScene 专用）
 *
 * 架构（零美术重绘、全平台兼容）：
 * 1. 外景夜空层（挂在 _backgroundLayer 内、房壳之后）：
 *    - 顶部柔和深蓝暮色渐变 + 柔和弯月 + 闪烁星点，确保星星只出现在屋外天空，绝不穿过室内墙壁。
 * 2. 房间动态光图层（挂在 ShopScene.container、紧邻 _roomContainer 之上、所有 HUD 之下，zIndex = -400）：
 *    - 使用低分辨率 `256×512` `PIXI.RenderTexture`（`BLEND_MODES.MULTIPLY`）铺满整个可见视口（无接缝边缘）：
 *      - 底色由白 `0xffffff` 平滑插值至温馨童话夜色 `0x5d6ca2`（绝不死黑，无灯房间也清晰耐看）。
 *      - 房间内每个处于发光态的灯具 / 壁炉 / 夜景窗，在光图内以 `BLEND_MODES.ADD` 刷出柔和径向暖光池，
 *        真实照亮周围地板、墙壁、邻近家具与店主。
 *    - 顶部叠加层（`BLEND_MODES.ADD`）在每个灯罩 / 火膛 / 窗框位置绘制柔和光晕与轻柔摇曳呼吸，
 *      让发光家具在星夜下通透迷人。
 * 3. 安全兜底：
 *    - 若个别平台（如低端/受限 WebGL FBO）创建或渲染 RenderTexture 失败，自动平滑降级为
 *      全屏暮色滤层 + 径向 `ADD` 暖光晕，保证永不报错、永不黑屏。
 */

import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { PersistService } from '@/core/PersistService';
import { RoomLayoutManager } from '@/managers/RoomLayoutManager';
import { resolveFurnitureLightEmit, type ResolvedFurnitureLight } from '@/config/RoomLightingConfig';

export type RoomTimeMode = 'day' | 'night';

const STORAGE_KEY = 'huahua_room_time_mode_v1';

/** 低分辨率光图（平滑径向光照用 256×512 已极细腻，单次渲染 <0.3ms） */
const LIGHTMAP_W = 256;
const LIGHTMAP_H = 512;

/** 径向柔光贴图边长 */
const RADIAL_TEX_SIZE = 128;

/** 昼夜过渡时长（秒） */
const TRANSITION_DURATION = 0.58;

/** 完整夜晚下的柔和环境光 RGB（童话靛蓝紫，约 45% 明度，确保无灯也能看清细节） */
const NIGHT_AMBIENT_R = 94;
const NIGHT_AMBIENT_G = 108;
const NIGHT_AMBIENT_B = 164;

interface ActiveLightSource {
  key: string;
  /** 屏幕设计坐标下的光源中心 */
  sx: number;
  sy: number;
  /** 屏幕设计坐标下的照亮半径 */
  radius: number;
  color: number;
  intensity: number;
  flicker: boolean;
  haloScale: number;
  phase: number;
}

interface StarDot {
  g: PIXI.Graphics;
  baseAlpha: number;
  speed: number;
  phase: number;
  rx: number;
  ry: number;
}

interface FireflyDot {
  g: PIXI.Graphics;
  rx: number;
  ry: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
}

function rgbToHex(r: number, g: number, b: number): number {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return (cr << 16) | (cg << 8) | cb;
}

function lerpColor(c0: number, c1: number, t: number): number {
  const r0 = (c0 >> 16) & 0xff;
  const g0 = (c0 >> 8) & 0xff;
  const b0 = c0 & 0xff;
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  return rgbToHex(
    r0 + (r1 - r0) * t,
    g0 + (g1 - g0) * t,
    b0 + (b1 - b0) * t,
  );
}

function hashPhase(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 6283) / 1000;
}

export class RoomDayNightSystem {
  private _mode: RoomTimeMode = 'day';
  private _nightFactor = 0;
  private _targetNightFactor = 0;
  private _elapsed = 0;

  private _sceneContainer: PIXI.Container | null = null;
  private _roomContainer: PIXI.Container | null = null;
  private _bgLayer: PIXI.Container | null = null;

  /** 挂在 _backgroundLayer 内的夜空暮色 + 弯月 + 星星层（房壳之后） */
  private _bgSkyRoot: PIXI.Container | null = null;
  private _stars: StarDot[] = [];
  private _fireflies: FireflyDot[] = [];

  /** 挂在 ShopScene.container 内的光照总容器（紧邻 _roomContainer 之上，低于全部 HUD） */
  private _overlayRoot: PIXI.Container | null = null;
  private _lightmapSprite: PIXI.Sprite | null = null;
  private _fallbackWash: PIXI.Graphics | null = null;
  private _haloLayer: PIXI.Container | null = null;

  /** Lightmap 离屏渲染资源 */
  private _useLightmapRt = true;
  private _lightmapRt: PIXI.RenderTexture | null = null;
  private _lightmapStage: PIXI.Container | null = null;
  private _lightmapAmbientBg: PIXI.Graphics | null = null;
  private _lightmapStampPool: PIXI.Sprite[] = [];
  private _radialTex: PIXI.RenderTexture | null = null;

  /** 顶部光晕精灵池 */
  private _haloPool: PIXI.Sprite[] = [];
  private _corePool: PIXI.Sprite[] = [];
  private _fallbackHaloGfx: PIXI.Graphics | null = null;

  /** 缓存当前有效光源列表与指纹（仅变动时重绘光图，静置 0 额外 FBO 开销） */
  private _activeLights: ActiveLightSource[] = [];
  private _lastFingerprint = '';
  private _forceDirty = true;

  /** 视口尺寸缓存 */
  private _viewLeft = 0;
  private _viewTop = 0;
  private _viewW = 750;
  private _viewH = 1334;

  constructor() {
    this._mode = this._loadSavedMode();
    this._nightFactor = this._mode === 'night' ? 1 : 0;
    this._targetNightFactor = this._nightFactor;
  }

  get mode(): RoomTimeMode {
    return this._mode;
  }

  get isNight(): boolean {
    return this._mode === 'night';
  }

  get nightFactor(): number {
    return this._nightFactor;
  }

  get activeLightCount(): number {
    return this._activeLights.length;
  }

  private _loadSavedMode(): RoomTimeMode {
    try {
      const saved = PersistService.readRaw(STORAGE_KEY);
      if (saved === 'night' || saved === 'day') return saved;
    } catch (_) { /* ignore */ }
    return 'day';
  }

  private _saveMode(mode: RoomTimeMode): void {
    try {
      PersistService.writeRaw(STORAGE_KEY, mode);
    } catch (_) { /* ignore */ }
  }

  /**
   * 挂载到花店场景容器。
   * - `sceneContainer`: `ShopScene.container`（光照覆盖层 zIndex = -400，位于房间 -500 之上、HUD 0 之下）
   * - `roomContainer`: `ShopScene._roomContainer`（扫描发光家具 Sprite 位置与缩放）
   */
  attach(sceneContainer: PIXI.Container, roomContainer: PIXI.Container): void {
    this._sceneContainer = sceneContainer;
    this._roomContainer = roomContainer;

    if (!this._overlayRoot || this._overlayRoot.destroyed) {
      const root = new PIXI.Container();
      root.name = 'room_day_night_overlay';
      root.zIndex = -400;
      root.eventMode = 'none';
      root.interactiveChildren = false;
      this._overlayRoot = root;

      this._initRenderResources();

      if (this._useLightmapRt && this._lightmapRt) {
        const sp = new PIXI.Sprite(this._lightmapRt);
        sp.blendMode = PIXI.BLEND_MODES.MULTIPLY;
        sp.eventMode = 'none';
        this._lightmapSprite = sp;
        root.addChild(sp);
      } else {
        const wash = new PIXI.Graphics();
        wash.eventMode = 'none';
        this._fallbackWash = wash;
        root.addChild(wash);
      }

      const haloLayer = new PIXI.Container();
      haloLayer.eventMode = 'none';
      haloLayer.interactiveChildren = false;
      this._haloLayer = haloLayer;
      root.addChild(haloLayer);

      if (!this._radialTex) {
        const g = new PIXI.Graphics();
        g.blendMode = PIXI.BLEND_MODES.ADD;
        g.eventMode = 'none';
        this._fallbackHaloGfx = g;
        haloLayer.addChild(g);
      }

      sceneContainer.addChild(root);
      sceneContainer.sortChildren();
    } else if (this._overlayRoot.parent !== sceneContainer) {
      sceneContainer.addChild(this._overlayRoot);
      sceneContainer.sortChildren();
    }

    this._syncViewportMetrics();
    this._forceDirty = true;
    this._applyImmediateVisuals();
  }

  /**
   * 挂载/重建外景夜空与星点层（每次 `_buildBackground` 重建 `_backgroundLayer` 后调用）。
   */
  attachBackgroundSky(bgLayer: PIXI.Container, w: number, h: number): void {
    this._bgLayer = bgLayer;
    if (this._bgSkyRoot && !this._bgSkyRoot.destroyed) {
      this._bgSkyRoot.parent?.removeChild(this._bgSkyRoot);
      this._bgSkyRoot.destroy({ children: true });
    }
    this._stars = [];
    this._fireflies = [];

    const sky = new PIXI.Container();
    sky.name = 'room_night_sky_layer';
    sky.eventMode = 'none';
    sky.interactiveChildren = false;

    // 1. 顶部柔和深蓝夜空渐变（仅覆盖上方天空，自然消融到草地）
    const grad = new PIXI.Graphics();
    const bands = 10;
    const maxY = h * 0.68;
    for (let i = 0; i < bands; i++) {
      const y0 = (maxY * i) / bands;
      const y1 = (maxY * (i + 1)) / bands + 1;
      const falloff = 1 - i / bands;
      const alpha = 0.44 * falloff * falloff;
      grad.beginFill(0x0c1438, alpha);
      grad.drawRect(0, y0, w, y1 - y0);
      grad.endFill();
    }
    sky.addChild(grad);

    // 2. 柔和弯月（右上天空，轻柔月晕，不抢主体）
    const moonX = w * 0.80;
    const moonY = Math.max(150, h * 0.145);
    const moonHalo = new PIXI.Graphics();
    for (let i = 5; i >= 1; i--) {
      const r = 18 + i * 16;
      const a = 0.042 * (6 - i) / 5;
      moonHalo.beginFill(0xfff5d6, a);
      moonHalo.drawCircle(moonX, moonY, r);
      moonHalo.endFill();
    }
    sky.addChild(moonHalo);

    const moon = new PIXI.Graphics();
    moon.beginFill(0xfff7dc, 0.88);
    moon.drawCircle(moonX, moonY, 17);
    moon.endFill();
    // 用深夜空色叠出月牙缺口
    moon.beginFill(0x1a2654, 0.92);
    moon.drawCircle(moonX + 7.5, moonY - 3.5, 14.5);
    moon.endFill();
    sky.addChild(moon);

    // 3. 闪烁星点（确定性伪随机分布，避免进出场景乱跳）
    const starCount = 26;
    let seed = 42917;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < starCount; i++) {
      const rx = 0.05 + nextRand() * 0.90;
      const ry = 0.06 + nextRand() * 0.44;
      const isSparkle = i % 4 === 0;
      const radius = isSparkle ? 2.6 + nextRand() * 1.6 : 1.3 + nextRand() * 1.4;
      const tint = i % 5 === 0 ? 0xffe9b5 : i % 3 === 0 ? 0xd9eeff : 0xffffff;
      const g = new PIXI.Graphics();
      if (isSparkle) {
        // 精致四角星芒
        g.beginFill(tint, 0.95);
        g.drawPolygon([
          0, -radius * 2.1,
          radius * 0.48, -radius * 0.48,
          radius * 2.1, 0,
          radius * 0.48, radius * 0.48,
          0, radius * 2.1,
          -radius * 0.48, radius * 0.48,
          -radius * 2.1, 0,
          -radius * 0.48, -radius * 0.48,
        ]);
        g.endFill();
        g.beginFill(tint, 0.24);
        g.drawCircle(0, 0, radius * 2.4);
        g.endFill();
      } else {
        g.beginFill(tint, 0.9);
        g.drawCircle(0, 0, radius);
        g.endFill();
      }
      g.position.set(w * rx, h * ry);
      sky.addChild(g);
      this._stars.push({
        g,
        baseAlpha: 0.45 + nextRand() * 0.5,
        speed: 1.4 + nextRand() * 2.2,
        phase: nextRand() * Math.PI * 2,
        rx,
        ry,
      });
    }

    // 4. 屋外草地边缘柔和萤火微光（低频缓缓漂浮）
    const fireflyCount = 8;
    for (let i = 0; i < fireflyCount; i++) {
      const rx = i < 4 ? (0.04 + nextRand() * 0.16) : (0.80 + nextRand() * 0.16);
      const ry = 0.52 + nextRand() * 0.34;
      const g = new PIXI.Graphics();
      g.beginFill(0xffe89e, 0.28);
      g.drawCircle(0, 0, 7.5);
      g.endFill();
      g.beginFill(0xfff7cf, 0.92);
      g.drawCircle(0, 0, 2.4);
      g.endFill();
      g.position.set(w * rx, h * ry);
      sky.addChild(g);
      this._fireflies.push({
        g,
        rx,
        ry,
        ampX: 8 + nextRand() * 14,
        ampY: 6 + nextRand() * 12,
        speed: 0.6 + nextRand() * 0.7,
        phase: nextRand() * Math.PI * 2,
      });
    }

    sky.alpha = this._nightFactor;
    sky.visible = this._nightFactor > 0.005;
    bgLayer.addChild(sky);
    this._bgSkyRoot = sky;

    this._syncViewportMetrics();
    this._forceDirty = true;
  }

  /** 切换昼夜模式 */
  setMode(mode: RoomTimeMode, animate = true): void {
    this._mode = mode;
    this._targetNightFactor = mode === 'night' ? 1 : 0;
    this._saveMode(mode);
    if (!animate) {
      this._nightFactor = this._targetNightFactor;
    }
    this._forceDirty = true;
    this._applyImmediateVisuals();
  }

  toggle(): RoomTimeMode {
    const next: RoomTimeMode = this._mode === 'night' ? 'day' : 'night';
    this.setMode(next, true);
    return next;
  }

  /** 标记光源变动（家具增删改状态、缩放、切房后调用） */
  markLightsDirty(): void {
    this._forceDirty = true;
  }

  /** 仅用于大地图缩略图抓拍时临时隐藏覆盖层（如有需要） */
  setOverlaySuppressed(suppressed: boolean): void {
    if (this._overlayRoot && !this._overlayRoot.destroyed) {
      this._overlayRoot.visible = !suppressed && this._nightFactor > 0.005;
    }
  }

  /** 每帧更新（由 ShopScene._update 驱动） */
  update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this._elapsed += safeDt;

    // 1. 昼夜系数平滑过渡
    const diff = this._targetNightFactor - this._nightFactor;
    if (Math.abs(diff) > 0.001) {
      const step = safeDt / TRANSITION_DURATION;
      if (Math.abs(diff) <= step) {
        this._nightFactor = this._targetNightFactor;
      } else {
        this._nightFactor += Math.sign(diff) * step;
      }
      this._forceDirty = true;
    }

    const nf = this._nightFactor;
    const isVisible = nf > 0.005;

    // 2. 更新夜空星星与萤火微光
    if (this._bgSkyRoot && !this._bgSkyRoot.destroyed) {
      this._bgSkyRoot.visible = isVisible;
      if (isVisible) {
        this._bgSkyRoot.alpha = nf;
        const t = this._elapsed;
        for (const st of this._stars) {
          const tw = 0.55 + 0.45 * Math.sin(t * st.speed + st.phase);
          st.g.alpha = st.baseAlpha * tw;
        }
        for (const ff of this._fireflies) {
          const pulse = 0.4 + 0.6 * Math.sin(t * ff.speed * 1.9 + ff.phase);
          ff.g.alpha = pulse;
          ff.g.position.set(
            this._viewW * ff.rx + Math.sin(t * ff.speed + ff.phase) * ff.ampX,
            this._viewH * ff.ry + Math.cos(t * ff.speed * 0.8 + ff.phase) * ff.ampY,
          );
        }
      }
    }

    if (!this._overlayRoot || this._overlayRoot.destroyed) return;
    this._overlayRoot.visible = isVisible;
    if (!isVisible) return;

    this._syncViewportMetrics();

    // 3. 收集当前房间所有处于点亮状态的光源并比对变化
    const fingerprint = this._collectActiveLights();
    if (this._forceDirty || fingerprint !== this._lastFingerprint) {
      this._lastFingerprint = fingerprint;
      this._forceDirty = false;
      this._renderLightmap(nf);
      this._syncHaloBaseLayout();
    }

    // 4. 每帧轻量更新顶部 ADD 光晕的柔和摇曳呼吸（无需重绘 RenderTexture）
    this._animateHalos(nf);
  }

  destroy(): void {
    this._stars = [];
    this._fireflies = [];
    this._activeLights = [];

    if (this._bgSkyRoot && !this._bgSkyRoot.destroyed) {
      this._bgSkyRoot.parent?.removeChild(this._bgSkyRoot);
      this._bgSkyRoot.destroy({ children: true });
    }
    this._bgSkyRoot = null;

    if (this._overlayRoot && !this._overlayRoot.destroyed) {
      this._overlayRoot.parent?.removeChild(this._overlayRoot);
      this._overlayRoot.destroy({ children: true });
    }
    this._overlayRoot = null;
    this._lightmapSprite = null;
    this._fallbackWash = null;
    this._haloLayer = null;
    this._fallbackHaloGfx = null;
    this._haloPool = [];
    this._corePool = [];

    if (this._lightmapStage && !this._lightmapStage.destroyed) {
      this._lightmapStage.destroy({ children: true });
    }
    this._lightmapStage = null;
    this._lightmapAmbientBg = null;
    this._lightmapStampPool = [];

    if (this._lightmapRt && !this._lightmapRt.destroyed) {
      this._lightmapRt.destroy(true);
    }
    this._lightmapRt = null;

    if (this._radialTex && !this._radialTex.destroyed) {
      this._radialTex.destroy(true);
    }
    this._radialTex = null;

    this._sceneContainer = null;
    this._roomContainer = null;
    this._bgLayer = null;
  }

  // ─────────────────── 内部实现 ───────────────────

  private _applyImmediateVisuals(): void {
    const isVisible = this._nightFactor > 0.005;
    if (this._bgSkyRoot && !this._bgSkyRoot.destroyed) {
      this._bgSkyRoot.visible = isVisible;
      this._bgSkyRoot.alpha = this._nightFactor;
    }
    if (this._overlayRoot && !this._overlayRoot.destroyed) {
      this._overlayRoot.visible = isVisible;
    }
    if (isVisible) {
      const fp = this._collectActiveLights();
      this._lastFingerprint = fp;
      this._forceDirty = false;
      this._renderLightmap(this._nightFactor);
      this._syncHaloBaseLayout();
      this._animateHalos(this._nightFactor);
    }
  }

  private _syncViewportMetrics(): void {
    const visible = Game.visibleBounds;
    const changed =
      Math.abs(this._viewLeft - visible.left) > 0.5
      || Math.abs(this._viewTop - visible.top) > 0.5
      || Math.abs(this._viewW - visible.width) > 0.5
      || Math.abs(this._viewH - visible.height) > 0.5;

    this._viewLeft = visible.left;
    this._viewTop = visible.top;
    this._viewW = Math.max(1, visible.width);
    this._viewH = Math.max(1, visible.height);

    if (this._lightmapSprite && !this._lightmapSprite.destroyed) {
      this._lightmapSprite.position.set(this._viewLeft, this._viewTop);
      this._lightmapSprite.width = this._viewW;
      this._lightmapSprite.height = this._viewH;
    }
    if (changed) {
      this._forceDirty = true;
    }
  }

  /** 初始化离屏柔光贴图与光图 RenderTexture；若平台不支持 FBO 则自动降级 */
  private _initRenderResources(): void {
    const renderer = Game.app?.renderer as PIXI.Renderer | undefined;
    if (!renderer) {
      this._useLightmapRt = false;
      return;
    }
    try {
      // 1. 烘焙一张 128×128 柔和径向渐变贴图（纯 PIXI.Graphics，不依赖 DOM canvas）
      const half = RADIAL_TEX_SIZE / 2;
      const g = new PIXI.Graphics();
      const rings = 26;
      for (let i = rings; i >= 1; i--) {
        const ratio = i / rings;
        const r = half * ratio;
        // 叠层积分形成平滑径向衰减：中心饱和亮白，边缘柔和归零
        const stepAlpha = Math.pow(1 - ratio, 1.35) * 0.145 + (i === 1 ? 0.35 : 0);
        g.beginFill(0xffffff, Math.min(1, stepAlpha));
        g.drawCircle(half, half, r);
        g.endFill();
      }
      const radialRt = PIXI.RenderTexture.create({
        width: RADIAL_TEX_SIZE,
        height: RADIAL_TEX_SIZE,
        scaleMode: PIXI.SCALE_MODES.LINEAR,
      });
      renderer.render(g, { renderTexture: radialRt, clear: true });
      g.destroy();
      this._radialTex = radialRt;

      // 2. 创建低分辨率光图 RenderTexture（256×512）
      this._lightmapRt = PIXI.RenderTexture.create({
        width: LIGHTMAP_W,
        height: LIGHTMAP_H,
        scaleMode: PIXI.SCALE_MODES.LINEAR,
      });

      this._lightmapStage = new PIXI.Container();
      this._lightmapAmbientBg = new PIXI.Graphics();
      this._lightmapStage.addChild(this._lightmapAmbientBg);
      this._useLightmapRt = true;
    } catch (e) {
      console.warn('[RoomDayNightSystem] RenderTexture 初始化失败，启用轻量兜底光照:', e);
      this._useLightmapRt = false;
      this._lightmapRt?.destroy(true);
      this._lightmapRt = null;
      this._radialTex?.destroy(true);
      this._radialTex = null;
    }
  }

  /** 扫描 _roomContainer 中所有正在展示的发光家具，映射到屏幕设计坐标 */
  private _collectActiveLights(): string {
    this._activeLights.length = 0;
    const room = this._roomContainer;
    if (!room || room.destroyed) return 'empty';

    const rScale = room.scale.x || 1;
    const rPosX = room.position.x;
    const rPosY = room.position.y;
    const rPivotX = room.pivot.x;
    const rPivotY = room.pivot.y;

    // 建 instanceId -> placement 查表，以便实时读到家具交互态（开/关灯、旺火/余烬等）
    const layout = RoomLayoutManager.getLayout();
    const stateByInstance = new Map<string, string | undefined>();
    const scaleByInstance = new Map<string, number>();
    for (let i = 0; i < layout.length; i++) {
      const p = layout[i];
      stateByInstance.set(p.instanceId, p.interactionState);
      scaleByInstance.set(p.instanceId, p.scale ?? 1);
    }

    let fp = `${Math.round(this._nightFactor * 255)}|${Math.round(rPosX)}:${Math.round(rPosY)}:${Math.round(rScale * 1000)}`;

    for (const child of room.children) {
      if (!(child instanceof PIXI.Sprite) || !child.visible || child.alpha <= 0.05) continue;
      const decoId = (child as any)._decoId as string | undefined;
      if (!decoId) continue;

      const instanceId = (child as any)._instanceId as string | undefined;
      const interactionState = instanceId ? stateByInstance.get(instanceId) : undefined;
      const light: ResolvedFurnitureLight | null = resolveFurnitureLightEmit(decoId, interactionState);
      if (!light || light.intensity <= 0.01) continue;

      const spriteW = Math.abs(child.width) || 120;
      const spriteH = Math.abs(child.height) || 120;
      const flipSign = child.scale.x < 0 ? -1 : 1;

      // 房间本地光源坐标
      const localX = child.x + light.offsetX * spriteW * flipSign;
      const localY = child.y + light.offsetY * spriteH;

      // 转换至屏幕设计坐标（与 ShopScene._roomLocalToDesign 完全一致）
      const sx = rPosX + rScale * (localX - rPivotX);
      const sy = rPosY + rScale * (localY - rPivotY);

      const userScale = instanceId ? (scaleByInstance.get(instanceId) ?? 1) : 1;
      const radiusFactor = Math.max(0.65, Math.min(1.65, 0.72 + userScale * 0.28));
      const radius = light.radius * radiusFactor * rScale;

      const key = instanceId ?? `${decoId}_${Math.round(localX)}_${Math.round(localY)}`;
      this._activeLights.push({
        key,
        sx,
        sy,
        radius,
        color: light.color,
        intensity: light.intensity,
        flicker: light.flicker,
        haloScale: light.haloScale,
        phase: hashPhase(key),
      });

      fp += `;${key}:${Math.round(sx)},${Math.round(sy)},${Math.round(radius)},${light.color},${Math.round(light.intensity * 100)}`;
    }

    return fp;
  }

  /** 将环境夜色 + 所有光源光池烘焙进低分 Lightmap RenderTexture（或降级底膜） */
  private _renderLightmap(nf: number): void {
    if (!this._useLightmapRt || !this._lightmapRt || !this._lightmapStage || !this._lightmapAmbientBg || !this._radialTex) {
      this._renderFallbackWash(nf);
      return;
    }

    const renderer = Game.app?.renderer as PIXI.Renderer | undefined;
    if (!renderer) return;

    const ambientHex = rgbToHex(
      255 + (NIGHT_AMBIENT_R - 255) * nf,
      255 + (NIGHT_AMBIENT_G - 255) * nf,
      255 + (NIGHT_AMBIENT_B - 255) * nf,
    );

    const bg = this._lightmapAmbientBg;
    bg.clear();
    bg.beginFill(ambientHex, 1);
    bg.drawRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);
    bg.endFill();

    const scaleX = LIGHTMAP_W / this._viewW;
    const scaleY = LIGHTMAP_H / this._viewH;

    // 复用精灵池在光图上刷出暖光池（ADD 到暗蓝环境上，把灯光照到的地方抬回明亮暖色）
    const lights = this._activeLights;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      let sp = this._lightmapStampPool[i];
      if (!sp) {
        sp = new PIXI.Sprite(this._radialTex);
        sp.anchor.set(0.5);
        sp.blendMode = PIXI.BLEND_MODES.ADD;
        this._lightmapStage.addChild(sp);
        this._lightmapStampPool.push(sp);
      }
      sp.visible = true;
      sp.position.set(
        (l.sx - this._viewLeft) * scaleX,
        (l.sy - this._viewTop) * scaleY,
      );
      sp.width = l.radius * 2.15 * scaleX;
      sp.height = l.radius * 2.15 * scaleY;
      // 略偏暖白的光池，确保照亮后的原家具色相自然不刺眼
      sp.tint = lerpColor(0xffffff, l.color, 0.45);
      sp.alpha = Math.min(0.85, l.intensity * nf * 0.78);
    }
    for (let i = lights.length; i < this._lightmapStampPool.length; i++) {
      this._lightmapStampPool[i].visible = false;
    }

    try {
      renderer.render(this._lightmapStage, { renderTexture: this._lightmapRt, clear: true });
    } catch (e) {
      console.warn('[RoomDayNightSystem] Lightmap 渲染失败，切换降级模式:', e);
      this._useLightmapRt = false;
      if (this._lightmapSprite) this._lightmapSprite.visible = false;
      if (!this._fallbackWash && this._overlayRoot) {
        const wash = new PIXI.Graphics();
        wash.eventMode = 'none';
        this._fallbackWash = wash;
        this._overlayRoot.addChildAt(wash, 0);
      }
      this._renderFallbackWash(nf);
    }
  }

  private _renderFallbackWash(nf: number): void {
    const wash = this._fallbackWash;
    if (!wash || wash.destroyed) return;
    wash.clear();
    wash.beginFill(0x1f2b5e, 0.42 * nf);
    wash.drawRect(this._viewLeft, this._viewTop, this._viewW, this._viewH);
    wash.endFill();
  }

  /** 同步顶部光晕精灵的位置与基础大小 */
  private _syncHaloBaseLayout(): void {
    const layer = this._haloLayer;
    if (!layer || layer.destroyed) return;

    if (!this._radialTex) {
      // 纯 Graphics 兜底光晕
      const g = this._fallbackHaloGfx;
      if (!g) return;
      g.clear();
      const nf = this._nightFactor;
      for (const l of this._activeLights) {
        const r = l.radius * 0.72 * l.haloScale;
        g.beginFill(l.color, 0.055 * l.intensity * nf);
        g.drawCircle(l.sx, l.sy, r);
        g.endFill();
        g.beginFill(l.color, 0.065 * l.intensity * nf);
        g.drawCircle(l.sx, l.sy, r * 0.46);
        g.endFill();
        g.beginFill(0xfff4d6, 0.035 * l.intensity * nf);
        g.drawCircle(l.sx, l.sy, r * 0.22);
        g.endFill();
      }
      return;
    }

    const lights = this._activeLights;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      let halo = this._haloPool[i];
      let core = this._corePool[i];
      if (!halo) {
        halo = new PIXI.Sprite(this._radialTex);
        halo.anchor.set(0.5);
        halo.blendMode = PIXI.BLEND_MODES.ADD;
        halo.eventMode = 'none';
        layer.addChild(halo);
        this._haloPool.push(halo);
      }
      if (!core) {
        core = new PIXI.Sprite(this._radialTex);
        core.anchor.set(0.5);
        core.blendMode = PIXI.BLEND_MODES.ADD;
        core.eventMode = 'none';
        layer.addChild(core);
        this._corePool.push(core);
      }

      halo.visible = true;
      halo.position.set(l.sx, l.sy);
      halo.tint = l.color;

      core.visible = true;
      core.position.set(l.sx, l.sy);
      core.tint = lerpColor(l.color, 0xfff3d1, 0.35);
    }

    for (let i = lights.length; i < this._haloPool.length; i++) {
      this._haloPool[i].visible = false;
      this._corePool[i].visible = false;
    }
  }

  /** 每帧轻量呼吸 / 烛火摇曳 */
  private _animateHalos(nf: number): void {
    if (!this._radialTex) return;
    const t = this._elapsed;
    const lights = this._activeLights;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      const halo = this._haloPool[i];
      const core = this._corePool[i];
      if (!halo || !core) continue;

      let pulse = 1;
      if (l.flicker) {
        pulse = 0.92
          + 0.07 * Math.sin(t * 5.2 + l.phase)
          + 0.04 * Math.sin(t * 11.7 + l.phase * 1.9);
      } else {
        pulse = 0.97 + 0.03 * Math.sin(t * 1.8 + l.phase);
      }

      const outerSize = l.radius * 1.38 * l.haloScale * pulse;
      const coreSize = l.radius * 0.46 * l.haloScale * pulse;

      halo.width = outerSize;
      halo.height = outerSize;
      halo.alpha = Math.min(0.15, 0.095 * l.intensity * nf * pulse);

      core.width = coreSize;
      core.height = coreSize;
      core.alpha = Math.min(0.06, 0.032 * l.intensity * nf * pulse);
    }
  }
}
