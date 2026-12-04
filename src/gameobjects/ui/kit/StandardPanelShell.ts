/**
 * 标准面板壳（面板 DNA：薰衣草紫外框 + 粉内描边 + 奶油内底 + 金黄扇贝标题牌 + 右上红圆关闭）。
 *
 * 美术图：`settings_panel_shell_nb2`（520×703）。用「同一张图的 3 个子纹理帧 + 3 个普通 Sprite」做竖向三段拉伸：
 *   顶段 0–140（外框顶 + 标题牌 + 红叉） / 中段 140–600（仅左右框 + 奶油底，只拉高） / 底段 600–703。
 * 宽度整体等比缩放，所以标题牌和圆角不会变形。
 *
 * 为什么不用 NineSlicePlane：它是 mesh + 独立 shader，在 Tap/华为守卫宿主上没有验证过；
 * 三段 Sprite 与现有所有 Sprite 走同一条渲染路径（见 docs/PixiJS微信小游戏真机适配踩坑记录.md）。
 *
 * 贴图在 CDN 分包里，首次可能未就绪：此时用代码绘制同款兜底，内容区坐标与美术版完全一致，
 * 调用方不需要区分两种情况。
 */
import * as PIXI from 'pixi.js';
import { TextureCache } from '@/utils/TextureCache';
import { UI_COLORS, uiTitleStyle, UI_FONT_SIZE } from './UITheme';

export const STANDARD_SHELL_TEXTURE_KEY = 'settings_panel_shell_nb2';

/** 原图像素尺寸与切片位置 */
const SRC_W = 520;
const SRC_H = 703;
const SLICE_TOP_END = 140;
const SLICE_BOTTOM_START = 600;
/** 奶油内容区相对原图的内缩 */
const SRC_CONTENT_LEFT = 34;
const SRC_CONTENT_TOP = 112;
const SRC_CONTENT_BOTTOM = 48;
/** 标题牌中心与可用文字宽度 */
const SRC_TITLE_CY = 52;
const SRC_TITLE_MAX_W = 270;
/** 红叉中心与热区半径 */
const SRC_CLOSE_CX = 486;
const SRC_CLOSE_CY = 44;
const SRC_CLOSE_HIT_R = 34;

/** 内容区与内框之间额外留白（设计坐标） */
const CONTENT_PAD_TOP = 10;
const CONTENT_PAD_BOTTOM = 12;

export interface StandardPanelShellOptions {
  /** 面板总宽（设计坐标），默认 540 */
  width?: number;
  /** 内容区高度（设计坐标）；面板高度据此计算 */
  contentHeight: number;
  title: string;
  titleFontSize?: number;
  /** 提供时右上红叉可点；不提供时使用无红叉的代码兜底样式 */
  onClose?: () => void;
  /** 强制使用代码兜底（测试/无红叉场景） */
  forceFallback?: boolean;
}

export interface StandardPanelShell {
  /** 原点在面板中心；调用方自行 position 到屏幕中心 */
  root: PIXI.Container;
  /** 内容区左上角；有效区域 contentWidth × contentHeight */
  contentMount: PIXI.Container;
  panelW: number;
  panelH: number;
  contentWidth: number;
  contentHeight: number;
  /** 是否使用了美术壳（false = 代码兜底） */
  usesArt: boolean;
}

interface ShellFrames {
  top: PIXI.Texture;
  mid: PIXI.Texture;
  bottom: PIXI.Texture;
}

let _framesCache: { baseUid: number; frames: ShellFrames } | null = null;

function getShellFrames(): ShellFrames | null {
  const tex = TextureCache.get(STANDARD_SHELL_TEXTURE_KEY);
  if (!tex || !(tex.width > 0) || !tex.baseTexture || tex.baseTexture.destroyed) return null;
  const fw = tex.frame.width;
  const fh = tex.frame.height;
  // 宽高比明显不同说明换过图，切片坐标不再可靠，走兜底
  if (Math.abs(fw / fh - SRC_W / SRC_H) > 0.02) return null;
  const base = tex.baseTexture;
  if (_framesCache && _framesCache.baseUid === base.uid) return _framesCache.frames;
  // 按比例换算切片位置，兼容不同分辨率的同一张图
  const k = fh / SRC_H;
  const fx = tex.frame.x;
  const fy = tex.frame.y;
  const topEnd = Math.round(SLICE_TOP_END * k);
  const bottomStart = Math.round(SLICE_BOTTOM_START * k);
  const frames: ShellFrames = {
    top: new PIXI.Texture(base, new PIXI.Rectangle(fx, fy, fw, topEnd)),
    mid: new PIXI.Texture(base, new PIXI.Rectangle(fx, fy + topEnd, fw, bottomStart - topEnd)),
    bottom: new PIXI.Texture(base, new PIXI.Rectangle(fx, fy + bottomStart, fw, fh - bottomStart)),
  };
  _framesCache = { baseUid: base.uid, frames };
  return frames;
}

