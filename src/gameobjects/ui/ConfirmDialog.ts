/**
 * 确认弹窗 — UI Kit 标准面板壳（紫框 + 金标题牌 + 红叉）+ 语义按钮（取消 = 米色次按钮，确定 = 绿色主按钮）。
 * 红叉等同「取消」。壳图未就绪时由标准壳自动走代码兜底，排版不变。
 */
import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { DESIGN_WIDTH, FONT_FAMILY } from '@/config/Constants';
import { TweenManager, Ease } from '@/core/TweenManager';
import { TextureCache } from '@/utils/TextureCache';
import {
  createStandardPanelShell,
  standardShellContentMetrics,
} from '@/gameobjects/ui/kit/StandardPanelShell';
import { createSemanticButton } from '@/gameobjects/ui/kit/SemanticButton';
import { UI_COLORS, uiBodyStyle } from '@/gameobjects/ui/kit/UITheme';

const BTN_H = 54;
const BTN_GAP = 22;
const MSG_TO_BTN_GAP = 24;

export class ConfirmDialog extends PIXI.Container {
  private _resolve!: (value: boolean) => void;
  private _closing = false;

  /** 显示确认弹窗，返回 Promise<boolean> */
  static show(
    title: string,
    message: string,
    confirmText = '确定',
    cancelText = '取消',
    currencyCost?: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const dialog = new ConfirmDialog(title, message, confirmText, cancelText, currencyCost);
      dialog._resolve = resolve;
      dialog.zIndex = 30000;
      Game.stage.addChild(dialog);
      if (Game.stage.sortableChildren) Game.stage.sortChildren();
    });
  }

  private constructor(
    title: string,
    message: string,
    confirmText: string,
    cancelText: string,
    currencyCost?: number,
  ) {
    super();
    const W = DESIGN_WIDTH;
    const H = Game.logicHeight;

    const overlay = new PIXI.Graphics();
    overlay.beginFill(0x000000, 0.5);
    overlay.drawRect(0, 0, W, H);
    overlay.endFill();
    overlay.eventMode = 'static';
    this.addChild(overlay);

    const panelW = Math.min(540, DESIGN_WIDTH - 44);
    const { contentWidth } = standardShellContentMetrics(panelW);

    const msgTxt = new PIXI.Text(message, uiBodyStyle(21, {
      wordWrap: true,
      wordWrapWidth: contentWidth - 8,
      lineHeight: 32,
      align: 'center',
    }) as PIXI.ITextStyle);
    msgTxt.anchor.set(0.5, 0);

    const costRow = currencyCost !== undefined ? this._makeHuayuanCostRow(currencyCost) : null;
    const costLineH = costRow ? 38 : 0;

    const cancelBtn = createSemanticButton({ kind: 'secondary', label: cancelText, height: BTN_H, minWidth: 150 });
    const confirmBtn = createSemanticButton({ kind: 'primary', label: confirmText, height: BTN_H, minWidth: 150 });

    const contentHeight = costLineH + msgTxt.height + MSG_TO_BTN_GAP + BTN_H;
    const shell = createStandardPanelShell({
      width: panelW,
      contentHeight,
      title,
      onClose: () => this._close(false),
    });
    const panelRoot = shell.root;
    panelRoot.position.set(W / 2, H / 2);
    this.addChild(panelRoot);

    const mount = shell.contentMount;
    const cx = shell.contentWidth / 2;
    let y = 0;
    if (costRow) {
      costRow.position.set(cx, y + costLineH / 2 - 4);
      mount.addChild(costRow);
      y += costLineH;
    }
    msgTxt.position.set(cx, y);
    mount.addChild(msgTxt);
    y += msgTxt.height + MSG_TO_BTN_GAP;

    const rowW = cancelBtn.btnW + BTN_GAP + confirmBtn.btnW;
    const rowLeft = cx - rowW / 2;
    cancelBtn.position.set(rowLeft + cancelBtn.btnW / 2, y + BTN_H / 2);
    confirmBtn.position.set(rowLeft + cancelBtn.btnW + BTN_GAP + confirmBtn.btnW / 2, y + BTN_H / 2);
    for (const [btn, result] of [[cancelBtn, false], [confirmBtn, true]] as const) {
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
        e.stopPropagation();
        this._close(result);
      });
      mount.addChild(btn);
    }

    this.alpha = 0;
    panelRoot.scale.set(0.94, 0.94);
    TweenManager.to({
      target: this,
      props: { alpha: 1 },
      duration: 0.2,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: panelRoot.scale,
      props: { x: 1, y: 1 },
      duration: 0.28,
      ease: Ease.easeOutBack,
    });
  }

  private _makeHuayuanCostRow(cost: number): PIXI.Container {
    const row = new PIXI.Container();
    row.eventMode = 'none';
    const iconSize = 30;
    const gap = 8;
    const iconTex = TextureCache.get('icon_huayuan');
    const numText = new PIXI.Text(`${cost}`, {
      fontSize: 23,
      fill: UI_COLORS.TEXT_BODY,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0xffffff,
      strokeThickness: 2,
    });
    numText.anchor.set(0, 0.5);

    const iconW = iconTex ? iconSize : 0;
    const totalW = iconW + (iconTex ? gap : 0) + numText.width;
    if (iconTex) {
      const icon = new PIXI.Sprite(iconTex);
      icon.anchor.set(0, 0.5);
      icon.width = iconSize;
      icon.height = iconSize;
      icon.position.set(-totalW / 2, 0);
      icon.eventMode = 'none';
      row.addChild(icon);
    }

    numText.position.set(-totalW / 2 + iconW + (iconTex ? gap : 0), 0);
    row.addChild(numText);
    return row;
  }

  private _close(result: boolean): void {
    if (this._closing) return;
    this._closing = true;
    TweenManager.to({
      target: this,
      props: { alpha: 0 },
      duration: 0.14,
      ease: Ease.easeInQuad,
      onComplete: () => {
        this.parent?.removeChild(this);
        this.destroy({ children: true });
        this._resolve(result);
      },
    });
  }
}
