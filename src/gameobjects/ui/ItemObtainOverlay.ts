/**
 * 通用「恭喜获得」全屏遮罩：merge_chain_ribbon 标题 + 仅图标与数量 +「点击继续」。
 * 由调用方在 onClaim 内发奖/存档；许愿喷泉等可在抽奖成功与点击之间挂起 pending 以防强关丢奖。
 */
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { AudioManager } from '@/core/AudioManager';
import { OverlayManager } from '@/core/OverlayManager';
import { TweenManager, Ease } from '@/core/TweenManager';
import { DESIGN_WIDTH, FONT_FAMILY } from '@/config/Constants';
import { ITEM_DEFS } from '@/config/ItemConfig';
import {
  getWorkshopMaterialDisplayName,
  resolveWorkshopMaterialIconKey,
  WORKSHOP_BLUEPRINT_MAP,
} from '@/config/FurnitureWorkshopConfig';
import { DECO_MAP } from '@/config/DecorationConfig';
import { collectFurniturePreloadKeys } from '@/config/FurnitureRenderConfig';
import {
  appendWorkshopBlueprintIcon,
  WORKSHOP_BLUEPRINT_SCROLL_KEY,
} from '@/utils/WorkshopBlueprintDisplay';
import { TextureCache } from '@/utils/TextureCache';
import { captureContainerShareImageUrl } from '@/utils/shareSnapshot';
import { startBreathPulse } from '@/gameobjects/ui/kit/Pulse';

/**
 * board_item：进收纳盒/棋盘的棋子，数量用 ×N；
 * direct_currency：直加顶栏体力/花愿/钻石/许愿硬币，仅显示数字（无 ×，避免与「几个棋子」混淆）。
 */
export type ItemObtainEntry =
  | { kind: 'board_item'; itemId: string; count: number }
  | { kind: 'deco'; decoId: string; label?: string }
  | {
      kind: 'direct_currency';
      currency: 'stamina' | 'huayuan' | 'diamond' | 'flowerSign';
      amount: number;
    }
  /** 家具工坊材料/染料（直加，不进收纳盒） */
  | { kind: 'workshop_material'; materialId: string; count: number; label?: string }
  /** 家具工坊图纸：卷轴底图 + 黑色家具剪影（保留神秘感） */
  | { kind: 'blueprint'; blueprintId: string; label?: string }
  /** 升星解锁区：仅图标 + 短标签（无底板卡片） */
  | { kind: 'unlock_icon'; iconKey: string; label: string };

const Z = 12500;
/** 仅用于计算物品区垂直位置（与此前居中逻辑一致，避免改标题缩放时带动格子） */
const RIBBON_LAYOUT_MAX_W = 420;
/** 实际展示的标题彩带宽度上限（更大） */
const RIBBON_DISPLAY_MAX_W = 520;
/** 标题相对「贴网格摆放」再整体上移的像素（仅彩带/字，物品区不动） */
const TITLE_LIFT_PX = 40;
/** 「恭喜获得」在彩带高度上的位置（越小越靠上） */
const TITLE_ON_RIBBON_Y_FRAC = 0.39;
/** 不低于彩带高度的该比例，避免贴顶裁切 */
const TITLE_ON_RIBBON_MIN_FRAC = 0.28;
/** 相对 frac 再向上微调像素 */
const TITLE_NUDGE_UP_PX = 8;
/** 标题字号：基准与上限（随彩带宽度缩放） */
const TITLE_FONT_BASE = 26;
const TITLE_FONT_MAX = 34;
/** 单格占位（图标按格内缩放，略小于格以留出间距感） */
const CELL = 96;
const GAP = 28;
const MASK_ALPHA = 0.62;

/** 中心散射光：细放射条，避免实心大圆盘感 */
function drawSunburstRays(g: PIXI.Graphics, cx: number, cy: number, outerR: number): void {
  const innerR = 6;
  const rays = 32;
  const twoPi = Math.PI * 2;
  for (let i = 0; i < rays; i++) {
    const base = (i / rays) * twoPi - Math.PI / 2;
    const span = (twoPi / rays) * 0.52;
    const t0 = base;
    const t1 = base + span;
    const alpha = 0.07 + (i % 2) * 0.06;
    g.beginFill(0xfffef5, alpha);
    g.moveTo(cx + Math.cos(t0) * innerR, cy + Math.sin(t0) * innerR);
    g.lineTo(cx + Math.cos(t0) * outerR, cy + Math.sin(t0) * outerR);
    g.lineTo(cx + Math.cos(t1) * outerR, cy + Math.sin(t1) * outerR);
    g.lineTo(cx + Math.cos(t1) * innerR, cy + Math.sin(t1) * innerR);
    g.closePath();
    g.endFill();
  }
  /** 亮心随散射范围略缩，避免抢眼 */
  g.beginFill(0xffffff, 0.16);
  g.drawCircle(cx, cy, Math.max(8, outerR * 0.06));
  g.endFill();
}

