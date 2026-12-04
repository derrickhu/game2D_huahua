/**
 * 语义按钮：
 * - primary   可操作主按钮（绿 `deco_card_btn_3`）：购买 / 去放置 / 确定
 * - owned     已拥有状态（紫 `deco_card_btn_1`）：已放置 / 穿戴中 / 已拥有
 * - secondary 次按钮（米色 `gc_btn_disabled_nb2` + 深棕字）：取消
 * - disabled  不可操作（米色 `gc_btn_disabled_nb2` + 浅棕字）：Lv.X 解锁 / 条件未满足
 *
 * 只用 Sprite / Graphics；贴图未就绪时用同色代码兜底。
 */
import * as PIXI from 'pixi.js';
import { TextureCache } from '@/utils/TextureCache';
import { UI_COLORS, uiButtonLabelStyle, uiDisabledLabelStyle, UI_FONT_SIZE } from './UITheme';

export type SemanticButtonKind = 'primary' | 'owned' | 'secondary' | 'disabled';

const TEXTURE_KEY: Record<SemanticButtonKind, string> = {
  primary: 'deco_card_btn_3',
  owned: 'deco_card_btn_1',
  secondary: 'gc_btn_disabled_nb2',
  disabled: 'gc_btn_disabled_nb2',
};

const FALLBACK_FILL: Record<SemanticButtonKind, number> = {
  primary: 0x4caf50,
  owned: 0xbb88dd,
  secondary: UI_COLORS.DISABLED_FILL,
  disabled: UI_COLORS.DISABLED_FILL,
};

export function semanticButtonTextureKey(kind: SemanticButtonKind): string {
  return TEXTURE_KEY[kind];
}

export function semanticButtonTexture(kind: SemanticButtonKind): PIXI.Texture | null {
  const tex = TextureCache.get(TEXTURE_KEY[kind]);
  return tex && tex.width > 0 ? tex : null;
}

export function semanticButtonFallbackFill(kind: SemanticButtonKind): number {
  return FALLBACK_FILL[kind];
}

export function semanticButtonLabelStyle(kind: SemanticButtonKind, fontSize?: number): Partial<PIXI.ITextStyle> {
  if (kind === 'disabled') return uiDisabledLabelStyle(fontSize ?? UI_FONT_SIZE.CAPTION);
  if (kind === 'secondary') {
    return { ...uiDisabledLabelStyle(fontSize ?? UI_FONT_SIZE.BODY), fill: UI_COLORS.TEXT_BODY };
  }
  return uiButtonLabelStyle(fontSize ?? UI_FONT_SIZE.BODY);
}

export interface SemanticButtonOptions {
  kind: SemanticButtonKind;
  label: string;
  /** 目标高度；宽度优先按贴图比例，文字放不下时再加宽 */
  height: number;
  minWidth?: number;
  fontSize?: number;
}

/**
 * 独立按钮（原点在按钮中心）。可点击性由调用方设置（eventMode / pointertap）。
 */
export function createSemanticButton(opts: SemanticButtonOptions): PIXI.Container & { btnW: number; btnH: number } {
  const root = new PIXI.Container() as PIXI.Container & { btnW: number; btnH: number };
  const label = new PIXI.Text(opts.label, semanticButtonLabelStyle(opts.kind, opts.fontSize) as PIXI.ITextStyle);
  label.anchor.set(0.5, 0.5);

  const h = opts.height;
  const tex = semanticButtonTexture(opts.kind);
  const naturalW = tex ? (tex.width / tex.height) * h : h * 2.6;
  const w = Math.max(opts.minWidth ?? 0, naturalW, label.width + h * 0.9);

  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    sp.width = w;
    sp.height = h;
    sp.eventMode = 'none';
    root.addChild(sp);
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(FALLBACK_FILL[opts.kind]);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.endFill();
    g.lineStyle(2, 0xffffff, 0.55);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, h / 2 - 3);
    g.eventMode = 'none';
    root.addChild(g);
  }
  label.position.set(0, -1);
  label.eventMode = 'none';
  root.addChild(label);
  root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
  root.btnW = w;
  root.btnH = h;
  return root;
}
