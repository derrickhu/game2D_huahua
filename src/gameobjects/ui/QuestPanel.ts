/**
 * 每日挑战（v2 整体重设计）
 *
 * 结构（自上而下，全部为独立卡片、固定间距纵向排布，不再按整张壳图比例对位）：
 *   标准面板壳（紫框 + 金扇贝标题 + 红叉）
 *   ├─ 头部卡：今日完成 x/y + 进度条 + 刷新倒计时 + 全清礼盒
 *   ├─ 任务列表（可滚动）：类型徽章 / 标题 + 细进度条 / 奖励格或「领取」或已领印章
 *   ├─ 周进度卡：本周积分 + 轨道 + 4 个里程碑节点
 *   └─ 一键领取（有可领时显示）
 *
 * 平台约束（docs/PixiJS微信小游戏真机适配踩坑记录.md）：只用 Sprite / Graphics / Text 与 Graphics mask；
 * 不用 filters / NineSlicePlane / generateTexture。卡片横向拉伸用同一张图的子纹理三段 Sprite。
 * QuestManager 的数据与领奖逻辑不变。
 */
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TweenManager, Ease } from '@/core/TweenManager';
import { EventBus } from '@/core/EventBus';
import { attachCanvasMoveUp, eventClientPoint, type TouchCanvasLike } from '@/utils/canvasInteraction';
import { RewardFlyCoordinator, type RewardFlyItem } from '@/core/RewardFlyCoordinator';
import { QuestManager } from '@/managers/QuestManager';
import { ITEM_DEFS } from '@/config/ItemConfig';
import { TextureCache } from '@/utils/TextureCache';
import { DESIGN_WIDTH, FONT_FAMILY } from '@/config/Constants';
import type { DailyChallengeReward, DailyQuestKind, DailyQuestTemplate } from '@/config/DailyChallengeConfig';
import { getDailyChallengeTierById } from '@/config/DailyChallengeTierConfig';
import { getNextWeekResetTimeMs, msUntilNextDailyResetAt5am } from '@/utils/WeeklyCycle';
import {
  createStandardPanelShell,
  standardShellContentMetrics,
} from '@/gameobjects/ui/kit/StandardPanelShell';
import { createSemanticButton } from '@/gameobjects/ui/kit/SemanticButton';
import { startBreathPulse } from '@/gameobjects/ui/kit/Pulse';
import { UI_COLORS } from '@/gameobjects/ui/kit/UITheme';

// ─────────────────────────── 布局常量（设计坐标） ───────────────────────────
const PANEL_W = 700;
const PANEL_MAX_H = 1200;
const SECTION_GAP = 14;
const HEADER_H = 140;
const TASK_CARD_H = 100;
const TASK_CARD_GAP = 12;
const WEEKLY_H = 156;
const CLAIM_ALL_ZONE_H = 76;
const PROGRESS_BAR_H = 22;
const REWARD_SLOT = 64;

// 美术切图里任务卡左侧徽章槽中心（相对卡片高度的比例；卡底有立体厚边，槽心略高于正中），
// 横向三段拉伸左帽宽度（相对高度，须完整包住徽章槽）
const TASK_CARD_BADGE_CX_RATIO = 0.46;
const TASK_CARD_BADGE_CY_RATIO = 0.47;
const TASK_CARD_LEFT_CAP_RATIO = 1.15;
const CARD_RIGHT_CAP_RATIO = 0.45;

const COLOR_TITLE = UI_COLORS.TEXT_DARK;
const COLOR_MUTED = 0x8a6f5c;
const COLOR_BAR_FILL = 0x7fd3a8;
const COLOR_BAR_FILL_HI = 0xa8e6c5;
const COLOR_WEEK_FILL = 0xffc94a;
const COLOR_WEEK_FILL_HI = 0xffe08a;

// ─────────────────────────── 文本样式 ───────────────────────────
function textStyle(fontSize: number, fill: number, bold = true, extra?: Partial<PIXI.ITextStyle>): PIXI.ITextStyle {
  return {
    fontFamily: FONT_FAMILY,
    fontSize,
    fill,
    fontWeight: bold ? 'bold' : 'normal',
    ...extra,
  } as PIXI.ITextStyle;
}

function qtyStyle(fontSize: number): PIXI.ITextStyle {
  return textStyle(fontSize, 0xffffff, true, { stroke: 0x5d4037, strokeThickness: 3 });
}

// ─────────────────────────── 工具函数 ───────────────────────────
function formatHms(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map(n => (n < 10 ? `0${n}` : String(n))).join(':');
}

function formatWeekRemain(ms: number): string {
  if (ms <= 0) return '即将刷新';
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  if (d > 0) return `${d}天${h}小时`;
  const m = Math.floor((ms % 3600000) / 60000);
  return `${h}小时${m}分`;
}

function rewardQtyText(r: DailyChallengeReward): string | null {
  if (r.itemId) return `×${r.itemCount ?? 1}`;
  if (r.diamond) return String(r.diamond);
  if (r.stamina) return String(r.stamina);
  if (r.huayuan) return String(r.huayuan);
  if (r.flowerSignTickets) return String(r.flowerSignTickets);
  return null;
}

