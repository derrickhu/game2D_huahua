/**
 * 首次合成解锁弹窗
 *
 * 任意棋盘物品（花、饮品、工具等）第一次合成出该 id 时弹出：遮罩 + 标题「新解锁」+ 物品图 + 名称 + 物品短描述（花语/物语）+ 收下按钮。
 * 花愿仅订单+离线，本弹窗不再发放花愿。
 */
import * as PIXI from 'pixi.js';
import { EventBus } from '@/core/EventBus';
import { PersistService } from '@/core/PersistService';
import { TweenManager, Ease } from '@/core/TweenManager';
import { Game } from '@/core/Game';
import { AudioManager } from '@/core/AudioManager';
import { DESIGN_WIDTH, FONT_FAMILY } from '@/config/Constants';
import { ITEM_DEFS, Category, type ItemDef } from '@/config/ItemConfig';
import { getItemCollectionBlurb } from '@/config/ItemCollectionBlurbs';
import { TextureCache } from '@/utils/TextureCache';
import { createCurrencyIconCluster } from '@/utils/CurrencyCellIcons';
import { TutorialManager, TutorialStep } from '@/managers/TutorialManager';

interface UnlockRewards {
  huayuanReward: number;
}

interface PendingUnlock {
  itemId: string;
  displayName: string;
  rewards: UnlockRewards;
}

function getUnlockRewards(_itemId: string, _def: ItemDef): UnlockRewards {
  /** 花愿仅订单+离线发放，首次合成弹窗不再塞花愿 */
  return { huayuanReward: 0 };
}

/** 「新解锁」v2 美术（subpkg_panels，CDN）；未全部就绪时走旧版布局 */
const UNLOCK_V2_FLOWER_KEYS = [
  'unlock_v2_flower_pink',
  'unlock_v2_flower_white',
  'unlock_v2_flower_lavender',
] as const;

const UNLOCK_V2_KEYS = [
  'unlock_v2_title_banner',
  'unlock_v2_pedestal',
  'unlock_v2_rays',
  'unlock_v2_glow',
  'unlock_v2_sparkle',
  'unlock_v2_petal',
  ...UNLOCK_V2_FLOWER_KEYS,
] as const;

function isUnlockV2Ready(): boolean {
  return UNLOCK_V2_KEYS.every((k) => !!TextureCache.get(k)?.width);
}

/** 光效贴图为纯白 alpha，由 tint 给暖金色（不用 filter / blendMode） */
const UNLOCK_RAYS_TINT = 0xFFE3A0;
const UNLOCK_GLOW_TINT = 0xFFF0C8;
const UNLOCK_SPARKLE_TINT = 0xFFF6D0;

/**
 * 弹窗内循环动画的生命周期：关闭/重建时 stop()，取消所有 Tween 并阻止再排队，
 * 避免对已 destroy 的 Sprite 继续写属性。
 */
class UnlockAnim {
  alive = true;
  private _targets: object[] = [];

  track<T extends object>(t: T): T {
    this._targets.push(t);
    return t;
  }

  ok(owner: PIXI.DisplayObject): boolean {
    return this.alive && !owner.destroyed;
  }

  stop(): void {
    if (!this.alive) return;
    this.alive = false;
    for (const t of this._targets) TweenManager.cancelTarget(t);
    this._targets = [];
  }
}

export class FlowerEasterEggSystem {
  private _parent: PIXI.Container;
  private _triggered: Set<string> = new Set();
  private _isShowing = false;
  private _activeUnlockAssetUnsub: (() => void) | null = null;
  private _activeUnlockClosing = false;
  private _pendingUnlocks: PendingUnlock[] = [];

  constructor(parent: PIXI.Container) {
    this._parent = parent;
    this._loadTriggered();
    this._bindEvents();
  }

  private _bindEvents(): void {
    EventBus.on('board:merged', (_src: number, _dst: number, resultId: string, _resultCell: number) => {
      this._checkFirstMergeUnlock(resultId);
    });
    EventBus.on('tutorial:stepChanged', () => {
      this._flushPendingUnlocks();
    });
    EventBus.on('tutorial:completed', () => {
      this._flushPendingUnlocks();
    });
  }

  /** 「培育花朵」点击引导进行时不与「新解锁」叠层 */
  private _shouldDeferUnlockForTutorial(): boolean {
    return TutorialManager.isActive && TutorialManager.currentStep === TutorialStep.GUIDE_TAP_TOOL;
  }

  private _flushPendingUnlocks(): void {
    if (this._isShowing || this._pendingUnlocks.length === 0) return;
    if (this._shouldDeferUnlockForTutorial()) return;
    const next = this._pendingUnlocks.shift()!;
    setTimeout(() => {
      if (this._isShowing) {
        this._pendingUnlocks.unshift(next);
        return;
      }
      if (this._shouldDeferUnlockForTutorial()) {
        this._pendingUnlocks.unshift(next);
        return;
      }
      this._showUnlockPanel(next.itemId, next.displayName, next.rewards);
    }, 320);
  }

