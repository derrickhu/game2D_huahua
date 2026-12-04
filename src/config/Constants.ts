/**
 * 全局常量
 */

import {
  BOARD_COLS,
  BOARD_BAR_HEIGHT,
  BOARD_ROWS,
  CELL_GAP,
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  INFO_BAR_HEIGHT,
} from './LayoutPrimitives';
import {
  calculateResponsiveBoardMetrics,
  type ResponsiveBoardMetrics,
} from './ResponsiveLayout';
import { ENABLE_RESPONSIVE_LAYOUT_V2 } from './FeatureFlags';

export {
  BOARD_COLS,
  BOARD_BAR_HEIGHT,
  BOARD_ROWS,
  CELL_GAP,
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  INFO_BAR_HEIGHT,
};

// 棋盘
export const BOARD_TOTAL = BOARD_COLS * BOARD_ROWS;
/**
 * 棋盘动态布局参数（用对象包裹防止 Terser 常量内联）
 * 在 computeBoardMetrics() 之后通过属性访问获取最新值
 */
export const BoardMetrics = {
  cellSize: 90,
  paddingX: 0,
  topY: 380,
  areaHeight: 90 * 9 + 2 * 8,  // 初始值，computeBoardMetrics 会覆盖
};

// 兼容旧引用的 getter
export function getCellSize(): number { return BoardMetrics.cellSize; }

/**
 * 根据实际屏幕尺寸重新计算棋盘布局参数，需在 Game.init 之后调用
 * @param logicHeight  设计坐标下的逻辑屏幕高度
 * @param topReserved  顶部已被占用的设计坐标高度（safeTop + TopBar + ShopArea + 间距）
 */
export function computeBoardMetrics(
  logicHeight: number,
  topReserved: number,
  responsiveMetrics?: ResponsiveBoardMetrics,
): void {
  if (!ENABLE_RESPONSIVE_LAYOUT_V2) {
    const topMargin = 2;
    const bottomMargin = 8;
    const maxCellByWidth = Math.floor(
      (DESIGN_WIDTH - (BOARD_COLS - 1) * CELL_GAP) / BOARD_COLS,
    );
    const availableHeight = logicHeight - topReserved - topMargin - INFO_BAR_HEIGHT - bottomMargin;
    const maxCellByHeight = Math.floor(
      (availableHeight - (BOARD_ROWS - 1) * CELL_GAP) / BOARD_ROWS,
    );
    BoardMetrics.cellSize = Math.max(72, Math.min(maxCellByWidth, maxCellByHeight));
    const gridWidth = BoardMetrics.cellSize * BOARD_COLS + CELL_GAP * (BOARD_COLS - 1);
    BoardMetrics.paddingX = Math.floor((DESIGN_WIDTH - gridWidth) / 2);
    BoardMetrics.areaHeight = BoardMetrics.cellSize * BOARD_ROWS + CELL_GAP * (BOARD_ROWS - 1);
    const bottomSpace = logicHeight - (topReserved + topMargin) - BoardMetrics.areaHeight;
    BoardMetrics.topY = topReserved + topMargin + Math.round(bottomSpace / 3);
    return;
  }

  const next = responsiveMetrics ?? calculateResponsiveBoardMetrics(logicHeight, topReserved);
  BoardMetrics.cellSize = next.cellSize;
  BoardMetrics.paddingX = next.paddingX;
  BoardMetrics.topY = next.topY;
  BoardMetrics.areaHeight = next.areaHeight;
}

// 客人（实际上限随星级等级变化，见 OrderTierConfig.getDynamicMaxCustomers，封顶 6）
export const MAX_CUSTOMERS = 6;
export const MAX_VISIBLE_CUSTOMERS = 6;
/** 历史命名：实际「可锁格 / 可交付」人数为 CustomerManager.maxCustomers（等级驱动） */
export const ACTIVE_CUSTOMER_SLOTS = MAX_VISIBLE_CUSTOMERS;
/** 高等级默认刷客间隔（实际以 OrderSpawnConfig.getCustomerRefreshTier 为准） */
export const CUSTOMER_REFRESH_MIN = 10;  // 秒
export const CUSTOMER_REFRESH_MAX = 30;

// 体力
export const STAMINA_MAX = 100;
/** 自然恢复：每满该秒数 +1 点体力（在线 ticker 与离线读档共用） */
export const STAMINA_RECOVER_INTERVAL = 180; // 3 分钟 1 点

// 挂机
export const IDLE_PRODUCE_INTERVAL = 60; // 60秒产出一个1级物品
export const OFFLINE_MAX_HOURS = 4;
/** 离线收益：每满该秒数得 1 花愿（与 OFFLINE_MAX_HOURS 叠乘后满档 = 4×60÷5 = 48） */
export const OFFLINE_HUAYUAN_INTERVAL_SEC = 300; // 5 分钟 1 点