function rewardTextureKey(r: DailyChallengeReward): string | undefined {
  if (r.itemId) return ITEM_DEFS.get(r.itemId)?.icon ?? r.itemId;
  if (r.diamond) return 'icon_gem';
  if (r.stamina) return 'icon_energy';
  if (r.huayuan) return 'icon_huayuan';
  if (r.flowerSignTickets) return 'icon_flower_sign_coin';
  return undefined;
}

/** 领取后飞入动效：`QuestManager` 已即时到账，道具类 `grantOnArrive: false` 避免重复入库 */
function rewardToFlyItems(r: DailyChallengeReward): RewardFlyItem[] {
  const items: RewardFlyItem[] = [];
  if (r.huayuan) items.push({ type: 'huayuan', textureKey: 'icon_huayuan', amount: r.huayuan });
  if (r.diamond) items.push({ type: 'diamond', textureKey: 'icon_gem', amount: r.diamond });
  if (r.stamina) items.push({ type: 'stamina', textureKey: 'icon_energy', amount: r.stamina });
  if (r.flowerSignTickets) {
    items.push({ type: 'flowerSignTicket', textureKey: 'icon_flower_sign_coin', amount: r.flowerSignTickets });
  }
  if (r.itemId && ITEM_DEFS.has(r.itemId)) {
    const def = ITEM_DEFS.get(r.itemId)!;
    items.push({
      type: 'rewardBox',
      textureKey: def.icon,
      amount: Math.max(1, Math.floor(r.itemCount ?? 1)),
      itemId: r.itemId,
      grantOnArrive: false,
    });
  }
  return items;
}

/** 多条奖励合并为一组飞入粒子（一键领取） */
function mergeRewardsToFlyItems(rewards: DailyChallengeReward[]): RewardFlyItem[] {
  const merged: DailyChallengeReward = {};
  const itemMap = new Map<string, number>();
  for (const r of rewards) {
    if (r.huayuan) merged.huayuan = (merged.huayuan ?? 0) + r.huayuan;
    if (r.diamond) merged.diamond = (merged.diamond ?? 0) + r.diamond;
    if (r.stamina) merged.stamina = (merged.stamina ?? 0) + r.stamina;
    if (r.flowerSignTickets) merged.flowerSignTickets = (merged.flowerSignTickets ?? 0) + r.flowerSignTickets;
    if (r.itemId && r.itemCount) itemMap.set(r.itemId, (itemMap.get(r.itemId) ?? 0) + r.itemCount);
  }
  const items = rewardToFlyItems(merged);
  for (const [itemId, count] of itemMap) {
    const def = ITEM_DEFS.get(itemId);
    if (!def || count <= 0) continue;
    items.push({ type: 'rewardBox', textureKey: def.icon, amount: count, itemId, grantOnArrive: false });
  }
  return items;
}

const KIND_ICON_KEY: Record<DailyQuestKind, string> = {
  huayuan: 'quest_v2_icon_flower_coin',
  merge: 'quest_v2_icon_merge',
  deliver: 'quest_v2_icon_order',
  diamond: 'icon_gem',
};

function iconSprite(key: string | undefined, maxSide: number): PIXI.Sprite | null {
  if (!key) return null;
  const tex = TextureCache.get(key);
  if (!tex || !(tex.width > 0)) return null;
  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.scale.set(maxSide / Math.max(tex.width, tex.height));
  sp.eventMode = 'none';
  return sp;
}

/**
 * 卡片横向三段拉伸：高度等比缩放到 h，左右帽保持原比例，中段只拉宽。
 * 只用 Sprite + 子纹理帧，与普通 Sprite 渲染路径一致。
 */
function hSlice3(key: string, w: number, h: number, leftCapRatio: number, rightCapRatio: number): PIXI.Container | null {
  const tex = TextureCache.get(key);
  if (!tex || !(tex.width > 0) || !tex.baseTexture || tex.baseTexture.destroyed) return null;
  const fw = tex.frame.width;
  const fh = tex.frame.height;
  const s = h / fh;
  let leftSrc = Math.round(fh * leftCapRatio);
  let rightSrc = Math.round(fh * rightCapRatio);
  if (leftSrc + rightSrc >= fw - 2 || (leftSrc + rightSrc) * s > w) {
    // 目标比原图还窄：直接整体缩放
    const sp = new PIXI.Sprite(tex);
    sp.width = w;
    sp.height = h;
    sp.eventMode = 'none';
    const c = new PIXI.Container();
    c.addChild(sp);
    return c;
  }
  leftSrc = Math.max(1, leftSrc);
  rightSrc = Math.max(1, rightSrc);
  const base = tex.baseTexture;
  const fx = tex.frame.x;
  const fy = tex.frame.y;
  const midSrc = fw - leftSrc - rightSrc;
  const leftW = Math.round(leftSrc * s);
  const rightW = Math.round(rightSrc * s);
  const midW = Math.max(1, w - leftW - rightW);

  const c = new PIXI.Container();
  const left = new PIXI.Sprite(new PIXI.Texture(base, new PIXI.Rectangle(fx, fy, leftSrc, fh)));
  left.width = leftW;
  left.height = h;
  const mid = new PIXI.Sprite(new PIXI.Texture(base, new PIXI.Rectangle(fx + leftSrc, fy, midSrc, fh)));
  mid.position.set(leftW - 1, 0);
  mid.width = midW + 2;
  mid.height = h;
  const right = new PIXI.Sprite(new PIXI.Texture(base, new PIXI.Rectangle(fx + fw - rightSrc, fy, rightSrc, fh)));
  right.position.set(w - rightW, 0);
  right.width = rightW;
  right.height = h;
  for (const sp of [mid, left, right]) {
    sp.eventMode = 'none';
    c.addChild(sp);
  }
  return c;
}