  private _checkFirstMergeUnlock(itemId: string): void {
    if (this._isShowing) return;

    const def = ITEM_DEFS.get(itemId);
    if (!def) return;
    if (this._triggered.has(itemId)) return;

    this._triggered.add(itemId);
    this._saveTriggered();
    const rewards = getUnlockRewards(itemId, def);
    const pending: PendingUnlock = { itemId, displayName: def.name, rewards };
    void TextureCache.preloadKeys(this._unlockPanelTextureKeys(itemId, def));
    setTimeout(() => {
      if (this._shouldDeferUnlockForTutorial()) {
        this._pendingUnlocks.push(pending);
        return;
      }
      this._showUnlockPanel(pending.itemId, pending.displayName, pending.rewards);
    }, 600);
  }

  private _unlockPanelTextureKeys(itemId: string, def?: ItemDef): string[] {
    return Array.from(new Set([
      'deco_panel_title_ribbon',
      'flower_egg_title_banner',
      'flower_egg_card_bg',
      'flower_egg_btn_claim',
      ...UNLOCK_V2_KEYS,
      def?.icon || itemId,
    ].filter(Boolean)));
  }

  /* ====== 弹窗 UI ====== */

  private _showUnlockPanel(
    itemId: string,
    displayName: string,
    rewards: UnlockRewards,
    opts: { playAudio?: boolean; animate?: boolean } = {},
  ): void {
    this._isShowing = true;
    this._activeUnlockClosing = false;
    this._activeUnlockAssetUnsub?.();
    this._activeUnlockAssetUnsub = null;
    if (opts.playAudio !== false) AudioManager.play('collection_unlock');

    const W = DESIGN_WIDTH;
    const H = Game.logicHeight;
    const cx = W / 2;

    const overlay = new PIXI.Container();
    overlay.zIndex = 9000;

    // ---- 全屏遮罩 ----
    const mask = new PIXI.Graphics();
    // v2 无底卡，物品直接立在遮罩上：遮罩加深以托出主体
    mask.beginFill(0x000000, isUnlockV2Ready() ? 0.66 : 0.52);
    mask.drawRect(0, 0, W, H);
    mask.endFill();
    mask.eventMode = 'static';
    overlay.addChild(mask);

    const CARD_W = 380;
    const FRAME_PAD = 20;
    const itemDef = ITEM_DEFS.get(itemId);
    const anim = new UnlockAnim();
    const animateIn = opts.animate !== false;

    /** 旧版（v2 美术未就绪时兜底）：红彩带 + 花边卡 + 物品 + 名称 */
    const buildLegacyTop = (): number => {
    // ---- 散落装饰粒子（樱花瓣 / 星星）----
    this._addDecoParticles(overlay, W, H);

    let curY = H * 0.155;

    curY = this._drawTitleBanner(overlay, cx, curY);

    curY += 16;

    const cardTop = curY;
    const cardBgTex = TextureCache.get('flower_egg_card_bg');
    let cardH: number;
    let cardContentW = CARD_W;

    if (cardBgTex) {
      let dispW = CARD_W;
      cardH = Math.round((dispW * cardBgTex.height) / cardBgTex.width);
      const maxCardH = Math.floor(H * 0.52);
      if (cardH > maxCardH) {
        const s = maxCardH / cardH;
        cardH = maxCardH;
        dispW = Math.round(CARD_W * s);
      }
      cardContentW = dispW;
      const csp = new PIXI.Sprite(cardBgTex);
      csp.anchor.set(0.5, 0);
      csp.position.set(cx, cardTop);
      csp.width = dispW;
      csp.height = cardH;
      overlay.addChild(csp);
    } else {
      const ITEM_PREVIEW_SZ = 200;
      const NAME_BELOW_H = 40;
      cardH = ITEM_PREVIEW_SZ + FRAME_PAD * 2 + NAME_BELOW_H;
      const cardBg = new PIXI.Graphics();
      cardBg.beginFill(0xFFFDF5, 0.96);
      cardBg.drawRoundedRect(cx - CARD_W / 2, cardTop, CARD_W, cardH, 22);
      cardBg.endFill();
      cardBg.lineStyle(2.5, 0xE8C8A0, 0.55);
      cardBg.drawRoundedRect(cx - CARD_W / 2 + 7, cardTop + 7, CARD_W - 14, cardH - 14, 17);
      overlay.addChild(cardBg);
    }

    const maxIconBox = Math.min(
      cardContentW * 0.44,
      Math.max(80, Math.floor(cardH * 0.42)),
    );
    /** 图标 + 名称整体在卡背矩形内垂直居中（略偏上补偿花边上沿） */
    const nameGap = 14;
    const nameLineApprox = 32;
    const halfIcon = maxIconBox * 0.5;
    let previewCy =
      cardTop + cardH * 0.5 - (nameGap + nameLineApprox) * 0.5;
    const minCy = cardTop + halfIcon + Math.max(22, cardH * 0.08);
    const maxCy =
      cardTop + cardH - halfIcon - nameGap - nameLineApprox - Math.max(20, cardH * 0.1);
    previewCy = Math.max(minCy, Math.min(maxCy, previewCy));
    const nameY = Math.round(previewCy + halfIcon + nameGap);

    // 物品图（叠在底板奶油区；货币线与棋盘一致用多枚簇，避免 L2 只显示单闪电）
    const def = ITEM_DEFS.get(itemId);
    const csPreview = Math.round(maxIconBox);
    const currencyCluster =
      def?.category === Category.CURRENCY ? createCurrencyIconCluster(def, csPreview) : null;

    if (currencyCluster) {
      currencyCluster.pivot.set(csPreview / 2, csPreview / 2);
      currencyCluster.position.set(cx, previewCy);
      currencyCluster.scale.set(0);
      currencyCluster.rotation = -0.12;
      overlay.addChild(currencyCluster);
      TweenManager.to({
        target: currencyCluster.scale,
        props: { x: 1, y: 1 },
        duration: 0.5,
        ease: Ease.easeOutBack,
      });
      TweenManager.to({
        target: currencyCluster,
        props: { rotation: 0 },
        duration: 0.5,
        ease: Ease.easeOutBack,
      });
    } else {
      const iconKey = def ? def.icon : itemId;
      const flowerTex = TextureCache.get(iconKey);
      if (flowerTex) {
        const sp = new PIXI.Sprite(flowerTex);
        const maxSz = maxIconBox;
        const sc = Math.min(maxSz / flowerTex.width, maxSz / flowerTex.height);
        sp.scale.set(sc);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(cx, previewCy);
        overlay.addChild(sp);

        sp.scale.set(0);
        sp.rotation = -0.15;
        TweenManager.to({ target: sp.scale, props: { x: sc, y: sc }, duration: 0.5, ease: Ease.easeOutBack });
        TweenManager.to({ target: sp, props: { rotation: 0 }, duration: 0.5, ease: Ease.easeOutBack });
      } else {
        const placeholder = new PIXI.Text(displayName.charAt(0) || '?', { fontSize: Math.min(88, Math.round(maxIconBox * 0.55)), fontFamily: FONT_FAMILY });
        placeholder.anchor.set(0.5, 0.5);
        placeholder.position.set(cx, previewCy);
        overlay.addChild(placeholder);
      }
    }

    const nameText = new PIXI.Text(displayName, {
      fontSize: 26,
      fill: 0x5A3E2B,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
    });
    nameText.anchor.set(0.5, 0);
    nameText.position.set(cx, nameY);
    overlay.addChild(nameText);

    curY = cardTop + cardH + 24;
    return curY;
    };

    const usedV2 = isUnlockV2Ready();
    let curY = usedV2
      ? this._buildUnlockV2Top(overlay, W, H, itemId, displayName, anim, animateIn)
      : buildLegacyTop();

    const rewardLayout = this._drawRewardSection(overlay, cx, curY, rewards, CARD_W, itemId);
    curY = rewardLayout.nextY;

    curY += 24;

    // ---- "收下奖励" 按钮 ----
    const btnW = usedV2 ? 240 : 200;
    const btnH = usedV2 ? 60 : 50;
    const btnY = curY;
    const btnClaimTex = TextureCache.get('flower_egg_btn_claim');

    const btnWrap = new PIXI.Container();
    btnWrap.position.set(cx, btnY + btnH / 2);
    btnWrap.eventMode = 'static';
    btnWrap.cursor = 'pointer';
    btnWrap.hitArea = new PIXI.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH);