const DIRECT_CURRENCY_ICON: Record<
  'stamina' | 'huayuan' | 'diamond' | 'flowerSign',
  string
> = {
  stamina: 'icon_energy',
  huayuan: 'icon_huayuan',
  diamond: 'icon_gem',
  flowerSign: 'icon_flower_sign_coin',
};

export interface ItemObtainRewardCellOptions {
  /** 数量/金额字号，默认 18 */
  qtyFontSize?: number;
  /** 与图标缩放、数字纵向位置一致，默认与布局 CELL 相同 */
  cellSize?: number;
}

/** 单格展示（许愿池 / 升级奖励等共用） */
export function createItemObtainRewardCell(
  entry: ItemObtainEntry,
  options?: ItemObtainRewardCellOptions,
): PIXI.Container {
  const root = new PIXI.Container();
  root.eventMode = 'none';
  const cell = options?.cellSize ?? CELL;
  const qtyFs = options?.qtyFontSize ?? 18;
  const strokeT = qtyFs >= 22 ? 2.5 : 2;

  let texKey = '';
  let qtyStr = '';
  let labelFontSize = qtyFs;
  let labelWrapWidth = cell - 4;
  if (entry.kind === 'board_item') {
    const def = ITEM_DEFS.get(entry.itemId);
    texKey = def?.icon ?? '';
    qtyStr = `×${entry.count}`;
  } else if (entry.kind === 'deco') {
    texKey = entry.decoId;
    qtyStr = entry.label ?? '专属家具';
  } else if (entry.kind === 'blueprint') {
    qtyStr = entry.label ?? '工坊图纸';
    labelFontSize = qtyFs >= 14 ? qtyFs : Math.max(13, Math.round(cell * 0.155));
    labelWrapWidth = cell + 28;
  } else if (entry.kind === 'unlock_icon') {
    texKey = entry.iconKey;
    qtyStr = entry.label;
    labelFontSize = qtyFs >= 14 ? qtyFs : Math.max(13, Math.round(cell * 0.155));
    labelWrapWidth = cell + 14;
  } else if (entry.kind === 'workshop_material') {
    texKey = resolveWorkshopMaterialIconKey(entry.materialId);
    qtyStr = `×${entry.count}`;
  } else {
    texKey = DIRECT_CURRENCY_ICON[entry.currency];
    qtyStr = `${entry.amount}`;
  }

  const iconLayer = new PIXI.Container();
  const isLabelStyle = entry.kind === 'unlock_icon' || entry.kind === 'blueprint';
  root.addChild(iconLayer);
  let textureUnsub: (() => void) | null = null;
  const drawIcon = (): boolean => {
    iconLayer.removeChildren();
    if (entry.kind === 'blueprint') {
      const decoId = WORKSHOP_BLUEPRINT_MAP.get(entry.blueprintId)?.outputDecoId;
      const scrollReady = !!TextureCache.get(WORKSHOP_BLUEPRINT_SCROLL_KEY)?.width;
      if (!decoId) {
        if (!scrollReady) return false;
        const sp = new PIXI.Sprite(TextureCache.get(WORKSHOP_BLUEPRINT_SCROLL_KEY)!);
        sp.anchor.set(0.5);
        const iconMax = cell * 0.84;
        sp.scale.set(Math.min(iconMax / sp.texture.width, iconMax / sp.texture.height));
        iconLayer.position.set(0, -cell * 0.05);
        iconLayer.addChild(sp);
        return true;
      }
      if (!scrollReady) return false;
      appendWorkshopBlueprintIcon(iconLayer, decoId, 0, 0, cell * 0.88);
      iconLayer.position.set(0, -cell * 0.05);
      return iconLayer.children.length >= 2;
    }
    const tex = TextureCache.get(texKey);
    if (!tex?.width) return false;
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    // 升星解锁区：与上方奖励格同款，图标铺满格子上半部，无圆形底
    const iconMax = isLabelStyle ? cell * 0.8 : cell - 10;
    const sc = Math.min(iconMax / tex.width, iconMax / tex.height);
    sp.scale.set(sc);
    if (isLabelStyle) iconLayer.position.set(0, -cell * 0.06);
    iconLayer.addChild(sp);
    return true;
  };
  if (!drawIcon()) {
    const ph = new PIXI.Text('?', { fontSize: 30, fontFamily: FONT_FAMILY, fill: 0xffffff });
    ph.anchor.set(0.5);
    iconLayer.addChild(ph);
    const waitKeys = entry.kind === 'blueprint'
      ? (() => {
          const decoId = WORKSHOP_BLUEPRINT_MAP.get(entry.blueprintId)?.outputDecoId;
          const deco = decoId ? DECO_MAP.get(decoId) : undefined;
          return decoId
            ? [WORKSHOP_BLUEPRINT_SCROLL_KEY, ...collectFurniturePreloadKeys(decoId, deco?.icon ?? decoId)]
            : [WORKSHOP_BLUEPRINT_SCROLL_KEY];
        })()
      : (texKey ? [texKey] : []);
    if (waitKeys.length > 0) {
      textureUnsub = TextureCache.onKeysLoaded(waitKeys, () => {
        if (drawIcon()) {
          textureUnsub?.();
          textureUnsub = null;
        }
      });
    }
  }
  const destroyRoot = root.destroy.bind(root);
  root.destroy = ((options?: boolean | PIXI.IDestroyOptions) => {
    textureUnsub?.();
    textureUnsub = null;
    destroyRoot(options as any);
  }) as typeof root.destroy;

  const cnt = new PIXI.Text(qtyStr, {
    fontSize: labelFontSize,
    fill: isLabelStyle ? 0xfff8e7 : 0xffeb3b,
    fontFamily: FONT_FAMILY,
    fontWeight: 'bold',
    stroke: 0x4e342e,
    strokeThickness: isLabelStyle ? 2 : strokeT,
    dropShadow: true,
    dropShadowColor: 0x000000,
    dropShadowAlpha: 0.45,
    dropShadowBlur: 2,
    dropShadowDistance: 1,
    wordWrap: isLabelStyle,
    wordWrapWidth: labelWrapWidth,
    align: 'center',
    lineHeight: (isLabelStyle ? labelFontSize : qtyFs) + 3,
  });
  cnt.anchor.set(0.5, 0);
  cnt.position.set(0, cell * 0.36);
  root.addChild(cnt);
  return root;
}