/** 美术未就绪时的同色代码卡片 */
function fallbackCard(w: number, h: number, fill: number, line: number, lineW = 2): PIXI.Graphics {
  const g = new PIXI.Graphics();
  const r = Math.min(26, h / 2);
  g.beginFill(0x4c2f4f, 0.08);
  g.drawRoundedRect(0, 4, w, h, r);
  g.endFill();
  g.beginFill(fill, 1);
  g.lineStyle(lineW, line, 1);
  g.drawRoundedRect(0, 0, w, h, r);
  g.endFill();
  g.eventMode = 'none';
  return g;
}

function cardBackground(
  key: string,
  w: number,
  h: number,
  leftCapRatio: number,
  fbFill: number,
  fbLine: number,
): PIXI.Container {
  return hSlice3(key, w, h, leftCapRatio, CARD_RIGHT_CAP_RATIO) ?? fallbackCard(w, h, fbFill, fbLine);
}

/** 进度条：轨道（三段拉伸切图或代码兜底）+ 圆角填充 + 中央文字 */
function buildProgressBar(
  w: number,
  h: number,
  progress: number,
  label: string | null,
  fill: number,
  fillHi: number,
): PIXI.Container {
  const root = new PIXI.Container();
  root.eventMode = 'none';
  const track = hSlice3('quest_v2_progress_track', w, h, 0.5, 0.5);
  if (track) {
    root.addChild(track);
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(0xe6ddd5);
    g.drawRoundedRect(0, 0, w, h, h / 2);
    g.endFill();
    root.addChild(g);
  }
  const inset = Math.max(2, Math.round(h * 0.16));
  const innerH = h - inset * 2;
  const p = Math.max(0, Math.min(1, progress));
  if (p > 0) {
    const fw = Math.max(innerH, (w - inset * 2) * p);
    const g = new PIXI.Graphics();
    g.beginFill(fill);
    g.drawRoundedRect(inset, inset, fw, innerH, innerH / 2);
    g.endFill();
    g.beginFill(fillHi, 0.75);
    g.drawRoundedRect(inset + innerH * 0.3, inset + innerH * 0.14, Math.max(0, fw - innerH * 0.6), innerH * 0.32, innerH * 0.16);
    g.endFill();
    root.addChild(g);
  }
  if (label) {
    const t = new PIXI.Text(label, textStyle(Math.max(13, Math.round(h * 0.66)), 0xffffff, true, {
      stroke: 0x5d4037,
      strokeThickness: 3,
    }));
    t.anchor.set(0.5);
    t.position.set(w / 2, h / 2);
    root.addChild(t);
  }
  return root;
}

function nativeClientToDesignY(clientY: number): number {
  return Game.clientToDesign(0, clientY).y;
}

// ─────────────────────────── 面板 ───────────────────────────
export class QuestPanel extends PIXI.Container {
  private _bg!: PIXI.Graphics;
  private _content!: PIXI.Container;
  private _isOpen = false;
  private _opening = false;
  private _countdownTimer: ReturnType<typeof setInterval> | null = null;
  private _dailyCountdownText: PIXI.Text | null = null;
  private _weeklyCountdownText: PIXI.Text | null = null;

  /** 任务列表：canvas 跟手滚动（微信小游戏 stage 级 pointermove 常丢，与 MerchShopPanel 一致） */
  private _listListening = false;
  private _detachListScroll: (() => void) | null = null;
  private _listLastY = 0;
  private _listScrollY = 0;
  private _listMaxScroll = 0;
  private _listContent: PIXI.Container | null = null;

  /**
   * 领取奖励时在 pointerdown 栈内会 emit `quest:updated`；若立刻重建会 destroy 当前命中节点，
   * Pixi 仍在处理本次指针事件会读到 null；因此推迟到下一帧重建。
   */
  private _refreshRaf: number | null = null;
  private _assetUnsub: (() => void) | null = null;

  private readonly _onListCanvasMove = (ev: unknown): void => {
    if (!this._isOpen || !this._listListening || !this._listContent) return;
    const cur = nativeClientToDesignY(eventClientPoint(ev).y);
    const delta = this._listLastY - cur;
    this._listLastY = cur;
    this._listScrollY = Math.max(0, Math.min(this._listMaxScroll, this._listScrollY + delta));
    this._listContent.y = -this._listScrollY;
  };