/**
 * 是否启用启动时的「离线收益报告」及花愿/收纳盒挂机产出。
 * false：`IdleManager.calculateOfflineReward()` 仅同步离线时间戳、清空待领取，不弹窗、不发奖；`IdleManager` / `OfflineRewardPanel` 实现仍保留，改 true 即可恢复。
 * 体力随真实时间自然回复仍由读档 `SaveManager` + `CurrencyManager` 处理，不受此项影响。
 */
export const OFFLINE_REWARD_UI_ENABLED = false;

// 颜色主题
export const COLORS = {
  BG: 0xFFF5EE,
  CELL_OPEN: 0xE8F0E4,
  CELL_FOG: 0xC0C0C0,
  CELL_PEEK: 0xE8E0D8,
  CELL_KEY: 0xFFD700,
  CELL_BORDER: 0xD4C4B0,
  CELL_HIGHLIGHT: 0xFFE4B5,
  /** 订单满足：叠在格底上（柔薄荷，靠描边+对钩提示，避免大面积荧光绿抢物品） */
  CELL_ORDER_MATCH_OVERLAY: 0xBDF2D5,
  CELL_ORDER_MATCH_OVERLAY_ALPHA: 0.62,
  /** 订单满足：内缘描边（中薄荷绿、与对钩呼应） */
  CELL_ORDER_MATCH_RING: 0x4FCB8E,
  CELL_ORDER_MATCH_RING_ALPHA: 0.88,
  /** 拿起物品时：可合成格（柠檬黄薄底 + 暖金描边） */
  CELL_MERGE_PARTNER_HINT: 0xFFEA6B,
  CELL_MERGE_PARTNER_HINT_ALPHA: 0.38,
  CELL_MERGE_PARTNER_RING: 0xF2B93B,
  CELL_MERGE_PARTNER_RING_ALPHA: 0.9,
  /** 开放格交替底（极浅棋盘格，帮助判断空位） */
  CELL_OPEN_FILL_A: 0xFFFBEA,
  CELL_OPEN_FILL_B: 0xFBF1D8,
  /** 顾客需求槽：未满足时的浅底（与已满足薄荷底区分） */
  CUSTOMER_DEMAND_PENDING_BG: 0xEBE0D4,
  CUSTOMER_DEMAND_PENDING_BG_ALPHA: 0.72,
  CUSTOMER_DEMAND_PENDING_BORDER: 0xC9B8A4,
  CUSTOMER_DEMAND_PENDING_BORDER_ALPHA: 0.65,
  /** 顾客需求槽：已满足（与棋盘绿描边一致） */
  CUSTOMER_DEMAND_SATISFIED_BORDER: 0x10B981,
  CUSTOMER_DEMAND_SATISFIED_BORDER_ALPHA: 0.88,

  /** TopBar 体力胶囊内绿色进度（Material Light Green 400）；其它进度条需与体力一致时引用 */
  STAMINA_BAR_FILL: 0x8bc34a,
  /** TopBar 体力条未满浅槽底 */
  STAMINA_BAR_TRACK: 0xdcedc8,

  // 花系色标
  FLOWER_FRESH: 0xFFB347,    // 鲜花线 - 暖橙
  FLOWER_BOUQUET: 0xFF69B4,  // 花束线 - 粉红
  FLOWER_GREEN: 0x66BB6A,    // 绿植线 - 绿色

  // 饮品线色标
  DRINK_BUTTERFLY: 0x90EE90,   // 蝴蝶线 - 浅绿
  DRINK_COLD: 0x87CEEB,      // 冷饮线 - 天蓝
  DRINK_DESSERT: 0xFFB6C1,   // 甜品线 - 浅粉
  DRINK_MOONCAKE: 0xE8B86D,  // 月饼线 - 桂花金
  DRINK_GINGERBREAD: 0xD9824C, // 圣诞姜饼线 - 肉桂焦糖
  DRINK_WINTER_TEA: 0xD95B43,  // 暖冬热茶线 - 围炉朱红

  // UI
  GOLD: 0xFFD700,
  TEXT_DARK: 0x4A3728,
  TEXT_LIGHT: 0x8B7355,
  BUTTON_PRIMARY: 0xFF8C69,
  BUTTON_SECONDARY: 0xB0A090,
};

/**
 * 全局 UI 字体。
 * 微信 / 抖音画布能解析系统中文黑体。TapTap 画布没有苹方、雅黑，
 * game.js 会先 tap.loadFont 包内子集，把 family 写到 GameGlobal.__huahuaFontFamily。
 */
declare const GameGlobal: { __huahuaFontFamily?: string } | undefined;

function readFontFamily(): string {
  try {
    const packed = typeof GameGlobal !== 'undefined' ? GameGlobal?.__huahuaFontFamily : '';
    if (packed) return packed;
  } catch { /* 非小游戏环境 */ }
  return "'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans SC',sans-serif";
}

export const FONT_FAMILY = readFontFamily();