export interface ObtainStyleLayoutParams {
  ribbonTexKey: string;
  titleText: string;
  /** 奖励格尺寸，默认 96；单奖励展示可放大，不影响升级弹窗默认样式 */
  cellSize?: number;
  /** 奖励格间距，默认 28 */
  gap?: number;
  /** 数量/标签字号，默认跟随奖励格组件自身规则 */
  qtyFontSize?: number;
}

export interface ObtainStyleLayoutOutcome {
  /** 收纳盒类奖励格中心（与 content 同坐标系，content 通常置于根 0,0） */
  boardItemSlots: Array<{ cx: number; cy: number; itemId: string; count: number }>;
}

/**
 * 许愿池同款：散射光 + 彩带标题 + 网格奖励 +「点击继续」。
 * 由 LevelUpPopup 等外层自行加遮罩与点击关闭逻辑。
 */
export function layoutObtainStyleRewardBlock(
  content: PIXI.Container,
  W: number,
  H: number,
  rewards: ItemObtainEntry[],
  params: ObtainStyleLayoutParams,
): ObtainStyleLayoutOutcome {
  const boardItemSlots: ObtainStyleLayoutOutcome['boardItemSlots'] = [];

  const n = rewards.length;
  const cellSize = params.cellSize ?? CELL;
  const gap = params.gap ?? GAP;
  const cols = n <= 1 ? 1 : Math.min(5, n);
  const rows = Math.ceil(n / cols) || 1;
  const gridW = cols * cellSize + (cols - 1) * gap;
  const gridH = rows * cellSize + (rows - 1) * gap;

  const ribTex = TextureCache.get(params.ribbonTexKey);
  const layoutTargetW = Math.min(RIBBON_LAYOUT_MAX_W, W - 40);
  let ribH_layout = 48;
  if (ribTex && ribTex.width > 0) {
    const rsL = layoutTargetW / ribTex.width;
    ribH_layout = ribTex.height * rsL;
  }

  const GAP_RIBBON_GRID = 52;
  const GAP_GRID_HINT = 52;
  const hintLineH = 26;
  const totalBlockH_layout = ribH_layout + GAP_RIBBON_GRID + gridH + GAP_GRID_HINT + hintLineH;
  const ribbonTop_layout = Math.max(
    Game.safeTop + 12,
    Math.min((H - totalBlockH_layout) / 2, H - totalBlockH_layout - 28),
  );
  const gridTop = ribbonTop_layout + ribH_layout + GAP_RIBBON_GRID;
  const gridCx = W / 2;
  const gridCy = gridTop + gridH / 2;

  const displayTargetW = Math.min(RIBBON_DISPLAY_MAX_W, W - 24);
  let ribH_display = 48;
  let titleCenterOffset = 24;
  let rsDisplay = 1;
  if (ribTex && ribTex.width > 0) {
    rsDisplay = displayTargetW / ribTex.width;
    ribH_display = ribTex.height * rsDisplay;
    titleCenterOffset = ribH_display * TITLE_ON_RIBBON_Y_FRAC - TITLE_NUDGE_UP_PX;
  } else {
    ribH_display = Math.round(52 * (displayTargetW / RIBBON_LAYOUT_MAX_W));
  }
  let ribbonTop = gridTop - GAP_RIBBON_GRID - ribH_display - TITLE_LIFT_PX;
  ribbonTop = Math.max(Game.safeTop + 4, ribbonTop);

  if (ribTex && ribTex.width > 0) {
    const r = new PIXI.Sprite(ribTex);
    r.scale.set(rsDisplay);
    r.anchor.set(0.5, 0);
    r.position.set(W / 2, ribbonTop);
    r.eventMode = 'none';
    content.addChild(r);
    const titleY = ribbonTop + Math.max(ribH_display * TITLE_ON_RIBBON_MIN_FRAC, titleCenterOffset);
    const titleFont = Math.min(
      TITLE_FONT_MAX,
      Math.round(TITLE_FONT_BASE * (displayTargetW / RIBBON_LAYOUT_MAX_W)),
    );
    const titleTxt = new PIXI.Text(params.titleText, {
      fontSize: titleFont,
      fill: 0xffffff,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x5d4037,
      strokeThickness: 4,
      dropShadow: true,
      dropShadowColor: 0x000000,
      dropShadowAlpha: 0.4,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
    });
    titleTxt.anchor.set(0.5, 0.5);
    titleTxt.position.set(W / 2, titleY);
    titleTxt.eventMode = 'none';
    content.addChild(titleTxt);
  } else {
    const rw = Math.min(displayTargetW, W - 48);
    const rh = ribH_display;
    const rx = (W - rw) / 2;
    const g = new PIXI.Graphics();
    g.beginFill(0xffb088, 0.98);
    g.drawRoundedRect(rx, ribbonTop, rw, rh, 18);
    g.endFill();
    g.eventMode = 'none';
    content.addChild(g);
    const titleFontFb = Math.min(
      TITLE_FONT_MAX,
      Math.round(TITLE_FONT_BASE * (displayTargetW / RIBBON_LAYOUT_MAX_W)),
    );
    const titleTxt = new PIXI.Text(params.titleText, {
      fontSize: titleFontFb,
      fill: 0xffffff,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x5d4037,
      strokeThickness: 4,
    });
    titleTxt.anchor.set(0.5, 0.5);
    const fbY = ribbonTop + Math.max(rh * TITLE_ON_RIBBON_MIN_FRAC, rh * TITLE_ON_RIBBON_Y_FRAC - TITLE_NUDGE_UP_PX);
    titleTxt.position.set(W / 2, fbY);
    content.addChild(titleTxt);
  }

  const burst = new PIXI.Graphics();
  const burstR = (Math.max(gridW, gridH) * 0.72 + 56) * 0.5;
  drawSunburstRays(burst, gridCx, gridCy, burstR);
  burst.eventMode = 'none';
  content.addChildAt(burst, 0);

  const startX = gridCx - gridW / 2;
  const startY = gridTop;
  for (let i = 0; i < n; i++) {
    const rw = Math.floor(i / cols);
    const c = i % cols;
    const entry = rewards[i]!;
    const cell = createItemObtainRewardCell(entry, {
      cellSize,
      qtyFontSize: params.qtyFontSize,
    });
    const cx = startX + c * (cellSize + gap) + cellSize / 2;
    const cy = startY + rw * (cellSize + gap) + cellSize / 2;
    cell.position.set(cx, cy);
    content.addChild(cell);
    if (entry.kind === 'board_item') {
      boardItemSlots.push({ cx, cy, itemId: entry.itemId, count: entry.count });
    }
  }

  const hint = new PIXI.Text('点击继续', {
    fontSize: 22,
    fill: 0xfff8e7,
    fontFamily: FONT_FAMILY,
    fontWeight: 'bold',
    stroke: 0x4e342e,
    strokeThickness: 3,
    dropShadow: true,
    dropShadowColor: 0x1a0f0a,
    dropShadowAlpha: 0.45,
    dropShadowBlur: 3,
    dropShadowDistance: 2,
  });
  hint.anchor.set(0.5, 0);
  hint.position.set(W / 2, gridTop + gridH + GAP_GRID_HINT);
  hint.eventMode = 'none';
  content.addChild(hint);
  // 呼吸提示：弹层销毁或被移出时自动停止
  startBreathPulse(hint);

  return { boardItemSlots };
}