  private readonly _onListCanvasUp = (): void => {
    this._finishListScroll();
  };

  constructor() {
    super();
    this.visible = false;
    this.zIndex = 5000;
    this._build();
    EventBus.on('quest:updated', () => {
      if (!this._isOpen || this._refreshRaf !== null) return;
      this._refreshRaf = requestAnimationFrame(() => {
        this._refreshRaf = null;
        if (this._isOpen) this._refresh();
      });
    });
  }

  open(): void {
    if (this._isOpen || this._opening) return;
    this._opening = true;
    void TextureCache.preloadPanelAssets('quest').finally(() => {
      this._opening = false;
      this._openReady();
    });
  }

  relayout(): void {
    if (!this.visible) return;
    this._drawDim();
    this._refresh();
  }

  close(): void {
    this._opening = false;
    if (!this._isOpen) return;
    this._isOpen = false;
    this._assetUnsub?.();
    this._assetUnsub = null;
    this._stopCountdownTimer();
    this._finishListScroll();

    TweenManager.cancelTarget(this._bg);
    TweenManager.cancelTarget(this._content);
    TweenManager.cancelTarget(this._content.scale);
    TweenManager.to({ target: this._bg, props: { alpha: 0 }, duration: 0.15, ease: Ease.easeInQuad });
    TweenManager.to({
      target: this._content,
      props: { alpha: 0 },
      duration: 0.15,
      ease: Ease.easeInQuad,
      onComplete: () => { this.visible = false; this.alpha = 1; },
    });
    TweenManager.to({ target: this._content.scale, props: { x: 0.9, y: 0.9 }, duration: 0.15, ease: Ease.easeInQuad });
  }

  private _build(): void {
    this._bg = new PIXI.Graphics();
    this._bg.eventMode = 'static';
    this._bg.on('pointerdown', () => this.close());
    this._drawDim();
    this.addChild(this._bg);

    this._content = new PIXI.Container();
    this.addChild(this._content);
  }

  private _drawDim(): void {
    this._bg.clear();
    this._bg.beginFill(0x000000, 0.5);
    this._bg.drawRect(0, 0, DESIGN_WIDTH, Game.logicHeight);
    this._bg.endFill();
  }

  private _openReady(): void {
    if (this._isOpen) return;
    this._isOpen = true;
    this.visible = true;
    this.alpha = 1;
    this._listScrollY = 0;
    this._assetUnsub = TextureCache.onAssetGroupLoaded('quest', () => {
      if (this._isOpen) this._refresh();
    });
    this._refresh();

    TweenManager.cancelTarget(this._bg);
    TweenManager.cancelTarget(this._content);
    TweenManager.cancelTarget(this._content.scale);
    this.position.set(0, 0);
    this.scale.set(1, 1);
    this._bg.alpha = 0;
    this._content.alpha = 0;
    this._content.scale.set(0.88);
    TweenManager.to({ target: this._bg, props: { alpha: 1 }, duration: 0.2, ease: Ease.easeOutQuad });
    TweenManager.to({ target: this._content, props: { alpha: 1 }, duration: 0.2, ease: Ease.easeOutQuad });
    TweenManager.to({ target: this._content.scale, props: { x: 1, y: 1 }, duration: 0.3, ease: Ease.easeOutBack });
  }

  // ─────────── 倒计时 ───────────
  private _startCountdownTimer(): void {
    this._stopCountdownTimer();
    this._countdownTimer = setInterval(() => this._tickCountdowns(), 1000);
  }

  private _stopCountdownTimer(): void {
    if (this._countdownTimer !== null) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  }

  private _dailyCountdownLabel(now: number): string {
    return `${formatHms(msUntilNextDailyResetAt5am(new Date(now)))} 后刷新`;
  }

  private _weeklyCountdownLabel(now: number): string {
    return `${formatWeekRemain(getNextWeekResetTimeMs(new Date(now)) - now)}后重置`;
  }

  private _tickCountdowns(): void {
    const now = Date.now();
    if (this._dailyCountdownText && !this._dailyCountdownText.destroyed) {
      this._dailyCountdownText.text = this._dailyCountdownLabel(now);
    }
    if (this._weeklyCountdownText && !this._weeklyCountdownText.destroyed) {
      this._weeklyCountdownText.text = this._weeklyCountdownLabel(now);
    }
  }

  // ─────────── 滚动 ───────────
  private _finishListScroll(): void {
    if (!this._listListening && !this._detachListScroll) return;
    this._detachListScroll?.();
    this._detachListScroll = null;
    this._listListening = false;
  }

  private _beginListScroll(e: PIXI.FederatedPointerEvent): void {
    if (!this._isOpen || !this._listContent) return;
    if (this._listListening) this._finishListScroll();
    if (this._listMaxScroll <= 0) return;
    this._listListening = true;
    this._listScrollY = -this._listContent.y;
    this._listLastY = Game.federatedToDesign(e).y;
    e.stopPropagation();
    const canvas = Game.app.view as unknown as TouchCanvasLike | undefined;
    if (canvas?.addEventListener) {
      this._detachListScroll?.();
      this._detachListScroll = attachCanvasMoveUp(canvas, {
        onMove: this._onListCanvasMove,
        onUp: this._onListCanvasUp,
      });
    }
  }

