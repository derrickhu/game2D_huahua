/**
 * 单格视图
 */
import * as PIXI from 'pixi.js';
import { BoardMetrics, COLORS } from '@/config/Constants';
import { CellState, type KeyUnlockMode } from '@/config/BoardLayout';
import { BOARD_COLS } from '@/config/LayoutPrimitives';
import { createAdIcon } from '@/gameobjects/ui/AdBadge';
import { startBreathPulse } from '@/gameobjects/ui/kit/Pulse';
import { TweenManager } from '@/core/TweenManager';
import { TextureCache } from '@/utils/TextureCache';

/** 迷雾格：紧邻已开放/半露区域的「前沿」完整显示，深层降低对比形成纵深 */
const FOG_FRONTIER_ALPHA = 1;
const FOG_DEEP_ALPHA = 0.72;

export class CellView extends PIXI.Container {
  readonly cellIndex: number;

  private _bg: PIXI.Graphics;
  private _cornerBrackets: PIXI.Container | null = null;
  private _fogOverlay: PIXI.Container | null = null;
  private _keyIcon: PIXI.Container | null = null;
  private _state: CellState = CellState.OPEN;
  /** 钥匙格解锁方式（仅 state=KEY 时参与绘制） */
  private _keyUnlockMode: KeyUnlockMode | null = null;
  /** 该格物品已被客人订单锁定（已满足需求）→ 薄荷浅底 + 绿描边 */
  private _orderReserved = false;
  /** 拖拽中：与拿起物品同 id 的其他已解锁格，提示可合成 */
  private _mergePartnerHint = false;
  private _highlighted = false;
  /** 迷雾格是否处于前沿（4 邻域存在 OPEN/PEEK） */
  private _frontier = false;
  /** 钥匙格呼吸的子节点（重绘前需取消 Tween） */
  private _keyPulseTarget: PIXI.DisplayObject | null = null;

  constructor(cellIndex: number) {
    super();
    this.cellIndex = cellIndex;

    this._bg = new PIXI.Graphics();
    this.addChild(this._bg);

    this._redraw();
  }

  setState(state: CellState): void {
    if (this._state === state) return;
    this._state = state;
    this._redraw();
  }

  get cellState(): CellState {
    return this._state;
  }

  /**
   * 订单已占用该格且需求匹配完成：薄荷浅底 + 绿描边（仅 OPEN / PEEK 可见格）
   */
  setOrderReserved(on: boolean): void {
    if (this._orderReserved === on) return;
    this._orderReserved = on;
    if (this._state === CellState.OPEN || this._state === CellState.PEEK) {
      this._paintCellBase();
    }
  }

  /** 拿起物品时高亮同品所在格（仅 OPEN/PEEK 有物品的底） */
  setMergePartnerHint(on: boolean): void {
    if (this._mergePartnerHint === on) return;
    this._mergePartnerHint = on;
    if (this._state === CellState.OPEN || this._state === CellState.PEEK) {
      this._paintCellBase();
    }
  }

  /** 与 `setState` 配合：请先设本字段再 `setState(KEY)`，或在刷新时先于 `setState` 调用。 */
  setKeyUnlockMode(mode: KeyUnlockMode | null): void {
    if (this._keyUnlockMode === mode) return;
    this._keyUnlockMode = mode;
    if (this._state === CellState.KEY) {
      this._redraw();
    }
  }

  /** 仅影响 FOG 格的显示强度；由 BoardView 在 refresh 时按邻域计算 */
  setFrontier(on: boolean): void {
    if (this._frontier === on) return;
    this._frontier = on;
    if (this._fogOverlay && this._state === CellState.FOG) {
      this._fogOverlay.alpha = on ? FOG_FRONTIER_ALPHA : FOG_DEEP_ALPHA;
    }
  }

