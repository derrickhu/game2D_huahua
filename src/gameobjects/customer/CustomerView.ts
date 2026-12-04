/**
 * 单个客人视图 - 四季物语风格（无边框大半身像 + 底部信息面板）
 *
 * 布局（以 center(0,0) 为原点）:
 *
 *       大半身像（脚底略下移）            <- 需求面板与胸像下沿略有重叠，整体略下移近棋盘
 *
 *        ┌──完成──┐
 *   ┌──── 需求面板（放大，最多3格）──────── [花愿]
 *   │      [] [] []            │
 *   └────────────────────────────────┘
 */
import * as PIXI from 'pixi.js';
import { COLORS, FONT_FAMILY } from '@/config/Constants';
import { BoardManager } from '@/managers/BoardManager';
import { CustomerManager } from '@/managers/CustomerManager';
import { ITEM_DEFS, Category, FlowerLine, DrinkLine } from '@/config/ItemConfig';
import { TIER_COLORS, type OrderTier } from '@/config/OrderTierConfig';
import { TextureCache } from '@/utils/TextureCache';
import { createToolEnergySprite, isBoardToolInteract } from '@/utils/ToolEnergyBadge';
import { ToolSparkleLayer } from '@/utils/ToolSparkleLayer';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { CustomerInstance } from '@/managers/CustomerManager';
import { AffinityManager } from '@/managers/AffinityManager';
import { resolveWorkshopMaterialIconKey } from '@/config/FurnitureWorkshopConfig';
import { ToastMessage } from '@/gameobjects/ui/ToastMessage';
import { AFFINITY_MAP } from '@/config/AffinityConfig';
import { ACTIVE_EXCHANGE_THEME } from '@/config/events/exchange/ExchangeEventRegistry';
import { ACTIVE_WHEEL_THEME } from '@/config/events/wheel/WheelEventRegistry';
/** 单格物品显示边长（3 个并排仍落在 PANEL_W 内） */
const SLOT_SIZE = 72;
const SLOT_GAP = 8;
/** 槽位布局保持 72，但实际浅色方框略小，避免顶到木质托盘边框 */
const SLOT_FRAME_SIZE = 62;
/** 需求面板至少容纳 3 个槽位（左右内边距略收，让给图标） */
const PANEL_W = SLOT_SIZE * 3 + SLOT_GAP * 2 + 30;
/** 比槽位略高，避免角标贴边 */
const PANEL_H = SLOT_SIZE + 34;
/**
 * 胸像脚底锚点在容器中的 y（>0 则整体下移，让面板能叠住胸像下沿直边）
 */
const AVATAR_FEET_Y = 22;
const AVATAR_TARGET_H = 160;
/** 嫦娥发冠偏高，默认高度会显小；略放大并上移，少被需求托盘挡住。 */
const AVATAR_DISPLAY_TWEAKS: Record<string, { targetH: number; feetY: number }> = {
  chang_e: { targetH: 170, feetY: 14 },
  winter_herald: { targetH: 164, feetY: 22 },
};
/** 需求面板 y：略负可与胸像底重叠；增大则整体下移靠近棋盘（胸像锚点不变） */
const PANEL_Y = 4;

/** 「完成」：放大、水平居中，中心略低于面板上沿以压住面板与腰线 */
const COMPLETE_BTN_W = 118;
const COMPLETE_BTN_H = 42;
const COMPLETE_BTN_X = 0;
const COMPLETE_BTN_Y = PANEL_Y + 16 - Math.round(COMPLETE_BTN_H / 2);

/** 卡片水平占位：取「面板半宽」与「完成按钮半宽」较大者 */
const CARD_LAYOUT_HALF = Math.max(PANEL_W / 2, COMPLETE_BTN_W / 2);
export const CARD_W = Math.max(
  Math.ceil(PANEL_W + 4),
  Math.ceil(CARD_LAYOUT_HALF * 2 + 8),
);
export const CARD_H = 278;

const REWARD_BADGE_Y = -12;
/** 单行花愿胶囊尺寸（周末加成另起一颗，上下叠放） */
const REWARD_BADGE_ICON = 22;
const REWARD_BADGE_PAD_X = 8;
const REWARD_BADGE_PAD_Y = 5;
const REWARD_BADGE_CAPSULE_GAP = 4;
const REWARD_BADGE_RADIUS = Math.round((REWARD_BADGE_ICON + REWARD_BADGE_PAD_Y * 2) / 2);

/** 限时订单倒计时：秒表图标高度、间距与胶囊内边距 */
const TIMED_BADGE_ICON_H = 18;
const TIMED_BADGE_ICON_TEXT_GAP = 4;
const TIMED_BADGE_PAD_X = 8;
const TIMED_BADGE_PAD_Y = 5;
const TIMED_BADGE_CORNER_R = 8;
const TIMED_BADGE_STOPWATCH_KEY = 'daily_challenge_countdown_stopwatch_nb2';

export class CustomerView extends PIXI.Container {
  private _customer: CustomerInstance | null = null;

  private _avatarSprite: PIXI.Sprite;
  private _infoPanel: PIXI.Container;
  private _eventStoneTextureUnsub: (() => void) | null = null;
  private _affinityHeartBadge: PIXI.Container | null = null;
  private _exchangeRewardBadge: PIXI.Container | null = null;
  private _midAutumnLanternBadge: PIXI.Container | null = null;
  private _completeBtn: PIXI.Container | null = null;
  private _bounceTween: { config: any; startValues: any; elapsed: number; delayRemaining: number } | null = null;
  private _queueIndex = 0;
  /** 当前卡片已绑定的客人 uid，用于 refresh 时避免全员重复播放入场动画 */
  private _boundCustomerUid = -1;