  // ─────────── 整页构建 ───────────
  private _refresh(): void {
    this._stopCountdownTimer();
    this._finishListScroll();
    const preservedScroll = Math.max(0, this._listScrollY);
    this._listContent = null;

    // 须先摘掉 mask，否则 destroy 蒙版后带 mask 的 Container 下一帧 updateTransform 会读 null
    const detachMasks = (node: PIXI.Container): void => {
      for (const child of node.children) {
        const c = child as PIXI.Container;
        if (c.mask) c.mask = null;
        if (c.children?.length) detachMasks(c);
      }
    };
    detachMasks(this._content);
    while (this._content.children.length > 0) {
      const child = this._content.children[0];
      this._content.removeChild(child);
      child.destroy({ children: true });
    }
    this._dailyCountdownText = null;
    this._weeklyCountdownText = null;

    const W = DESIGN_WIDTH;
    const H = Game.logicHeight;
    this._content.pivot.set(W / 2, H / 2);
    this._content.position.set(W / 2, H / 2);

    const panelW = Math.min(PANEL_W, W - 24);
    const { contentWidth: cw } = standardShellContentMetrics(panelW);
    // 先按最大可用高度算出面板，再由壳反推内容区高度
    const maxPanelH = Math.min(PANEL_MAX_H, H - Game.safeTop - 36);
    const probe = createStandardPanelShell({ width: panelW, contentHeight: 0, title: '' });
    const chromeH = probe.panelH;
    probe.root.destroy({ children: true });
    const contentH = Math.max(560, maxPanelH - chromeH);

    const shell = createStandardPanelShell({
      width: panelW,
      contentHeight: contentH,
      title: '每日挑战',
      titleFontSize: 34,
      onClose: () => this.close(),
    });
    shell.root.position.set(W / 2, H / 2 + Game.safeTop * 0.25);
    this._content.addChild(shell.root);
    const mount = shell.contentMount;

    let y = 0;
    mount.addChild(this._buildHeaderCard(cw, HEADER_H)).position.set(0, y);
    y += HEADER_H + SECTION_GAP;

    const weeklyTop = contentH - CLAIM_ALL_ZONE_H - WEEKLY_H;
    const listH = Math.max(TASK_CARD_H, weeklyTop - SECTION_GAP - y);
    this._buildTaskList(mount, 0, y, cw, listH, preservedScroll);

    mount.addChild(this._buildWeeklyCard(cw, WEEKLY_H)).position.set(0, weeklyTop);

    if (QuestManager.hasClaimableQuest) {
      const btn = this._buildClaimAllButton();
      btn.position.set(cw / 2, contentH - CLAIM_ALL_ZONE_H / 2 + 4);
      mount.addChild(btn);
    }

    if (this._isOpen) this._startCountdownTimer();
  }

  // ─────────── 头部卡 ───────────
  private _dailyCounts(): { done: number; total: number } {
    let done = 0;
    let total = 0;
    for (const q of QuestManager.dailyTasks) {
      const def = QuestManager.getTemplate(q.templateId);
      if (!def) continue;
      total += 1;
      if (q.current >= def.target) done += 1;
    }
    return { done, total };
  }

  private _buildHeaderCard(w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    root.addChild(cardBackground('quest_v2_header_card', w, h, CARD_RIGHT_CAP_RATIO, 0xffe0dc, 0xf6c3c3));

    const { done, total } = this._dailyCounts();
    const padL = 30;
    const title = new PIXI.Text(`今日完成 ${done}/${total}`, textStyle(26, COLOR_TITLE));
    title.position.set(padL, 20);
    root.addChild(title);

    const barW = Math.round(w * 0.56);
    const bar = buildProgressBar(
      barW,
      PROGRESS_BAR_H + 2,
      total > 0 ? done / total : 0,
      total > 0 ? `${Math.round((done / total) * 100)}%` : null,
      COLOR_BAR_FILL,
      COLOR_BAR_FILL_HI,
    );
    bar.position.set(padL, 62);
    root.addChild(bar);

    const cdRow = new PIXI.Container();
    cdRow.position.set(padL, 102);
    const sw = iconSprite('daily_challenge_countdown_stopwatch_nb2', 28);
    let tx = 0;
    if (sw) {
      sw.position.set(14, 0);
      cdRow.addChild(sw);
      tx = 34;
    }
    const cd = new PIXI.Text(this._dailyCountdownLabel(Date.now()), textStyle(18, COLOR_MUTED));
    cd.anchor.set(0, 0.5);
    cd.position.set(tx, 0);
    cdRow.addChild(cd);
    this._dailyCountdownText = cd;
    root.addChild(cdRow);

    this._appendAllCompleteGift(root, w - 92, h / 2, done, total);
    return root;
  }