export interface IconOnlyGridLayoutOptions {
  cellSize?: number;
  gap?: number;
  maxCols?: number;
  maxShow?: number;
  /** 区块标题字号（升星「新功能解锁」等） */
  titleFontSize?: number;
  /** 格内短标签字号 */
  labelFontSize?: number;
  /** 区块顶边额外留白（与上方奖励区拉开） */
  topPadding?: number;
  /** 标题与图标网格间距 */
  titleToGridGap?: number;
  /** 标题与图标网格之间的副标题（如「新风格：xxx」） */
  caption?: string;
  /** 超出 maxShow 时在网格下显示的提示（如「等共 N 件家具」） */
  overflowText?: string;
  /** 溢出提示字号，默认 16 */
  overflowFontSize?: number;
}

/**
 * 仅图标网格（与 layoutObtainStyleRewardBlock 奖励格同款，无白底卡片）。
 * @returns 区块底边 Y（供下移「点击继续」）
 */
export function layoutIconOnlyGrid(
  content: PIXI.Container,
  W: number,
  sectionTopY: number,
  sectionTitle: string,
  entries: ItemObtainEntry[],
  options?: IconOnlyGridLayoutOptions,
): number {
  const cell = options?.cellSize ?? 80;
  const gap = options?.gap ?? 18;
  const maxCols = options?.maxCols ?? 5;
  const maxShow = options?.maxShow ?? entries.length;
  const hasOverflow = entries.length > maxShow;
  const display = hasOverflow ? entries.slice(0, maxShow) : entries;
  const n = display.length;
  if (n <= 0) return sectionTopY;

  const cols = Math.min(maxCols, n);
  const rows = Math.ceil(n / cols);
  const gridW = cols * cell + (cols - 1) * gap;
  const gridH = rows * cell + (rows - 1) * gap;

  const topPad = options?.topPadding ?? 0;
  const titleFontSize = options?.titleFontSize ?? 22;
  const titleToGridGap = options?.titleToGridGap ?? 18;
  const labelFontSize = options?.labelFontSize ?? 15;
  const titleY = sectionTopY + topPad;
  const cx = W / 2;

  const titleTxt = new PIXI.Text(sectionTitle, {
    fontSize: titleFontSize,
    fill: 0xfff4d4,
    fontFamily: FONT_FAMILY,
    fontWeight: 'bold',
    stroke: 0x4e342e,
    strokeThickness: 3,
    dropShadow: true,
    dropShadowColor: 0x1a0f0a,
    dropShadowAlpha: 0.5,
    dropShadowBlur: 3,
    dropShadowDistance: 2,
    letterSpacing: 1,
  });
  titleTxt.anchor.set(0.5, 0);
  titleTxt.position.set(cx, titleY);
  titleTxt.eventMode = 'none';

  const pillPadX = 22;
  const pillPadY = 8;
  const pillW = titleTxt.width + pillPadX * 2;
  const pillH = titleTxt.height + pillPadY * 2;
  const pill = new PIXI.Graphics();
  pill.beginFill(0x3e2723, 0.45);
  pill.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
  pill.endFill();
  pill.lineStyle(2, 0xffd54f, 0.5);
  pill.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
  pill.position.set(cx, titleY + titleTxt.height / 2);
  pill.eventMode = 'none';
  content.addChild(pill);
  content.addChild(titleTxt);

  let gridTop = titleY + titleTxt.height + titleToGridGap;
  if (options?.caption) {
    const cap = new PIXI.Text(options.caption, {
      fontSize: 14,
      fill: 0xfff0c8,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x5d4037,
      strokeThickness: 1.5,
    });
    cap.anchor.set(0.5, 0);
    cap.position.set(cx, gridTop);
    cap.eventMode = 'none';
    content.addChild(cap);
    gridTop += cap.height + 8;
  }
  const startX = cx - gridW / 2;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const label = display[i]!.kind === 'unlock_icon' || display[i]!.kind === 'blueprint';
    const cellView = createItemObtainRewardCell(display[i]!, {
      cellSize: cell,
      qtyFontSize: label ? labelFontSize : 13,
    });
    const cellCx = startX + col * (cell + gap) + cell / 2;
    const cellCy = gridTop + row * (cell + gap) + cell / 2;
    cellView.position.set(cellCx, cellCy);
    content.addChild(cellView);
  }

  let bottomY = gridTop + gridH;
  if (options?.overflowText && (hasOverflow || entries.length > display.length)) {
    const overflow = new PIXI.Text(options.overflowText, {
      fontSize: options.overflowFontSize ?? 16,
      fill: 0xfff0c8,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x5d4037,
      strokeThickness: 2,
    });
    overflow.anchor.set(0.5, 0);
    overflow.position.set(cx, bottomY + 6);
    overflow.eventMode = 'none';
    content.addChild(overflow);
    bottomY += overflow.height + 8;
  }
  return bottomY;
}