  constructor() {
    super();
    this.sortableChildren = true;
    // 自身不抢点：横向滑动由底层 CustomerScrollArea 命中条接收；仅「完成」等子节点保持 static
    this.eventMode = 'passive';
    this.interactiveChildren = true;

    this._avatarSprite = new PIXI.Sprite();
    this._avatarSprite.anchor.set(0.5, 1.0);
    this._avatarSprite.position.set(0, AVATAR_FEET_Y);
    this._avatarSprite.visible = false;
    this._avatarSprite.eventMode = 'none';
    this.addChild(this._avatarSprite);

    this._infoPanel = new PIXI.Container();
    this._infoPanel.position.set(0, PANEL_Y);
    this._infoPanel.zIndex = 5;
    this._infoPanel.eventMode = 'none';
    this.addChild(this._infoPanel);

    this.sortChildren();
    this.visible = false;
    this._eventStoneTextureUnsub = TextureCache.onKeysLoaded(
      ['event_jewelry_1', ACTIVE_EXCHANGE_THEME.art.currencyIconKey, ACTIVE_WHEEL_THEME.art.currencyIconKey],
      () => {
        if (
          (this._customer?.eventStoneReward ?? 0) > 0
          || (this._customer?.exchangeEventReward ?? 0) > 0
          || (this._customer?.midAutumnLanternReward ?? 0) > 0
        ) {
          this.refreshSlots();
        }
      },
    );
  }

  get customerUid(): number {
    return this._customer?.uid ?? -1;
  }

  setQueueIndex(index: number): void {
    this._queueIndex = index;
  }

  setCustomer(customer: CustomerInstance | null): void {
    this._clearCompleteBtn();

    if (!customer) {
      TweenManager.cancelTarget(this);
      TweenManager.cancelTarget(this.scale);
      this._clearAffinityHeartBadge();
      this._clearExchangeRewardBadge();
      this._clearMidAutumnLanternBadge();
      this._clearStaminaChestBadge();
      this._boundCustomerUid = -1;
      this._customer = null;
      this.visible = false;
      return;
    }

    const prevUid = this._boundCustomerUid;
    this._customer = customer;
    this.visible = true;

    const tex = TextureCache.get(`customer_${customer.typeId}`);
    if (tex) {
      this._avatarSprite.texture = tex;
      const tweak = AVATAR_DISPLAY_TWEAKS[customer.typeId];
      const targetH = tweak?.targetH ?? AVATAR_TARGET_H;
      this._avatarSprite.scale.set(targetH / tex.height);
      this._avatarSprite.position.set(0, tweak?.feetY ?? AVATAR_FEET_Y);
      this._avatarSprite.visible = true;
    } else {
      this._avatarSprite.visible = false;
    }

    this._rebuildInfoPanel();
    this._buildStaminaChestBadge();
    this._refreshAffinityHeartBadge();

    const isQueuing = this._queueIndex >= CustomerManager.maxCustomers;
    const targetAlpha = isQueuing ? 0.6 : 1;
    const sameGuest = customer.uid === prevUid;

    TweenManager.cancelTarget(this);
    TweenManager.cancelTarget(this.scale);

    if (sameGuest) {
      // 仅需求/锁定状态等刷新：保持缩放，只平滑排队透明度
      this.scale.set(1, 1);
      TweenManager.to({
        target: this,
        props: { alpha: targetAlpha },
        duration: 0.18,
      });
      return;
    }

    this._boundCustomerUid = customer.uid;
    const wasShowingSomeone = prevUid >= 0 && this.alpha > 0.35;

    if (wasShowingSomeone) {
      // 队伍前移：此槽位换了人，用轻微变淡再亮代替全员 scale 弹跳
      this.scale.set(1, 1);
      this.alpha = Math.min(this.alpha, 0.72);
      TweenManager.to({
        target: this,
        props: { alpha: targetAlpha },
        duration: 0.22,
      });
    } else {
      // 首次出现（新客人进入空槽）
      this.alpha = 0;
      this.scale.set(0.6);
      TweenManager.to({
        target: this,
        props: { alpha: targetAlpha },
        duration: 0.3,
      });
      TweenManager.to({
        target: this.scale,
        props: { x: 1, y: 1 },
        duration: 0.4,
        ease: Ease.easeOutBack,
      });
    }
  }

  refreshSlots(): void {
    if (!this._customer) return;
    this._rebuildInfoPanel();
    this._buildStaminaChestBadge();
    this._buildExchangeRewardBadge();
    this._buildMidAutumnLanternBadge();
  }

  override destroy(options?: PIXI.IDestroyOptions | boolean): void {
    this._eventStoneTextureUnsub?.();
    this._eventStoneTextureUnsub = null;
    this._clearExchangeRewardBadge();
    this._clearMidAutumnLanternBadge();
    super.destroy(options);
  }

  /**
   * 需求槽位物品图标中心在 CustomerView 局部坐标系中的位置（与 _rebuildInfoPanel 布局一致）
   */
  getDemandSlotIconLocalCenter(slotIndex: number): PIXI.Point | null {
    if (!this._customer || slotIndex < 0 || slotIndex >= this._customer.slots.length) {
      return null;
    }
    const n = this._customer.slots.length;
    const panelLeft = -PANEL_W / 2;
    const totalSlotW = n * SLOT_SIZE + (n - 1) * SLOT_GAP;
    const slotStartX = panelLeft + (PANEL_W - totalSlotW) / 2;
    const slotY = (PANEL_H - SLOT_SIZE) / 2;
    const sx = slotStartX + slotIndex * (SLOT_SIZE + SLOT_GAP);
    const cx = sx + SLOT_SIZE / 2;
    const cy = PANEL_Y + slotY + SLOT_SIZE / 2;
    return new PIXI.Point(cx, cy);
  }