  private _appendAllCompleteGift(parent: PIXI.Container, cx: number, cy: number, done: number, total: number): void {
    const bonus = getDailyChallengeTierById(QuestManager.challengeTierId).dailyAllCompleteBonus;
    if (!bonus) return;
    const claimed = QuestManager.dailyAllCompleteBonusClaimed;
    const canClaim = total > 0 && done >= total && !claimed;

    const root = new PIXI.Container();
    root.position.set(cx, cy);
    parent.addChild(root);
    const pulse = new PIXI.Container();
    root.addChild(pulse);

    if (canClaim) {
      const glow = new PIXI.Graphics();
      glow.beginFill(0xfff3b0, 0.55);
      glow.drawCircle(0, 0, 62);
      glow.endFill();
      glow.beginFill(0xffffff, 0.45);
      glow.drawCircle(0, 0, 40);
      glow.endFill();
      glow.eventMode = 'none';
      pulse.addChild(glow);
    }

    const gift = iconSprite(claimed ? 'quest_v2_gift_open' : 'quest_v2_gift_closed', 108)
      ?? iconSprite(rewardTextureKey(bonus), 72);
    if (gift) {
      if (!canClaim && !claimed) gift.alpha = 0.85;
      pulse.addChild(gift);
    }

    // 礼盒右下角：实际奖励小图标 + 数量
    const chip = new PIXI.Container();
    chip.position.set(34, 36);
    const chipIcon = iconSprite(rewardTextureKey(bonus), 34);
    if (chipIcon) chip.addChild(chipIcon);
    const qty = rewardQtyText(bonus);
    if (qty) {
      const t = new PIXI.Text(qty, qtyStyle(17));
      t.anchor.set(0, 0.5);
      t.position.set(12, 8);
      chip.addChild(t);
    }
    pulse.addChild(chip);

    if (claimed) {
      const stamp = iconSprite('quest_v2_claimed_stamp', 44);
      if (stamp) {
        stamp.position.set(-34, 30);
        pulse.addChild(stamp);
      }
    }

    root.hitArea = new PIXI.Circle(0, 0, 62);
    if (canClaim) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
        e.stopPropagation();
        if (!QuestManager.claimDailyAllCompleteBonus()) return;
        const fly = rewardToFlyItems(bonus);
        if (fly.length > 0) RewardFlyCoordinator.playBatch(fly, root.toGlobal(new PIXI.Point(0, 0)));
      });
      startBreathPulse(pulse, { minAlpha: 1, maxAlpha: 1, minScale: 0.95, maxScale: 1.08 });
    } else {
      root.eventMode = 'none';
    }
  }

  // ─────────── 任务列表 ───────────
  private _buildTaskList(
    parent: PIXI.Container,
    x: number,
    y: number,
    w: number,
    h: number,
    preservedScroll: number,
  ): void {
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff);
    // 底部多留 6px 给卡片投影
    mask.drawRect(x - 8, y, w + 16, h + 6);
    mask.endFill();
    parent.addChild(mask);

    const outer = new PIXI.Container();
    outer.mask = mask;
    parent.addChild(outer);

    const list = new PIXI.Container();
    list.eventMode = 'static';
    list.cursor = 'grab';
    outer.addChild(list);

    const order = (q: { templateId: string; current: number; claimed: boolean }): number => {
      if (q.claimed) return 2;
      const def = QuestManager.getTemplate(q.templateId);
      return def && q.current >= def.target ? 0 : 1;
    };
    const tasks = QuestManager.dailyTasks
      .map((q, idx) => ({ q, idx }))
      .sort((a, b) => order(a.q) - order(b.q) || a.idx - b.idx)
      .map(e => e.q);

    let cy = y;
    for (const q of tasks) {
      const def = QuestManager.getTemplate(q.templateId);
      if (!def) continue;
      const card = this._buildTaskCard(w, TASK_CARD_H, q, def);
      card.position.set(x, cy);
      list.addChild(card);
      cy += TASK_CARD_H + TASK_CARD_GAP;
    }
    const span = Math.max(0, cy - y - TASK_CARD_GAP);
    const maxScroll = Math.max(0, span - h);
    this._listMaxScroll = maxScroll;
    this._listScrollY = Math.min(preservedScroll, maxScroll);
    this._listContent = list;
    list.y = -this._listScrollY;

    list.hitArea = new PIXI.Rectangle(x, y, w, Math.max(h, span));
    list.on('pointerdown', (e: PIXI.FederatedPointerEvent) => this._beginListScroll(e));
    list.on('wheel', (e: PIXI.FederatedWheelEvent) => {
      if (maxScroll <= 0) return;
      this._listScrollY = Math.max(0, Math.min(maxScroll, this._listScrollY + e.deltaY * 0.35));
      list.y = -this._listScrollY;
      e.stopPropagation();
    });
  }

  private _buildTaskCard(
    w: number,
    h: number,
    quest: { templateId: string; current: number; claimed: boolean },
    def: DailyQuestTemplate,
  ): PIXI.Container {
    const complete = quest.current >= def.target;
    const claimed = quest.claimed;
    const ready = complete && !claimed;

    const card = new PIXI.Container();
    card.addChild(cardBackground(
      ready ? 'quest_v2_task_card_ready' : 'quest_v2_task_card',
      w,
      h,
      TASK_CARD_LEFT_CAP_RATIO,
      ready ? 0xfff6dc : 0xfffbf3,
      ready ? 0xf2b84b : 0xe8d9c4,
    ));

    // 左侧类型徽章
    const badgeCx = Math.round(h * TASK_CARD_BADGE_CX_RATIO);
    const kindIcon = iconSprite(KIND_ICON_KEY[def.kind], h * 0.5);
    if (kindIcon) {
      kindIcon.position.set(badgeCx, Math.round(h * TASK_CARD_BADGE_CY_RATIO));
      card.addChild(kindIcon);
    }

    // 中部：标题 + 进度条
    const textX = Math.round(h * 1.16);
    const rightZoneW = 128;
    const title = new PIXI.Text(QuestManager.describeTemplate(def), textStyle(22, COLOR_TITLE));
    title.position.set(textX, Math.round(h * 0.16));
    card.addChild(title);

    const barW = Math.max(120, w - textX - rightZoneW - 12);
    const bar = buildProgressBar(
      barW,
      PROGRESS_BAR_H,
      def.target > 0 ? quest.current / def.target : 0,
      `${Math.min(quest.current, def.target)}/${def.target}`,
      COLOR_BAR_FILL,
      COLOR_BAR_FILL_HI,
    );
    bar.position.set(textX, Math.round(h * 0.58));
    card.addChild(bar);

    // 右侧：积分标签 + 奖励格 / 领取按钮 / 已领印章
    const rightCx = w - rightZoneW / 2 - 8;
    if (!claimed) {
      const pts = this._buildPointsTag(def.weeklyPoints);
      pts.position.set(w - 14, 4);
      card.addChild(pts);
    }

    if (ready) {
      const btn = createSemanticButton({ kind: 'primary', label: '领取', height: 48, minWidth: 104, fontSize: 21 });
      btn.position.set(rightCx, h / 2 + 6);
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
        e.stopPropagation();
        const startGlobal = btn.toGlobal(new PIXI.Point(0, 0));
        if (!QuestManager.claimDailyTask(quest.templateId)) return;
        const fly = rewardToFlyItems(def.reward);
        if (fly.length > 0) RewardFlyCoordinator.playBatch(fly, startGlobal);
      });
      card.addChild(btn);
      startBreathPulse(btn, { minAlpha: 1, maxAlpha: 1, minScale: 0.96, maxScale: 1.05 });
    } else if (claimed) {
      const stamp = iconSprite('quest_v2_claimed_stamp', 64);
      if (stamp) {
        stamp.position.set(rightCx, h / 2);
        card.addChild(stamp);
      } else {
        const t = new PIXI.Text('已领取', textStyle(18, COLOR_MUTED));
        t.anchor.set(0.5);
        t.position.set(rightCx, h / 2);
        card.addChild(t);
      }
      card.alpha = 0.62;
    } else {
      const slot = this._buildRewardSlot(def.reward);
      slot.position.set(rightCx, h / 2 + 6);
      card.addChild(slot);
    }

    card.eventMode = 'passive';
    return card;
  }

  private _buildPointsTag(points: number): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'none';
    const t = new PIXI.Text(`+${points}积分`, textStyle(14, 0xb26a00));
    const padX = 9;
    const tw = t.width + padX * 2;
    const th = t.height + 4;
    const g = new PIXI.Graphics();
    g.beginFill(0xffe9c2);
    g.lineStyle(1.5, 0xf5c27a, 1);
    g.drawRoundedRect(-tw, 0, tw, th, th / 2);
    g.endFill();
    root.addChild(g);
    t.position.set(-tw + padX, 2);
    root.addChild(t);
    return root;
  }

  private _buildRewardSlot(reward: DailyChallengeReward): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'none';
    const s = REWARD_SLOT;
    const g = new PIXI.Graphics();
    g.beginFill(0xfff4e2);
    g.lineStyle(2, 0xe8d3b4, 1);
    g.drawRoundedRect(-s / 2, -s / 2, s, s, 14);
    g.endFill();
    root.addChild(g);
    const icon = iconSprite(rewardTextureKey(reward), s * 0.72);
    if (icon) root.addChild(icon);
    const qty = rewardQtyText(reward);
    if (qty) {
      const t = new PIXI.Text(qty, qtyStyle(17));
      t.anchor.set(1, 1);
      t.position.set(s / 2 - 3, s / 2 - 1);
      root.addChild(t);
    }
    return root;
  }

  // ─────────── 周进度卡 ───────────
  private _buildWeeklyCard(w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    root.addChild(cardBackground('quest_v2_weekly_card', w, h, CARD_RIGHT_CAP_RATIO, 0xeee6ff, 0xd6c7f2));

    const wp = QuestManager.weeklyPoints;
    const milestones = QuestManager.weeklyMilestoneDefs;
    const maxT = milestones.length > 0 ? milestones[milestones.length - 1].threshold : 1;

    const padX = 28;
    const cap = new PIXI.Text(`本周积分 ${wp}/${maxT}`, textStyle(21, COLOR_TITLE));
    cap.position.set(padX, 16);
    root.addChild(cap);

    const cd = new PIXI.Text(this._weeklyCountdownLabel(Date.now()), textStyle(17, COLOR_MUTED));
    cd.anchor.set(1, 0);
    cd.position.set(w - padX, 20);
    root.addChild(cd);
    this._weeklyCountdownText = cd;

    const trackX = padX + 6;
    const trackW = w - padX * 2 - 34;
    const trackY = 76;
    const trackH = 24;
    const bar = buildProgressBar(trackW, trackH, maxT > 0 ? wp / maxT : 0, null, COLOR_WEEK_FILL, COLOR_WEEK_FILL_HI);
    bar.position.set(trackX, trackY - trackH / 2);
    root.addChild(bar);

    const claimed = QuestManager.weeklyMilestonesClaimed;
    for (const m of milestones) {
      const ratio = maxT > 0 ? m.threshold / maxT : 0;
      const cx = trackX + trackW * ratio;
      const done = claimed.has(m.id);
      const canClaim = wp >= m.threshold && !done;
      const node = this._buildMilestoneNode(m.reward, m.threshold, done, canClaim, () => {
        if (!QuestManager.claimWeeklyMilestone(m.id)) return;
        const fly = rewardToFlyItems(m.reward);
        if (fly.length > 0) RewardFlyCoordinator.playBatch(fly, node.toGlobal(new PIXI.Point(0, 0)));
      });
      node.position.set(Math.min(cx, trackX + trackW - 6), trackY);
      root.addChild(node);
    }
    return root;
  }

  private _buildMilestoneNode(
    reward: DailyChallengeReward,
    threshold: number,
    done: boolean,
    canClaim: boolean,
    onClaim: () => void,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const pulse = new PIXI.Container();
    root.addChild(pulse);
    const s = 56;
    const g = new PIXI.Graphics();
    if (canClaim) {
      g.beginFill(0xfff3b0, 0.6);
      g.drawRoundedRect(-s / 2 - 6, -s / 2 - 6, s + 12, s + 12, 18);
      g.endFill();
    }
    g.beginFill(0xfffbf3);
    g.lineStyle(2.5, canClaim ? 0xf2b84b : 0xd9cbe8, 1);
    g.drawRoundedRect(-s / 2, -s / 2, s, s, 14);
    g.endFill();
    pulse.addChild(g);

    const icon = iconSprite(rewardTextureKey(reward), s * 0.74);
    if (icon) {
      if (done) icon.alpha = 0.5;
      pulse.addChild(icon);
    }
    const qty = rewardQtyText(reward);
    if (qty && !done) {
      const t = new PIXI.Text(qty, qtyStyle(14));
      t.anchor.set(1, 1);
      t.position.set(s / 2 - 2, s / 2);
      pulse.addChild(t);
    }
    if (done) {
      const stamp = iconSprite('quest_v2_claimed_stamp', 34);
      if (stamp) {
        stamp.position.set(s / 2 - 6, s / 2 - 8);
        pulse.addChild(stamp);
      }
    }

    const label = new PIXI.Text(String(threshold), textStyle(17, done ? COLOR_MUTED : COLOR_TITLE));
    label.anchor.set(0.5, 0);
    label.position.set(0, s / 2 + 6);
    root.addChild(label);

    root.hitArea = new PIXI.Rectangle(-s / 2 - 6, -s / 2 - 6, s + 12, s + 34);
    if (canClaim) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
        e.stopPropagation();
        onClaim();
      });
      startBreathPulse(pulse, { minAlpha: 1, maxAlpha: 1, minScale: 0.94, maxScale: 1.08 });
    } else {
      root.eventMode = 'none';
    }
    return root;
  }

  // ─────────── 一键领取 ───────────
  private _buildClaimAllButton(): PIXI.Container {
    const root = new PIXI.Container();
    const h = 64;
    const tex = TextureCache.get('game_club_btn_amber_nb2');
    let w = 260;
    if (tex && tex.width > 0) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      w = Math.max(260, (tex.width / tex.height) * h);
      sp.width = w;
      sp.height = h;
      sp.eventMode = 'none';
      root.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xf5a623);
      g.lineStyle(3, 0xc77d10, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      root.addChild(g);
    }
    const label = new PIXI.Text('一键领取', textStyle(26, 0xffffff, true, { stroke: 0x8a4b00, strokeThickness: 4 }));
    label.anchor.set(0.5);
    label.position.set(0, -2);
    root.addChild(label);

    root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      const startGlobal = root.toGlobal(new PIXI.Point(0, 0));
      const granted = QuestManager.claimAllPendingRewards();
      if (granted.length === 0) return;
      const fly = mergeRewardsToFlyItems(granted);
      if (fly.length > 0) RewardFlyCoordinator.playBatch(fly, startGlobal);
    });
    startBreathPulse(root, { minAlpha: 1, maxAlpha: 1, minScale: 0.97, maxScale: 1.04 });
    return root;
  }
}
