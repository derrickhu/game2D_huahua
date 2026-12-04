/**
 * 棋盘视图 - 管理所有格子和物品的渲染与交互
 */
import * as PIXI from 'pixi.js';
import { EventBus } from '@/core/EventBus';
import { Game } from '@/core/Game';
import { attachCanvasMoveUp, eventClientPoint, federatedToClientPoint } from '@/utils/canvasInteraction';
import { TweenManager, Ease } from '@/core/TweenManager';
import {
  BOARD_COLS,
  BOARD_ROWS,
  BOARD_BAR_HEIGHT,
  CELL_GAP,
  BoardMetrics,
  COLORS,
  DESIGN_WIDTH,
} from '@/config/Constants';
import { CellState } from '@/config/BoardLayout';
import { findBoardProducerDef, toolUsesStamina } from '@/config/BuildingConfig';
import {
  ITEM_DEFS,
  Category,
  getMergeChain,
  isCrystalBallItem,
  isGoldenScissorsItem,
  isLuckyCoinItem,
} from '@/config/ItemConfig';
import { BoardManager } from '@/managers/BoardManager';
import { AdManager, AdScene } from '@/managers/AdManager';
import { MergeManager, type MergeEndDragResult } from '@/managers/MergeManager';
import { BuildingManager } from '@/managers/BuildingManager';
import { CurrencyManager } from '@/managers/CurrencyManager';
import { shareAndWaitWithAnalytics } from '@/utils/wechatShare';
import { createUnlockCellShare } from '@/config/ShareConfig';
import { TextureCache } from '@/utils/TextureCache';
import { BOARD_PRODUCER_ENERGY_MAX_SIDE_FRAC, createToolEnergySprite } from '@/utils/ToolEnergyBadge';
import { ToolSparkleLayer } from '@/utils/ToolSparkleLayer';
import { CellView } from './CellView';
import { ItemView } from './ItemView';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SpecialConsumableConfirmPanel } from '../ui/SpecialConsumableConfirmPanel';
import { ToastMessage } from '../ui/ToastMessage';
import { WarehouseManager } from '@/managers/WarehouseManager';
import { getItemSellPrice } from '@/utils/ItemSellPrice';
import { MergeGuideLineSystem } from '@/systems/MergeGuideLineSystem';
import { MergeHintSystem } from '@/systems/MergeHintSystem';
import { TutorialInteractionGuard } from '@/systems/TutorialInteractionGuard';
import { MergeCompanionOverlay, createMergeBubbleDragReplica } from './MergeCompanionOverlay';
import { MergeCompanionManager } from '@/managers/MergeCompanionManager';

/** 按下后手指移动超过这么多屏幕点（client px）才拿起，轻点不出幽灵 */
const DRAG_START_DIST = 12;
/** 幽灵画在手指上方多少格，落点也按幽灵中心判定 */
const DRAG_LIFT_OFFSET = 0.4;
const DRAG_GHOST_SCALE = 1.1;
const DRAG_LIFT_SEC = 0.08;
const PRESS_SCALE = 0.92;
const DROP_HOVER_SCALE = 1.08;

export class BoardView extends PIXI.Container {
  private _boardChrome!: PIXI.Container;
  /** 仅格子底与雾等，必须在物品下层，避免交错 addChild 导致右侧/下方格子盖住左侧物品 */
  private _cellsLayer!: PIXI.Container;
  private _itemsLayer!: PIXI.Container;
  private _mergeCompanionLayer!: MergeCompanionOverlay;
  private _cellViews: CellView[] = [];
  private _itemViews: ItemView[] = [];
  private _dragGhost: PIXI.Container | null = null;
  /** 若设置，拖拽幽灵挂在此容器（通常为 MainScene.container）并置于最上层，避免被底栏等挡住 */
  private _dragGhostParent: PIXI.Container | null = null;
  private _dragSrcIndex = -1;
  private _dragHoverIndex = -1;
  /** 已按下可拖格、还没移动到拿起阈值（client 坐标；known=false 时以第一次 move 为起点） */
  private _dragPending: { idx: number; x: number; y: number; known: boolean } | null = null;
  private _pressedIndex = -1;
  /** 手指离开过源格：之后松手按幽灵落点结算，不再当点击 */
  private _dragLeftSource = false;
  private _dragGhostGoal = { x: 0, y: 0 };
  private _dragLiftProxy: { t: number } | null = null;
  /** 点工具产出：从工具飞向落点的物品（落地前目标格物品先藏起） */
  private _produceFlights: { sprite: PIXI.Sprite; proxy: { t: number }; targetIdx: number }[] = [];
  /** 松手后还在飞向落点 / 飞回原格的幽灵 */
  private _flyingGhost: {
    ghost: PIXI.Container;
    proxy: { t: number };
    hideIdx: number;
  } | null = null;
  /** 合成气泡按下 → canvas 上区分短按（钻石）与拖到空格落地 */
  private _mergeBubblePtr: {
    id: string;
    startClientX: number;
    startClientY: number;
    dragStarted: boolean;
  } | null = null;
  private _bubbleDragGhost: PIXI.Container | null = null;
  private _mergeTargets: Set<number> = new Set();
  private _gridOffsetY = 0;
  /** 当前选中的格子索引（用于底部信息栏） */
  private _selectedIndex = -1;
  /** 双击检测 */
  private _lastTapIndex = -1;
  private _lastTapTime = 0;
  private _tapTimer: ReturnType<typeof setTimeout> | null = null;
  /** 长按检测（长按0.8秒打开合成线面板） */
  private _longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private _longPressTriggered = false;
  /** 合成引导线系统 */
  private _guideLineSystem: MergeGuideLineSystem;
  /** 空闲合成提示系统 */
  private _mergeHintSystem!: MergeHintSystem;
  /** 每格抖动动画专用 target，用于 cancelTarget，避免连点多个 shake 补间互相写 x 导致格底与物品错位 */
  private _shakeProxies: { t: number }[] = [];

  /** 将拖拽幽灵挂到场景根容器，保证拖向仓库等区域时仍盖在所有 UI 之上 */
  setDragGhostParent(parent: PIXI.Container | null): void {
    this._dragGhostParent = parent;
  }

  constructor() {
    super();
    this.position.set(0, BoardMetrics.topY);
    this._boardChrome = new PIXI.Container();
    this.addChild(this._boardChrome);
    this._drawBoardArea();
    this._cellsLayer = new PIXI.Container();
    this._itemsLayer = new PIXI.Container();
    this.addChild(this._cellsLayer);
    this.addChild(this._itemsLayer);
    this._mergeCompanionLayer = new MergeCompanionOverlay();
    this.addChild(this._mergeCompanionLayer);
    this._buildGrid();
    this._bindEvents();
    this._setupInteraction();
    this._guideLineSystem = new MergeGuideLineSystem(this);
    this._mergeHintSystem = new MergeHintSystem(this._itemViews);
  }