export interface ItemObtainOverlayOptions {
  shareLabel?: string;
  onShare?: (overlay: ItemObtainOverlay) => void | Promise<void>;
  /** 被 forceClose 强制顶掉时的兜底清理（例如恢复外层面板交互锁） */
  onForceClose?: () => void;
}

export class ItemObtainOverlay extends PIXI.Container {
  private static _current: ItemObtainOverlay | null = null;

  private _onClaim!: () => void;
  private _options?: ItemObtainOverlayOptions;
  private _settled = false;
  private _shareBtn: PIXI.Container | null = null;
  private _content!: PIXI.Container;
  private _armTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 展示获得物品；点击任意处触发 onClaim 后移除自身。
   * @param parent 默认全局 Overlay 容器
   */
  static show(
    rewards: ItemObtainEntry[],
    onClaim: () => void,
    options?: ItemObtainOverlayOptions,
    parent: PIXI.Container = OverlayManager.container,
  ): void {
    ItemObtainOverlay.forceClose();
    OverlayManager.bringToFront();
    parent.sortableChildren = true;
    const layer = new ItemObtainOverlay(rewards, onClaim, options);
    layer.zIndex = Z;
    ItemObtainOverlay._current = layer;
    parent.addChild(layer);
    parent.sortChildren();
    AudioManager.play('ui_reward_fanfare');
    layer.alpha = 0;
    TweenManager.to({ target: layer, props: { alpha: 1 }, duration: 0.22, ease: Ease.easeOutQuad });
  }