  /** 首饰活动原石奖励图标中心（CustomerView 局部坐标；无原石奖励时 null） */
  getEventStoneRewardIconLocalCenter(): PIXI.Point | null {
    if (!this._rewardBadge) return null;
    const cap = this._rewardBadge.children.find(
      (c) => c.name === 'eventStoneRewardCapsule',
    ) as PIXI.Container | undefined;
    if (!cap) return null;
    const iconCx = REWARD_BADGE_PAD_X + REWARD_BADGE_ICON / 2;
    const iconCy = cap.height / 2;
    const g = cap.toGlobal(new PIXI.Point(iconCx, iconCy));
    const local = this.toLocal(g);
    return new PIXI.Point(local.x, local.y);
  }

  /** 限时兑换活动货币图标中心（CustomerView 局部坐标；无奖励时 null） */
  getExchangeEventRewardIconLocalCenter(): PIXI.Point | null {
    const cap = this._exchangeRewardBadge;
    if (!cap) return null;
    const iconCx = REWARD_BADGE_PAD_X + REWARD_BADGE_ICON / 2;
    const iconCy = cap.height / 2;
    const g = cap.toGlobal(new PIXI.Point(iconCx, iconCy));
    const local = this.toLocal(g);
    return new PIXI.Point(local.x, local.y);
  }

  /** 家具工匠材料奖励图标中心（CustomerView 局部坐标；无材料奖励时 null） */
  getWorkshopMaterialRewardIconLocalCenter(): PIXI.Point | null {
    if (!this._rewardBadge) return null;
    const cap = this._rewardBadge.children.find(
      (c) => c.name === 'workshopMaterialRewardCapsule',
    ) as PIXI.Container | undefined;
    if (!cap) return null;
    const iconCx = REWARD_BADGE_PAD_X + REWARD_BADGE_ICON / 2;
    const iconCy = cap.height / 2;
    const g = cap.toGlobal(new PIXI.Point(iconCx, iconCy));
    const local = this.toLocal(g);
    return new PIXI.Point(local.x, local.y);
  }

  /**
   * 「完成」按钮中心的全局坐标（订单已齐且按钮已显示时；供新手引导手指定位）
   */
  getCompleteButtonGlobalCenter(): PIXI.Point | null {
    if (!this._completeBtn || !this.visible) return null;
    const g = this._completeBtn.toGlobal(new PIXI.Point(0, 0));
    return new PIXI.Point(g.x, g.y);
  }

  // ========== 底部信息面板 ==========

  private _rebuildInfoPanel(): void {
    this._infoPanel.removeChildren();
    this._clearCompleteBtn();
    this._clearRewardBadge();
    this._clearExchangeRewardBadge();
    this._clearMidAutumnLanternBadge();
    this._clearStaminaChestBadge();
    this._clearTierBadge();
    this._clearTimedOrderBadge();
    if (!this._customer) return;

    const allDone = this._customer.allSatisfied && this._queueIndex < CustomerManager.maxCustomers;

    // 奖励徽章（头像底部；花愿与交付到账一致）
    this._buildRewardBadge();
    this._buildExchangeRewardBadge();
    this._buildMidAutumnLanternBadge();

    // 档位角标（需求面板左上角小圆标）
    this._buildTierBadge();

    // 需求面板单独居中（宽度不含完成按钮）
    const panelLeft = -PANEL_W / 2;

    const panelShadow = new PIXI.Graphics();
    panelShadow.beginFill(0x8B7355, 0.18);
    panelShadow.drawRoundedRect(panelLeft + 2, 3, PANEL_W, PANEL_H, 12);
    panelShadow.endFill();
    this._infoPanel.addChild(panelShadow);

    const panelTex = TextureCache.get('order_panel');
    if (panelTex) {
      const panelBg = new PIXI.Sprite(panelTex);
      panelBg.anchor.set(0.5, 0);
      panelBg.width = PANEL_W;
      panelBg.height = PANEL_H;
      panelBg.position.set(0, 0);
      this._infoPanel.addChild(panelBg);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xFFFBF2, 0.96);
      bg.drawRoundedRect(panelLeft, 0, PANEL_W, PANEL_H, 12);
      bg.endFill();
      bg.lineStyle(1.5, 0xDEC090, 0.6);
      bg.drawRoundedRect(panelLeft, 0, PANEL_W, PANEL_H, 12);
      this._infoPanel.addChild(bg);
    }