/** 美术壳是否已就绪（常驻面板可据此决定打开时是否重建） */
export function isStandardShellArtReady(): boolean {
  return getShellFrames() !== null;
}

/** 给定面板宽度时的内容区左内缩与可用宽度 */
export function standardShellContentMetrics(panelW: number): { contentLeft: number; contentWidth: number } {
  const s = panelW / SRC_W;
  const contentLeft = Math.round(SRC_CONTENT_LEFT * s) + 10;
  return { contentLeft, contentWidth: panelW - contentLeft * 2 };
}

/** 反推：要容纳 contentWidth 的内容，面板需要多宽（限制在 [minW, maxW]） */
export function standardShellWidthForContent(contentWidth: number, maxW: number, minW = 380): number {
  const k = 1 - (2 * SRC_CONTENT_LEFT) / SRC_W;
  const w = Math.ceil((contentWidth + 22) / k);
  return Math.max(minW, Math.min(maxW, w));
}

export function createStandardPanelShell(opts: StandardPanelShellOptions): StandardPanelShell {
  const panelW = Math.round(opts.width ?? 540);
  const s = panelW / SRC_W;
  const { contentLeft, contentWidth } = standardShellContentMetrics(panelW);
  const contentTop = Math.round(SRC_CONTENT_TOP * s) + CONTENT_PAD_TOP;
  const contentBottomPad = Math.round(SRC_CONTENT_BOTTOM * s) + CONTENT_PAD_BOTTOM;
  const minH = Math.ceil((SLICE_TOP_END + (SRC_H - SLICE_BOTTOM_START)) * s) + 2;
  const panelH = Math.max(minH, Math.ceil(contentTop + opts.contentHeight + contentBottomPad));

  const left = -panelW / 2;
  const top = -panelH / 2;

  const root = new PIXI.Container();
  root.eventMode = 'static';
  root.hitArea = new PIXI.Rectangle(left, top, panelW, panelH);
  root.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());

  const frames = opts.forceFallback || !opts.onClose ? null : getShellFrames();
  if (frames) {
    const topH = Math.round(SLICE_TOP_END * s);
    const bottomH = Math.round((SRC_H - SLICE_BOTTOM_START) * s);
    const midH = Math.max(1, panelH - topH - bottomH);

    const topSp = new PIXI.Sprite(frames.top);
    topSp.position.set(Math.round(left), Math.round(top));
    topSp.width = panelW;
    topSp.height = topH;

    const midSp = new PIXI.Sprite(frames.mid);
    // 中段与上下各重叠 1px，避免缩放取整后出现细缝
    midSp.position.set(Math.round(left), Math.round(top) + topH - 1);
    midSp.width = panelW;
    midSp.height = midH + 2;

    const bottomSp = new PIXI.Sprite(frames.bottom);
    bottomSp.position.set(Math.round(left), Math.round(top) + panelH - bottomH);
    bottomSp.width = panelW;
    bottomSp.height = bottomH;

    for (const sp of [midSp, topSp, bottomSp]) {
      sp.eventMode = 'none';
      root.addChild(sp);
    }
  } else {
    drawFallbackShell(root, left, top, panelW, panelH, s, !!opts.onClose);
  }

  // 标题（两种外观共用位置：标题牌中心）
  const titleFs = opts.titleFontSize ?? UI_FONT_SIZE.TITLE;
  const title = new PIXI.Text(opts.title, uiTitleStyle(titleFs) as PIXI.ITextStyle);
  title.anchor.set(0.5, 0.5);
  const titleMaxW = SRC_TITLE_MAX_W * s;
  if (title.width > titleMaxW) title.scale.set(titleMaxW / title.width);
  title.position.set(0, top + SRC_TITLE_CY * s);
  title.eventMode = 'none';
  root.addChild(title);

  if (opts.onClose) {
    const closeHit = new PIXI.Container();
    closeHit.position.set(left + SRC_CLOSE_CX * s, top + SRC_CLOSE_CY * s);
    closeHit.eventMode = 'static';
    closeHit.cursor = 'pointer';
    closeHit.hitArea = new PIXI.Circle(0, 0, SRC_CLOSE_HIT_R * s);
    const onClose = opts.onClose;
    closeHit.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      onClose();
    });
    root.addChild(closeHit);
  }

  const contentMount = new PIXI.Container();
  contentMount.position.set(left + contentLeft, top + contentTop);
  contentMount.eventMode = 'passive';
  root.addChild(contentMount);

  return {
    root,
    contentMount,
    panelW,
    panelH,
    contentWidth,
    contentHeight: opts.contentHeight,
    usesArt: !!frames,
  };
}