  /** 仅移除弹层，不触发 onClaim（用于外层面板强制关闭时由调用方自行发奖） */
  static forceClose(): void {
    const c = ItemObtainOverlay._current;
    if (!c) return;
    ItemObtainOverlay._current = null;
    if (c._armTimer !== null) {
      clearTimeout(c._armTimer);
      c._armTimer = null;
    }
    const onForce = !c._settled ? c._options?.onForceClose : undefined;
    c._settled = true;
    TweenManager.cancelTarget(c);
    if (c.parent) c.parent.removeChild(c);
    c.destroy({ children: true });
    try { onForce?.(); } catch (e) { console.error('[ItemObtainOverlay] onForceClose error:', e); }
  }

  private constructor(rewards: ItemObtainEntry[], onClaim: () => void, options?: ItemObtainOverlayOptions) {
    super();
    this._onClaim = onClaim;
    this._options = options;
    this.sortableChildren = true;
    this._build(rewards);
  }

  private _build(rewards: ItemObtainEntry[]): void {
    const W = DESIGN_WIDTH;
    const H = Game.logicHeight;
    const vb = Game.visibleBounds;
    const hitX = Math.min(0, vb.left);
    const hitY = Math.min(0, vb.top);
    const hitW = Math.max(W, vb.right) - hitX;
    const hitH = Math.max(H, vb.bottom) - hitY;

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new PIXI.Rectangle(hitX, hitY, hitW, hitH);
    const onDismiss = (e?: PIXI.FederatedPointerEvent) => {
      e?.stopPropagation();
      this._finish();
    };
    this.on('pointertap', onDismiss);

    const mask = new PIXI.Graphics();
    mask.beginFill(0x000000, MASK_ALPHA);
    mask.drawRect(hitX, hitY, hitW, hitH);
    mask.endFill();
    mask.eventMode = 'static';
    mask.cursor = 'pointer';
    mask.hitArea = new PIXI.Rectangle(hitX, hitY, hitW, hitH);
    mask.on('pointertap', onDismiss);
    this.addChild(mask);

    // 微信小游戏/开发者工具偶发丢失 window pointerup 导致 pointertap 不触发；
    // 延迟 120ms 后同时武装 pointerdown，保证单击任意位置必定可关闭弹层。
    this._armTimer = setTimeout(() => {
      this._armTimer = null;
      if (this._settled || this.destroyed) return;
      this.on('pointerdown', onDismiss);
      mask.on('pointerdown', onDismiss);
    }, 120);

    const content = new PIXI.Container();
    content.eventMode = 'none';
    this.addChild(content);
    this._content = content;

    layoutObtainStyleRewardBlock(content, W, H, rewards, {
      ribbonTexKey: 'merge_chain_ribbon',
      titleText: '恭喜获得',
    });
    this._appendShareButton(W, H);
  }

