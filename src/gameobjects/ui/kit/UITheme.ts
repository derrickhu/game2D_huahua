/**
 * UI 主题令牌（与 `.cursor/rules/game-ui-panel-art-style.mdc` 面板 DNA 对齐）。
 *
 * 只给新代码 / 本轮迁移的组件使用；老面板不批量替换，避免改出层级或排版问题。
 * 约束（见 docs/PixiJS微信小游戏真机适配踩坑记录.md）：
 * - 不用 filters / generateTexture / cacheAsBitmap（真机与 Tap/华为守卫宿主会额外开画布或 RenderTexture）
 * - 不用 NineSlicePlane（mesh 独立 shader，Tap/华为未验证）；可伸缩壳用 Sprite 子纹理三段拉伸
 */
import type * as PIXI from 'pixi.js';
import { FONT_FAMILY } from '@/config/Constants';

export const UI_COLORS = {
  /** 面板外框薰衣草紫 */
  RIM_LAVENDER: 0xd8c4ff,
  /** 内描边粉 */
  RIM_PINK: 0xffc9dc,
  /** 奶油内底 */
  CREAM: 0xfff7ea,
  /** 标题牌蜜黄 */
  TITLE_GOLD: 0xffd76e,
  CLOSE_RED: 0xef5350,
  TEXT_DARK: 0x4a3728,
  TEXT_BODY: 0x5c4a3d,
  TEXT_MUTED: 0x8b7355,
  /** 浅色文字的描边（棕） */
  STROKE_BROWN: 0x5d4037,
  /** 深色文字的奶白描边 */
  STROKE_CREAM: 0xfffcf5,
  /** 禁用 / 不可操作 */
  DISABLED_FILL: 0xd9c8b4,
  DISABLED_TEXT: 0x7a6650,
} as const;

/** 4 档字号（设计坐标）。正文不低于 15。 */
export const UI_FONT_SIZE = {
  TITLE: 26,
  SUBTITLE: 20,
  BODY: 18,
  CAPTION: 15,
} as const;

type TextStyleLike = Partial<PIXI.ITextStyle>;

/** 标题牌上的标题（深棕字 + 奶白描边） */
export function uiTitleStyle(fontSize: number = UI_FONT_SIZE.TITLE): TextStyleLike {
  return {
    fontFamily: FONT_FAMILY,
    fontSize,
    fontWeight: 'bold',
    fill: UI_COLORS.TEXT_DARK,
    stroke: UI_COLORS.STROKE_CREAM,
    strokeThickness: Math.max(2, Math.round(fontSize * 0.1)),
  };
}

/** 奶油底上的正文 */
export function uiBodyStyle(fontSize: number = UI_FONT_SIZE.BODY, extra?: TextStyleLike): TextStyleLike {
  return {
    fontFamily: FONT_FAMILY,
    fontSize,
    fill: UI_COLORS.TEXT_BODY,
    ...extra,
  };
}

/** 彩色按钮上的白字（棕描边） */
export function uiButtonLabelStyle(fontSize: number = UI_FONT_SIZE.BODY): TextStyleLike {
  return {
    fontFamily: FONT_FAMILY,
    fontSize,
    fontWeight: 'bold',
    fill: 0xffffff,
    stroke: 0x333333,
    strokeThickness: 2,
  };
}

/** 禁用按钮上的深棕字（无白描边，避免像可点按钮） */
export function uiDisabledLabelStyle(fontSize: number = UI_FONT_SIZE.CAPTION): TextStyleLike {
  return {
    fontFamily: FONT_FAMILY,
    fontSize,
    fontWeight: 'bold',
    fill: UI_COLORS.DISABLED_TEXT,
  };
}

/**
 * 新代码使用的层级常量（OverlayManager 容器内部排序）。
 * 老面板仍保留各自数值，不批量替换。
 */
export const UI_Z = {
  PANEL: 5000,
  POPUP: 8000,
  CELEBRATION: 12500,
  CONFIRM: 30000,
} as const;