    if (btnClaimTex) {
      const bsp = new PIXI.Sprite(btnClaimTex);
      bsp.anchor.set(0.5, 0.5);
      bsp.width = btnW;
      bsp.height = btnH;
      btnWrap.addChild(bsp);
    } else {
      const btnShadow = new PIXI.Graphics();
      btnShadow.beginFill(0x3E8E41, 0.35);
      btnShadow.drawRoundedRect(-btnW / 2 + 2, -btnH / 2 + 3, btnW, btnH, 14);
      btnShadow.endFill();
      btnWrap.addChild(btnShadow);

      const btn = new PIXI.Graphics();
      btn.beginFill(0x66BB6A);
      btn.drawRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 14);
      btn.endFill();
      btn.lineStyle(2, 0x81C784, 1);
      btn.drawRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 14);
      btnWrap.addChild(btn);

      const btnHighlight = new PIXI.Graphics();
      btnHighlight.beginFill(0xFFFFFF, 0.18);
      btnHighlight.drawRoundedRect(-btnW / 2 + 4, -btnH / 2 + 3, btnW - 8, btnH * 0.4, 10);
      btnHighlight.endFill();
      btnWrap.addChild(btnHighlight);
    }

    const btnText = new PIXI.Text(rewards.huayuanReward > 0 ? '收下奖励' : '知道了', {
      fontSize: usedV2 ? 24 : 20,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x388E3C,
      strokeThickness: 2,
    });
    btnText.anchor.set(0.5, 0.5);
    btnText.position.set(0, 0);
    btnText.eventMode = 'none';
    btnWrap.addChild(btnText);

    overlay.addChild(btnWrap);

    const breathObj = { s: 1 };
    const applyBreathScale = (): void => {
      if (btnWrap.destroyed || !btnWrap.scale) return;
      btnWrap.scale.set(breathObj.s);
    };
    const breathe = (): void => {
      TweenManager.to({
        target: breathObj, props: { s: 1.04 }, duration: 0.8, ease: Ease.easeInOutQuad,
        onUpdate: applyBreathScale,
        onComplete: () => {
          TweenManager.to({
            target: breathObj, props: { s: 1 }, duration: 0.8, ease: Ease.easeInOutQuad,
            onUpdate: applyBreathScale,
            onComplete: breathe,
          });
        },
      });
    };
    breathe();

    curY = btnY + btnH + 24;

    // ---- 底部提示 ----
    const hint = new PIXI.Text('点击空白区域关闭', {
      fontSize: 14,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
    });
    hint.anchor.set(0.5, 0);
    hint.position.set(cx, curY);
    hint.alpha = 0.6;
    overlay.addChild(hint);

    // ---- 入场 ----
    overlay.alpha = opts.animate === false ? 1 : 0;
    this._parent.addChild(overlay);
    if (opts.animate !== false) {
      TweenManager.to({ target: overlay, props: { alpha: 1 }, duration: 0.35, ease: Ease.easeOutQuad });
    }

    this._activeUnlockAssetUnsub = TextureCache.onKeysLoaded(
      this._unlockPanelTextureKeys(itemId, itemDef),
      () => {
        if (!this._isShowing || this._activeUnlockClosing || overlay.destroyed) return;
        anim.stop();
        TweenManager.cancelTarget(breathObj);
        TweenManager.cancelTarget(overlay);
        this._activeUnlockAssetUnsub?.();
        this._activeUnlockAssetUnsub = null;
        if (overlay.parent) overlay.parent.removeChild(overlay);
        overlay.destroy({ children: true });
        this._showUnlockPanel(itemId, displayName, rewards, { playAudio: false, animate: false });
      },
    );

    // ---- 关闭 & 回调（花愿为 0 时仅关窗；若有花愿则经 EventBus 飞入顶栏）----
    let claimStarted = false;
    const finishClose = (): void => {
      this._activeUnlockClosing = true;
      this._activeUnlockAssetUnsub?.();
      this._activeUnlockAssetUnsub = null;
      TweenManager.cancelTarget(breathObj);
      TweenManager.cancelTarget(overlay);
      TweenManager.to({
        target: overlay,
        props: { alpha: 0 },
        duration: 0.25,
        ease: Ease.easeInQuad,
        onComplete: () => {
          TweenManager.cancelTarget(breathObj);
          anim.stop();
          this._parent.removeChild(overlay);
          overlay.destroy({ children: true });
          this._isShowing = false;
          this._activeUnlockClosing = false;
          this._flushPendingUnlocks();
        },
      });
    };

    const closePanel = (): void => {
      if (claimStarted) return;
      claimStarted = true;
      this._activeUnlockClosing = true;
      this._activeUnlockAssetUnsub?.();
      this._activeUnlockAssetUnsub = null;
      TweenManager.cancelTarget(breathObj);
      btnWrap.eventMode = 'none';
      mask.eventMode = 'none';

      const gp = overlay.toGlobal(new PIXI.Point(cx, rewardLayout.flyCenterY));
      const lp = this._parent.toLocal(gp);

      EventBus.emit('firstMergeUnlock:claimFly', {
        source: { x: lp.x, y: lp.y },
        huayuanReward: rewards.huayuanReward,
        onComplete: finishClose,
      });
    };

    btnWrap.on('pointerdown', closePanel);
    mask.on('pointerdown', closePanel);
  }

  /* ---- v2：标题彩带 + 物品直接立在遮罩上的花台 + 旋转光芒 + 环绕小花 + 闪星 + 飘落花瓣（无底卡） ---- */
  private _buildUnlockV2Top(
    overlay: PIXI.Container,
    W: number,
    H: number,
    itemId: string,
    displayName: string,
    anim: UnlockAnim,
    animateIn: boolean,
  ): number {
    const cx = W / 2;
    const bannerTex = TextureCache.get('unlock_v2_title_banner')!;
    const pedestalTex = TextureCache.get('unlock_v2_pedestal')!;
    const raysTex = TextureCache.get('unlock_v2_rays')!;
    const glowTex = TextureCache.get('unlock_v2_glow')!;
    const sparkleTex = TextureCache.get('unlock_v2_sparkle')!;
    const petalTex = TextureCache.get('unlock_v2_petal')!;
    const flowerTexes = UNLOCK_V2_FLOWER_KEYS.map((k) => TextureCache.get(k)).filter(
      (t): t is PIXI.Texture => !!t?.width,
    );

    // ---- 尺寸与纵向排布：彩带 → 物品+花台 → 名称 ----
    const bannerW = 520;
    const bannerH = Math.round((bannerW * bannerTex.height) / bannerTex.width);
    const itemBox = 280;
    const pedW = 300;
    const pedH = Math.round((pedW * pedestalTex.height) / pedestalTex.width);
    const blockH = bannerH + 40 + itemBox + pedH * 0.7 + 70 + 200; // 200：描述 + 按钮 + 提示
    const top = Math.max(H * 0.1, (H - blockH) / 2);
    const bannerY = top + bannerH / 2;
    const itemCy = bannerY + bannerH / 2 + 40 + itemBox / 2;
    const pedY = itemCy + itemBox * 0.4;
    const nameY = pedY + pedH * 0.7 + 32;

    // ---- 飘落花瓣（遮罩之上、主体之下）----
    const petalLayer = new PIXI.Container();
    overlay.addChild(petalLayer);
    for (let i = 0; i < 12; i++) {
      const p = anim.track(new PIXI.Sprite(petalTex));
      p.anchor.set(0.5);
      const sz = 16 + Math.random() * 14;
      p.scale.set(sz / petalTex.width);
      p.alpha = 0.75 + Math.random() * 0.25;
      petalLayer.addChild(p);
      const fall = (first: boolean): void => {
        if (!anim.ok(p)) return;
        const x0 = 20 + Math.random() * (W - 40);
        p.position.set(x0, first ? Math.random() * H : -30);
        p.rotation = Math.random() * Math.PI * 2;
        const dur = (6 + Math.random() * 4) * (first ? (H - p.y) / H : 1);
        TweenManager.to({
          target: p,
          props: {
            y: H + 30,
            x: x0 + (Math.random() - 0.5) * 120,
            rotation: p.rotation + (Math.random() > 0.5 ? 1 : -1) * (2 + Math.random() * 2),
          },
          duration: Math.max(1.5, dur),
          ease: Ease.linear,
          onComplete: () => fall(false),
        });
      };
      fall(true);
    }

    // ---- 主体组（光芒/光晕/花台/物品/小花/闪星/名称，整体弹入）----
    const stage = anim.track(new PIXI.Container());
    stage.position.set(cx, itemCy);
    overlay.addChild(stage);
    const pedLocal = pedY - itemCy;
    const nameLocal = nameY - itemCy;

    const rays = anim.track(new PIXI.Sprite(raysTex));
    rays.anchor.set(0.5);
    rays.tint = UNLOCK_RAYS_TINT;
    rays.width = rays.height = 640;
    rays.alpha = 0.55;
    stage.addChild(rays);
    this._spinForever(rays, 30, 1, anim);

    const glow = anim.track(new PIXI.Sprite(glowTex));
    glow.anchor.set(0.5);
    glow.tint = UNLOCK_GLOW_TINT;
    glow.width = glow.height = 380;
    stage.addChild(glow);
    this._pingPong(glow, { alpha: 0.6 }, { alpha: 0.95 }, 1.1, anim);

    const pedestal = new PIXI.Sprite(pedestalTex);
    pedestal.anchor.set(0.5, 0.3);
    pedestal.width = pedW;
    pedestal.height = pedH;
    pedestal.position.set(0, pedLocal);
    stage.addChild(pedestal);

    // 环绕小花：围成椭圆花环（物品后半圈在物品之下，前半圈之上由添加顺序决定）
    const ringBack = new PIXI.Container();
    const ringFront = new PIXI.Container();
    stage.addChild(ringBack);

    const def = ITEM_DEFS.get(itemId);
    const itemWrap = anim.track(new PIXI.Container());
    stage.addChild(itemWrap);
    stage.addChild(ringFront);
    const cluster = def?.category === Category.CURRENCY ? createCurrencyIconCluster(def, itemBox) : null;
    if (cluster) {
      cluster.pivot.set(itemBox / 2, itemBox / 2);
      itemWrap.addChild(cluster);
    } else {
      const tex = TextureCache.get(def ? def.icon : itemId);
      if (tex?.width) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(Math.min(itemBox / tex.width, itemBox / tex.height));
        itemWrap.addChild(sp);
      } else {
        const ph = new PIXI.Text(displayName.charAt(0) || '?', {
          fontSize: Math.round(itemBox * 0.5),
          fontFamily: FONT_FAMILY,
          fill: 0xfff8ea,
        });
        ph.anchor.set(0.5);
        itemWrap.addChild(ph);
      }
    }

    const FLOWER_N = flowerTexes.length ? 10 : 0;
    const rx = 205;
    const ry = 165;
    for (let i = 0; i < FLOWER_N; i++) {
      const ang = -Math.PI / 2 + (i / FLOWER_N) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const fx = Math.cos(ang) * rx * (0.92 + Math.random() * 0.16);
      const fy = Math.sin(ang) * ry * (0.92 + Math.random() * 0.16) - 10;
      const fTex = flowerTexes[i % flowerTexes.length];
      const f = anim.track(new PIXI.Sprite(fTex));
      f.anchor.set(0.5);
      const fs = (36 + Math.random() * 18) / fTex.width;
      f.position.set(fx, fy);
      f.rotation = (Math.random() - 0.5) * 0.8;
      (Math.sin(ang) > 0.2 ? ringFront : ringBack).addChild(f);
      anim.track(f.scale);
      if (animateIn) {
        f.scale.set(0);
        TweenManager.to({
          target: f.scale,
          props: { x: fs, y: fs },
          duration: 0.4,
          delay: 0.35 + i * 0.05,
          ease: Ease.easeOutBack,
          onComplete: () => this._pingPong(f, { rotation: f.rotation - 0.18 }, { rotation: f.rotation + 0.18 }, 1.4 + Math.random() * 0.6, anim),
        });
      } else {
        f.scale.set(fs);
        this._pingPong(f, { rotation: f.rotation - 0.18 }, { rotation: f.rotation + 0.18 }, 1.4 + Math.random() * 0.6, anim);
      }
    }

    // 闪星
    for (let i = 0; i < 7; i++) {
      const s = anim.track(new PIXI.Sprite(sparkleTex));
      s.anchor.set(0.5);
      s.tint = UNLOCK_SPARKLE_TINT;
      stage.addChild(s);
      anim.track(s.scale);
      s.scale.set(0);
      const base = (20 + Math.random() * 22) / sparkleTex.width;
      const twinkle = (delay: number): void => {
        if (!anim.ok(s)) return;
        const ang = Math.random() * Math.PI * 2;
        const rad = itemBox * (0.35 + Math.random() * 0.35);
        s.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.85 - 10);
        s.scale.set(0);
        s.rotation = Math.random() * 0.6;
        TweenManager.to({
          target: s.scale,
          props: { x: base, y: base },
          duration: 0.35,
          delay,
          ease: Ease.easeOutQuad,
          onComplete: () => {
            if (!anim.ok(s)) return;
            TweenManager.to({
              target: s.scale,
              props: { x: 0, y: 0 },
              duration: 0.45,
              ease: Ease.easeInQuad,
              onComplete: () => twinkle(0.2 + Math.random() * 0.9),
            });
          },
        });
      };
      twinkle((animateIn ? 0.5 : 0) + i * 0.18);
    }

    // 名称（直接在遮罩上：白字 + 深玫瑰描边）
    const nameText = new PIXI.Text(displayName, {
      fontSize: 32,
      fill: 0xffffff,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x8a3f5c,
      strokeThickness: 5,
      letterSpacing: 2,
    });
    nameText.anchor.set(0.5);
    nameText.position.set(0, nameLocal);
    stage.addChild(nameText);

    // ---- 标题彩带 ----
    const bannerWrap = anim.track(new PIXI.Container());
    bannerWrap.position.set(cx, bannerY);
    overlay.addChild(bannerWrap);
    const banner = new PIXI.Sprite(bannerTex);
    banner.anchor.set(0.5);
    banner.width = bannerW;
    banner.height = bannerH;
    bannerWrap.addChild(banner);
    const title = new PIXI.Text('新解锁', {
      fontSize: 32,
      fill: 0xffffff,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0xc2577f,
      strokeThickness: 5,
      letterSpacing: 4,
    });
    title.anchor.set(0.5);
    title.position.set(0, -Math.round(bannerH * 0.04));
    bannerWrap.addChild(title);

    // ---- 入场 ----
    const startFloat = (): void =>
      this._pingPong(itemWrap, { y: -8 }, { y: 2 }, 1.3, anim);
    if (animateIn) {
      anim.track(stage.scale);
      anim.track(itemWrap.scale);
      stage.scale.set(0.6);
      stage.alpha = 0;
      TweenManager.to({ target: stage.scale, props: { x: 1, y: 1 }, duration: 0.45, ease: Ease.easeOutBack });
      TweenManager.to({ target: stage, props: { alpha: 1 }, duration: 0.25, ease: Ease.easeOutQuad });

      bannerWrap.y = bannerY - 70;
      bannerWrap.alpha = 0;
      TweenManager.to({
        target: bannerWrap,
        props: { y: bannerY, alpha: 1 },
        duration: 0.45,
        delay: 0.12,
        ease: Ease.easeOutBack,
      });

      itemWrap.scale.set(0);
      itemWrap.rotation = -0.18;
      TweenManager.to({
        target: itemWrap.scale,
        props: { x: 1, y: 1 },
        duration: 0.5,
        delay: 0.2,
        ease: Ease.easeOutBack,
      });
      TweenManager.to({
        target: itemWrap,
        props: { rotation: 0 },
        duration: 0.5,
        delay: 0.2,
        ease: Ease.easeOutBack,
        onComplete: startFloat,
      });
    } else {
      startFloat();
    }

    return nameY + 36;
  }

  /** 持续旋转（每圈结束归一化角度后续转） */
  private _spinForever(target: PIXI.DisplayObject, period: number, dir: 1 | -1, anim: UnlockAnim): void {
    const turn = (): void => {
      if (!anim.ok(target)) return;
      target.rotation %= Math.PI * 2;
      TweenManager.to({
        target,
        props: { rotation: target.rotation + dir * Math.PI * 2 },
        duration: period,
        ease: Ease.linear,
        onComplete: turn,
      });
    };
    turn();
  }

  /** 两组属性间往返（缓入缓出） */
  private _pingPong(
    target: PIXI.DisplayObject,
    a: Record<string, number>,
    b: Record<string, number>,
    half: number,
    anim: UnlockAnim,
  ): void {
    anim.track(target);
    const go = (toB: boolean): void => {
      if (!anim.ok(target)) return;
      TweenManager.to({
        target,
        props: toB ? b : a,
        duration: half,
        ease: Ease.easeInOutQuad,
        onComplete: () => go(!toB),
      });
    };
    go(false);
  }

  /* ---- 标题横幅（与装修面板同款 deco_panel_title_ribbon）---- */
  private _drawTitleBanner(container: PIXI.Container, cx: number, y: number): number {
    const decoRibbon = TextureCache.get('deco_panel_title_ribbon');
    const eggBanner = TextureCache.get('flower_egg_title_banner');

    let BW: number;
    let BH: number;
    let onRedRibbon: boolean;

    if (decoRibbon) {
      BW = 440;
      BH = Math.round((BW * decoRibbon.height) / decoRibbon.width);
      BH = Math.max(52, Math.min(86, BH));
      const sp = new PIXI.Sprite(decoRibbon);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(cx, y + BH / 2);
      sp.width = BW;
      sp.height = BH;
      container.addChild(sp);
      onRedRibbon = true;
    } else if (eggBanner) {
      BW = 220;
      BH = 44;
      const sp = new PIXI.Sprite(eggBanner);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(cx, y + BH / 2);
      sp.width = BW;
      sp.height = BH;
      container.addChild(sp);
      onRedRibbon = false;
    } else {
      BW = 300;
      BH = 48;
      const ribbon = new PIXI.Graphics();
      ribbon.beginFill(0xFFF0D4, 0.95);
      ribbon.lineStyle(2, 0xD4A054, 0.8);
      ribbon.drawRoundedRect(cx - BW / 2, y, BW, BH, BH / 2);
      ribbon.endFill();
      ribbon.lineStyle(1, 0xE8C8A0, 0.45);
      ribbon.drawRoundedRect(cx - BW / 2 + 4, y + 4, BW - 8, BH - 8, (BH - 8) / 2);
      container.addChild(ribbon);
      onRedRibbon = false;
    }

    const title = new PIXI.Text('新解锁', onRedRibbon
      ? {
          fontSize: 24,
          fill: 0xFFFFFF,
          fontFamily: FONT_FAMILY,
          fontWeight: 'bold',
          stroke: 0x4E2018,
          strokeThickness: 3,
        }
      : {
          fontSize: 20,
          fill: 0xC97B3A,
          fontFamily: FONT_FAMILY,
          fontWeight: 'bold',
        });
    title.anchor.set(0.5, 0.5);
    title.position.set(cx, y + BH / 2);
    container.addChild(title);

    return y + BH;
  }

  /**
   * 「首次合成奖励」：无长条底图；居中花愿一格，大号描边框格（中间透明），格内图标、格下 × 数量。
   */
  private _drawRewardSection(
    container: PIXI.Container,
    cx: number,
    y: number,
    data: UnlockRewards,
    _cardW: number,
    itemId: string,
  ): { nextY: number; flyCenterY: number } {
    const CELL = 78;

    if (data.huayuanReward <= 0) {
      const blurb = getItemCollectionBlurb(itemId);
      const hint = new PIXI.Text(blurb, {
        fontSize: 17,
        fill: 0xfffef5,
        fontFamily: FONT_FAMILY,
        fontWeight: 'bold',
        stroke: 0x3e2723,
        strokeThickness: 2,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: Math.min(340, _cardW + 40),
      });
      hint.anchor.set(0.5, 0);
      hint.position.set(cx, y);
      container.addChild(hint);
      const h = Math.max(44, hint.height + 8);
      return { nextY: y + h + 12, flyCenterY: y + h * 0.45 };
    }

    const labelText = new PIXI.Text('首次合成奖励', {
      fontSize: 23,
      fill: 0xfffef5,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x3e2723,
      strokeThickness: 2.2,
    });
    labelText.anchor.set(0.5, 0);
    labelText.position.set(cx, y);
    container.addChild(labelText);

    const cellTop = y + 34;

    this._drawRewardFramedCell(container, cx, cellTop, CELL, 'icon_huayuan', data.huayuanReward);

    const flyCenterY = cellTop + CELL * 0.5;
    return { nextY: cellTop + CELL + 38, flyCenterY };
  }

  /** 仅圆角描边框，内部透明（透出遮罩）；格内图标 + 格下数量 */
  private _drawRewardFramedCell(
    parent: PIXI.Container,
    centerX: number,
    topY: number,
    cellSize: number,
    textureKey: string,
    amount: number,
  ): void {
    const half = cellSize / 2;
    const left = centerX - half;
    const rr = 10;

    const frame = new PIXI.Graphics();
    frame.lineStyle(2.8, 0xb8956a, 0.92);
    frame.drawRoundedRect(left, topY, cellSize, cellSize, rr);
    frame.lineStyle(1.2, 0xfff5e6, 0.45);
    frame.drawRoundedRect(left + 2.5, topY + 2.5, cellSize - 5, cellSize - 5, Math.max(6, rr - 2));
    parent.addChild(frame);

    const pad = 10;
    const iconMax = cellSize - pad * 2;
    const cy = topY + cellSize / 2;
    const tex = TextureCache.get(textureKey);
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const sc = iconMax / Math.max(tex.width, tex.height);
      sp.scale.set(sc);
      sp.position.set(centerX, cy);
      parent.addChild(sp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0x888888);
      fb.drawCircle(centerX, cy, iconMax / 2);
      fb.endFill();
      parent.addChild(fb);
    }

    const amt = new PIXI.Text(`×${amount}`, {
      fontSize: 26,
      fill: 0xfff8e8,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x3e2723,
      strokeThickness: 2.2,
    });
    amt.anchor.set(0.5, 0);
    amt.position.set(centerX, topY + cellSize + 10);
    parent.addChild(amt);
  }

  /* ---- 装饰粒子 ---- */
  private _addDecoParticles(container: PIXI.Container, W: number, H: number): void {
    const petals = ['·', '·', '·', '·', '·'];
    for (let i = 0; i < 12; i++) {
      const t = new PIXI.Text(petals[i % petals.length], { fontSize: 16 + Math.random() * 14 });
      t.anchor.set(0.5);
      t.alpha = 0.35 + Math.random() * 0.25;
      t.rotation = Math.random() * Math.PI * 2;
      const px = 30 + Math.random() * (W - 60);
      const py = H * 0.08 + Math.random() * (H * 0.82);
      t.position.set(px, py);
      container.addChild(t);

      const drift = 8 + Math.random() * 14;
      const dur = 2 + Math.random() * 3;
      const startY = py;
      const floatUp = (): void => {
        TweenManager.to({
          target: t, props: { y: startY - drift }, duration: dur, ease: Ease.easeInOutQuad,
          onComplete: () => {
            TweenManager.to({
              target: t, props: { y: startY + drift * 0.5 }, duration: dur * 0.8, ease: Ease.easeInOutQuad,
              onComplete: floatUp,
            });
          },
        });
      };
      floatUp();
    }
  }

  /* ====== 持久化 ====== */

  exportTriggered(): string[] {
    return Array.from(this._triggered);
  }

  loadTriggered(ids: string[]): void {
    this._triggered = new Set(ids);
  }

  private _saveTriggered(): void {
    try {
      PersistService.writeRaw('huahua_flower_quotes', JSON.stringify(this.exportTriggered()));
    } catch (_) { /* ignore */ }
  }

  private _loadTriggered(): void {
    try {
      const raw = PersistService.readRaw('huahua_flower_quotes');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          this._triggered = new Set(arr);
        }
      }
    } catch (_) { /* ignore */ }
  }
}