    // 需求槽位（在面板矩形内水平居中）
    const slots = this._customer.slots;
    const totalSlotW = slots.length * SLOT_SIZE + (slots.length - 1) * SLOT_GAP;
    const slotStartX = panelLeft + (PANEL_W - totalSlotW) / 2;
    const slotY = (PANEL_H - SLOT_SIZE) / 2;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const sx = slotStartX + i * (SLOT_SIZE + SLOT_GAP);
      const filled = this._isDemandSlotFilled(slot);
      this._drawSlotItem(sx, slotY, slot.itemId, filled);
    }

    this._buildTimedOrderBadge();

    // 全部满足 → 完成按钮在半身像右侧肩颈区域
    if (allDone) {
      this._showCompleteBtn();
    }
  }

  /**
   * 需求槽对勾：同客人多槽同款须 1:1（仅 lockedCellIndex）；
   * 不同客人可共享棋盘物示意（棋盘有货即可打勾）。
   */
  private _isDemandSlotFilled(slot: CustomerInstance['slots'][number]): boolean {
    if (slot.lockedCellIndex >= 0) return true;
    if (!this._customer) return false;
    const sameItemSlots = this._customer.slots.filter(s => s.itemId === slot.itemId).length;
    if (sameItemSlots > 1) return false;
    return BoardManager.hasOpenCellWithItem(slot.itemId);
  }

  private _rewardBadge: PIXI.Container | null = null;

  /** 单行花愿/钻石胶囊（与改版前单颗徽章一致） */
  private _makeRewardCapsule(
    lineItems: { icon: string; value: number; prefix?: string; fill?: number }[],
    fontSize = 16,
  ): { node: PIXI.Container; w: number; h: number } {
    const iconSize = REWARD_BADGE_ICON;
    const gap = 4;
    const rowH = iconSize;

    const content = new PIXI.Container();
    let offsetX = 0;
    for (const item of lineItems) {
      const tex = TextureCache.get(item.icon);
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0, 0.5);
        sp.width = iconSize;
        sp.height = iconSize;
        sp.position.set(offsetX, rowH / 2);
        content.addChild(sp);
        offsetX += iconSize + gap;
      } else if (item.icon === 'event_jewelry_1') {
        this._drawEventStoneRewardFallback(content, offsetX, rowH / 2, iconSize);
        offsetX += iconSize + gap;
      }
      const val = new PIXI.Text(`${item.prefix ?? ''}${item.value}`, {
        fontSize,
        fill: item.fill ?? 0x7A4A2A,
        fontFamily: FONT_FAMILY,
        fontWeight: 'bold',
      });
      val.anchor.set(0, 0.5);
      val.position.set(offsetX, rowH / 2);
      content.addChild(val);
      offsetX += val.width + 8;
    }

    const bw = content.width + REWARD_BADGE_PAD_X * 2;
    const bh = rowH + REWARD_BADGE_PAD_Y * 2;
    const cornerR = Math.min(REWARD_BADGE_RADIUS, bw / 2, bh / 2);

    const bg = new PIXI.Graphics();
    bg.beginFill(0xFFF2C2, 0.92);
    bg.lineStyle(2, 0xE3B15C, 0.85);
    bg.drawRoundedRect(0, 0, bw, bh, cornerR);
    bg.endFill();

    content.position.set(REWARD_BADGE_PAD_X, REWARD_BADGE_PAD_Y);

    const node = new PIXI.Container();
    node.addChild(bg);
    node.addChild(content);
    return { node, w: bw, h: bh };
  }

  private _drawEventStoneRewardFallback(target: PIXI.Container, x: number, cy: number, size: number): void {
    const g = new PIXI.Graphics();
    const cx = x + size / 2;
    const top = cy - size * 0.43;
    const mid = cy - size * 0.08;
    const bottom = cy + size * 0.43;
    g.lineStyle(1.5, 0xffffff, 0.9);
    g.beginFill(0x37c678, 1);
    g.drawPolygon([
      cx, top,
      cx + size * 0.4, mid,
      cx + size * 0.18, bottom,
      cx - size * 0.18, bottom,
      cx - size * 0.4, mid,
    ]);
    g.endFill();
    g.beginFill(0xb86cff, 0.42);
    g.drawPolygon([cx, top + 2, cx + size * 0.18, mid, cx, bottom - 2, cx - size * 0.18, mid]);
    g.endFill();
    target.addChild(g);
  }

  private _buildRewardBadge(): void {
    if (!this._customer) return;
    const badge = new PIXI.Container();
    badge.position.set(PANEL_W / 2, REWARD_BADGE_Y);
    badge.eventMode = 'none';

    const baseItems: { icon: string; value: number }[] = [
      { icon: 'icon_huayuan', value: this._customer.huayuanReward },
    ];
    if (this._customer.orderType === 'timed' && (this._customer.diamondReward ?? 0) > 0) {
      baseItems.push({ icon: 'icon_gem', value: this._customer.diamondReward ?? 0 });
    }

    const capsules: { node: PIXI.Container; w: number; h: number }[] = [
      this._makeRewardCapsule(baseItems, 16),
    ];

    // 首饰活动原石：命中订单在花愿奖励基础上额外展示原石图标 + 数量
    const stoneReward = this._customer.eventStoneReward ?? 0;
    if (stoneReward > 0) {
      const stoneCap = this._makeRewardCapsule([
        { icon: 'event_jewelry_1', value: stoneReward, fill: 0x6B51B0 },
      ], 16);
      stoneCap.node.name = 'eventStoneRewardCapsule';
      capsules.push(stoneCap);
    }

    const workshopRewards = this._customer.workshopMaterialRewards ?? [];
    const workshopMaterialCount = workshopRewards
      .reduce((sum, r) => sum + Math.max(0, r.count), 0);
    if (workshopMaterialCount > 0) {
      const matIcon = resolveWorkshopMaterialIconKey(workshopRewards[0]?.materialId ?? '');
      const workshopCap = this._makeRewardCapsule([
        { icon: matIcon, value: workshopMaterialCount, prefix: '+', fill: 0x7b5bb8 },
      ], 16);
      workshopCap.node.name = 'workshopMaterialRewardCapsule';
      capsules.push(workshopCap);
    }

    const weekendBonus = this._customer.weekendHuayuanBonus ?? 0;
    if (weekendBonus > 0) {
      capsules.push(this._makeRewardCapsule([
        { icon: 'icon_huayuan', value: weekendBonus, prefix: '+', fill: 0x2E7D32 },
      ], 16));
    }

    const maxW = Math.max(...capsules.map((c) => c.w));
    let y = 0;
    for (const cap of capsules) {
      cap.node.position.set(maxW - cap.w, y);
      badge.addChild(cap.node);
      y += cap.h + REWARD_BADGE_CAPSULE_GAP;
    }
    const totalH = y - (capsules.length > 1 ? REWARD_BADGE_CAPSULE_GAP : 0);

    badge.pivot.set(maxW, totalH / 2);
    badge.zIndex = 8;
    this.addChild(badge);
    this._rewardBadge = badge;
    this.sortChildren();
  }

  private _clearRewardBadge(): void {
    if (this._rewardBadge) {
      if (this._rewardBadge.parent) {
        this._rewardBadge.parent.removeChild(this._rewardBadge);
      }
      this._rewardBadge.destroy({ children: true });
      this._rewardBadge = null;
    }
  }

  private _buildExchangeRewardBadge(): void {
    this._clearExchangeRewardBadge();
    if (!this._customer) return;
    const fanReward = this._customer.exchangeEventReward ?? 0;
    if (fanReward <= 0) return;

    const { art, colors } = ACTIVE_EXCHANGE_THEME;
    const fanCap = this._makeRewardCapsule([
      { icon: art.currencyIconKey, value: fanReward, fill: colors.badgeFill },
    ], 16);
    const badge = fanCap.node;
    badge.name = 'exchangeEventRewardCapsule';
    badge.eventMode = 'none';
    badge.zIndex = 12;

    let x = -CARD_LAYOUT_HALF + 6;
    let y = AVATAR_FEET_Y - 92;
    const avatar = this._getAvatarSpriteMetrics();
    if (avatar) {
      const gapOutside = 6;
      x = -avatar.halfW - fanCap.w - gapOutside;
      y = avatar.topY + avatar.fullH * 0.56 - fanCap.h / 2;
      const minX = -CARD_LAYOUT_HALF + 4;
      x = Math.max(minX, x);
    }

    badge.position.set(x, y);
    this.addChild(badge);
    this._exchangeRewardBadge = badge;
    this.sortChildren();
  }

  getMidAutumnLanternRewardIconLocalCenter(): PIXI.Point | null {
    const cap = this._midAutumnLanternBadge;
    if (!cap) return null;
    const iconCx = REWARD_BADGE_PAD_X + REWARD_BADGE_ICON / 2;
    const iconCy = cap.height / 2;
    const g = cap.toGlobal(new PIXI.Point(iconCx, iconCy));
    const local = this.toLocal(g);
    return new PIXI.Point(local.x, local.y);
  }

  private _buildMidAutumnLanternBadge(): void {
    this._clearMidAutumnLanternBadge();
    if (!this._customer) return;
    const lanternReward = this._customer.midAutumnLanternReward ?? 0;
    if (lanternReward <= 0) return;

    const lanternCap = this._makeRewardCapsule([
      { icon: ACTIVE_WHEEL_THEME.art.currencyIconKey, value: lanternReward, fill: ACTIVE_WHEEL_THEME.colors.badgeFill },
    ], 16);
    const badge = lanternCap.node;
    badge.name = 'midAutumnLanternRewardCapsule';
    badge.eventMode = 'none';
    badge.zIndex = 12;

    let x = -CARD_LAYOUT_HALF + 6;
    let y = AVATAR_FEET_Y - 92;
    const avatar = this._getAvatarSpriteMetrics();
    if (avatar) {
      const gapOutside = 6;
      x = -avatar.halfW - lanternCap.w - gapOutside;
      y = avatar.topY + avatar.fullH * 0.56 - lanternCap.h / 2;
      const minX = -CARD_LAYOUT_HALF + 4;
      x = Math.max(minX, x);
    }
    if (this._exchangeRewardBadge) {
      y += lanternCap.h + 6;
    }

    badge.position.set(x, y);
    this.addChild(badge);
    this._midAutumnLanternBadge = badge;
    this.sortChildren();
  }

  private _clearMidAutumnLanternBadge(): void {
    if (!this._midAutumnLanternBadge) return;
    if (this._midAutumnLanternBadge.parent) {
      this._midAutumnLanternBadge.parent.removeChild(this._midAutumnLanternBadge);
    }
    this._midAutumnLanternBadge.destroy({ children: true });
    this._midAutumnLanternBadge = null;
  }

  private _clearExchangeRewardBadge(): void {
    if (!this._exchangeRewardBadge) return;
    if (this._exchangeRewardBadge.parent) {
      this._exchangeRewardBadge.parent.removeChild(this._exchangeRewardBadge);
    }
    this._exchangeRewardBadge.destroy({ children: true });
    this._exchangeRewardBadge = null;
  }

  private static readonly TIER_BADGE_R = 11;

  private _tierBadge: PIXI.Container | null = null;

  private _buildTierBadge(): void {
    this._clearTierBadge();
    if (!this._customer) return;
    const tier: OrderTier = (this._customer as any).tier ?? 'C';
    const color = TIER_COLORS[tier] ?? 0x999999;

    const badge = new PIXI.Container();
    const r = CustomerView.TIER_BADGE_R;
    const bg = new PIXI.Graphics();
    bg.beginFill(color, 0.92);
    bg.drawCircle(0, 0, r);
    bg.endFill();
    badge.addChild(bg);

    const label = new PIXI.Text(tier, {
      fontSize: 12,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
    });
    label.anchor.set(0.5, 0.5);
    badge.addChild(label);

    badge.position.set(-PANEL_W / 2 + r + 2, PANEL_Y - r - 2);
    badge.zIndex = 10;
    badge.eventMode = 'none';
    this.addChild(badge);
    this._tierBadge = badge;
  }

  private _clearTierBadge(): void {
    if (this._tierBadge) {
      if (this._tierBadge.parent) this._tierBadge.parent.removeChild(this._tierBadge);
      this._tierBadge.destroy({ children: true });
      this._tierBadge = null;
    }
  }

  private _staminaChestBadge: PIXI.Sprite | null = null;

  /** 胸像宽高（锚点 0.5,1 @ AVATAR_FEET_Y），无贴图时返回 null */
  private _getAvatarSpriteMetrics(): { halfW: number; fullH: number; topY: number } | null {
    if (!this._avatarSprite.visible || !this._avatarSprite.texture || this._avatarSprite.texture.width <= 0) {
      return null;
    }
    const halfW = (this._avatarSprite.texture.width * this._avatarSprite.scale.x) / 2;
    const fullH = this._avatarSprite.texture.height * this._avatarSprite.scale.y;
    return { halfW, fullH, topY: this._avatarSprite.y - fullH };
  }

  private _buildStaminaChestBadge(): void {
    this._clearStaminaChestBadge();
    if (!this._customer?.staminaChestReward) return;

    const chestId = this._customer.staminaChestReward;
    const tex = TextureCache.get(chestId);
    if (!tex || tex.height <= 0) return;

    const iconSize = 52;
    const icon = new PIXI.Sprite(tex);
    icon.anchor.set(0.5, 0.5);
    icon.scale.set(iconSize / Math.max(tex.height, 1));
    icon.eventMode = 'none';
    icon.zIndex = 14;

    // 浮在胸像左缘外（肩颈高度），不压头发；倒计时仍在右上
    let x = -72;
    let y = AVATAR_FEET_Y - 82;
    const avatar = this._getAvatarSpriteMetrics();
    if (avatar) {
      const gapOutside = 6;
      x = -avatar.halfW - iconSize / 2 - gapOutside;
      y = avatar.topY + avatar.fullH * 0.55;
      const minX = -CARD_LAYOUT_HALF + iconSize / 2 + 6;
      x = Math.max(minX, x);
    }
    icon.position.set(x, y);
    this.addChild(icon);
    this._staminaChestBadge = icon;
    this.sortChildren();
  }

  private _clearStaminaChestBadge(): void {
    if (this._staminaChestBadge) {
      if (this._staminaChestBadge.parent) {
        this._staminaChestBadge.parent.removeChild(this._staminaChestBadge);
      }
      this._staminaChestBadge.destroy({ children: true });
      this._staminaChestBadge = null;
    }
  }

  private _timedOrderBadge: PIXI.Container | null = null;

  private _buildTimedOrderBadge(): void {
    this._clearTimedOrderBadge();
    if (!this._customer || this._customer.orderType !== 'timed') return;
    const remaining = Math.max(0, Math.ceil(this._customer.timeLimit ?? 0));
    const urgent = remaining <= 30 * 60;
    const labelText = this._formatTimedOrderRemaining(remaining);

    const badge = new PIXI.Container();
    badge.eventMode = 'none';

    const row = new PIXI.Container();
    const rowH = TIMED_BADGE_ICON_H;
    let contentW = 0;

    const swTex = TextureCache.get(TIMED_BADGE_STOPWATCH_KEY);
    if (swTex) {
      const sw = new PIXI.Sprite(swTex);
      const sc = TIMED_BADGE_ICON_H / Math.max(swTex.height, 1);
      sw.scale.set(sc);
      sw.anchor.set(0, 0.5);
      sw.position.set(0, rowH / 2);
      row.addChild(sw);
      contentW += sw.width + TIMED_BADGE_ICON_TEXT_GAP;
    }

    const label = new PIXI.Text(labelText, {
      fontSize: 15,
      fill: urgent ? 0xFFFFFF : 0x3D5088,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      ...(urgent
        ? { stroke: 0x8A1E1E, strokeThickness: 2 }
        : {}),
    });
    label.anchor.set(0, 0.5);
    label.position.set(contentW, rowH / 2);
    row.addChild(label);
    contentW += label.width;

    const bw = contentW + TIMED_BADGE_PAD_X * 2;
    const bh = rowH + TIMED_BADGE_PAD_Y * 2;
    const bg = new PIXI.Graphics();
    bg.beginFill(urgent ? 0xE85A5A : 0xDCE6FF, urgent ? 0.96 : 0.94);
    bg.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, TIMED_BADGE_CORNER_R);
    bg.endFill();
    bg.lineStyle(1.5, urgent ? 0xFFFFFF : 0x6E88D8, urgent ? 0.85 : 0.72);
    bg.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, TIMED_BADGE_CORNER_R);

    row.position.set(-bw / 2 + TIMED_BADGE_PAD_X, -bh / 2 + TIMED_BADGE_PAD_Y);

    badge.addChild(bg);
    badge.addChild(row);
    badge.zIndex = 20;

    // 放在头像右上侧，避免需求面板下缘被 CustomerScrollArea 的遮罩裁掉。
    let badgeX = 58;
    let badgeY = AVATAR_FEET_Y - 142;
    if (this._avatarSprite.visible && this._avatarSprite.texture && this._avatarSprite.texture.width > 0) {
      const halfW = (this._avatarSprite.texture.width * this._avatarSprite.scale.x) / 2;
      const fullH = this._avatarSprite.texture.height * this._avatarSprite.scale.y;
      badgeX = Math.min(PANEL_W / 2 - bw / 2 - 2, halfW + bw / 2 - 24);
      badgeY = this._avatarSprite.y - fullH + 28;
    }
    badge.position.set(badgeX, badgeY);

    this.addChild(badge);
    this._timedOrderBadge = badge;
    this.sortChildren();
  }

  private _clearTimedOrderBadge(): void {
    if (this._timedOrderBadge) {
      if (this._timedOrderBadge.parent) this._timedOrderBadge.parent.removeChild(this._timedOrderBadge);
      this._timedOrderBadge.destroy({ children: true });
      this._timedOrderBadge = null;
    }
  }

  private _formatTimedOrderRemaining(seconds: number): string {
    const totalMinutes = Math.max(0, Math.ceil(seconds / 60));
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h}h${m.toString().padStart(2, '0')}m`;
  }

  private _drawSlotItem(x: number, y: number, itemId: string, filled: boolean): void {
    const cs = SLOT_FRAME_SIZE;
    const slotOffset = (SLOT_SIZE - SLOT_FRAME_SIZE) / 2;
    const slotX = x + slotOffset;
    const slotY = y + slotOffset;
    const def = ITEM_DEFS.get(itemId);
    if (!def) return;

    const checkPad = Math.max(4, Math.round(cs * 0.07));
    /** 满足：与棋盘订单格一致的薄荷浅底 + 绿描边 + 更大对钩 */
    const checkTarget = Math.min(40, Math.max(28, Math.round(cs * 0.46)));

    const texture = TextureCache.get(def.icon);
    if (texture) {
      const sprite = new PIXI.Sprite(texture);
      // 图标按整格 SLOT_SIZE 适配（略大于浅色框），需求物更醒目
      const iconFit = SLOT_SIZE;
      const s = Math.min(iconFit / texture.width, iconFit / texture.height);
      sprite.scale.set(s);
      sprite.anchor.set(0.5, 0.5);
      sprite.position.set(slotX + cs / 2, slotY + cs / 2);

      this._infoPanel.addChild(sprite);

      if (isBoardToolInteract(def.interactType)) {
        const spark = new ToolSparkleLayer(cs, cs);
        spark.position.set(slotX, slotY);
        this._infoPanel.addChild(spark);
        const shell = new PIXI.Container();
        shell.position.set(slotX, slotY);
        const energy = createToolEnergySprite(cs, cs, { maxSideFrac: 0.28, pad: 5 });
        if (energy) {
          if (filled) energy.position.y -= 14;
          shell.addChild(energy);
          this._infoPanel.addChild(shell);
        }
      }
    } else {
      const iconColor = this._getLineColor(def.line);
      const fg = new PIXI.Graphics();
      fg.beginFill(iconColor, 0.15);
      fg.drawRoundedRect(slotX + 2, slotY + 2, cs - 4, cs - 4, 4);
      fg.endFill();
      fg.beginFill(iconColor, 0.3);
      fg.drawCircle(slotX + cs / 2, slotY + cs / 2 - 2, cs * 0.22);
      fg.endFill();
      
      this._infoPanel.addChild(fg);

      const emoji = this._getCategoryEmoji(def.category);
      const nameTxt = new PIXI.Text(
        emoji + (def.name.length > 3 ? def.name.substring(0, 3) : def.name),
        { fontSize: 7, fill: COLORS.TEXT_DARK, fontFamily: FONT_FAMILY, align: 'center' },
      );
      nameTxt.anchor.set(0.5, 1);
      nameTxt.position.set(slotX + cs / 2, slotY + cs - 1);
      
      this._infoPanel.addChild(nameTxt);
    }

    if (filled) {
      const badgeTex = TextureCache.get('ui_order_check_badge');
      if (badgeTex) {
        const sp = new PIXI.Sprite(badgeTex);
        const s = checkTarget / Math.max(badgeTex.width, badgeTex.height);
        sp.scale.set(s);
        sp.anchor.set(1, 1);
        sp.position.set(slotX + cs - checkPad, slotY + cs - checkPad);
        this._infoPanel.addChild(sp);
      } else {
        const cr = Math.max(11, Math.round(checkTarget * 0.38));
        const cx = slotX + cs - checkPad;
        const cy = slotY + cs - checkPad;
        const check = new PIXI.Graphics();
        check.beginFill(0x4CAF50);
        check.drawCircle(cx, cy, cr);
        check.endFill();
        this._infoPanel.addChild(check);

        const checkMark = new PIXI.Text('√', {
          fontSize: Math.round(checkTarget * 0.48),
          fill: 0xFFFFFF,
          fontWeight: 'bold',
        });
        checkMark.anchor.set(0.5, 0.5);
        checkMark.position.set(cx, cy);
        this._infoPanel.addChild(checkMark);
      }
    }
  }

  // ========== 完成按钮 ==========

  private _showCompleteBtn(): void {
    if (this._completeBtn) return;

    const BTN_W = COMPLETE_BTN_W;
    const BTN_H = COMPLETE_BTN_H;
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    const btnTex = TextureCache.get('ui_complete_btn');
    if (btnTex) {
      const sp = new PIXI.Sprite(btnTex);
      sp.width = BTN_W;
      sp.height = BTN_H;
      sp.anchor.set(0.5, 0.5);
      btn.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0x4CAF50);
      bg.drawRoundedRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
      bg.endFill();
      bg.lineStyle(2, 0x388E3C, 0.5);
      bg.drawRoundedRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
      btn.addChild(bg);
    }

    const txt = new PIXI.Text('完成', {
      fontSize: 18,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x1b5e20,
      strokeThickness: 3,
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowAlpha: 0.35,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
    });
    txt.anchor.set(0.5, 0.5);
    btn.addChild(txt);

    const btnCenterX = COMPLETE_BTN_X;
    const btnCenterY = COMPLETE_BTN_Y;
    btn.position.set(btnCenterX, btnCenterY);
    btn.zIndex = 2000;
    btn.on('pointertap', () => {
      if (this._customer) {
        const globalPos = this.toGlobal(new PIXI.Point(0, 0));
        EventBus.emit('customer:requestDeliver', this._customer.uid, this._customer, globalPos);
        btn.eventMode = 'none';
      }
    });

    this.addChild(btn);
    this.sortChildren();
    this._completeBtn = btn;

    const proxy = { t: 0 };
    this._bounceTween = TweenManager.to({
      target: proxy,
      props: { t: 600 },
      duration: 600,
      onUpdate: () => {
        if (this._completeBtn && !this._completeBtn.destroyed) {
          this._completeBtn.y = btnCenterY + Math.sin(proxy.t * 0.5) * 2;
        }
      },
    });
  }

  private _stopBounce(): void {
    if (this._bounceTween) {
      TweenManager.cancel(this._bounceTween);
      this._bounceTween = null;
    }
  }

  private _clearCompleteBtn(): void {
    this._stopBounce();
    if (this._completeBtn) {
      if (this._completeBtn.parent) {
        this._completeBtn.parent.removeChild(this._completeBtn);
      }
      this._completeBtn.destroy({ children: true });
      this._completeBtn = null;
    }
  }

  /**
   * 当该客人 12 张卡收满并拿到永久订单加成后，在头像右上角放一个心形小角标。
   * 点击角标显示当前永久加成效果；非角标区域照常透传给 CustomerScrollArea 的横向滑动 hitArea。
   */
  private _refreshAffinityHeartBadge(): void {
    this._clearAffinityHeartBadge();
    const c = this._customer;
    if (!c) return;
    if (!AffinityManager.isAffinityType(c.typeId)) return;
    const mult = AffinityManager.huayuanMultFor(c.typeId);
    if (mult <= 1) return;

    const badge = new PIXI.Container();
    badge.zIndex = 8;
    const tex = TextureCache.get('icon_heart');
    if (tex && tex.width > 0) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const targetSize = 26;
      const k = targetSize / Math.max(tex.width, tex.height);
      sp.scale.set(k);
      badge.addChild(sp);
    } else {
      const fallback = new PIXI.Text('♥', {
        fontSize: 22,
        fill: 0xff5470,
        fontFamily: FONT_FAMILY,
        fontWeight: 'bold',
      } as PIXI.TextStyle);
      fallback.anchor.set(0.5);
      badge.addChild(fallback);
    }

    let badgeX = 38;
    let badgeY = AVATAR_FEET_Y - 150;
    if (this._avatarSprite.visible && this._avatarSprite.texture && this._avatarSprite.texture.width > 0) {
      const halfW = (this._avatarSprite.texture.width * this._avatarSprite.scale.x) / 2;
      const fullH = this._avatarSprite.texture.height * this._avatarSprite.scale.y;
      badgeX = halfW - 4;
      badgeY = this._avatarSprite.y - fullH + 8;
    }
    badge.position.set(badgeX, badgeY);

    badge.eventMode = 'static';
    badge.cursor = 'pointer';
    const hit = new PIXI.Circle(0, 0, 18);
    badge.hitArea = hit;
    badge.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      const cur = this._customer;
      if (!cur) return;
      const curMult = AffinityManager.huayuanMultFor(cur.typeId);
      if (curMult <= 1) return;
      const pct = Math.round((curMult - 1) * 100);
      const bondName = AFFINITY_MAP.get(cur.typeId)?.bondName ?? cur.name ?? '该客人';
      ToastMessage.show(`${bondName}订单永久 +${pct}% 花愿`);
    });

    this._affinityHeartBadge = badge;
    this.addChild(badge);
    this.sortChildren();
  }

  private _clearAffinityHeartBadge(): void {
    if (!this._affinityHeartBadge) return;
    if (this._affinityHeartBadge.parent) {
      this._affinityHeartBadge.parent.removeChild(this._affinityHeartBadge);
    }
    this._affinityHeartBadge.destroy({ children: true });
    this._affinityHeartBadge = null;
  }

  // ========== 颜色工具 ==========

  private _getCategoryEmoji(category: Category): string {
    switch (category) {
      case Category.FLOWER: return '花';
      case Category.DRINK: return '饮';
      default: return '物';
    }
  }

  private _getLineColor(line: string): number {
    switch (line) {
      case FlowerLine.FRESH: return COLORS.FLOWER_FRESH;
      case FlowerLine.BOUQUET: return COLORS.FLOWER_BOUQUET;
      case FlowerLine.WRAP: return COLORS.FLOWER_WRAP;
      case FlowerLine.GREEN: return COLORS.FLOWER_GREEN;
      case DrinkLine.BUTTERFLY: return COLORS.DRINK_BUTTERFLY;
      case DrinkLine.COLD: return COLORS.DRINK_COLD;
      case DrinkLine.DESSERT: return COLORS.DRINK_DESSERT;
      case DrinkLine.MOONCAKE: return COLORS.DRINK_MOONCAKE;
      case DrinkLine.GINGERBREAD: return COLORS.DRINK_GINGERBREAD;
      case DrinkLine.WINTER_TEA: return COLORS.DRINK_WINTER_TEA;
      default: return 0x999999;
    }
  }
}