  private _drawBoardArea(): void {
    const target = this._boardChrome;
    const w = DESIGN_WIDTH;
    const h = BoardMetrics.areaHeight;
    const BAR_H = BOARD_BAR_HEIGHT;

    const tex = TextureCache.get('board_bg');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.width = w;
      sp.height = h;
      sp.tint = 0xF6CFA7;
      const mask = new PIXI.Graphics();
      mask.beginFill(0xFFFFFF);
      mask.drawRoundedRect(0, 0, w, h, 8);
      mask.endFill();
      target.addChild(mask);
      sp.mask = mask;
      target.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xF6CFA7, 0.96);
      bg.drawRoundedRect(0, 0, w, h, 8);
      bg.endFill();
      target.addChild(bg);
    }

    const barTex = TextureCache.get('board_bar');
    if (barTex) {
      const topBar = new PIXI.Sprite(barTex);
      topBar.width = w;
      topBar.height = BAR_H;
      topBar.anchor.set(0, 1);
      topBar.position.set(0, 0);
      target.addChild(topBar);

      const botBar = new PIXI.Sprite(barTex);
      botBar.width = w;
      botBar.height = BAR_H;
      botBar.anchor.set(0, 0);
      // 与顶栏镜像：重暗部与底投影朝向棋盘一侧，上下两条观感一致
      botBar.scale.y = -1;
      botBar.position.set(0, h + BAR_H);
      target.addChild(botBar);
    } else {
      const fallbackBar = new PIXI.Graphics();
      fallbackBar.beginFill(0xC8B090, 0.7);
      fallbackBar.drawRoundedRect(0, -BAR_H, w, BAR_H, 4);
      fallbackBar.drawRoundedRect(0, h, w, BAR_H, 4);
      fallbackBar.endFill();
      target.addChild(fallbackBar);
    }
  }

  /** 窗口比例变化后按最新 BoardMetrics 原地更新格子尺寸与位置。 */
  relayout(): void {
    this._finishFlyingGhost();
    this._finishProduceFlights();
    this._dragPending = null;
    this._clearPressed();
    if (this._dragSrcIndex >= 0) {
      MergeManager.cancelDrag();
      this._endDrag();
      this._dragSrcIndex = -1;
    }
    if (this._mergeBubblePtr) {
      this._mergeBubblePtr = null;
      this._endBubbleDragVisuals();
    }
    this.position.set(0, BoardMetrics.topY);
    this._boardChrome.removeChildren().forEach(child => child.destroy({ children: true }));
    this._drawBoardArea();
    for (let i = 0; i < this._cellViews.length; i++) {
      const p = this._cellPositionForIndex(i);
      this._cellViews[i].position.set(p.x, p.y);
      this._cellViews[i].relayout();
      this._itemViews[i].snapToCellLayout();
      this._itemViews[i].position.set(p.x, p.y);
      this._itemViews[i].relayout();
    }
    this.hitArea = new PIXI.Rectangle(0, 0, DESIGN_WIDTH, BoardMetrics.areaHeight);
    this.refresh();
  }

  private _buildGrid(): void {
    const cs = BoardMetrics.cellSize;
    this._gridOffsetY = 0;

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const idx = r * BOARD_COLS + c;
        const p = this._cellPositionForIndex(idx);

        const cellView = new CellView(idx);
        cellView.position.set(p.x, p.y);
        this._cellsLayer.addChild(cellView);
        this._cellViews.push(cellView);

        const itemView = new ItemView();
        itemView.position.set(p.x, p.y);
        this._itemsLayer.addChild(itemView);
        this._itemViews.push(itemView);
        this._shakeProxies.push({ t: 0 });
      }
    }
  }

  /** 第 i 格左上角在 BoardView 内的坐标（与 _buildGrid 一致，供 refresh 纠正位移） */
  private _cellPositionForIndex(i: number): { x: number; y: number } {
    const cs = BoardMetrics.cellSize;
    const c = i % BOARD_COLS;
    const r = Math.floor(i / BOARD_COLS);
    return {
      x: BoardMetrics.paddingX + c * (cs + CELL_GAP),
      y: this._gridOffsetY + r * (cs + CELL_GAP),
    };
  }

  /** 根据 BoardManager 数据刷新所有视图 */
  refresh(): void {
    for (const p of this._shakeProxies) {
      TweenManager.cancelTarget(p);
    }
    for (let i = 0; i < BoardManager.cells.length; i++) {
      const cell = BoardManager.cells[i];
      const cellView = this._cellViews[i];
      const itemView = this._itemViews[i];

      cellView.setKeyUnlockMode(
        cell.state === CellState.KEY ? BoardManager.getKeyCellUnlockMode(i) : null,
      );
      cellView.setState(cell.state);
      cellView.setOrderReserved(
        !!cell.reserved &&
          !!cell.itemId &&
          (cell.state === CellState.OPEN || cell.state === CellState.PEEK),
      );

      if (cell.state === CellState.PEEK && cell.itemId) {
        itemView.setItem(cell.itemId, { magicEnergy: BuildingManager.isMagicEnchanted(i) });
        itemView.alpha = 1;
      } else if (cell.state === CellState.OPEN) {
        itemView.setItem(cell.itemId, { magicEnergy: BuildingManager.isMagicEnchanted(i) });
        itemView.alpha = 1;
      } else {
        itemView.setItem(null);
      }

      // CD 遮罩 + Lv2/Lv3 周期内剩余次数
      const cdInfo = BuildingManager.getCdInfo(i);
      if (cdInfo && cdInfo.remaining > 0) {
        itemView.setCooldown(cdInfo.remaining, cdInfo.total);
        itemView.setProduceCharges(0, 0);
      } else {
        itemView.setCooldown(0, 0);
        if (
          cdInfo &&
          cdInfo.chargesMax !== undefined &&
          cdInfo.chargesMax > 0 &&
          (cdInfo.chargesLeft ?? 0) > 0
        ) {
          itemView.setProduceCharges(cdInfo.chargesLeft ?? 0, cdInfo.chargesMax);
        } else {
          itemView.setProduceCharges(0, 0);
        }
      }

      // 消耗型建筑剩余次数（宝箱/红包待散落不在格子上显示角标）
      const usesLeft = BuildingManager.getUsesLeft(i);
      itemView.setUsesLeft(usesLeft > 0 ? usesLeft : 0);
      itemView.setChestDispatch(0, 0);

      // 客人锁定标记
      itemView.setLocked(cell.reserved);

      // 半解锁丝带：挂在 ItemView 内并强制盖在体力角标之上
      itemView.setPeekRibbon(cell.state === CellState.PEEK);

      // 每帧数据刷新时强制对齐格位，避免合成弹出 pivot 被打断等导致物品漂在格缝间；
      // 格底 CellView 也要复位：抖动 _shakeCell 在 refresh 里被 cancel 时不会走 onComplete，否则白底与物品层错位
      const pos = this._cellPositionForIndex(i);
      cellView.position.set(pos.x, pos.y);
      if (!itemView.isSpawning) {
        itemView.snapToCellLayout();
        itemView.position.set(pos.x, pos.y);
      }
    }
    for (const f of this._produceFlights) {
      this._itemViews[f.targetIdx].alpha = 0;
    }
    this._syncFogFrontier();
    this._mergeCompanionLayer.sync();
  }

  /** 迷雾格前沿：4 邻域存在已开放/半露/钥匙格则完整显示，否则降低对比（形成探索纵深） */
  private _syncFogFrontier(): void {
    const cells = BoardManager.cells;
    const isRevealed = (r: number, c: number): boolean => {
      if (r < 0 || r >= BOARD_ROWS || c < 0 || c >= BOARD_COLS) return false;
      const st = cells[r * BOARD_COLS + c]?.state;
      return st !== undefined && st !== CellState.FOG;
    };
    for (let i = 0; i < cells.length; i++) {
      const cv = this._cellViews[i];
      if (!cv) continue;
      if (cells[i].state !== CellState.FOG) {
        cv.setFrontier(false);
        continue;
      }
      const r = Math.floor(i / BOARD_COLS);
      const c = i % BOARD_COLS;
      cv.setFrontier(
        isRevealed(r - 1, c) || isRevealed(r + 1, c) || isRevealed(r, c - 1) || isRevealed(r, c + 1),
      );
    }
  }

  /** 定时刷新建筑 CD 显示（由外部 ticker 调用） */
  updateCdDisplay(): void {
    for (let i = 0; i < BoardManager.cells.length; i++) {
      const cdInfo = BuildingManager.getCdInfo(i);
      if (cdInfo && cdInfo.remaining > 0) {
        this._itemViews[i].setCooldown(cdInfo.remaining, cdInfo.total);
        this._itemViews[i].setProduceCharges(0, 0);
      } else if (
        cdInfo &&
        cdInfo.chargesMax !== undefined &&
        cdInfo.chargesMax > 0 &&
        (cdInfo.chargesLeft ?? 0) > 0
      ) {
        this._itemViews[i].setCooldown(0, 0);
        this._itemViews[i].setProduceCharges(cdInfo.chargesLeft ?? 0, cdInfo.chargesMax);
      }
    }
    const dt = Game.ticker.deltaMS / 1000;
    this._guideLineSystem.update(dt);
    if (TutorialInteractionGuard.hasMergeRule) {
      this._mergeHintSystem.resetIdle();
    } else {
      this._mergeHintSystem.update(dt);
    }
  }

  /** 花语泡泡 HUD：倒计时与解锁文案（主循环调用） */
  refreshMergeCompanionHud(): void {
    this._mergeCompanionLayer.refreshBubbleHuds();
  }

  // ========== 事件绑定 ==========

  private _bindEvents(): void {
    EventBus.on('mergeCompanion:bubblePointerDown', (id: string, cx: number, cy: number) => {
      this._beginMergeBubblePointer(id, cx, cy);
    });
    EventBus.on('mergeCompanion:bubbleSelected', () => {
      if (this._selectedIndex >= 0 && this._selectedIndex < this._cellViews.length) {
        this._cellViews[this._selectedIndex].setHighlight(false);
      }
      this._selectedIndex = -1;
    });

    EventBus.on('board:merged', (_src: number, _dst: number, resultId: string, resultCell: number) => {
      this._mergeHintSystem.resetIdle();
      this.refresh();
      this._playMergeFlash(resultCell);
      const scheduleSelect = (): void => {
        Promise.resolve().then(() => {
          if (resultCell < 0 || resultCell >= this._cellViews.length || !resultId) return;
          const cell = BoardManager.getCellByIndex(resultCell);
          if (cell?.itemId) {
            this._selectItem(resultCell, cell.itemId);
          } else {
            this._selectItem(resultCell, resultId);
          }
        });
      };
      if (resultCell >= 0 && resultCell < this._itemViews.length) {
        this._itemViews[resultCell].playMergeSpawnIn(scheduleSelect);
      } else {
        scheduleSelect();
      }
    });
    EventBus.on('board:moved', () => this.refresh());
    EventBus.on('board:swapped', () => this.refresh());
    EventBus.on('board:cellUnlocked', () => this.refresh());
    EventBus.on('board:cellsPeeked', (indices: number[]) => {
      this._playFogToPeekAnim(indices);
    });
    EventBus.on('board:itemPlaced', () => this.refresh());
    EventBus.on('board:itemRemoved', () => this.refresh());
    EventBus.on('board:initialized', () => this.refresh());
    EventBus.on('board:loaded', () => this.refresh());
    EventBus.on('board:buildingConverted', (_idx: number, _matId: string, buildingId: string) => {
      this.refresh();
      ToastMessage.show(`建筑材料升级为建筑！`);
    });
    EventBus.on('building:produced', () => this.refresh());
    EventBus.on('building:exhausted', () => this.refresh());
    EventBus.on('thursdayMagicTime:changed', () => this.refresh());
    EventBus.on('building:cdReady', (idx: number) => {
      this._itemViews[idx]?.setCooldown(0, 0);
    });
    EventBus.on('building:noStamina', (_idx: number, cost: number) => {
      ToastMessage.show(`体力不足！需要 ${cost} 点`);
    });
    EventBus.on('building:noSpace', () => {
      ToastMessage.show('周围没有空格！');
    });
    EventBus.on('building:chestNeedsSpace', (_idx: number, n: number) => {
      ToastMessage.show(`棋盘空格不足，还剩 ${n} 件待发，腾出格子后再试`);
    });
    EventBus.on('building:chestPartial', (_idx: number, n: number) => {
      ToastMessage.show(`已散落部分奖励，还剩 ${n} 件待发`);
    });
    EventBus.on('customer:lockChanged', () => this.refresh());
    EventBus.on('customer:delivered', () => this.refresh());

    // 出售物品
    EventBus.on('board:requestSell', (cellIndex: number, _itemId: string) => {
      this._handleSellItem(cellIndex);
    });
  }

  /** 出售物品 */
  private _handleSellItem(cellIndex: number): void {
    const cell = BoardManager.getCellByIndex(cellIndex);
    if (!cell || !cell.itemId) return;

    // 未解锁区域不可出售
    if (cell.state !== CellState.OPEN) return;

    const def = ITEM_DEFS.get(cell.itemId);
    if (!def) return;
    if (!def.sellable) return;

    const price = getItemSellPrice(def);
    BoardManager.removeItem(cellIndex);
    if (price > 0) {
      CurrencyManager.addHuayuan(price);
      ToastMessage.show(`已出售 ${def.name}，+${price} 花愿，腾出棋盘一格`);
    } else {
      ToastMessage.show(`已出售 ${def.name}（腾出棋盘一格）`);
    }
    EventBus.emit('board:itemSold', cellIndex);
  }

  // ========== 拖拽 + 点击交互 ==========
  //
  // 核心策略：pointerdown 用 PixiJS 容器事件（可靠：PixiJS 注册在 canvas 上）；
  // pointermove / pointerup 直接注册在 canvas 元素上，**完全绕过 PixiJS 事件系统**。
  //
  // 原因：PixiJS 7 将 pointermove/pointerup 注册在 globalThis（window）上，
  // 而微信小游戏的 adapter 通过 canvas.addEventListener 分发触摸事件，
  // 两个系统天然隔离，导致拖拽事件丢失。
  // 直接在 canvas 上监听是小游戏环境中拖拽的标准做法。

  private _setupInteraction(): void {
    this.eventMode = 'static';
    this.hitArea = new PIXI.Rectangle(0, 0, DESIGN_WIDTH, BoardMetrics.areaHeight);

    // ---- pointerdown：通过 PixiJS 容器事件做命中测试 ----
    this.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      this._mergeHintSystem.resetIdle();
      MergeCompanionManager.clearBubbleSelectionForBoardInteraction();
      this._finishFlyingGhost();
      this._dragPending = null;
      this._clearPressed();

      const localPos = this.toLocal(e.global);
      const cellIdx = this._hitTestCell(localPos.x, localPos.y);
      if (cellIdx < 0) return;
      this._finishProduceFlights(cellIdx);

      this._dragSrcIndex = cellIdx;
      this._longPressTriggered = false;
      const cell = BoardManager.getCellByIndex(cellIdx);
      if (!cell) return;

      if (cell.state === CellState.KEY) return;
      // 工具/宝箱也可拖拽合成与移动；松手仍在原格时由 handleRawUp → _handleTap 触发点击产出

      const dragItemId = cell.itemId;
      // 半锁 PEEK 仅展示与选中说明，不可起拖；跨格合成须从 OPEN 拖向 PEEK
      const canBoardDrag =
        !!dragItemId && cell.state === CellState.OPEN;

      // 长按检测：0.8秒后弹出合成线面板（含工具链）；仅全解锁格（与可拖规则一致）
      if (canBoardDrag && !TutorialInteractionGuard.hasMergeRule) {
        const def = ITEM_DEFS.get(dragItemId);
        const chain = getMergeChain(dragItemId);
        if (def && chain.length > 1) {
          this._clearLongPress();
          const pressItemId = cell.itemId;
          this._longPressTimer = setTimeout(() => {
            this._longPressTriggered = true;
            this._dragPending = null;
            this._clearPressed();
            // 取消拖拽
            if (this._dragGhost) {
              MergeManager.cancelDrag();
              this._endDrag();
            }
            this._dragSrcIndex = -1;
            // 弹出合成线面板
            EventBus.emit('mergeChain:open', pressItemId);
          }, 800);
        }
      }

      if (canBoardDrag) {
        const c = federatedToClientPoint(e);
        const known = c.x !== 0 || c.y !== 0;
        this._dragPending = { idx: cellIdx, x: c.x, y: c.y, known };
        this._pressedIndex = cellIdx;
        this._itemViews[cellIdx].setFocusScale(PRESS_SCALE);
      }
    });

    // ---- move / up：直接注册在 canvas 上（华为必须走 touch，不能混 pointer）----
    const canvas = Game.app.view as any;

    const handleRawMove = (e: any) => {
      if (this._mergeBubblePtr) {
        const p = eventClientPoint(e);
        const localPos = this._rawToLocal(e);
        if (!this._mergeBubblePtr.dragStarted) {
          const dx = p.x - this._mergeBubblePtr.startClientX;
          const dy = p.y - this._mergeBubblePtr.startClientY;
          if (dx * dx + dy * dy >= 14 * 14) {
            this._mergeBubblePtr.dragStarted = true;
            this._startBubbleDragGhost(this._mergeBubblePtr.id);
            this._mergeCompanionLayer.setDraggingBubbleId(this._mergeBubblePtr.id);
          }
        }
        if (this._mergeBubblePtr.dragStarted && this._bubbleDragGhost) {
          this._clearLongPress();
          this._moveBubbleDragGhostFree(localPos);
        }
        return;
      }

      if (this._dragSrcIndex < 0) return;
      const localPos = this._rawToLocal(e);
      if (this._dragPending && !this._tryLiftPendingDrag(e)) return;
      if (!this._dragGhost) return;
      this._moveDragGhost(localPos);
    };

    const handleRawUp = (e: any) => {
      this._clearLongPress();

      if (this._mergeBubblePtr) {
        const localPos = this._rawToLocal(e);
        this._finishMergeBubblePointer(localPos);
        return;
      }

      if (this._dragSrcIndex < 0) return;
      // 长按已触发合成线面板，忽略抬手操作
      if (this._longPressTriggered) {
        this._longPressTriggered = false;
        return;
      }
      const srcIdx = this._dragSrcIndex;

      const upPos = this._rawToLocal(e);
      const fingerOnSource = this._cellAtLenient(upPos.x, upPos.y) === srcIdx;
      if (this._dragGhost && fingerOnSource && this._dragLeftSource) {
        // 拖出去又回到原格：放回去，不当点击
        this._flyGhostHome(srcIdx, false);
        if (TutorialInteractionGuard.hasMergeRule) TutorialInteractionGuard.notifyInvalidAction();
        this._dragSrcIndex = -1;
        return;
      }
      if (this._dragGhost && fingerOnSource) {
        // 手指没离开过源格 → 和轻点一样
        MergeManager.cancelDrag();
        this._endDrag();
        if (TutorialInteractionGuard.hasMergeRule) {
          TutorialInteractionGuard.notifyInvalidAction();
          this._dragSrcIndex = -1;
          return;
        }
        this._handleTap(srcIdx);
        this._dragSrcIndex = -1;
        return;
      }

      if (this._dragGhost) {
        const localPos = this._rawToLocal(e);
        const belowBoard = localPos.y > BoardMetrics.areaHeight;
        const targetIdx = belowBoard
          ? -1
          : this._dragHoverIndex >= 0
            ? this._dragHoverIndex
            : this._cellUnderGhost(localPos);

        // 拖到棋盘外下方区域 → 尝试存入仓库
        if (belowBoard) {
          if (TutorialInteractionGuard.hasMergeRule) {
            MergeManager.cancelDrag();
            this._endDrag();
            TutorialInteractionGuard.notifyInvalidAction();
            this._dragSrcIndex = -1;
            return;
          }
          const cell = BoardManager.getCellByIndex(srcIdx);
          if (cell?.itemId) {
            const def = ITEM_DEFS.get(cell.itemId);
            if (def && def.storable) {
              const toolState = BuildingManager.snapshotToolStateAt(srcIdx);
              if (WarehouseManager.storeItem(cell.itemId, toolState ?? undefined)) {
                BoardManager.removeItem(srcIdx);
                MergeManager.cancelDrag();
                this._endDrag();
                this._dragSrcIndex = -1;
                ToastMessage.show('已存入仓库');
                return;
              } else {
                ToastMessage.show('仓库已满');
              }
            }
          }
        }

        if (targetIdx >= 0 && targetIdx !== srcIdx) {
          const result = MergeManager.endDrag(targetIdx);
          if (
            result.kind === 'lucky_coin_confirm'
            || result.kind === 'crystal_ball_confirm'
            || result.kind === 'golden_scissors_confirm'
          ) {
            this._endDrag();
            void this._runSpecialConsumableConfirm(result);
            this._dragSrcIndex = -1;
            return;
          }
          if (result.kind === 'special_consumable_fail' || result.kind === 'fruit_cut_fail') {
            ToastMessage.show(result.toast);
            this._flyGhostHome(srcIdx, true);
            this._dragSrcIndex = -1;
            return;
          }
          if (result.kind === 'cancelled') {
            this._flyGhostHome(srcIdx, false);
            EventBus.emit('tutorial:boardActionSettled', result.kind);
            this._dragSrcIndex = -1;
            return;
          }
          if (result.kind === 'lucky_coin_fail') {
            ToastMessage.show(result.toast);
            this._flyGhostHome(srcIdx, true);
            EventBus.emit('tutorial:boardActionSettled', result.kind);
            this._dragSrcIndex = -1;
            return;
          }
          if (result.kind === 'fruit_cut_processed') {
            this._playDropBounce(result.resultIndex);
            const def = ITEM_DEFS.get(result.resultId);
            ToastMessage.show(def ? `切好了：${def.name}` : '切好了！');
          }
          EventBus.emit('tutorial:boardActionSettled', result.kind);
          // 移入空格 / 互换：选中框跟到目标格上的物品
          if (result.kind === 'moved' || result.kind === 'swapped') {
            const cellAfter = BoardManager.getCellByIndex(targetIdx);
            if (cellAfter?.itemId) {
              this._selectItem(targetIdx, cellAfter.itemId);
            }
            const ghost = this._detachDragGhost();
            this._endDrag();
            if (ghost) {
              this._flyGhost(ghost, targetIdx, 0.1, DRAG_GHOST_SCALE, 1, () => {
                this._itemViews[targetIdx]?.playLandBounce();
              });
            }
            if (result.kind === 'swapped') this._itemViews[srcIdx]?.playLandBounce();
            this._dragSrcIndex = -1;
            return;
          }
          if (result.kind === 'merged') {
            // 新物品由 board:merged 的弹出动画负责；幽灵缩进落点格
            const ghost = this._detachDragGhost();
            this._endDrag();
            if (ghost) this._flyGhost(ghost, targetIdx, 0.12, 0.45, 0, null, false);
            this._dragSrcIndex = -1;
            return;
          }
        } else {
          this._flyGhostHome(srcIdx, false);
          if (TutorialInteractionGuard.hasMergeRule) {
            TutorialInteractionGuard.notifyInvalidAction();
          }
          this._dragSrcIndex = -1;
          return;
        }
        this._endDrag();
      } else {
        this._dragPending = null;
        this._clearPressed();
        if (TutorialInteractionGuard.hasMergeRule) {
          TutorialInteractionGuard.notifyInvalidAction();
          this._dragSrcIndex = -1;
          return;
        }
        this._handleTap(srcIdx);
      }

      this._dragSrcIndex = -1;
    };

    attachCanvasMoveUp(canvas, {
      onMove: handleRawMove,
      onUp: handleRawUp,
      onCancel: () => {
        this._clearLongPress();
        if (this._mergeBubblePtr) {
          this._cancelMergeBubblePointer();
        }
        this._dragPending = null;
        this._clearPressed();
        if (this._dragGhost) {
          MergeManager.cancelDrag();
          this._endDrag();
          if (TutorialInteractionGuard.hasMergeRule) {
            TutorialInteractionGuard.notifyInvalidAction();
          }
        }
        this._dragSrcIndex = -1;
      },
    });
  }

  /**
   * 将原始 pointer 事件的 clientX/Y 转换为 BoardView 本地坐标。
   * PixiJS 全局坐标 = clientX * dpr（因为 resolution=1, canvas.width=screenWidth*dpr）。
   * 然后手动除以 stageScale 并减去 BoardView 偏移，不依赖 toLocal / worldTransform。
   */
  private _rawToLocal(e: any): PIXI.IPointData {
    const { x: designX, y: designY } = Game.eventToDesign(e);
    return {
      x: designX,
      y: designY - BoardMetrics.topY,
    };
  }

  /** 棋盘局部坐标 → 拖拽幽灵父容器坐标（未挂载外层父时仍为棋盘局部） */
  private _ghostPosInParent(boardLocalX: number, boardLocalY: number): PIXI.Point {
    if (!this._dragGhostParent) {
      return new PIXI.Point(boardLocalX, boardLocalY);
    }
    const g = this.toGlobal(new PIXI.Point(boardLocalX, boardLocalY));
    return this._dragGhostParent.toLocal(g);
  }

  /** 按下后移动够远（或已移出源格）才真正拿起；返回是否已在拖 */
  private _tryLiftPendingDrag(e: unknown): boolean {
    const pending = this._dragPending;
    if (!pending) return !!this._dragGhost;
    const c = eventClientPoint(e);
    if (!pending.known) {
      pending.x = c.x;
      pending.y = c.y;
      pending.known = true;
      return false;
    }
    const dx = c.x - pending.x;
    const dy = c.y - pending.y;
    if (dx * dx + dy * dy < DRAG_START_DIST * DRAG_START_DIST) return false;

    this._dragPending = null;
    this._clearPressed();
    this._clearLongPress();
    const idx = pending.idx;
    const cell = BoardManager.getCellByIndex(idx);
    if (!cell?.itemId || cell.state !== CellState.OPEN || !MergeManager.startDrag(idx)) {
      this._dragSrcIndex = -1;
      return false;
    }
    this._dragLeftSource = false;
    this._startDragGhost(idx);
    this._cacheAndHighlightTargets(idx);
    if (!TutorialInteractionGuard.hasMergeRule) {
      this._guideLineSystem.startGuide(idx);
    }
    return true;
  }

  private _clearPressed(): void {
    if (this._pressedIndex < 0) return;
    this._itemViews[this._pressedIndex]?.clearFocusScale(false);
    this._pressedIndex = -1;
  }

  /** 移动幽灵：始终跟手（画在手指上方），落点按幽灵中心判定 */
  private _moveDragGhost(localPos: PIXI.IPointData): void {
    if (!this._dragGhost) return;
    const cs = BoardMetrics.cellSize;
    const gx = localPos.x;
    const gy = localPos.y - cs * DRAG_LIFT_OFFSET;
    const p = this._ghostPosInParent(gx, gy);
    this._dragGhostGoal.x = p.x;
    this._dragGhostGoal.y = p.y;
    if (!this._dragLiftProxy) this._dragGhost.position.set(p.x, p.y);

    const fingerOnSource = this._cellAtLenient(localPos.x, localPos.y) === this._dragSrcIndex;
    if (!fingerOnSource) this._dragLeftSource = true;
    let hoverIdx = -1;
    if (!fingerOnSource && localPos.y <= BoardMetrics.areaHeight) {
      const idx = this._cellUnderGhost(localPos);
      if (idx >= 0 && idx !== this._dragSrcIndex && (
        this._mergeTargets.has(idx)
        || this._isEmptyPlayableCell(idx)
        || this._canSwapWithHover(idx)
      )) {
        hoverIdx = idx;
      }
    }
    this._setHoverHighlight(hoverIdx);
  }

  /** 幽灵中心所在格（幽灵画在手指上方） */
  private _cellUnderGhost(localPos: PIXI.IPointData): number {
    return this._cellAtLenient(localPos.x, localPos.y - BoardMetrics.cellSize * DRAG_LIFT_OFFSET);
  }

  /** 棋盘局部坐标所在格；格缝归最近的格，棋盘外为 -1 */
  private _cellAtLenient(px: number, py: number): number {
    const cs = BoardMetrics.cellSize;
    const x = px - BoardMetrics.paddingX;
    const y = py - this._gridOffsetY;
    const pitch = cs + CELL_GAP;
    const gridW = BOARD_COLS * pitch - CELL_GAP;
    const gridH = BOARD_ROWS * pitch - CELL_GAP;
    if (x < 0 || y < 0 || x > gridW || y > gridH) return -1;
    const col = Math.min(BOARD_COLS - 1, Math.floor((x + CELL_GAP / 2) / pitch));
    const row = Math.min(BOARD_ROWS - 1, Math.floor((y + CELL_GAP / 2) / pitch));
    return row * BOARD_COLS + col;
  }

  /** 落点格：选中角框；可合成时目标物品微微放大 */
  private _setHoverHighlight(idx: number): void {
    if (idx === this._dragHoverIndex) return;
    const prev = this._dragHoverIndex;
    if (prev >= 0 && prev < this._cellViews.length) {
      this._cellViews[prev].setHighlight(prev === this._selectedIndex);
      this._itemViews[prev].clearFocusScale();
    }
    this._dragHoverIndex = idx;
    if (idx >= 0 && idx < this._cellViews.length) {
      this._cellViews[idx].setHighlight(true);
      if (this._mergeTargets.has(idx)) this._itemViews[idx].setFocusScale(DROP_HOVER_SCALE);
    }
  }

  /** 把拖拽幽灵从拖拽状态里摘出来，交给松手动画；之后 _endDrag 不会销毁它 */
  private _detachDragGhost(): PIXI.Container | null {
    const ghost = this._dragGhost;
    if (!ghost) return null;
    if (this._dragLiftProxy) {
      TweenManager.cancelTarget(this._dragLiftProxy);
      this._dragLiftProxy = null;
    }
    TweenManager.cancelTarget(ghost.scale);
    TweenManager.cancelTarget(ghost);
    this._dragGhost = null;
    return ghost;
  }

  /**
   * 松手后幽灵飞到某格中心再消失。hideTarget 时该格物品先藏起，落地再露出，看起来是同一件落进去。
   * 下次按下、relayout 会直接收尾，不会留下藏起的物品。
   */
  private _flyGhost(
    ghost: PIXI.Container,
    cellIdx: number,
    duration: number,
    endScale: number,
    endAlpha: number,
    onLand: (() => void) | null,
    hideTarget = true,
  ): void {
    this._finishFlyingGhost();
    const center = this._getCellCenter(cellIdx);
    const to = this._ghostPosInParent(center.x, center.y);
    const fromX = ghost.x;
    const fromY = ghost.y;
    const fromScale = ghost.scale.x;
    const fromAlpha = ghost.alpha;
    const hideIdx = hideTarget ? cellIdx : -1;
    if (hideIdx >= 0) this._itemViews[hideIdx].alpha = 0;
    const proxy = { t: 0 };
    this._flyingGhost = { ghost, proxy, hideIdx };
    TweenManager.to({
      target: proxy,
      props: { t: 1 },
      duration,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (ghost.destroyed) return;
        const u = proxy.t;
        ghost.position.set(fromX + (to.x - fromX) * u, fromY + (to.y - fromY) * u);
        ghost.scale.set(fromScale + (endScale - fromScale) * u);
        ghost.alpha = fromAlpha + (endAlpha - fromAlpha) * u;
      },
      onComplete: () => {
        if (this._flyingGhost?.proxy !== proxy) return;
        this._finishFlyingGhost();
        onLand?.();
      },
    });
  }

  private _finishFlyingGhost(): void {
    const f = this._flyingGhost;
    if (!f) return;
    this._flyingGhost = null;
    TweenManager.cancelTarget(f.proxy);
    if (f.hideIdx >= 0) {
      const cell = BoardManager.getCellByIndex(f.hideIdx);
      if (cell?.state === CellState.OPEN || cell?.state === CellState.PEEK) {
        this._itemViews[f.hideIdx].alpha = 1;
      }
    }
    f.ghost.parent?.removeChild(f.ghost);
    if (!f.ghost.destroyed) f.ghost.destroy({ children: true });
  }

  /** 放不下 / 取消：幽灵飞回原格；deny 时落地抖一下 */
  private _flyGhostHome(srcIdx: number, deny: boolean): void {
    MergeManager.cancelDrag();
    const ghost = this._detachDragGhost();
    this._endDrag();
    if (!ghost) return;
    this._flyGhost(ghost, srcIdx, 0.16, 1, 1, deny ? () => this._shakeCell(srcIdx) : null);
  }

  /** 结束拖拽：清理所有拖拽状态 */
  private _endDrag(): void {
    this._setHoverHighlight(-1);
    this._dragLeftSource = false;
    this._clearDragGhost();
    this._clearMergePartnerHints();
    this._clearHighlights();
    this._mergeTargets.clear();
    this._guideLineSystem.endGuide();
  }

  /** 放下后目标格弹跳 */
  private _playDropBounce(cellIdx: number): void {
    const iv = this._itemViews[cellIdx];
    if (!iv) return;
    iv.scale.set(1.15, 1.15);
    TweenManager.to({
      target: iv.scale,
      props: { x: 1, y: 1 },
      duration: 0.2,
      ease: Ease.easeOutBack,
    });
  }

  // ========== 点击处理 ==========

  private _handleTap(cellIndex: number): void {
    const cell = BoardManager.getCellByIndex(cellIndex);
    if (!cell) return;

    // 钥匙格 → 解锁流程
    if (cell.state === CellState.KEY) {
      this._handleKeyCellTap(cellIndex);
      return;
    }

    // 点击空格 → 取消选中
    if (!cell.itemId) {
      this._deselectItem();
      return;
    }

    // 建筑 / 宝箱 → 产出（同时选中显示信息）
    if (BuildingManager.isInteractable(cell.itemId)) {
      this._selectItem(cellIndex, cell.itemId);

      if (BuildingManager.canProduce(cellIndex)) {
        const result = BuildingManager.produce(cellIndex);
        if (result) {
          this._playProduceAnim(cellIndex, result.placements);
        }
      } else {
        this._shakeCell(cellIndex);
      }
      return;
    }

    // 双击检测：同一格子在 300ms 内连续点击 → 仅货币类快速使用；合成只能拖拽
    const now = Date.now();
    if (cellIndex === this._lastTapIndex && now - this._lastTapTime < 300) {
      if (this._tapTimer) {
        clearTimeout(this._tapTimer);
        this._tapTimer = null;
      }
      this._lastTapIndex = -1;
      this._lastTapTime = 0;
      const defTap = ITEM_DEFS.get(cell.itemId!);
      if (defTap?.category === Category.CURRENCY && defTap.currencyReward) {
        this._useCurrencyItem(cellIndex, defTap);
      } else {
        this._selectItem(cellIndex, cell.itemId!);
      }
      return;
    }

    // 记录本次点击，延迟 300ms 执行单击逻辑
    this._lastTapIndex = cellIndex;
    this._lastTapTime = now;
    if (this._tapTimer) clearTimeout(this._tapTimer);
    this._tapTimer = setTimeout(() => {
      this._tapTimer = null;
      this._selectItem(cellIndex, cell.itemId!);
    }, 300);
  }

  /**
   * 使用货币物品：先隐藏格内图标，由 MainScene 播放与客人交付一致的弧线飞入 TopBar，
   * 动画结束后再入账并移除格子（见 `board:currencyUseFly`）。
   */
  private _useCurrencyItem(
    cellIndex: number,
    def: import('@/config/ItemConfig').ItemDef,
  ): void {
    const reward = def.currencyReward!;
    const cell = BoardManager.getCellByIndex(cellIndex);
    if (!cell?.itemId || cell.itemId !== def.id) return;

    this.setItemHiddenForDelivery(cellIndex, true);
    EventBus.emit('board:currencyUseFly', {
      cellIndex,
      itemId: def.id,
      currencyType: reward.type,
      iconKey: def.icon,
      amount: reward.amount,
    });
  }

  /** 选中物品 */
  private _selectItem(cellIndex: number, itemId: string): void {
    MergeCompanionManager.clearBubbleSelectionForBoardInteraction();
    // 取消旧选中高亮
    if (this._selectedIndex >= 0 && this._selectedIndex < this._cellViews.length) {
      this._cellViews[this._selectedIndex].setHighlight(false);
    }
    this._selectedIndex = cellIndex;
    this._cellViews[cellIndex].setHighlight(true);
    // 仅完全开放格可拖动；半锁定(PEEK)等只做选中高亮，无缩放反馈
    const cell = BoardManager.getCellByIndex(cellIndex);
    if (cell?.state === CellState.OPEN) {
      this._itemViews[cellIndex].playTapFeedback();
    }
    EventBus.emit('board:itemSelected', cellIndex, itemId);
  }

  /** 取消选中 */
  private _deselectItem(): void {
    MergeCompanionManager.clearBubbleSelectionForBoardInteraction();
    if (this._selectedIndex >= 0 && this._selectedIndex < this._cellViews.length) {
      this._cellViews[this._selectedIndex].setHighlight(false);
    }
    this._selectedIndex = -1;
    EventBus.emit('board:selectionCleared');
  }

  /** 钥匙格点击 → 按配置走转发或广告 → 成功后解锁 */
  private async _handleKeyCellTap(cellIndex: number): Promise<void> {
    const mode = BoardManager.getKeyCellUnlockMode(cellIndex);
    if (mode === 'ad') {
      const confirmed = await ConfirmDialog.show(
        '解锁格子',
        '观看一段广告即可解锁该格子',
        '看广告解锁',
        '取消',
      );
      if (!confirmed) return;

      AdManager.showRewardedAd(AdScene.BOARD_CELL_UNLOCK, (success) => {
        if (success) {
          BoardManager.unlockKeyCell(cellIndex);
          ToastMessage.show('解锁成功！');
        } else {
          ToastMessage.show('广告未看完，未解锁');
        }
      });
      return;
    }

    const confirmed = await ConfirmDialog.show(
      '解锁格子',
      '转发给好友即可解锁该格子',
      '转发解锁',
      '取消',
    );
    if (!confirmed) return;

    const shared = await shareAndWaitWithAnalytics(
      createUnlockCellShare(cellIndex),
      'unlock_cell',
      { cell_index: cellIndex },
    );

    if (shared) {
      BoardManager.unlockKeyCell(cellIndex);
      ToastMessage.show('解锁成功！');
    } else {
      ToastMessage.show('分享取消，未解锁');
    }
  }

  // ========== 特效 ==========

  /** 合成闪光 + 扩散环 + 粒子（与 ItemView.playMergeSpawnIn 同步） */
  private _playMergeFlash(cellIndex: number): void {
    if (cellIndex < 0 || cellIndex >= this._cellViews.length) return;
    const cs = BoardMetrics.cellSize;
    const cellView = this._cellViews[cellIndex];
    const itemView = this._itemViews[cellIndex];
    const cx = cellView.x + cs / 2;
    const cy = cellView.y + cs / 2;

    /** 插在对应 ItemView 之下（物品层内），避免光效盖住新物品 */
    const insertBelowItem = (node: PIXI.DisplayObject): void => {
      const parent = itemView.parent;
      if (!parent) return;
      parent.addChildAt(node, parent.getChildIndex(itemView));
    };

    const flash = new PIXI.Graphics();
    flash.position.set(cx, cy);
    // 中心强光核
    flash.beginFill(0xFFFFFF, 0.95);
    flash.drawCircle(0, 0, cs * 0.22);
    flash.endFill();
    flash.beginFill(0xFFF8E1, 0.75);
    flash.drawCircle(0, 0, cs * 0.32);
    flash.endFill();

    flash.scale.set(0.45);
    insertBelowItem(flash);

    TweenManager.to({
      target: flash,
      props: { alpha: 0 },
      duration: 0.48,
      ease: Ease.easeOutQuad,
    });
    TweenManager.to({
      target: flash.scale,
      props: { x: 1.85, y: 1.85 },
      duration: 0.48,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        flash.parent?.removeChild(flash);
        flash.destroy();
      },
    });

    // 放射光：边扩散边慢慢转
    const rays = new PIXI.Graphics();
    const rayCount = 12;
    const rayLen = cs * 0.72;
    rays.beginFill(0xFFF1B0, 0.55);
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2;
      const half = i % 2 === 0 ? 0.07 : 0.045;
      const len = i % 2 === 0 ? rayLen : rayLen * 0.72;
      rays.moveTo(0, 0);
      rays.lineTo(Math.cos(a - half) * len, Math.sin(a - half) * len);
      rays.lineTo(Math.cos(a + half) * len, Math.sin(a + half) * len);
      rays.closePath();
    }
    rays.endFill();
    rays.position.set(cx, cy);
    rays.scale.set(0.45);
    rays.alpha = 0.8;
    insertBelowItem(rays);
    const raysProxy = { t: 0 };
    TweenManager.to({
      target: raysProxy,
      props: { t: 1 },
      duration: 0.5,
      delay: 0.02,
      onUpdate: () => {
        if (rays.destroyed) return;
        const u = raysProxy.t;
        rays.scale.set(0.45 + 0.7 * Ease.easeOutQuad(u));
        rays.rotation = 0.61 * u;
        rays.alpha = 0.8 * Math.pow(1 - u, 1.4);
      },
      onComplete: () => {
        rays.parent?.removeChild(rays);
        if (!rays.destroyed) rays.destroy();
      },
    });

    // 双层扩散环（描边）
    for (let r = 0; r < 2; r++) {
      const ring = new PIXI.Graphics();
      ring.lineStyle(3 - r, r === 0 ? 0xFFD54F : 0xFFFFFF, 0.9);
      ring.drawCircle(0, 0, cs * 0.28);
      ring.position.set(cx, cy);
      ring.scale.set(0.35 + r * 0.08);
      insertBelowItem(ring);

      TweenManager.to({
        target: ring,
        props: { alpha: 0 },
        duration: 0.5,
        delay: r * 0.05,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: ring.scale,
        props: { x: 1.55 + r * 0.15, y: 1.55 + r * 0.15 },
        duration: 0.5,
        delay: r * 0.05,
        ease: Ease.easeOutQuad,
        onComplete: () => {
          if (ring.parent) {
            ring.parent.removeChild(ring);
            ring.destroy();
          }
        },
      });
    }

    // 四角星：一圈向外飞散并闪烁，盖在新物品上
    const colors = [0xFFE066, 0xFFFFFF, 0xFFC1D6];
    for (let i = 0; i < 8; i++) {
      const a = ((i * 45 + (Math.random() * 32 - 16)) * Math.PI) / 180;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const dist = cs * (0.28 + Math.random() * 0.17);
      this._spawnSparkle(
        cx + dx * cs * 0.15,
        cy + dy * cs * 0.15,
        dx * dist,
        dy * dist,
        cs * (0.11 + Math.random() * 0.05),
        colors[i % colors.length],
        0.5 + Math.random() * 0.18,
        0.04 + i * 0.02,
      );
    }
    // 两颗晚到的余闪
    this._spawnSparkle(cx - cs * 0.24, cy - cs * 0.22, 0, 0, cs * 0.11, 0xFFFFFF, 0.45, 0.28);
    this._spawnSparkle(cx + cs * 0.26, cy + cs * 0.14, 0, 0, cs * 0.11, 0xFFE066, 0.45, 0.38);
  }

  /** 一颗四角星：从 (x,y) 飞出 (vx,vy)，先放大再缩没，同时淡出 */
  private _spawnSparkle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: number,
    duration: number,
    delay: number,
  ): void {
    const g = new PIXI.Graphics();
    const w = radius * 0.24;
    g.beginFill(color, 1);
    g.drawPolygon([0, -radius, w, -w, radius, 0, w, w, 0, radius, -w, w, -radius, 0, -w, -w]);
    g.endFill();
    g.beginFill(0xFFFFFF, 0.9);
    g.drawCircle(0, 0, w * 0.9);
    g.endFill();
    g.position.set(x, y);
    g.scale.set(0);
    g.visible = false;
    this.addChild(g);
    const proxy = { t: 0 };
    TweenManager.to({
      target: proxy,
      props: { t: 1 },
      duration,
      delay,
      onUpdate: () => {
        if (g.destroyed) return;
        const u = proxy.t;
        g.visible = true;
        const k = Ease.easeOutQuad(u);
        g.position.set(x + vx * k, y + vy * k);
        g.scale.set(Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.6));
        g.alpha = 1 - u * u;
        g.rotation = u * 0.6;
      },
      onComplete: () => {
        g.parent?.removeChild(g);
        if (!g.destroyed) g.destroy();
      },
    });
  }

  /** FOG→PEEK 过渡动画：礼盒缩小消失 + 丝带+物品淡入 */
  private _playFogToPeekAnim(indices: number[]): void {
    const cs = BoardMetrics.cellSize;

    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      const cellView = this._cellViews[idx];
      if (!cellView) continue;

      const delay = i * 0.12;

      // 在旧 cellView 位置上创建一个临时礼盒精灵做消失动画
      const lockTex = TextureCache.get('cell_locked');
      if (lockTex) {
        const oldGift = new PIXI.Sprite(lockTex);
        const fitSize = cs * 1.0;
        const scale = Math.min(fitSize / lockTex.width, fitSize / lockTex.height);
        oldGift.scale.set(scale);
        oldGift.anchor.set(0.5, 0.5);
        oldGift.position.set(cellView.x + cs / 2, cellView.y + cs / 2);
        this.addChild(oldGift);

        // 绸缎旋转缩小消失
        TweenManager.to({
          target: oldGift,
          props: { alpha: 0, rotation: 0.5 },
          duration: 0.4,
          delay,
          ease: Ease.easeInBack,
        });
        TweenManager.to({
          target: oldGift.scale,
          props: { x: 0, y: 0 },
          duration: 0.4,
          delay,
          ease: Ease.easeInBack,
          onComplete: () => {
            this.removeChild(oldGift);
            oldGift.destroy();
          },
        });
      }

      // 延迟后刷新格子状态 + 显示新的丝带和物品（带弹出效果）
      const refreshDelay = delay + 0.35;
      const proxy = { t: 0 };
      TweenManager.to({
        target: proxy,
        props: { t: 1 },
        duration: 0.01,
        delay: refreshDelay,
        onComplete: () => {
          // 刷新该格子的 CellView 和 ItemView
          const cell = BoardManager.cells[idx];
          if (cell) {
            cellView.setState(cell.state);
            const itemView = this._itemViews[idx];
            if (cell.itemId && itemView) {
              itemView.setItem(cell.itemId, { magicEnergy: BuildingManager.isMagicEnchanted(idx) });
              itemView.alpha = 1;
            }

            // PEEK 丝带（在物品层内；若 merge 已 refresh 则不再重复 intro）
            if (cell.state === CellState.PEEK && itemView) {
              itemView.setPeekRibbon(true, { intro: true });
            }
            this._syncFogFrontier();
          }
        },
      });
    }
  }

  /** 建筑产出动画：工具压扁回弹，新物品从工具沿弧线蹦到落点 */
  private _playProduceAnim(
    srcIndex: number,
    placements: { itemId: string; targetIndex: number }[],
  ): void {
    this._itemViews[srcIndex]?.playSquash();
    for (let i = 0; i < placements.length; i++) {
      this._flyProducedItem(srcIndex, placements[i].targetIndex, placements[i].itemId, i);
    }
  }

  private _flyProducedItem(srcIndex: number, targetIdx: number, itemId: string, order: number): void {
    const def = ITEM_DEFS.get(itemId);
    const tex = def ? TextureCache.get(def.icon) : null;
    const itemView = this._itemViews[targetIdx];
    if (!tex || !itemView) return;
    this._finishProduceFlights(targetIdx);

    const cs = BoardMetrics.cellSize;
    const sprite = new PIXI.Sprite(tex);
    sprite.anchor.set(0.5, 0.5);
    const fit = Math.min((cs - 8) / tex.width, (cs - 8) / tex.height);
    const fromC = this._getCellCenter(srcIndex);
    const toC = this._getCellCenter(targetIdx);
    const from = this._ghostPosInParent(fromC.x, fromC.y);
    const to = this._ghostPosInParent(toC.x, toC.y);
    sprite.position.set(from.x, from.y);
    sprite.scale.set(fit * 0.3);
    sprite.visible = order === 0;
    (this._dragGhostParent ?? this).addChild(sprite);
    itemView.alpha = 0;

    const arc = cs * 0.28;
    const proxy = { t: 0 };
    const flight = { sprite, proxy, targetIdx };
    this._produceFlights.push(flight);
    TweenManager.to({
      target: proxy,
      props: { t: 1 },
      duration: 0.32,
      delay: order * 0.07,
      onUpdate: () => {
        if (sprite.destroyed) return;
        const lin = proxy.t;
        const u = Ease.easeOutQuad(lin);
        const hump = Math.sin(Math.PI * lin);
        sprite.visible = true;
        sprite.position.set(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u - arc * hump);
        sprite.scale.set(fit * (0.3 + 0.7 * u + 0.12 * hump));
      },
      onComplete: () => {
        if (!this._produceFlights.includes(flight)) return;
        this._finishProduceFlight(flight);
        this._itemViews[targetIdx]?.playLandBounce();
        this._playLandPuff(targetIdx);
      },
    });
  }

  /** 收尾产出飞行；传 cellIdx 时只收尾飞向该格的 */
  private _finishProduceFlights(cellIdx = -1): void {
    for (const f of this._produceFlights.slice()) {
      if (cellIdx < 0 || f.targetIdx === cellIdx) this._finishProduceFlight(f);
    }
  }

  private _finishProduceFlight(f: { sprite: PIXI.Sprite; proxy: { t: number }; targetIdx: number }): void {
    const i = this._produceFlights.indexOf(f);
    if (i < 0) return;
    this._produceFlights.splice(i, 1);
    TweenManager.cancelTarget(f.proxy);
    f.sprite.parent?.removeChild(f.sprite);
    if (!f.sprite.destroyed) f.sprite.destroy();
    const cell = BoardManager.getCellByIndex(f.targetIdx);
    if (cell?.state === CellState.OPEN || cell?.state === CellState.PEEK) {
      this._itemViews[f.targetIdx].alpha = 1;
    }
  }

  /** 物品落地：一圈小光环 + 柔光 */
  private _playLandPuff(cellIdx: number): void {
    const itemView = this._itemViews[cellIdx];
    const parent = itemView?.parent;
    if (!parent) return;
    const cs = BoardMetrics.cellSize;
    const c = this._getCellCenter(cellIdx);
    const g = new PIXI.Graphics();
    g.beginFill(0xFFFFFF, 0.45);
    g.drawCircle(0, 0, cs * 0.3);
    g.endFill();
    g.lineStyle(3, 0xFFE082, 0.9);
    g.drawCircle(0, 0, cs * 0.34);
    g.position.set(c.x, c.y);
    g.scale.set(0.45);
    parent.addChildAt(g, parent.getChildIndex(itemView));
    TweenManager.to({ target: g, props: { alpha: 0 }, duration: 0.28, ease: Ease.easeOutQuad });
    TweenManager.to({
      target: g.scale,
      props: { x: 1.25, y: 1.25 },
      duration: 0.28,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        g.parent?.removeChild(g);
        g.destroy();
      },
    });
  }

  /** 格子抖动反馈（基于 TweenManager，不依赖原生定时器） */
  private _shakeCell(cellIndex: number): void {
    const cellView = this._cellViews[cellIndex];
    if (!cellView) return;
    const itemView = this._itemViews[cellIndex];
    const proxy = this._shakeProxies[cellIndex];
    if (!proxy) return;
    TweenManager.cancelTarget(proxy);

    const pos = this._cellPositionForIndex(cellIndex);
    cellView.position.set(pos.x, pos.y);
    if (itemView) {
      itemView.clearFocusScale(false);
      itemView.position.set(pos.x, pos.y);
    }
    const origCellX = pos.x;
    const origItemX = pos.x;
    const steps = [4, -4, 3, -3, 1, -1, 0];
    const stepDuration = 0.035;
    proxy.t = 0;
    TweenManager.to({
      target: proxy,
      props: { t: 1 },
      duration: steps.length * stepDuration,
      onUpdate: () => {
        const idx = Math.min(Math.floor(proxy.t * steps.length), steps.length - 1);
        const dx = steps[idx];
        cellView.x = origCellX + dx;
        if (itemView) itemView.x = origItemX + dx;
      },
      onComplete: () => {
        cellView.position.set(origCellX, pos.y);
        if (itemView) itemView.position.set(origItemX, pos.y);
      },
    });
  }

  // ========== 工具方法 ==========

  /** 清除长按检测计时器 */
  private _clearLongPress(): void {
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
  }

  private _beginMergeBubblePointer(id: string, cx: number, cy: number): void {
    if (!MergeCompanionManager.getFloatBubble(id)) return;
    this._clearLongPress();
    this._mergeBubblePtr = { id, startClientX: cx, startClientY: cy, dragStarted: false };
  }

  private _cancelMergeBubblePointer(): void {
    this._mergeBubblePtr = null;
    this._endBubbleDragVisuals();
  }

  private _finishMergeBubblePointer(localPos: PIXI.IPointData): void {
    const ptr = this._mergeBubblePtr;
    this._mergeBubblePtr = null;
    if (!ptr) return;

    if (ptr.dragStarted && this._bubbleDragGhost) {
      MergeCompanionManager.setBubbleBoardPosition(ptr.id, localPos.x, localPos.y);
      this._endBubbleDragVisuals();
      return;
    }

    MergeCompanionManager.selectBubble(ptr.id);
    this._mergeCompanionLayer.setDraggingBubbleId(null);
  }

  private _endBubbleDragVisuals(): void {
    this._clearBubbleDragGhost();
    this._mergeCompanionLayer.setDraggingBubbleId(null);
  }

  private _moveBubbleDragGhostFree(localPos: PIXI.IPointData): void {
    if (!this._bubbleDragGhost) return;
    const cs = BoardMetrics.cellSize;
    const gx = localPos.x;
    const gy = localPos.y - cs * 0.4;
    const p = this._ghostPosInParent(gx, gy);
    this._bubbleDragGhost.position.set(p.x, p.y);
  }

  private _startBubbleDragGhost(bubbleId: string): void {
    const b = MergeCompanionManager.getFloatBubble(bubbleId);
    if (!b) return;
    this._clearBubbleDragGhost();
    const ghost = createMergeBubbleDragReplica(b.payloadItemId, b.expireRemainingSec);

    const p0 = this._ghostPosInParent(b.boardX, b.boardY);
    ghost.position.set(p0.x, p0.y);
    ghost.scale.set(0.88);
    ghost.alpha = 0.95;
    if (this._dragGhostParent) {
      this._dragGhostParent.addChild(ghost);
    } else {
      this.addChild(ghost);
    }
    this._bubbleDragGhost = ghost;
    TweenManager.to({
      target: ghost.scale,
      props: { x: 1.06, y: 1.06 },
      duration: 0.1,
      ease: Ease.easeOutBack,
    });
  }

  private _clearBubbleDragGhost(): void {
    if (!this._bubbleDragGhost) return;
    const g = this._bubbleDragGhost;
    TweenManager.cancelTarget(g.scale);
    TweenManager.cancelTarget(g);
    g.parent?.removeChild(g);
    g.destroy({ children: true });
    this._bubbleDragGhost = null;
  }

  private _hitTestCell(x: number, y: number): number {
    const cs = BoardMetrics.cellSize;
    const localX = x - BoardMetrics.paddingX;
    const localY = y - this._gridOffsetY;
    if (localX < 0 || localY < 0) return -1;

    const col = Math.floor(localX / (cs + CELL_GAP));
    const row = Math.floor(localY / (cs + CELL_GAP));
    if (col < 0 || col >= BOARD_COLS || row < 0 || row >= BOARD_ROWS) return -1;

    const cellX = localX - col * (cs + CELL_GAP);
    const cellY = localY - row * (cs + CELL_GAP);
    if (cellX > cs || cellY > cs) return -1;

    return row * BOARD_COLS + col;
  }

  /** 创建轻量拖拽幽灵（仅 Sprite + 阴影，不创建 Text/Graphics） */
  private _startDragGhost(cellIdx: number, _pos?: PIXI.IPointData): void {
    this._clearDragGhost();
    const cell = BoardManager.getCellByIndex(cellIdx);
    if (!cell?.itemId) return;

    const cs = BoardMetrics.cellSize;
    const def = ITEM_DEFS.get(cell.itemId);
    const ghost = new PIXI.Container();

    // 底部椭圆阴影（模拟悬浮）
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x000000, 0.12);
    shadow.drawEllipse(0, cs * 0.38, cs * 0.32, cs * 0.08);
    shadow.endFill();
    ghost.addChild(shadow);

    // 物品图标
    const tex = def ? TextureCache.get(def.icon) : null;
    if (tex) {
      const sprite = new PIXI.Sprite(tex);
      const maxS = cs - 8;
      const s = Math.min(maxS / tex.width, maxS / tex.height);
      sprite.scale.set(s);
      sprite.anchor.set(0.5, 0.5);
      ghost.addChild(sprite);
      // 与 ItemView 一致：仅可产出工具叠闪光与体力角标
      const producerDef = def ? findBoardProducerDef(def.id) : undefined;
      if (producerDef?.canProduce) {
        const spark = new ToolSparkleLayer(cs, cs);
        spark.position.set(-cs / 2, -cs / 2);
        ghost.addChild(spark);
      }
      if (toolUsesStamina(producerDef)) {
        const hw = (tex.width * s) / 2;
        const hh = (tex.height * s) / 2;
        const shell = new PIXI.Container();
        shell.position.set(-hw, -hh);
        const energy = createToolEnergySprite(hw * 2, hh * 2, {
          maxSideFrac: BOARD_PRODUCER_ENERGY_MAX_SIDE_FRAC,
          pad: 5,
        });
        if (energy) shell.addChild(energy);
        ghost.addChild(shell);
      }
    } else {
      const fallback = new PIXI.Graphics();
      fallback.beginFill(0xFFB74D, 0.5);
      fallback.drawCircle(0, 0, cs * 0.28);
      fallback.endFill();
      ghost.addChild(fallback);
    }

    // 从格子中心弹出，确保位置精确；挂到场景根容器以便拖过底栏/仓库区时不被遮挡
    const center = this._getCellCenter(cellIdx);
    const p0 = this._ghostPosInParent(center.x, center.y);
    ghost.position.set(p0.x, p0.y);
    ghost.scale.set(1);
    ghost.alpha = 0.95;
    if (this._dragGhostParent) {
      this._dragGhostParent.addChild(ghost);
    } else {
      this.addChild(ghost);
    }
    this._dragGhost = ghost;

    // 拿起：从格心滑到手指上方并放大；期间 _moveDragGhost 只更新目标点
    this._dragGhostGoal.x = p0.x;
    this._dragGhostGoal.y = p0.y;
    const goal = this._dragGhostGoal;
    const proxy = { t: 0 };
    this._dragLiftProxy = proxy;
    TweenManager.to({
      target: proxy,
      props: { t: 1 },
      duration: DRAG_LIFT_SEC,
      ease: Ease.easeOutQuad,
      onUpdate: () => {
        if (this._dragLiftProxy !== proxy || ghost.destroyed) return;
        const u = proxy.t;
        ghost.position.set(p0.x + (goal.x - p0.x) * u, p0.y + (goal.y - p0.y) * u);
        ghost.scale.set(1 + (DRAG_GHOST_SCALE - 1) * u);
      },
      onComplete: () => {
        if (this._dragLiftProxy !== proxy) return;
        this._dragLiftProxy = null;
        if (ghost.destroyed) return;
        ghost.position.set(goal.x, goal.y);
        ghost.scale.set(DRAG_GHOST_SCALE);
      },
    });

    // 源物品半透明
    this._itemViews[cellIdx].alpha = 0.25;

    this._applyMergePartnerHints(cellIdx, cell.itemId);
  }

  /** 拿起物品时：已解锁格中同 itemId 的格子底变色（不含源格） */
  private _applyMergePartnerHints(srcIdx: number, itemId: string): void {
    this._clearMergePartnerHints();
    for (let i = 0; i < BoardManager.cells.length; i++) {
      if (i === srcIdx) continue;
      const c = BoardManager.getCellByIndex(i);
      if (!c?.itemId || c.itemId !== itemId) continue;
      if (c.state !== CellState.OPEN && c.state !== CellState.PEEK) continue;
      this._cellViews[i].setMergePartnerHint(true);
    }
  }

  private _clearMergePartnerHints(): void {
    for (let i = 0; i < this._cellViews.length; i++) {
      this._cellViews[i].setMergePartnerHint(false);
    }
  }

  private _clearDragGhost(): void {
    if (this._dragLiftProxy) {
      TweenManager.cancelTarget(this._dragLiftProxy);
      this._dragLiftProxy = null;
    }
    if (this._dragGhost) {
      const g = this._dragGhost;
      TweenManager.cancelTarget(g.scale);
      TweenManager.cancelTarget(g);
      if (g.parent) {
        g.parent.removeChild(g);
      }
      g.destroy({ children: true });
      this._dragGhost = null;
    }
    if (this._dragSrcIndex >= 0) {
      const cell = BoardManager.getCellByIndex(this._dragSrcIndex);
      if (cell?.state === CellState.OPEN) {
        this._itemViews[this._dragSrcIndex].alpha = 1;
      }
    }
  }

  /** 缓存可合成目标（仅计算一次）；幸运金币 / 万能水晶 / 金剪刀的合法目标格 */
  private _cacheAndHighlightTargets(srcIndex: number): void {
    this._mergeTargets.clear();
    const src = BoardManager.getCellByIndex(srcIndex);
    const dragLuckyCoin = !!(src?.itemId && isLuckyCoinItem(src.itemId));
    const dragCrystal = !!(src?.itemId && isCrystalBallItem(src.itemId));
    const dragScissors = !!(src?.itemId && isGoldenScissorsItem(src.itemId));
    for (let i = 0; i < BoardManager.cells.length; i++) {
      if (i === srcIndex) continue;
      if (BoardManager.canMerge(srcIndex, i)) {
        this._mergeTargets.add(i);
      }
      if (BoardManager.isFruitCutProcessTarget(srcIndex, i)) {
        this._mergeTargets.add(i);
      }
      if (dragLuckyCoin && BoardManager.isLuckyCoinHighlightTarget(srcIndex, i)) {
        this._mergeTargets.add(i);
      }
      if (dragCrystal && BoardManager.isCrystalBallHighlightTarget(srcIndex, i)) {
        this._mergeTargets.add(i);
      }
      if (dragScissors && BoardManager.isGoldenScissorsHighlightTarget(srcIndex, i)) {
        this._mergeTargets.add(i);
      }
    }
  }

  /** 幸运金币 / 万能水晶 / 金剪刀：弹窗确认后再提交棋盘数据 */
  private async _runSpecialConsumableConfirm(
    result:
      | Extract<MergeEndDragResult, { kind: 'lucky_coin_confirm' }>
      | Extract<MergeEndDragResult, { kind: 'crystal_ball_confirm' }>
      | Extract<MergeEndDragResult, { kind: 'golden_scissors_confirm' }>,
  ): Promise<void> {
    const dstCell = BoardManager.getCellByIndex(result.dstIndex);
    const targetId = dstCell?.itemId;
    if (!targetId) {
      this.refresh();
      return;
    }

    if (result.kind === 'lucky_coin_confirm') {
      const ok = await SpecialConsumableConfirmPanel.showLuckyCoin(
        targetId,
        result.upId,
        result.downId,
      );
      if (ok) {
        const applied = BoardManager.commitLuckyCoinApply(result.srcIndex, result.dstIndex);
        if (applied.kind === 'ok') {
          ToastMessage.show(applied.direction === 'up' ? '幸运升级！' : '降级了…');
          this._playDropBounce(result.dstIndex);
        } else if (applied.kind === 'fail') {
          ToastMessage.show(applied.toast);
        }
      }
      this.refresh();
      return;
    }

    if (result.kind === 'crystal_ball_confirm') {
      const ok = await SpecialConsumableConfirmPanel.showCrystalBall(targetId, result.newId);
      if (ok && BoardManager.commitCrystalBallApply(result.srcIndex, result.dstIndex)) {
        ToastMessage.show('升级成功');
        this._playDropBounce(result.dstIndex);
      }
      this.refresh();
      return;
    }

    const ok = await SpecialConsumableConfirmPanel.showGoldenScissors(targetId, result.splitId);
    if (ok && BoardManager.commitGoldenScissorsApply(result.srcIndex, result.dstIndex)) {
      ToastMessage.show('拆分完成');
      this._playDropBounce(result.dstIndex);
    }
    this.refresh();
  }

  private _clearHighlights(): void {
    // no-op: merge targets no longer use cell highlight
  }

  /** 格子中心（BoardView 局部坐标），供交付飞入动画等使用 */
  getCellCenterLocal(cellIdx: number): { x: number; y: number } | null {
    if (cellIdx < 0 || cellIdx >= this._cellViews.length) return null;
    return this._getCellCenter(cellIdx);
  }

  /** 格子中心在任意祖先容器内的局部坐标（签到奖励等飞入棋盘） */
  getCellCenterInAncestor(ancestor: PIXI.Container, cellIdx: number): PIXI.Point | null {
    const local = this.getCellCenterLocal(cellIdx);
    if (!local) return null;
    const g = this.toGlobal(new PIXI.Point(local.x, local.y));
    return ancestor.toLocal(g);
  }

  /** 交付飞行动画期间暂时隐藏格内物品，避免与飞行图标重叠 */
  setItemHiddenForDelivery(cellIndex: number, hidden: boolean): void {
    if (cellIndex < 0 || cellIndex >= this._itemViews.length) return;
    const cell = BoardManager.getCellByIndex(cellIndex);
    if (!cell?.itemId) return;
    this._itemViews[cellIndex].visible = !hidden;
  }

  /** 获取格子中心坐标 */
  private _getCellCenter(cellIdx: number): { x: number; y: number } {
    const cs = BoardMetrics.cellSize;
    const col = cellIdx % BOARD_COLS;
    const row = Math.floor(cellIdx / BOARD_COLS);
    return {
      x: BoardMetrics.paddingX + col * (cs + CELL_GAP) + cs / 2,
      y: this._gridOffsetY + row * (cs + CELL_GAP) + cs / 2,
    };
  }

  /** 全解锁且无物，可作为拖拽移动落点（与 `BoardManager.moveItem` 一致；合成落点仍见 mergeTargets） */
  private _isEmptyPlayableCell(cellIdx: number): boolean {
    const cell = BoardManager.getCellByIndex(cellIdx);
    return !!cell && !cell.itemId && cell.state === CellState.OPEN;
  }

  /** 拖拽目标格有物品且将触发互换（非可合成格已在 mergeTargets 中） */
  private _canSwapWithHover(hoverIdx: number): boolean {
    const srcIdx = this._dragSrcIndex;
    if (srcIdx < 0) return false;
    const src = BoardManager.getCellByIndex(srcIdx);
    const dst = BoardManager.getCellByIndex(hoverIdx);
    if (!src || !dst) return false;
    if (src.state !== CellState.OPEN || dst.state !== CellState.OPEN) return false;
    if (!src.itemId || !dst.itemId) return false;
    if (BoardManager.canMerge(srcIdx, hoverIdx)) return false;
    if (BoardManager.isFruitCutProcessTarget(srcIdx, hoverIdx)) return false;
    return true;
  }
}