/** 代码兜底：几何与美术壳一致（标题牌中心、红叉中心、内容区） */
function drawFallbackShell(
  root: PIXI.Container,
  left: number,
  top: number,
  panelW: number,
  panelH: number,
  s: number,
  withClose: boolean,
): void {
  const rimTop = top + Math.round(30 * s);
  const rimH = panelH - Math.round(30 * s);
  const r = Math.round(30 * s);

  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x4c2f4f, 0.15);
  shadow.drawRoundedRect(left + 6, rimTop + 10, panelW, rimH, r);
  shadow.endFill();

  const outer = new PIXI.Graphics();
  outer.beginFill(UI_COLORS.RIM_LAVENDER, 0.98);
  outer.drawRoundedRect(left, rimTop, panelW, rimH, r);
  outer.endFill();
  outer.lineStyle(3, 0xffffff, 0.5);
  outer.drawRoundedRect(left + 2, rimTop + 2, panelW - 4, rimH - 4, r - 2);

  const inset = Math.round(16 * s);
  const inner = new PIXI.Graphics();
  inner.beginFill(UI_COLORS.CREAM, 0.99);
  inner.drawRoundedRect(left + inset, rimTop + inset, panelW - inset * 2, rimH - inset * 2, Math.max(8, r - inset));
  inner.endFill();
  inner.lineStyle(3, UI_COLORS.RIM_PINK, 0.8);
  inner.drawRoundedRect(left + inset + 1.5, rimTop + inset + 1.5, panelW - inset * 2 - 3, rimH - inset * 2 - 3, Math.max(8, r - inset - 1));

  const bannerW = Math.round(330 * s);
  const bannerH = Math.round(70 * s);
  const bannerCy = top + SRC_TITLE_CY * s;
  const banner = new PIXI.Graphics();
  banner.beginFill(UI_COLORS.TITLE_GOLD, 1);
  banner.drawRoundedRect(-bannerW / 2, bannerCy - bannerH / 2, bannerW, bannerH, bannerH / 2);
  banner.endFill();
  banner.lineStyle(2, 0xfff5bf, 0.95);
  banner.drawRoundedRect(-bannerW / 2 + 4, bannerCy - bannerH / 2 + 4, bannerW - 8, bannerH - 8, bannerH / 2 - 4);

  for (const g of [shadow, outer, inner, banner]) {
    g.eventMode = 'none';
    root.addChild(g);
  }

  if (withClose) {
    const cr = Math.round(24 * s);
    const close = new PIXI.Graphics();
    close.beginFill(UI_COLORS.CLOSE_RED);
    close.drawCircle(0, 0, cr);
    close.endFill();
    close.lineStyle(2, 0xffffff, 0.7);
    close.drawCircle(0, 0, cr - 2);
    const arm = cr * 0.4;
    close.lineStyle(Math.max(3, Math.round(4 * s)), 0xffffff, 1);
    close.moveTo(-arm, -arm);
    close.lineTo(arm, arm);
    close.moveTo(arm, -arm);
    close.lineTo(-arm, arm);
    close.position.set(left + SRC_CLOSE_CX * s, top + SRC_CLOSE_CY * s);
    close.eventMode = 'none';
    root.addChild(close);
  }
}
