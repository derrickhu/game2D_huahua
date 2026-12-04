/**
 * 新手引导 / 获得新家具同款弹窗壳。
 * 现由 UI Kit 标准面板壳实现（面板 DNA：紫框 + 金标题牌 + 红叉），对外接口保持不变。
 */
import * as PIXI from 'pixi.js';
import {
  createStandardPanelShell,
  standardShellWidthForContent,
} from '@/gameobjects/ui/kit/StandardPanelShell';

export interface CreateTutorialStyleModalFrameOptions {
  viewW: number;
  viewH: number;
  title: string;
  /** 标题条下方内容区宽高（按钮、图标等） */
  contentWidth: number;
  contentHeight: number;
  onCloseTap?: () => void;
  /** 右上红圆关闭，默认 onCloseTap 存在时显示 */
  showCloseButton?: boolean;
}

export interface TutorialStyleModalFrame {
  /** 已置于 (viewW/2, viewH/2)，子节点以面板中心为原点 */
  root: PIXI.Container;
  /** 内容区左上角；有效区域与 contentWidth × contentHeight 一致 */
  contentMount: PIXI.Container;
  panelW: number;
  panelH: number;
}

export function createTutorialStyleModalFrame(
  opts: CreateTutorialStyleModalFrameOptions,
): TutorialStyleModalFrame {
  const { viewW, viewH, title, contentWidth, contentHeight } = opts;
  const showClose = opts.showCloseButton ?? !!opts.onCloseTap;
  const width = standardShellWidthForContent(contentWidth, Math.min(560, viewW - 24));

  const shell = createStandardPanelShell({
    width,
    contentHeight,
    title,
    onClose: showClose ? opts.onCloseTap : undefined,
  });
  shell.root.position.set(viewW / 2, viewH / 2);

  // 调用方按 contentWidth 排版，在壳内容区里水平居中
  const contentMount = new PIXI.Container();
  contentMount.position.set(Math.round((shell.contentWidth - contentWidth) / 2), 0);
  contentMount.eventMode = 'static';
  contentMount.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  shell.contentMount.addChild(contentMount);

  return { root: shell.root, contentMount, panelW: shell.panelW, panelH: shell.panelH };
}