  setHighlight(on: boolean): void {
    this._highlighted = on;
    if (this._cornerBrackets) {
      this.removeChild(this._cornerBrackets);
      this._cornerBrackets.destroy();
      this._cornerBrackets = null;
    }
    if (on) {
      const cs = BoardMetrics.cellSize;
      const container = new PIXI.Container();
      const selTex = TextureCache.get('ui_cell_selection_corners');
      if (selTex) {
        const sp = new PIXI.Sprite(selTex);
        sp.width = cs;
        sp.height = cs;
        sp.position.set(0, 0);
        container.addChild(sp);
      } else {
        const len = cs * 0.30;
        const thick = 5;
        const color = 0xFFAA00;
        const off = -2;

        const drawCorner = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
          const g = new PIXI.Graphics();
          g.beginFill(color);
          const vx = Math.min(x1, x2), vy = Math.min(y1, y2);
          const vw = Math.abs(x2 - x1) || thick;
          const vh = Math.abs(y2 - y1) || thick;
          g.drawRoundedRect(vx, vy, vw, vh, 2);
          const hx = Math.min(x2, x3), hy = Math.min(y2, y3);
          const hw = Math.abs(x3 - x2) || thick;
          const hh = Math.abs(y3 - y2) || thick;
          g.drawRoundedRect(hx, hy, hw, hh, 2);
          g.endFill();
          container.addChild(g);
        };

        drawCorner(off, off + len, off, off, off + len, off);
        drawCorner(cs - off - thick, off + len, cs - off - thick, off, cs - off - len, off);
        drawCorner(off, cs - off - len, off, cs - off - thick, off + len, cs - off - thick);
        drawCorner(cs - off - thick, cs - off - len, cs - off - thick, cs - off - thick, cs - off - len, cs - off - thick);
      }

      this.addChild(container);
      this._cornerBrackets = container;
    }
  }

  /** BoardMetrics 变化后按当前状态重绘，不重建事件节点。 */
  relayout(): void {
    this._redraw();
    if (this._highlighted) this.setHighlight(true);
  }

  private _paintCellBase(): void {
    const cs = BoardMetrics.cellSize;
    const r = Math.max(4, Math.round(cs * 0.055));
    this._bg.clear();

    // 奶油格底：按 (row+col) 奇偶交替两档，形成极浅棋盘格节奏。
    const col = this.cellIndex % BOARD_COLS;
    const row = Math.floor(this.cellIndex / BOARD_COLS);
    const fill = (row + col) % 2 === 0 ? COLORS.CELL_OPEN_FILL_A : COLORS.CELL_OPEN_FILL_B;
    this._bg.beginFill(fill, 0.98);
    this._bg.lineStyle(1.5, 0xDCD7B8, 0.9);
    this._bg.drawRoundedRect(0.75, 0.75, cs - 1.5, cs - 1.5, r);
    this._bg.endFill();

    // 顶部内高光 + 底部暖色层，模拟轻微材质感，不引入外部阴影。
    this._bg.lineStyle(0, 0, 0);
    this._bg.beginFill(0xFFFFFF, 0.34);
    this._bg.drawRoundedRect(4, 4, cs - 8, Math.max(12, cs * 0.34), Math.max(4, r - 3));
    this._bg.endFill();

    this._bg.beginFill(0xF4E9C8, 0.18);
    this._bg.drawRoundedRect(4, cs * 0.56, cs - 8, cs * 0.38, Math.max(4, r - 3));
    this._bg.endFill();

    this._bg.lineStyle(1, 0xFFF7D2, 0.7);
    this._bg.drawRoundedRect(3, 3, cs - 6, cs - 6, Math.max(4, r - 3));
    this._bg.endFill();

    const greenMatch =
      this._orderReserved &&
      (this._state === CellState.OPEN || this._state === CellState.PEEK);
    if (greenMatch) {
      this._bg.beginFill(
        COLORS.CELL_ORDER_MATCH_OVERLAY,
        COLORS.CELL_ORDER_MATCH_OVERLAY_ALPHA,
      );
      this._bg.drawRoundedRect(0, 0, cs, cs, r);
      this._bg.endFill();
      const ringW = 2;
      const inset = ringW / 2 + 1.5;
      this._bg.lineStyle(
        ringW,
        COLORS.CELL_ORDER_MATCH_RING,
        COLORS.CELL_ORDER_MATCH_RING_ALPHA,
      );
      this._bg.drawRoundedRect(
        inset,
        inset,
        cs - inset * 2,
        cs - inset * 2,
        Math.max(3, r - Math.round(inset)),
      );
      this._bg.lineStyle(0, 0, 0);
    }

    if (
      this._mergePartnerHint &&
      (this._state === CellState.OPEN || this._state === CellState.PEEK)
    ) {
      this._bg.beginFill(
        COLORS.CELL_MERGE_PARTNER_HINT,
        COLORS.CELL_MERGE_PARTNER_HINT_ALPHA,
      );
      this._bg.drawRoundedRect(0, 0, cs, cs, r);
      this._bg.endFill();
      const ringW = 1.75;
      const inset = ringW / 2 + 1.5;
      this._bg.lineStyle(ringW, COLORS.CELL_MERGE_PARTNER_RING, COLORS.CELL_MERGE_PARTNER_RING_ALPHA);
      this._bg.drawRoundedRect(inset, inset, cs - inset * 2, cs - inset * 2, Math.max(3, r - Math.round(inset)));
      this._bg.lineStyle(0, 0, 0);
    }
  }

  /**
   * 钥匙格右下角解锁方式角标（新版 `cell_key` 不再烘焙转发标，统一由代码叠加）：
   * ad=激励视频图标；share=青色圆底转发箭头；huayuan=花愿图标（未加载则不显示）。
   */
  private _createKeyModeBadge(cs: number): PIXI.Container | null {
    const inset = Math.max(2, Math.round(cs * 0.02));
    if (this._keyUnlockMode === 'ad') {
      const iconSize = Math.max(22, Math.round(cs * 0.28));
      const adBadge = createAdIcon(iconSize);
      if (adBadge instanceof PIXI.Sprite) {
        adBadge.anchor.set(1, 1);
      } else {
        const b = adBadge.getLocalBounds();
        adBadge.pivot.set(b.x + b.width, b.y + b.height);
      }
      adBadge.position.set(cs - inset, cs - inset);
      return adBadge;
    }
    if (this._keyUnlockMode === 'share') {
      const d = Math.max(20, Math.round(cs * 0.27));
      const rad = d / 2;
      const g = new PIXI.Graphics();
      g.beginFill(0xFFFFFF, 1);
      g.drawCircle(0, 0, rad);
      g.endFill();
      g.beginFill(0x3CC7B8, 1);
      g.drawCircle(0, 0, rad - 2);
      g.endFill();
      // 转发箭头：弯杆 + 三角箭头（纯 Graphics）
      const s = rad * 0.5;
      g.lineStyle(Math.max(2, rad * 0.22), 0xFFFFFF, 1);
      g.moveTo(-s * 0.9, s * 0.75);
      g.quadraticCurveTo(-s * 0.85, -s * 0.15, s * 0.2, -s * 0.15);
      g.lineStyle(0, 0, 0);
      g.beginFill(0xFFFFFF, 1);
      g.moveTo(s * 0.15, -s * 0.75);
      g.lineTo(s * 0.95, -s * 0.15);
      g.lineTo(s * 0.15, s * 0.45);
      g.closePath();
      g.endFill();
      g.position.set(cs - inset - rad, cs - inset - rad);
      return g;
    }
    if (this._keyUnlockMode === 'huayuan') {
      const tex = TextureCache.get('icon_huayuan');
      if (!tex?.width) return null;
      const sp = new PIXI.Sprite(tex);
      const target = Math.max(20, Math.round(cs * 0.28));
      sp.scale.set(target / Math.max(tex.width, tex.height));
      sp.anchor.set(1, 1);
      sp.position.set(cs - inset, cs - inset);
      return sp;
    }
    return null;
  }

  private _redraw(): void {
    const cs = BoardMetrics.cellSize;

    this._paintCellBase();

    if (this._fogOverlay) {
      this.removeChild(this._fogOverlay);
      this._fogOverlay.destroy({ children: true });
      this._fogOverlay = null;
    }
    if (this._keyPulseTarget) {
      TweenManager.cancelTarget(this._keyPulseTarget);
      TweenManager.cancelTarget(this._keyPulseTarget.scale);
      this._keyPulseTarget = null;
    }
    if (this._keyIcon) {
      this.removeChild(this._keyIcon);
      this._keyIcon.destroy({ children: true });
      this._keyIcon = null;
    }

    if (this._state === CellState.FOG) {
      const lockTex = TextureCache.get('cell_locked');
      if (lockTex) {
        const sp = new PIXI.Sprite(lockTex);
        const fitSize = cs * 1.0;
        const scale = Math.min(fitSize / lockTex.width, fitSize / lockTex.height);
        sp.scale.set(scale);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(cs / 2, cs / 2);
        this._fogOverlay = sp;
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(0xDCC6A6, 1);
        g.lineStyle(1.25, 0xB89C7A, 0.8);
        g.drawRoundedRect(2, 2, cs - 4, cs - 4, Math.max(4, Math.round(cs * 0.08)));
        g.endFill();
        this._fogOverlay = g;
      }
      this._fogOverlay.alpha = this._frontier ? FOG_FRONTIER_ALPHA : FOG_DEEP_ALPHA;
      this.addChild(this._fogOverlay);
    }

    if (this._state === CellState.KEY) {
      const root = new PIXI.Container();
      const keyTex = TextureCache.get('cell_key');
      if (keyTex) {
        const sp = new PIXI.Sprite(keyTex);
        const fitSize = cs * 1.0;
        const scale = Math.min(fitSize / keyTex.width, fitSize / keyTex.height);
        sp.scale.set(scale);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(cs / 2, cs / 2);
        root.addChild(sp);
        this._keyPulseTarget = sp;
      } else {
        const fallback = new PIXI.Text('钥', { fontSize: 18 });
        fallback.anchor.set(0.5, 0.5);
        fallback.position.set(cs / 2, cs / 2);
        root.addChild(fallback);
      }

      const badge = this._createKeyModeBadge(cs);
      if (badge) root.addChild(badge);

      this._keyIcon = root;
      this.addChild(this._keyIcon);

      if (this._keyPulseTarget) {
        startBreathPulse(this._keyPulseTarget, {
          minScale: 0.985,
          maxScale: 1.025,
          minAlpha: 1,
          maxAlpha: 1,
          halfPeriod: 1.1 + (this.cellIndex % 5) * 0.08,
        });
      }
    }
  }
}