  private _appendShareButton(W: number, H: number): void {
    if (!this._options?.onShare) return;

    const btn = new PIXI.Container();
    btn.position.set(W / 2, Math.min(H - 92, H / 2 + 230));
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-86, -20, 172, 40, 20);

    const bg = new PIXI.Graphics();
    bg.beginFill(0xfff1a8, 0.98);
    bg.lineStyle(2, 0xffc75d, 1);
    bg.drawRoundedRect(-82, -18, 164, 36, 18);
    bg.endFill();
    btn.addChild(bg);

    const label = new PIXI.Text(this._options.shareLabel ?? '晒一下', {
      fontSize: 16,
      fill: 0x7a3f00,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0xffffff,
      strokeThickness: 1,
    } as PIXI.TextStyle);
    label.anchor.set(0.5);
    btn.addChild(label);

    btn.on('pointerdown', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
    btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      void this._options?.onShare?.(this);
    });
    this.addChild(btn);
    this._shareBtn = btn;
  }

  async createShareSnapshotImageUrl(): Promise<string | null> {
    const designW = DESIGN_WIDTH;
    const designH = Game.logicHeight;
    const cropW = Math.min(670, designW - 40);
    const cropH = Math.round(cropW * 0.8);
    const cropX = (designW - cropW) / 2;
    const idealY = designH / 2 - 360;
    const cropY = Math.max(
      Game.safeTop,
      Math.min(Math.max(Game.safeTop, designH - cropH), idealY),
    );
    return captureContainerShareImageUrl(this._content, {
      padding: 20,
      destWidth: 500,
      aspectRatio: 5 / 4,
      hide: this._shareBtn ? [this._shareBtn] : [],
      fallbackCrop: { x: cropX, y: cropY, width: cropW, height: cropH },
    });
  }

  private _finish(): void {
    if (this._settled) return;
    this._settled = true;
    if (this._armTimer !== null) {
      clearTimeout(this._armTimer);
      this._armTimer = null;
    }
    if (ItemObtainOverlay._current === this) {
      ItemObtainOverlay._current = null;
    }
    const fn = this._onClaim;
    this._onClaim = () => {};
    TweenManager.cancelTarget(this);
    this.eventMode = 'none';
    this.visible = false;
    if (this.parent) this.parent.removeChild(this);
    try {
      fn();
    } catch (e) {
      console.error('[ItemObtainOverlay] onClaim error:', e);
    }
    setTimeout(() => {
      if (!this.destroyed) this.destroy({ children: true });
    }, 0);
  }
}
