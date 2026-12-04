/**
 * 体力购买等小弹窗的壳体。
 *
 * 旧实现把横版金色奖励卡 `flower_egg_reward_bg` 拉伸成竖版，圆角会变形；
 * 现改由 UI Kit 标准面板壳实现（面板 DNA：紫框 + 金标题牌 + 红叉），对外接口保持不变。
 */
import * as PIXI from 'pixi.js';
import {
  createStandardPanelShell,
  standardShellWidthForContent,
} from '@/gameobjects/ui/kit/StandardPanelShell';

export interface CreateFlowerEggModalFrameOptions {
  viewW: number;
  viewH: number;
  title: string;
  /** 标题字号，默认 24 */
  titleFontSize?: number;
  /** 内层内容占位（如双按钮一行的总宽高），用于面板尺寸与内容区位置 */
  contentWidth: number;
  contentHeight: number;
  onCloseTap: () => void;
}

export interface FlowerEggModalFrame {
  root: PIXI.Container;
  /**
   * 在标题牌下方的内容区挂载子节点；原点为内容区左上角，
   * 有效区域宽 `contentWidth`、高 `contentHeight`（与入参一致）。
   */
  contentMount: PIXI.Container;
  /** 是否使用了美术壳（false = 代码兜底，常驻面板可在图就绪后重建） */
  usesArt: boolean;
}

export function createFlowerEggModalFrame(opts: CreateFlowerEggModalFrameOptions): FlowerEggModalFrame {
  const { viewW, viewH, title, contentWidth, contentHeight, onCloseTap } = opts;
  const width = standardShellWidthForContent(contentWidth, Math.min(580, viewW - 24));

  const shell = createStandardPanelShell({
    width,
    contentHeight,
    title,
    titleFontSize: Math.max(22, opts.titleFontSize ?? 24),
    onClose: onCloseTap,
  });
  shell.root.position.set(viewW / 2, viewH / 2);

  const contentMount = new PIXI.Container();
  contentMount.position.set(Math.round((shell.contentWidth - contentWidth) / 2), 0);
  contentMount.eventMode = 'static';
  contentMount.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  shell.contentMount.addChild(contentMount);

  return { root: shell.root, contentMount, usesArt: shell.usesArt };
}
