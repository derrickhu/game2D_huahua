/**
 * 花店场景 — 参考四季物语的"故事/装修场景"
 *
 * 从合成棋盘场景切换过来的独立全屏场景：
 * - 全屏展示花店内部，有角色、装饰家具、温馨氛围
 * - 装修进度条（解锁装饰的收集进度）
 * - 可交互元素：装修入口、装扮入口、图鉴入口
 * - 左侧活动入口（签到、任务等）
 * - 右下角大的返回按钮，切回合成棋盘
 * - 顶部复用 TopBar（花愿/体力/钻石/内购商店；星星进度在下方进度条）
 *
 * 对标四季物语第二张截图的交互体验
 */
import * as PIXI from 'pixi.js';
import { Scene, SceneManager } from '@/core/SceneManager';
import { Game } from '@/core/Game';
import { getGlobalNextLevelStarRequired } from '@/config/StarLevelConfig';
import { LevelManager } from '@/managers/LevelManager';
import { EventBus } from '@/core/EventBus';
import { OverlayManager } from '@/core/OverlayManager';
import { RewardFlyCoordinator, type RewardFlyBindings } from '@/core/RewardFlyCoordinator';
import { TweenManager, Ease } from '@/core/TweenManager';
import { TopBar, TOP_BAR_HEIGHT } from '@/gameobjects/ui/TopBar';
import { DecorationManager } from '@/managers/DecorationManager';
import { FURNITURE_TRAY_SPAWN_ROOM_LOCAL, RoomLayoutManager, type FurniturePlacement } from '@/managers/RoomLayoutManager';
import { CurrencyManager } from '@/managers/CurrencyManager';
import { CheckInManager } from '@/managers/CheckInManager';
import { QuestManager } from '@/managers/QuestManager';
import { GrowthQuestManager } from '@/managers/GrowthQuestManager';
import { GameClubManager } from '@/managers/GameClubManager';
import { ExchangeEventManager } from '@/managers/ExchangeEventManager';
import { ACTIVE_EXCHANGE_THEME } from '@/config/events/exchange/ExchangeEventRegistry';
import { WheelEventManager } from '@/managers/WheelEventManager';
import { ACTIVE_WHEEL_THEME } from '@/config/events/wheel/WheelEventRegistry';
import { SaveManager } from '@/managers/SaveManager';
import { DressUpManager } from '@/managers/DressUpManager';
import { getOwnerShopDisplayScale } from '@/config/DressUpConfig';
import { FurnitureDragSystem } from '@/systems/FurnitureDragSystem';
import {
  FurnitureTray,
  FURNITURE_TRAY_EDIT_CORNER_ICON_TARGET_H,
  furnitureTrayEditCompleteSpotlightRect,
  furnitureTrayOpenTopY,
} from '@/gameobjects/ui/FurnitureTray';
import { RoomLayoutPresetPanel } from '@/gameobjects/ui/RoomLayoutPresetPanel';
import { RoomEditToolbar } from '@/gameobjects/ui/RoomEditToolbar';
import { RoomLayoutPresetManager } from '@/managers/RoomLayoutPresetManager';
import { TextureCache } from '@/utils/TextureCache';
import { DECO_MAP, DecoDef, DecoSlot, SHOP_FURNITURE_DISPLAY_SCALE_MULTIPLIER, SHOP_FURNITURE_TEX_BASE_PX } from '@/config/DecorationConfig';
import { resolveFurnitureTexture, collectFurniturePreloadKeys, FURNITURE_RENDER_MAP } from '@/config/FurnitureRenderConfig';
import { DESIGN_WIDTH, COLORS, FONT_FAMILY } from '@/config/Constants';
import {
  SHOP_ROOM_CANONICAL_CENTER_Y,
  computeShopBrowseMaxY,
  computeShopRoomCenterY,
} from '@/config/ResponsiveLayout';
import { roomDepthZForPlacement, roomDepthZForOwner, getTopSurfaceFeetBoost, type DepthSortPeer } from '@/config/RoomDepthSort';
import { ToastMessage } from '@/gameobjects/ui/ToastMessage';
import { LevelUpPopup } from '@/gameobjects/ui/LevelUpPopup';
import {
  getSceneFurnitureDisplayScaleMultiplier,
  getSceneOwnerDisplayScaleMultiplier,
  getSceneRenovationProfile,
} from '@/config/SceneRenovationConfig';
import {
  LIVE_HOUSE_THUMB_CAPTURE_MAX,
  WISHING_FOUNTAIN_UNLOCK_LEVEL,
  WORLD_MAP_UNLOCK_LEVEL,
} from '@/config/WorldMapConfig';
import { RewardBoxManager } from '@/managers/RewardBoxManager';
import { WarehouseManager } from '@/managers/WarehouseManager';
import { ITEM_DEFS } from '@/config/ItemConfig';
import { takePendingPlaceDeco } from '@/core/DecoPlaceIntent';
import { SoundSystem } from '@/systems/SoundSystem';
import { RoomDayNightSystem } from '@/systems/RoomDayNightSystem';
import { TutorialManager, TutorialStep } from '@/managers/TutorialManager';
import { AffinityManager } from '@/managers/AffinityManager';
import { CARD_SYSTEM_UNLOCK_LEVEL } from '@/config/AffinityCardConfig';
import { FURNITURE_WORKSHOP_UNLOCK_LEVEL } from '@/config/FurnitureWorkshopConfig';
import { FurnitureWorkshopManager } from '@/managers/FurnitureWorkshopManager';
import { TutorialOverlay } from '@/systems/TutorialOverlay';
import { playShopDecorationStarFly, playShopDecorationStarFlyOverOverlay } from '@/gameobjects/ui/ShopDecorationStarFly';
import { Platform } from '@/core/PlatformService';
import {
  attachCanvasMoveUp,
  eventClientPoint,
  eventPointerId,
  eventTouchPoints,
  federatedHasBrowserClient,
  federatedToClientPoint,
  type TouchCanvasLike,
} from '@/utils/canvasInteraction';
import { SocialManager } from '@/managers/SocialManager';
import { SettingsPanel } from '@/gameobjects/ui/SettingsPanel';
import { UpdateAnnouncementPanel } from '@/gameobjects/ui/UpdateAnnouncementPanel';
import { UpdateAnnouncementManager } from '@/managers/UpdateAnnouncementManager';
import { AdEntitlementManager, DailyAdEntitlement } from '@/managers/AdEntitlementManager';
import { AdManager, AdScene } from '@/managers/AdManager';
import { ConfirmDialog } from '@/gameobjects/ui/ConfirmDialog';
import { NewbieGiftPackEntryButton } from '@/gameobjects/ui/NewbieGiftPackEntryButton';
import { NewbieGiftPackManager } from '@/managers/NewbieGiftPackManager';
import {
  markFlowerSignAutoOpenedOnShopEnter,
  shouldAutoOpenFlowerSignOnShopEnter,
} from '@/managers/FlowerSignGachaManager';
import {
  ENABLE_RESPONSIVE_LAYOUT_V2,
  ENABLE_SHOP_MISC_DRAWER,
} from '@/config/FeatureFlags';

// ── 布局常量 ──
const PROGRESS_BAR_W = 400;
const PROGRESS_BAR_H = 28;
const RETURN_BTN_SIZE = 80;   // ← 放大返回按钮

/** 底部浅绿条逻辑顶边 y = h - offset；大地图整体须在此线之下（不冒出条外）；随大地图放大+上移留高 */
const SHOP_BOTTOM_STRIP_TOP_OFFSET = 280;
/** 大地图（图标+「地图」字）底边与「营业」圆形上沿的间距 */
const WORLD_MAP_ABOVE_OPERATE_GAP = 8;
/** 相对自动排版结果整体上移（像素） */
const WORLD_MAP_BTN_LIFT_PX = 50;
/** 大地图入口：图标半径（逻辑 px） */
const WORLD_MAP_ICON_R = 40;
/** 「地图 / 许愿 / 家具 / 装扮」等底栏圆钮文案字号 */
const WORLD_MAP_LABEL_FONT = 18;
const WORLD_MAP_LABEL_H = 22;
/** 左上 / 右上侧边活动钮（图鉴、签到等）文案字号 */
const SIDE_BTN_LABEL_FONT = 19;
/** 许愿入口图标半径（与大地图同尺寸，保持视觉一致） */
const WISHING_ICON_R = WORLD_MAP_ICON_R;
/**
 * 许愿入口与大地图 / 新手礼包入口的中心点水平间距（相邻底栏圆钮）。
 */
const WISHING_TO_WORLDMAP_GAP_X = WORLD_MAP_ICON_R * 2 + 24;
/** 新手礼包入口在「许愿」左侧，间距与许愿-地图一致 */
const NEWBIE_GIFT_TO_WISHING_GAP_X = WISHING_TO_WORLDMAP_GAP_X;
const WISHING_FREE_PROMO_BADGE_NAME = 'wishing_free_multi_promo';
const FURNITURE_WORKSHOP_NEW_LAUNCH_BADGE_NAME = 'furniture_workshop_new_launch_promo';
/** 左下隐藏功能条：收起态小竖签 + 展开态横条 */
const MISC_DRAWER_Y_FROM_BOTTOM = 236;
const MISC_DRAWER_TAB_W = 24;
const MISC_DRAWER_TAB_H = 74;
const MISC_DRAWER_PANEL_H = 76;
const MISC_DRAWER_PANEL_SIDE_PAD = 14;
const MISC_DRAWER_ITEM_W = 74;
const MISC_DRAWER_ITEM_GAP = 10;

/** 与 FurnitureTray 一致，避免遮挡过多场景 */
/** 编辑托盘顶栏圆钮（清空 / 完成）目标边长 */
const TRAY_EDIT_CORNER_ICON_TARGET_H = FURNITURE_TRAY_EDIT_CORNER_ICON_TARGET_H;

/** 底部「装修」主按钮目标尺寸（与 _buildEditButton 一致） */
const EDIT_MAIN_BTN_W = (): number => Math.round(DESIGN_WIDTH * 0.58);
const EDIT_MAIN_BTN_MAX_H = 66;

const SHOP_BUILDING_ANCHOR_OFFSET_Y = 18;
/** 试调：房间可摆空间显大一些，店主显示缩到 90%。 */
const SHOP_OWNER_DISPLAY_SCALE_MULTIPLIER = 0.9;
/** 装修/花店场景中店主全身像目标高度（设计分辨率）。基准原为 150，现为 ×1.1。 */
const SHOP_OWNER_TARGET_H = 165;
/** 店主点击热区最小半径（动态热区会按贴图再放大） */
const SHOP_OWNER_HIT_MIN_R = 66;

/** 非编辑模式：家具双击进装修的连点间隔（ms） */
const SHOP_DOUBLE_TAP_MS = 300;
/** 非编辑模式：在店主上按下后，手指移动超过该屏幕像素即开始拖动（跟手，无需长按等待） */
const SHOP_OWNER_DRAG_THRESHOLD_PX = 12;

// ── 颜色（偏白天花店，与合成页明度更接近；无 house_bg 时 fallback 不再用夜间深蓝） ──
const C = {
  BG_TOP: 0xE8F0E5,          // 浅薄荷灰绿 fallback
  BG_BOTTOM: 0xC8D9C4,       // 柔和绿底（备用）
  FLOOR: 0x8B7355,           // 地板色
  WALL: 0x5D4E37,            // 墙壁色
  WARM_LIGHT: 0xFFF0D8,      // 略偏晨黄的暖光
  PROGRESS_BG: 0xFFE0C0,     // 进度条背景
  PROGRESS_FILL: 0xFF8C69,   // 进度条填充
  PROGRESS_BORDER: 0xD4A574, // 进度条边框
  ACTIVITY_BG: 0xFFFFFF,     // 活动按钮底色
  RETURN_BG: 0x4CAF50,       // 返回按钮底色（绿色，参考四季物语）
  RETURN_ARROW: 0xFFFFFF,    // 返回箭头色
  SETTINGS_BG: 0xA78BFA,     // 设置按钮底色（与旧折叠条设置入口同色）
  SETTINGS_STROKE: 0x7C5FC5,
  SIDE_BTN_BG: 0xFFFFFF,     // 侧边胶囊按钮底色
  SIDE_BTN_SHADOW: 0x000000, // 侧边按钮阴影
};

/** 侧边功能按钮定义 */
interface SideBtnDef {
  id: string;
  icon: string;       // 主图标占位（纹理不可用时用 label 首字）
  texKey?: string;     // TextureCache 图标 key
  label: string;
  event: string;
  iconBg: number;
  labelColor: number;
}

interface MiscDrawerBtnDef {
  id: string;
  label: string;
  shortLabel: string;
  fill: number;
  stroke: number;
}

/** 底栏左排 — 家具 / 工坊 / 装扮（与地图·许愿同 y、同间距） */
const DECO_PAIR_BUTTONS: SideBtnDef[] = [
  { id: 'deco',    icon: '', texKey: 'icon_furniture', label: '家具', event: 'nav:openDeco',    iconBg: 0xFFB347, labelColor: 0xD48B2E },
  { id: 'workshop', icon: '', texKey: 'icon_furniture_workshop', label: '工坊', event: 'nav:openFurnitureWorkshop', iconBg: 0xCBA6F7, labelColor: 0x8B5BC2 },
  { id: 'dressup', icon: '', texKey: 'icon_dress',      label: '装扮', event: 'nav:openDressup', iconBg: 0xFF7EB3, labelColor: 0xE0559C },
];

/** 左上角 — 图鉴竖排：花语图鉴 / 友谊卡 / 游戏圈 */
const LEFT_TOP_BUTTONS: SideBtnDef[] = [
  { id: 'album',  icon: '', texKey: 'icon_book',          label: '图鉴',   event: 'nav:openAlbum',       iconBg: 0xA78BFA, labelColor: 0x7C5FC5 },
  { id: 'affinity_codex', icon: '', texKey: 'icon_affinity_card', label: '友谊卡', event: 'affinityCodex:open', iconBg: 0xFFB1CC, labelColor: 0xC75D8B },
  { id: 'game_club', icon: '', texKey: 'icon_game_club_nb2', label: '游戏圈', event: 'panel:openGameClub', iconBg: 0x7ED957, labelColor: 0x3D8B2F },
];

/** 右侧 — 活动快捷按钮（签到/成长/任务/限时兑换活动） */
const RIGHT_BUTTONS: SideBtnDef[] = [
  { id: 'checkin', icon: '', texKey: 'icon_checkin', label: '签到', event: 'nav:openCheckIn', iconBg: 0xFFA726, labelColor: 0xD48B2E },
  { id: 'growth',  icon: '', texKey: 'icon_growth',  label: '成长', event: 'nav:openGrowthQuest', iconBg: 0x9CCC65, labelColor: 0x5F8F3A },
  { id: 'quest',   icon: '', texKey: 'icon_quest',   label: '任务', event: 'nav:openQuest',   iconBg: 0x42A5F5, labelColor: 0x1976D2 },
  { id: 'exchange_event', icon: '', texKey: ACTIVE_EXCHANGE_THEME.art.entryIconKey, label: ACTIVE_EXCHANGE_THEME.copy.shopBtnLabel, event: 'panel:openExchangeEvent', iconBg: ACTIVE_EXCHANGE_THEME.colors.shopBtnBg, labelColor: ACTIVE_EXCHANGE_THEME.colors.shopBtnLabel },
  { id: 'mid_autumn', icon: '', texKey: ACTIVE_WHEEL_THEME.art.entryIconKey, label: ACTIVE_WHEEL_THEME.copy.shopBtnLabel, event: 'panel:openWheelEvent', iconBg: ACTIVE_WHEEL_THEME.colors.shopBtnBg, labelColor: ACTIVE_WHEEL_THEME.colors.shopBtnLabel },
];

/** 左下折叠冷门功能区；当前先放「游戏圈」，后续可继续追加。 */
const MISC_DRAWER_BUTTONS: MiscDrawerBtnDef[] = [
  { id: 'invite_friend', label: '邀友', shortLabel: '邀', fill: 0xFFB347, stroke: 0xD48B2E },
  { id: 'settings', label: '设置', shortLabel: '设', fill: 0xA78BFA, stroke: 0x7C5FC5 },
  { id: 'game_club', label: '游戏圈', shortLabel: '圈', fill: 0x8BCF63, stroke: 0x4D8F34 },
];

export class ShopScene implements Scene {
  readonly name = 'shop';
  readonly container: PIXI.Container;

  private _topBar!: TopBar;
  private _progressText!: PIXI.Text;
  private _progressBar!: PIXI.Graphics;
  private _progressFill!: PIXI.Graphics;
  /** 进度条整行容器（用于星星飞入目标定位） */
  private _progressBarRoot!: PIXI.Container;
  /** 左侧星标 + 中央等级数字（脉冲整组） */
  private _progressStarGroup: PIXI.Container | null = null;
  /** 用于检测花店顶条「累积星星」是否变化，避免首帧与重复刷新误触 */
  private _lastShopProgressStar: number | null = null;
  private _progressLevelText: PIXI.Text | null = null;
  /** 飞星动画层（盖在房间之上） */
  private _starFlyLayer!: PIXI.Container;
  /** 场景外景底图层（可随装修场景切换） */
  private _backgroundLayer: PIXI.Container | null = null;
  /** 装修全屏遮罩打开时，进度条+飞星曾挂到 overlay，关闭时还原 */
  private _shopHudLiftedForDeco = false;
  private _shopHudSavedIndices: { progress: number; star: number } | null = null;
  /** 升星/星级礼包预览弹窗 */
  private _levelUpPopup!: LevelUpPopup;
  private _returnBtn!: PIXI.Container;
  /** 左下设置入口（与右下「店铺/营业」钮对称） */
  private _settingsBtn!: PIXI.Container;
  private _roomContainer!: PIXI.Container;
  /** 房屋昼夜光照与星空氛围系统 */
  private _dayNight: RoomDayNightSystem | null = null;
  /** 昼夜切换胶囊按钮（浏览态与装修态均可用） */
  private _dayNightBtn: PIXI.Container | null = null;
  private _dayNightBtnBg: PIXI.Graphics | null = null;
  private _dayNightBtnIcon: PIXI.Graphics | null = null;
  private _dayNightBtnLabel: PIXI.Text | null = null;
  /** 昼夜开关美术版：天空轨道（白天/星夜交叉淡入淡出）+ 太阳/月亮旋钮（左右滑动） */
  private _dayNightArt: {
    root: PIXI.Container;
    trackDay: PIXI.Sprite;
    trackNight: PIXI.Sprite;
    knob: PIXI.Container;
    sun: PIXI.Sprite;
    moon: PIXI.Sprite;
    knobXDay: number;
    knobXNight: number;
  } | null = null;
  private _activityBtns: Map<string, { container: PIXI.Container; redDot: PIXI.Graphics }> = new Map();

  // ── 编辑模式相关 ──
  private _isEditMode = false;
  private _editBtn!: PIXI.Container;
  private _furnitureTray!: FurnitureTray;
  /** 编辑态托盘右下角「完成编辑」贴图（与 _editBtn 互斥显示） */
  private _editCompletePill: PIXI.Container | null = null;
  /** 编辑态「清空」图标（托盘顶左） */
  private _editClearAllPill: PIXI.Container | null = null;
  /** 编辑态「保存预设」圆钮（清空右侧） */
  private _editSavePresetPill: PIXI.Container | null = null;
  /** 编辑态「显示预设」圆钮 */
  private _editShowPresetPill: PIXI.Container | null = null;
  private _layoutPresetPanel: RoomLayoutPresetPanel | null = null;
  private _editToolbar!: RoomEditToolbar;
  private _shopBuildingSprite: PIXI.Sprite | null = null;
  private _textureRefreshUnsub: (() => void) | null = null;
  private _pendingPlaceTextureUnsub: (() => void) | null = null;

  // ── 大地图（面板在 OverlayManager，此处仅入口按钮） ──
  private _worldMapBtn: PIXI.Container | null = null;
  /** 许愿入口（3 级解锁，未解锁仍显示锁徽，点击 → panel:openFlowerSignGacha 与大地图入口共享面板） */
  private _wishingBtn: PIXI.Container | null = null;
  /** 新手礼包入口（装修花店与许愿之间） */
  private _newbieGiftPackEntry: NewbieGiftPackEntryButton | null = null;
  /** 花店 UI 是否已构建（二次进店复用，避免整场景重建卡顿） */
  private _uiBuilt = false;
  /** 左下隐藏功能条：收起竖签 + 展开横条 */
  private _miscDrawerRoot: PIXI.Container | null = null;
  private _miscDrawerTab: PIXI.Container | null = null;
  private _miscDrawerArrow: PIXI.Graphics | null = null;
  private _miscDrawerPanel: PIXI.Container | null = null;
  private _miscDrawerExpanded = false;
  private _miscDrawerButtons = new Map<string, PIXI.Container>();
  /** 微信原生游戏圈按钮（透明热区，视觉仍由 Canvas 绘制） */
  private _gameClubNativeBtn: any = null;

  // ── 教程引导 ──
  private _tutorialOverlay: TutorialOverlay | null = null;

  // ── 店主 ──
  private _ownerContainer: PIXI.Container | null = null;
  private _ownerSprite: PIXI.Sprite | null = null;
  /**
   * 店主命中代理：zIndex 置顶，仅负责 hitArea，不参与 2.5D 遮挡绘制。
   * 装修中和装修后都保留。家具贴图的透明边框会盖住人物，点在人身上却拖到家具。
   */
  private _ownerEditHitProxy: PIXI.Container | null = null;
  private static readonly OWNER_EDIT_HIT_PROXY_Z = 2_000_000_000;

  private readonly _onDressUpEquipped = (): void => {
    this._refreshShopOwnerOutfitTextures();
  };

  private readonly _onDecorationShopStarFly = (payload: { globalX: number; globalY: number; amount: number }): void => {
    if (SceneManager.current?.name !== 'shop') return;
    if (
      this._starFlyLayer?.parent === OverlayManager.container
      && this._progressBarRoot?.parent === OverlayManager.container
    ) {
      this._playStarFlyFromGlobal(payload.globalX, payload.globalY, payload.amount);
      return;
    }
    if (!this._progressBarRoot) return;
    playShopDecorationStarFlyOverOverlay({
      sceneRoot: this.container,
      startGlobalX: payload.globalX,
      startGlobalY: payload.globalY,
      targetSceneLocalX: this._progressBarRoot.x - 22,
      targetSceneLocalY: this._progressBarRoot.y + PROGRESS_BAR_H / 2,
      amount: payload.amount,
      onComplete: () => EventBus.emit('decoration:shopStarFlyComplete'),
    });
  };

  private readonly _onShopCurrencyForProgress = (): void => {
    this._updateProgressBar();
  };

  /** 大地图切换装修房后刷新房间底板、家具与店主站位 */
  private readonly _onRenovationSceneChanged = (): void => {
    if (SceneManager.current?.name !== 'shop') return;
    const bgKey = getSceneRenovationProfile(CurrencyManager.state.sceneId).backgroundTexture;
    if (bgKey) void TextureCache.preloadKeys([bgKey]).catch(() => undefined);
    const roomBgKey = DecorationManager.getRoomBgTextureKey();
    void TextureCache.preloadKeys([roomBgKey]).then(() => {
      if (SceneManager.current?.name !== 'shop') return;
      this._refreshShopBuildingTexture();
    }).catch(() => undefined);
    this._buildBackground(DESIGN_WIDTH, Game.logicHeight);
    this._refreshShopBuildingTexture();
    this._renderFurnitureLayout();
    this._updateProgressBar();
    const w = DESIGN_WIDTH;
    const centerX = w / 2;
    const centerY = SHOP_ROOM_CANONICAL_CENTER_Y;
    const savedPos = RoomLayoutManager.ownerPos;
    const ownerX = savedPos?.x ?? (centerX + 140);
    const ownerY = savedPos?.y ?? (centerY + 120);
    if (this._ownerContainer) {
      this._ownerContainer.position.set(ownerX, ownerY);
      this._ownerContainer.zIndex = roomDepthZForOwner(ownerY);
      this._syncOwnerEditHitProxy();
      this._roomContainer.sortChildren();
    }
    if (this._isEditMode) {
      this._applySceneEditViewProfile(true);
    } else {
      this._applyBrowseViewScale();
    }
  };

  private readonly _onWorldMapSwitchScene = (sceneId: string): void => {
    CurrencyManager.setActiveRenovationScene(sceneId);
    if (!this._isEditMode) {
      this._enterEditMode();
    }
  };

  private readonly _onRoomLayoutChanged = (): void => {
    if (!this._isEditMode) {
      this._renderFurnitureLayout();
    }
  };

  private readonly _onRoomLayoutAdded = (): void => {
    if (!this._isEditMode) {
      this._renderFurnitureLayout();
    }
    if (this._furnitureTray.isOpen) this._furnitureTray.refresh();
  };

  private readonly _onRoomLayoutRemoved = (): void => {
    if (!this._isEditMode) {
      this._renderFurnitureLayout();
    }
    if (this._furnitureTray.isOpen) this._furnitureTray.refresh();
  };

  private readonly _onRoomLayoutUpdated = (placement: FurniturePlacement | undefined): void => {
    if (placement?.decoId) {
      this._updateSpriteVisual(placement);
      if (this._isEditMode) {
        FurnitureDragSystem.sortByDepth();
      }
    }
  };

  /** 花店内升星：弹窗展示奖励；确定后货币飞顶栏、宝箱飞回「营业返回」钮再入库 */
  private readonly _onShopLevelUp = (level: number, reward: any, oldLevel?: number): void => {
    if (SceneManager.current?.name !== 'shop') return;
    this._syncAffinityCodexButtonVisibility();
    this._refreshWorldMapBtnVisibility();
    this._refreshWishingBtnVisibility();
    this._syncFurnitureWorkshopButtonVisibility();
    const flyTarget = this._returnBtn?.toGlobal(new PIXI.Point(0, 0));
    this._levelUpPopup.show(
      level,
      {
        huayuan: 0,
        stamina: reward.stamina ?? 0,
        diamond: reward.diamond ?? 0,
        rewardBoxItems: reward.rewardBoxItems,
      },
      {
        rewardFlyTargetGlobal: flyTarget ?? undefined,
        previousLevel: oldLevel,
        onGrantRewardBoxItems: entries => {
          let any = false;
          for (const { itemId, count } of entries) {
            if (ITEM_DEFS.has(itemId) && count > 0) {
              RewardBoxManager.addItem(itemId, count);
              any = true;
            }
          }
          if (any) SaveManager.save();
        },
        onFullyClosed: () => {
          EventBus.emit('shop:levelUpPopupClosed');
        },
      },
    );
    OverlayManager.bringToFront();
    this._levelUpPopup.parent?.sortChildren();
  };

  private readonly _onAdEntitlementChanged = (): void => {
    this._refreshWishingBtnVisibility();
  };
  private _settingsPanel: SettingsPanel | null = null;
  private _updateAnnouncementPanel: UpdateAnnouncementPanel | null = null;

  /** 装修面板全屏遮罩：把星级进度条+飞星层提到 overlay，盖在遮罩之上 */
  private readonly _onDecoPanelBackdrop = (payload: { open: boolean }): void => {
    if (SceneManager.current?.name !== 'shop') return;
    if (payload.open) this._liftShopHudOverDecoBackdrop();
    else this._restoreShopHudAfterDecoPanel();
  };

  private _blinkTimer = 0;
  private _blinkInterval = 3.5;
  private _isBlinking = false;
  private _ownerDragging = false;
  private _ownerDragOffset = { x: 0, y: 0 };
  private _detachOwnerCanvas: (() => void) | null = null;
  /** 非编辑模式：在店主上按下待判定（点按对话 vs 移动拖动） */
  private _ownerPointerDownOwner: PIXI.Container | null = null;
  private _ownerPointerDownId: number | null = null;
  private _ownerPressStartClient: { x: number; y: number } | null = null;
  /** 新手摆放：贴后墙的花架只往前挪一次，避免刷新引导时把玩家拖好的位置拽回去 */
  private _tutorialBackWallNudgeDone = false;
  /** 点在被家具透明框盖住的店主上时，丢掉紧接着的家具单击 */
  private _ownerStealFurnitureTap = false;
  /** 非编辑模式：家具双击进装修的第一下计时 */
  private _furnitureBrowseTapTimer: ReturnType<typeof setTimeout> | null = null;
  private _furnitureBrowsePendingInstanceId: string | null = null;

  // ── 编辑模式缩放相关 ──
  private _viewScale = 1.0;                   // 当前视图缩放倍数
  private _viewScaleMin = 1.0;
  private _viewScaleMax = 2.0;
  /** 编辑模式默认缩放（平移基准；大房壳场景 <1，须相对此值判断能否平移） */
  private _viewScalePanBaseline = 1.0;
  /** 装修模式缩放后平移视图（设计坐标，叠在 position 上） */
  private _roomPanX = 0;
  private _roomPanY = 0;
  /** 单指拖场景平移（点在底板/空白处） */
  private _roomPanDragging = false;
  private _roomPanPointerId = 0;
  private _roomPanDragStartClientX = 0;
  private _roomPanDragStartClientY = 0;
  private _roomPanDragStartPanX = 0;
  private _roomPanDragStartPanY = 0;
  private _onRoomPanCanvasMove: ((ev: unknown) => void) | null = null;
  private _onRoomPanCanvasUp: ((ev: unknown) => void) | null = null;
  private _detachRoomPanCanvas: (() => void) | null = null;
  /** 编辑模式下垫在建筑背后的全屏命中层，便于点在留白处也能平移 */
  private _roomPanHitLayer: PIXI.Graphics | null = null;
  /** 编辑模式：贴右缘的缩放滑杆 */
  private _zoomSlider: PIXI.Container | null = null;
  private _zoomSliderThumb: PIXI.Graphics | null = null;
  /** 滑杆可视高度（触摸区会再上下各扩一点） */
  private _zoomSliderTrackH = 280;
  private _zoomSliderDragging = false;
  /** 已为 true 时才开始改缩放（长按或滑出阈值后） */
  private _zoomSliderDragActive = false;
  private _zoomSliderLastTap = 0;
  private _zoomSliderPointerId = 0;
  private _onZoomSliderCanvasMove: ((e: unknown) => void) | null = null;
  private _onZoomSliderCanvasUp: ((e: unknown) => void) | null = null;
  private _detachZoomSliderCanvas: (() => void) | null = null;
  // pinch 手势追踪
  private _pinchPointers = new Map<number, { x: number; y: number }>();
  private _pinchStartDist = 0;
  private _pinchStartScale = 1;
  private _onPinchDown: ((e: unknown) => void) | null = null;
  private _onPinchMove: ((e: unknown) => void) | null = null;
  private _onPinchUp: ((e: unknown) => void) | null = null;
  private _detachPinchCanvas: (() => void) | null = null;

  constructor() {
    this.container = new PIXI.Container();
  }

  onEnter(): void {
    // 确保容器 transform 干净
    this.container.position.set(0, 0);
    this.container.scale.set(1, 1);
    this.container.pivot.set(0, 0);
    this.container.alpha = 1;
    this.container.visible = true;

    // 初始化房间布局管理器，并与当前 sceneId 对齐（防房壳/家具桶脱节）
    RoomLayoutManager.init();
    RoomLayoutManager.ensureSyncedWithCurrency();
    RoomLayoutPresetManager.init();

    this._textureRefreshUnsub?.();
    this._textureRefreshUnsub = TextureCache.observeTextureDependencies(
      { groups: ['main', 'shop', 'deco', 'items', 'panels', 'affinity', 'customers', 'ownerOutfits'] },
      () => {
        if (SceneManager.current?.name !== 'shop') return;
        this._buildBackground(DESIGN_WIDTH, Game.logicHeight);
        this._refreshActivityButtonTextures();
        this._refreshShopBuildingTexture();
        if (this._isEditMode) {
          this._ensureEditModeFurnitureSprites();
        } else {
          this._renderFurnitureLayout();
        }
        this._refreshShopOwnerOutfitTextures();
        this._customerScrollArea?.refresh();
        this._refreshShopEditButtonChrome();
        if (this._isEditMode) this._ensureEditCompletePill();
      },
    );
    void TextureCache.preloadShopScene()
      .then(() => {
        if (SceneManager.current?.name !== 'shop') return;
        this._refreshShopEditButtonChrome();
      })
      .catch(err => {
      console.warn('[ShopScene] 花店首屏资源预加载未完全成功:', err);
    });

    if (this._uiBuilt) {
      this._resumeShop();
    } else {
      this._build();
      this._uiBuilt = true;
      this._finishShopEnter(false);
    }
    this.relayout();
  }

  /** 二次进店：复用已构建 UI，只刷新动态内容与事件 */
  private _resumeShop(): void {
    this._restoreShopHudAfterDecoPanel();
    this._bindEvents();
    this._refreshAfterReenter();
    this._bindOwnerCanvasDrag();
    this._ensureOwnerEditHitProxy();
    this._syncOwnerEditHitProxy();
    this._finishShopEnter(true);
  }

  private _refreshAfterReenter(): void {
    RoomLayoutManager.ensureSyncedWithCurrency();
    if (this._isEditMode) {
      this._ensureEditModeFurnitureSprites();
    } else {
      this._renderFurnitureLayout();
      this._applyBrowseViewScale();
    }
    this._refreshShopBuildingTexture();
    this._refreshShopOwnerOutfitTextures();
    this._refreshActivityButtonTextures();
    this._refreshNewbieGiftEntryVisibility();
    this._refreshShopEditButtonChrome();
    this._updateProgressBar();
    this._syncAffinityCodexButtonVisibility();
    this._refreshWorldMapBtnVisibility();
    this._refreshWishingBtnVisibility();
    this._syncFurnitureWorkshopButtonVisibility();
    this._refreshDayNightToggleBtnVisual();
    this._dayNight?.markLightsDirty();
  }

  private _finishShopEnter(instant: boolean): void {
    this._playEnterAnim(instant);
    Game.ticker.add(this._update, this);

    const pendingPlace = takePendingPlaceDeco();
    if (pendingPlace) {
      requestAnimationFrame(() => this._consumePendingPlaceDeco(pendingPlace));
    }

    RewardFlyCoordinator.setBindings(this._createShopRewardFlyBindings());

    SoundSystem.playShopBGM();

    if (TutorialManager.isActive) {
      void TextureCache.preloadTutorialDeco();
      if (TutorialManager.currentStep === TutorialStep.SWITCH_TO_SHOP) {
        TutorialManager.advanceTo(TutorialStep.SHOP_TOUR);
      }
      if (TutorialManager.isShopSceneStep()
        || TutorialManager.currentStep === TutorialStep.SWITCH_BACK_MERGE) {
        this._tutorialOverlay = new TutorialOverlay(this.container, {
          getShopStarProgressSpotlight: () => this._getTutorialStarProgressSpotlightRect(),
          getDecoButtonSpotlight: () => this._getTutorialDecoButtonSpotlightRect(),
          getEditCompleteSpotlight: () => this._getTutorialEditCompleteSpotlightRect(),
          getReturnButtonSpotlight: () => this._getTutorialReturnButtonSpotlightRect(),
          getFurniturePlacementGuide: placement => this._getTutorialFurniturePlacementGuide(placement),
        });
        this._tutorialOverlay.bind('shop');
      }
    } else {
      this._scheduleNewbieGiftAutoPrompt();
      this._scheduleFlowerSignAutoPrompt();
    }
  }

  /** 花坊当日首次进入：已解锁许愿池且仍有免费十连时自动打开面板 */
  private _scheduleFlowerSignAutoPrompt(): void {
    if (!shouldAutoOpenFlowerSignOnShopEnter()) return;
    const delayMs = NewbieGiftPackManager.shouldAutoOpenOnShopEnter ? 2600 : 1000;
    window.setTimeout(() => {
      if (SceneManager.current?.name !== 'shop') return;
      if (TutorialManager.isActive) return;
      if (!shouldAutoOpenFlowerSignOnShopEnter()) return;
      markFlowerSignAutoOpenedOnShopEnter();
      EventBus.emit('panel:openFlowerSignGacha');
    }, delayMs);
  }

  /** 教程完成后首次进花坊：延迟自动弹出新手礼包（不与合成页签到叠在一起） */
  private _scheduleNewbieGiftAutoPrompt(): void {
    if (!NewbieGiftPackManager.shouldAutoOpenOnShopEnter) return;
    window.setTimeout(() => {
      if (SceneManager.current?.name !== 'shop') return;
      if (!NewbieGiftPackManager.shouldAutoOpenOnShopEnter) return;
      EventBus.emit('panel:openNewbieGiftPack');
    }, 900);
  }

  onExit(): void {
    // 清理教程引导
    if (this._tutorialOverlay) {
      this._tutorialOverlay.destroy();
      this._tutorialOverlay = null;
    }

    this._settingsPanel?.close();
    if (this._updateAnnouncementPanel?.isOpen) {
      this._updateAnnouncementPanel.close(false);
    }
    this._restoreShopHudAfterDecoPanel();
    RewardFlyCoordinator.setBindings(null);
    this._textureRefreshUnsub?.();
    this._textureRefreshUnsub = null;
    this._pendingPlaceTextureUnsub?.();
    this._pendingPlaceTextureUnsub = null;
    this._clearPendingDoubleTapStates();
    this._unbindEvents();
    this._destroyGameClubNativeButton();
    // 如果在编辑模式，退出时自动保存
    if (this._isEditMode) {
      this._exitEditMode();
    }
    // 清理店主拖拽的 canvas 事件
    this._cleanupOwnerDragEvents();
    // 无论是否编辑模式，都强制刷写布局存档（防止防抖 timer 未触发）
    RoomLayoutManager.saveNow();
    Game.ticker.remove(this._update, this);
    this.container.visible = false;
  }

  /** 原地更新花店 HUD 与房间锚点，不销毁组件、不重复绑定事件。 */
  relayout(): void {
    if (!this._uiBuilt || !ENABLE_RESPONSIVE_LAYOUT_V2) return;
    const w = DESIGN_WIDTH;
    const h = Game.logicHeight;
    const bottom = Game.safeBottom;
    if (this._isEditMode) FurnitureDragSystem.cancelActiveDrag();

    this._buildBackground(w, h);
    this._topBar.position.set(0, Game.safeTop);
    this._progressBarRoot.position.set(
      w / 2 - PROGRESS_BAR_W / 2,
      Game.safeTop + TOP_BAR_HEIGHT + 16,
    );
    this._layoutDayNightToggleBtn();

    const sideBtnW = 84;
    const sideBtnH = 84;
    const sideGap = 10;
    const sideStartY = Game.safeTop + TOP_BAR_HEIGHT + PROGRESS_BAR_H + 66 + sideBtnH / 2;
    const leftX = sideBtnW / 2 + 14;
    const rightX = w - sideBtnW / 2 - 14;
    LEFT_TOP_BUTTONS.forEach((def, i) => {
      this._activityBtns.get(def.id)?.container.position.set(
        leftX,
        sideStartY + i * (sideBtnH + sideGap),
      );
    });
    this._layoutRightActivityButtons(rightX, sideStartY, sideBtnH, sideGap);

    // 底部 HUD 的按钮自身已有足够底距；视觉层贴屏幕底边，不再整体叠加安全区上移。
    const operateY = h - 90;
    this._settingsBtn.position.set(72, operateY);
    this._returnBtn.position.set(w - 72, operateY);
    if (this._worldMapBtn) {
      const r = WORLD_MAP_ICON_R;
      const operateTopY = operateY - RETURN_BTN_SIZE / 2;
      const labelY = r - 10;
      const mapExtentBelowCenter = labelY + WORLD_MAP_LABEL_H;
      const stripTopY = h - SHOP_BOTTOM_STRIP_TOP_OFFSET;
      let mapY = Math.max(
        operateTopY - WORLD_MAP_ABOVE_OPERATE_GAP - mapExtentBelowCenter,
        stripTopY + r + 2,
      ) - WORLD_MAP_BTN_LIFT_PX;
      if (mapY - r < stripTopY) mapY = stripTopY + r + 2;
      this._worldMapBtn.position.set(w - 72, mapY);
      this._wishingBtn?.position.set(
        this._worldMapBtn.x - WISHING_TO_WORLDMAP_GAP_X,
        mapY,
      );
      this._newbieGiftPackEntry?.position.set(
        (this._wishingBtn?.x ?? this._worldMapBtn.x) - NEWBIE_GIFT_TO_WISHING_GAP_X,
        mapY,
      );
      DECO_PAIR_BUTTONS.forEach((def, i) => {
        this._activityBtns.get(def.id)?.container.position.set(
          WORLD_MAP_ICON_R + 14 + i * WISHING_TO_WORLDMAP_GAP_X,
          mapY,
        );
      });
    }
    this._editBtn.position.set(w / 2, h - 118);

    if (this._miscDrawerTab && this._miscDrawerPanel) {
      const drawerY = h - MISC_DRAWER_Y_FROM_BOTTOM;
      this._miscDrawerTab.position.set(18, drawerY);
      this._miscDrawerPanel.position.set(54, drawerY - 1);
    }

    this._furnitureTray.relayout();
    if (this._roomPanHitLayer) {
      this._roomPanHitLayer.hitArea = new PIXI.Rectangle(0, 0, DESIGN_WIDTH, h);
    }
    if (this._zoomSlider) {
      this._zoomSlider.position.set(
        DESIGN_WIDTH - 6,
        Math.max(0, (h - bottom - this._zoomSliderTrackH) / 2),
      );
      this._syncZoomSliderThumb();
    }

    this._refreshShopBuildingTexture();
    if (this._isEditMode) {
      this._applySceneEditViewProfile(false, furnitureTrayOpenTopY(h, Game.safeBottom));
    } else {
      this._applyBrowseViewScale();
    }
    this._dayNight?.markLightsDirty();
    this._tutorialOverlay?.refreshLayout();
  }

  private _cleanupOwnerDragEvents(): void {
    this._resetOwnerDragState();
    this._detachOwnerCanvas?.();
    this._detachOwnerCanvas = null;
  }

  /**
   * 店主跟手拖拽听在 canvas 上。离店会卸掉监听；二次进店复用 UI，必须重新绑，
   * 否则按下能变半透明，手指移动人物却不动（装修中、装修后都一样）。
   */
  private _bindOwnerCanvasDrag(): void {
    if (this._detachOwnerCanvas) return;
    const canvas = Game.app.view as TouchCanvasLike;
    this._detachOwnerCanvas = attachCanvasMoveUp(canvas, {
      onMove: (ev) => this._handleOwnerCanvasMove(ev),
      onUp: (ev) => this._handleOwnerCanvasUp(ev),
      onCancel: (ev) => this._handleOwnerCanvasUp(ev),
    });
  }

  private _handleOwnerCanvasMove(rawEvt: unknown): void {
    const owner = this._ownerContainer;
    if (!owner || owner.destroyed) return;
    const { x: clientX, y: clientY } = eventClientPoint(rawEvt);
    const moveId = eventPointerId(rawEvt);

    if (
      !this._ownerDragging
      && this._ownerPointerDownOwner
      && this._ownerPressStartClient
      && (this._ownerPointerDownId == null || moveId === undefined || moveId === this._ownerPointerDownId)
    ) {
      const dx = clientX - this._ownerPressStartClient.x;
      const dy = clientY - this._ownerPressStartClient.y;
      if (Math.hypot(dx, dy) > SHOP_OWNER_DRAG_THRESHOLD_PX) {
        const o = this._ownerPointerDownOwner;
        const pid = this._ownerPointerDownId;
        this._clearOwnerPressTracking();
        this._beginOwnerDragFromClient(clientX, clientY, o, pid);
      }
    }

    if (!this._ownerDragging) return;
    const { x: designX, y: designY } = Game.clientToDesign(clientX, clientY);
    const c = this._roomContainer;
    const s = c.scale.x || 1;
    const localX = (designX - c.position.x) / s + c.pivot.x;
    const localY = (designY - c.position.y) / s + c.pivot.y;
    owner.x = localX + this._ownerDragOffset.x;
    owner.y = localY + this._ownerDragOffset.y;
    owner.zIndex = roomDepthZForOwner(owner.y);
    this._syncOwnerEditHitProxy();
    this._roomContainer.sortChildren();
  }

  private _handleOwnerCanvasUp(rawEvt: unknown): void {
    const owner = this._ownerContainer;
    if (!owner || owner.destroyed) return;
    const upId = eventPointerId(rawEvt);
    const evType = (rawEvt as { type?: string } | null)?.type;
    if (this._ownerDragging) {
      if (
        this._ownerPointerDownId != null
        && upId !== undefined
        && upId !== this._ownerPointerDownId
      ) {
        return;
      }
      this._ownerDragging = false;
      this._clearOwnerPressTracking();
      owner.alpha = 1;
      if (this._ownerSprite) {
        this._ownerSprite.tint = 0xffffff;
      }
      RoomLayoutManager.setOwnerPos(owner.x, owner.y);
      return;
    }
    if (evType === 'pointercancel' || evType === 'touchcancel') {
      if (
        this._ownerPointerDownOwner
        && (this._ownerPointerDownId == null || upId === undefined || upId === this._ownerPointerDownId)
      ) {
        this._clearOwnerPressTracking();
      }
      return;
    }
    if (
      this._ownerPointerDownOwner
      && (this._ownerPointerDownId == null || upId === undefined || upId === this._ownerPointerDownId)
    ) {
      const tapped = this._ownerPointerDownOwner;
      this._clearOwnerPressTracking();
      if (!this._isEditMode) {
        const greetings = [
          '欢迎来到花花妙屋~',
          '今天想做什么呢？可以装修花店哦！',
          '新的花材到了，快去合成吧~',
          '花店越来越漂亮了呢！',
          '记得每天签到领奖励呀~',
        ];
        const msg = greetings[Math.floor(Math.random() * greetings.length)];
        ToastMessage.show(`店主：「${msg}」`);
        TweenManager.cancelTarget(tapped.scale);
        tapped.scale.set(0.9);
        TweenManager.to({
          target: tapped.scale,
          props: { x: 1, y: 1 },
          duration: 0.3,
          ease: Ease.easeOutBack,
        });
      }
    }
  }

  private _build(): void {
    const w = DESIGN_WIDTH;
    const h = Game.logicHeight;

    // ============== 0. 昼夜光照系统 ==============
    this._dayNight = new RoomDayNightSystem();

    // ============== 1. 背景（花店内部氛围） ==============
    this._buildBackground(w, h);

    // ============== 2. 花店房间内容 ==============
    this._roomContainer = new PIXI.Container();
    this._roomContainer.zIndex = -500;
    this._buildRoom(w);
    this.container.addChild(this._roomContainer);
    this._dayNight.attach(this.container, this._roomContainer);

    // ============== 3. 顶部 TopBar ==============
    this._topBar = new TopBar();
    this._topBar.position.set(0, Game.safeTop);
    this.container.addChild(this._topBar);

    // ============== 4. 装修进度条（TopBar 下方） ==============
    this._buildProgressBar(w);

    // ============== 4b. 昼夜切换按钮（左上进度条旁，浏览与装修态均可用） ==============
    this._buildDayNightToggleBtn();

    // ============== 5. 左上角按钮（图鉴） ==============
    this._buildLeftTopButtons();

    // ============== 6. 右侧快捷按钮（签到/任务） ==============
    this._buildQuickButtons();

    // ============== 7. 左下隐藏功能条（冷门功能折叠入口） ==============
    this._buildMiscDrawer();

    // ============== 8. 右下角返回按钮（参考四季物语的大箭头） ==============
    this._buildReturnButton(w, h);

    // ============== 8a. 左下设置按钮（与右下店铺钮对称，打开音乐/音效设置） ==============
    this._buildSettingsButton(w, h);

    // ============== 8b. 大地图按钮（右下营业钮正上方、落在底部浅绿条内，配置等级解锁） ==============
    this._buildWorldMapButton(w, h);

    // ============== 8c. 许愿入口按钮（大地图按钮左侧；3 级解锁，未解锁仍显示锁徽） ==============
    this._buildWishingButton();

    // ============== 8d. 底栏左排 — 家具 / 工坊 / 装扮（与地图·许愿同 y） ==============
    this._buildDecoPairBtns();

    // ============== 9. 编辑模式组件（初始隐藏） ==============
    this._furnitureTray = new FurnitureTray();
    this.container.addChild(this._furnitureTray);

    this._editToolbar = new RoomEditToolbar();
    this.container.addChild(this._editToolbar);

    // ============== 10. 编辑模式按钮（放在最后，确保在最顶层） ==============
    this._buildEditButton(w, h);

    // ============== 11. 飞星层（购买家具 → 飞入进度条） ==============
    this.container.sortableChildren = true;
    this._starFlyLayer = new PIXI.Container();
    this._starFlyLayer.zIndex = 8000;
    this._starFlyLayer.eventMode = 'none';
    this._starFlyLayer.interactiveChildren = true;
    this.container.addChild(this._starFlyLayer);

    this._levelUpPopup = new LevelUpPopup();
    this._levelUpPopup.zIndex = ShopScene._LEVEL_UP_OVERLAY_Z;
    const ov = OverlayManager.container;
    ov.addChild(this._levelUpPopup);
    this._updateAnnouncementPanel = new UpdateAnnouncementPanel();
    this._updateAnnouncementPanel.zIndex = 9400;
    ov.addChild(this._updateAnnouncementPanel);
    this._settingsPanel = new SettingsPanel({
      onOpenUpdateAnnouncement: () => {
        const data = UpdateAnnouncementManager.active;
        if (!data || !this._updateAnnouncementPanel) return;
        if (this._updateAnnouncementPanel.isOpen) {
          this._updateAnnouncementPanel.close(false);
        }
        requestAnimationFrame(() => {
          this._updateAnnouncementPanel?.open(data, null, { markSeenOnClose: false });
        });
      },
    });
    ov.addChild(this._settingsPanel);
    ov.sortChildren();

    // ============== 12. 绑定事件 ==============
    this._bindEvents();

    // 浏览模式：大房壳进店即全景显示
    this._applyBrowseViewScale();
  }

  // ─────────────────── 背景 ───────────────────

  private _buildBackground(w: number, h: number): void {
    const visible = Game.visibleBounds;
    w = visible.width;
    if (!this._backgroundLayer) {
      this._backgroundLayer = new PIXI.Container();
      this._backgroundLayer.zIndex = -1000;
      this.container.addChildAt(this._backgroundLayer, 0);
    } else {
      this._backgroundLayer.removeChildren().forEach(ch => ch.destroy({ children: true }));
    }
    this._backgroundLayer.position.set(visible.left, visible.top);

    // 默认使用草地外景；个别支线房可在 SceneRenovationProfile 指定专属外景底图。
    const profile = getSceneRenovationProfile(CurrencyManager.state.sceneId);
    const bgTex = TextureCache.get(profile.backgroundTexture ?? 'house_bg');
    if (bgTex) {
      const bgSprite = new PIXI.Sprite(bgTex);
      const bgScale = Math.max(w / bgTex.width, h / bgTex.height);
      bgSprite.scale.set(bgScale);
      bgSprite.anchor.set(0.5, 0.5);
      bgSprite.position.set(w / 2, h / 2);
      this._backgroundLayer.addChild(bgSprite);
      // 均匀薄提亮（无形状边缘），略压暗的贴图整体抬一档明度
      const lift = new PIXI.Graphics();
      lift.beginFill(0xFFFAF2, 0.045);
      lift.drawRect(0, 0, w, h * 0.88);
      lift.endFill();
      this._backgroundLayer.addChild(lift);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(C.BG_TOP);
      bg.drawRect(0, 0, w, h);
      bg.endFill();
      this._backgroundLayer.addChild(bg);
      const lower = new PIXI.Graphics();
      lower.beginFill(C.BG_BOTTOM, 0.45);
      lower.drawRect(0, h * 0.55, w, h * 0.45);
      lower.endFill();
      this._backgroundLayer.addChild(lower);
    }

    // 底部地面区域（略提亮）
    const ground = new PIXI.Graphics();
    ground.beginFill(0xE8DFD2, 0.42);
    ground.drawRect(0, h * 0.82, w, h * 0.18);
    ground.endFill();
    this._backgroundLayer.addChild(ground);

    // 自然环境光：模拟天光自上而下的漫反射，全宽水平带叠层，不用椭圆以免「舞台灯」感
    this._addSkyAmbientBands(w, h);
    // 外景夜空暮色 + 弯月 + 闪烁星点（置于房壳之后，仅夜晚渐显）
    this._dayNight?.attachBackgroundSky(this._backgroundLayer, w, h);
  }

  /** 水平分层环境光（无径向聚光），与等轴房间的「顶亮底稳」更一致 */
  private _addSkyAmbientBands(w: number, h: number): void {
    const g = new PIXI.Graphics();
    const maxY = h * 0.78;
    const bands = 9;
    for (let i = 0; i < bands; i++) {
      const y0 = (maxY * i) / bands;
      const y1 = (maxY * (i + 1)) / bands + 1;
      const falloff = 1 - i / (bands + 1);
      const a = 0.052 * falloff * falloff;
      g.beginFill(0xFFFCF8, a);
      g.drawRect(0, y0, w, y1 - y0);
      g.endFill();
    }
    // 极轻的暖色空气透视（仍无圆形），与 C.WARM_LIGHT 色温一致
    g.beginFill(C.WARM_LIGHT, 0.018);
    g.drawRect(0, 0, w, h * 0.35);
    g.endFill();
    (this._backgroundLayer ?? this.container).addChild(g);
  }

  // ─────────────────── 花店房间 ───────────────────

  private _buildRoom(w: number): void {
    const centerX = w / 2;
    const centerY = SHOP_ROOM_CANONICAL_CENTER_Y;

    // ---- 花店建筑底板：房间风格图 bg_room_*（TextureCache 键）----
    const bgKey = DecorationManager.getRoomBgTextureKey();
    const shopTex = this._getShopBuildingTexture(bgKey);
    this._shopBuildingSprite = new PIXI.Sprite(shopTex ?? PIXI.Texture.EMPTY);
    this._shopBuildingSprite.visible = !!shopTex;
    if (shopTex) {
      this._layoutShopBuildingSprite(w, centerX, centerY);
    }
    this._roomContainer.addChild(this._shopBuildingSprite);

    // ---- 从 RoomLayoutManager 渲染所有已放置的家具 ----
    this._renderFurnitureLayout();

    // ---- 店主角色（位置可由玩家在编辑模式自定义） ----
    const savedPos = RoomLayoutManager.ownerPos;
    const ownerX = savedPos?.x ?? (centerX + 140);
    const ownerY = savedPos?.y ?? (centerY + 120);
    this._drawShopOwner(ownerX, ownerY);

  }

  /** 按当前纹理尺寸缩放、定位建筑底板 */
  private _getShopBuildingTexture(bgKey: string): PIXI.Texture | null {
    const tex = TextureCache.get(bgKey);
    if (tex) return tex;
    // 只有花坊默认房型可以回退到 house_shop；其他房屋等待目标贴图，避免切换时闪成花坊。
    return CurrencyManager.state.sceneId === 'flower_shop' ? TextureCache.get('house_shop') : null;
  }

  private _layoutShopBuildingSprite(w: number, centerX: number, centerY: number): void {
    if (!this._shopBuildingSprite) return;
    const tex = this._shopBuildingSprite.texture;
    const sceneId = CurrencyManager.state.sceneId;
    const profile = getSceneRenovationProfile(sceneId);
    const roomScaleMultiplier = profile.buildingScaleMultiplier;
    const extraOffsetY = profile.buildingOffsetY ?? 0;
    const referenceRoomHeight = (844 / 390 * DESIGN_WIDTH) * 0.72;
    const shopScale = Math.min((w * 1.18) / tex.width, referenceRoomHeight / tex.height)
      * roomScaleMultiplier;
    this._shopBuildingSprite.scale.set(shopScale);
    this._shopBuildingSprite.anchor.set(0.5, 0.5);
    this._shopBuildingSprite.position.set(centerX, centerY + SHOP_BUILDING_ANCHOR_OFFSET_Y + extraOffsetY);
  }

  /** 切换房间风格后刷新建筑贴图 */
  private _refreshShopBuildingTexture = (): void => {
    if (!this._shopBuildingSprite) return;
    const w = DESIGN_WIDTH;
    const centerX = w / 2;
    const centerY = SHOP_ROOM_CANONICAL_CENTER_Y;
    const bgKey = DecorationManager.getRoomBgTextureKey();
    const tex = this._getShopBuildingTexture(bgKey);
    if (!tex) {
      this._shopBuildingSprite.visible = false;
      return;
    }
    this._shopBuildingSprite.visible = true;
    this._shopBuildingSprite.texture = tex;
    this._layoutShopBuildingSprite(w, centerX, centerY);
    this._refreshShopBuildingPanHitAreaIfNeeded();
  };

  /** 从 RoomLayoutManager 渲染家具布局 */
  private _renderFurnitureLayout(): void {
    // 移除旧家具（保留建筑底板、店主、桌面装饰）
    const toRemove: PIXI.DisplayObject[] = [];
    for (const child of this._roomContainer.children) {
      if ((child as any)._decoId) toRemove.push(child);
    }
    toRemove.forEach(c => {
      this._roomContainer.removeChild(c);
      c.destroy({ children: true });
    });

    // 启用排序
    this._roomContainer.sortableChildren = true;

    const layout = RoomLayoutManager.getLayout();
    const sprites: PIXI.Sprite[] = [];
    for (let pi = 0; pi < layout.length; pi++) {
      const placement = layout[pi];
      const sprite = this._createFurnitureSpriteFromPlacement(placement, pi);
      if (!sprite) continue;
      this._roomContainer.addChild(sprite);
      sprites.push(sprite);

      if (!this._isEditMode) {
        this._attachFurnitureBrowseDoubleTap(sprite, placement.instanceId, placement.decoId);
      }
    }

    this._applyTopSurfaceDepthBoost(sprites, layout);
    this._roomContainer.sortChildren();
    this._dayNight?.markLightsDirty();
  }

  /** 高大家电顶面可摆：按当前房间内立柜位置抬高小物排序脚点 */
  private _applyTopSurfaceDepthBoost(
    sprites: PIXI.Sprite[],
    layout: ReadonlyArray<FurniturePlacement>,
  ): void {
    const stackOrder = new Map<string, number>();
    for (let i = 0; i < layout.length; i++) {
      stackOrder.set(layout[i].instanceId, i);
    }
    const peers: DepthSortPeer[] = [];
    for (const sprite of sprites) {
      const decoId = (sprite as any)._decoId as string;
      const deco = DECO_MAP.get(decoId);
      if (!deco) continue;
      peers.push({
        decoId,
        x: sprite.x,
        y: sprite.y,
        deco,
        heightAboveFeet: Math.abs(sprite.height) * (sprite.anchor?.y ?? 0.8),
        halfWidth: Math.abs(sprite.width) * 0.5,
      });
    }
    for (const sprite of sprites) {
      const decoId = (sprite as any)._decoId as string;
      const instanceId = (sprite as any)._instanceId as string;
      const deco = DECO_MAP.get(decoId);
      const placement = layout.find((p) => p.instanceId === instanceId);
      if (!deco || !placement) continue;
      const peer = peers[sprites.indexOf(sprite)];
      const topBoost = getTopSurfaceFeetBoost(peer, peers);
      const stackTie = Math.min(stackOrder.get(instanceId) ?? 0, 999);
      sprite.zIndex = roomDepthZForPlacement(
        placement.y,
        placement.zLayer ?? 0,
        stackTie,
        deco,
        placement.depthManualBias,
        topBoost,
      );
    }
  }

  private _effectiveFurnitureDisplayScale(): number {
    return SHOP_FURNITURE_DISPLAY_SCALE_MULTIPLIER
      * getSceneFurnitureDisplayScaleMultiplier(CurrencyManager.state.sceneId);
  }

  private _effectiveOwnerDisplayScale(): number {
    return SHOP_OWNER_DISPLAY_SCALE_MULTIPLIER
      * getSceneOwnerDisplayScaleMultiplier(CurrencyManager.state.sceneId);
  }

  private _createFurnitureSpriteFromPlacement(placement: FurniturePlacement, stackIndex: number): PIXI.Sprite | null {
    const deco = DECO_MAP.get(placement.decoId);
    if (!deco) return null;
    const resolved = resolveFurnitureTexture(deco.id, deco.icon, placement);
    const texture = TextureCache.get(resolved.textureKey);
    if (!texture) return null;

    const sprite = new PIXI.Sprite(texture);
    const baseSize = SHOP_FURNITURE_TEX_BASE_PX;
    const s = Math.min(baseSize / texture.width, baseSize / texture.height)
      * placement.scale
      * this._effectiveFurnitureDisplayScale();
    sprite.scale.set(resolved.flipped ? -s : s, s);
    sprite.anchor.set(0.5, 0.8);
    sprite.position.set(placement.x, placement.y);
    const stackTie = Math.min(stackIndex, 999);
    sprite.zIndex = roomDepthZForPlacement(
      placement.y,
      placement.zLayer ?? 0,
      stackTie,
      deco,
      placement.depthManualBias,
    );
    (sprite as any)._decoId = placement.decoId;
    (sprite as any)._instanceId = placement.instanceId;
    return sprite;
  }

  /** 编辑模式下不能全量重建；只补回被资源刷新误删或晚加载缺失的家具 Sprite。 */
  private _ensureEditModeFurnitureSprites(): void {
    const layout = RoomLayoutManager.getLayout();
    for (let pi = 0; pi < layout.length; pi++) {
      const placement = layout[pi];
      const existing = FurnitureDragSystem.getSpriteByInstanceId(placement.instanceId);
      if (existing && existing.parent === this._roomContainer && !existing.destroyed) continue;
      const sprite = this._createFurnitureSpriteFromPlacement(placement, pi);
      if (!sprite) continue;
      this._roomContainer.addChild(sprite);
      FurnitureDragSystem.registerSprite(sprite, placement.instanceId, placement.decoId);
    }
    FurnitureDragSystem.sortByDepth();
  }

  /** 取消家具/店主的「待判定单击」定时器（进编辑或离场景时调用） */
  private _clearPendingDoubleTapStates(): void {
    if (this._furnitureBrowseTapTimer != null) {
      clearTimeout(this._furnitureBrowseTapTimer);
      this._furnitureBrowseTapTimer = null;
    }
    this._furnitureBrowsePendingInstanceId = null;
    this._clearOwnerPressTracking();
  }

  /** 非编辑模式：单击可交互家具切换形态；双击进入装修并选中该件 */
  private _attachFurnitureBrowseDoubleTap(sprite: PIXI.Sprite, instanceId: string, decoId: string): void {
    sprite.eventMode = 'static';
    sprite.cursor = 'pointer';
    const interactive = !!FURNITURE_RENDER_MAP.get(decoId)?.interaction;
    sprite.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      if (this._isEditMode) return;
      const owner = this._ownerContainer;
      if (!owner || owner.destroyed) return;
      const design = this._designPosFromFederated(e);
      const local = this._roomLocalFromDesign(design.x, design.y);
      if (!this._isRoomLocalOnOwnerHitArea(local.x, local.y)) {
        this._ownerStealFurnitureTap = false;
        return;
      }
      this._ownerStealFurnitureTap = true;
      this._onOwnerPointerDown(e, owner);
    });
    sprite.on('pointertap', () => {
      if (this._ownerStealFurnitureTap) {
        this._ownerStealFurnitureTap = false;
        return;
      }
      if (this._isEditMode) return;
      if (this._furnitureBrowseTapTimer != null) {
        clearTimeout(this._furnitureBrowseTapTimer);
        this._furnitureBrowseTapTimer = null;
        if (this._furnitureBrowsePendingInstanceId === instanceId) {
          this._furnitureBrowsePendingInstanceId = null;
          this._enterEditModeForFurniture(instanceId, decoId);
          return;
        }
      }
      if (interactive) {
        RoomLayoutManager.toggleFurnitureInteractionState(instanceId);
      }
      this._furnitureBrowsePendingInstanceId = instanceId;
      this._furnitureBrowseTapTimer = setTimeout(() => {
        this._furnitureBrowseTapTimer = null;
        this._furnitureBrowsePendingInstanceId = null;
      }, SHOP_DOUBLE_TAP_MS);
    });
  }

  private _enterEditModeForFurniture(instanceId: string, decoId: string): void {
    if (this._isEditMode) return;
    const deco = DECO_MAP.get(decoId);
    this._enterEditMode(deco ? { deco } : undefined);
    FurnitureDragSystem.select(instanceId);
  }

  private _designPosFromFederated(e: PIXI.FederatedPointerEvent): { x: number; y: number } {
    return Game.federatedToDesign(e);
  }

  private _roomLocalFromDesign(designX: number, designY: number): { x: number; y: number } {
    const c = this._roomContainer;
    const s = c.scale.x || 1;
    return {
      x: (designX - c.position.x) / s + c.pivot.x,
      y: (designY - c.position.y) / s + c.pivot.y,
    };
  }

  private _clientXYFromFederated(e: PIXI.FederatedPointerEvent): { x: number; y: number } {
    if (federatedHasBrowserClient(e) || Platform.isHuawei) {
      return federatedToClientPoint(e);
    }
    const g = this._designPosFromFederated(e);
    return Game.designToClient(g.x, g.y);
  }

  /** 结束店主拖拽/按下态，避免微信端丢失 pointerup 后一直半透明且占用手势 */
  private _resetOwnerDragState(): void {
    this._ownerDragging = false;
    this._clearOwnerPressTracking();
    const owner = this._ownerContainer;
    if (owner && !owner.destroyed) {
      owner.alpha = 1;
    }
    if (this._ownerSprite && !this._ownerSprite.destroyed) {
      this._ownerSprite.tint = 0xffffff;
    }
  }

  /** 切换装修模式时重置店主拖拽态（防半透明卡住）；装修/非装修均可拖店主 */
  private _applyOwnerEditModeInteraction(inEdit: boolean): void {
    if (!this._ownerContainer || this._ownerContainer.destroyed) return;
    this._resetOwnerDragState();
    this._ownerContainer.eventMode = 'static';
    this._ownerContainer.cursor = inEdit ? 'grab' : 'pointer';
    this._syncOwnerHitArea();
    this._ensureOwnerEditHitProxy();
    this._syncOwnerEditHitProxy();
    if (inEdit) {
      FurnitureDragSystem.setOwnerHitPrefer(
        (lx, ly) => this._isRoomLocalOnOwnerHitArea(lx, ly),
        (e) => {
          const owner = this._ownerContainer;
          if (!owner || owner.destroyed) return;
          FurnitureDragSystem.cancelActiveDrag();
          this._beginOwnerDrag(e, owner);
        },
      );
    } else {
      FurnitureDragSystem.setOwnerHitPrefer(null, null);
    }
    const proxy = this._ownerEditHitProxy;
    if (proxy && !proxy.destroyed) proxy.cursor = inEdit ? 'grab' : 'pointer';
  }

  /** room 本地坐标是否落在店主 hitArea（含编辑态代理） */
  private _isRoomLocalOnOwnerHitArea(roomLocalX: number, roomLocalY: number): boolean {
    const owner = this._ownerContainer;
    if (!owner || owner.destroyed || !owner.hitArea) return false;
    const ha = owner.hitArea;
    if (typeof (ha as PIXI.Rectangle).contains === 'function') {
      return (ha as PIXI.Rectangle).contains(roomLocalX - owner.x, roomLocalY - owner.y);
    }
    return false;
  }

  private _ensureOwnerEditHitProxy(): void {
    if (this._ownerEditHitProxy && !this._ownerEditHitProxy.destroyed) return;
    const proxy = new PIXI.Container();
    proxy.eventMode = 'static';
    proxy.cursor = 'pointer';
    proxy.zIndex = ShopScene.OWNER_EDIT_HIT_PROXY_Z;
    proxy.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      const owner = this._ownerContainer;
      if (!owner || owner.destroyed) return;
      this._onOwnerPointerDown(e, owner);
    });
    this._roomContainer.addChild(proxy);
    this._ownerEditHitProxy = proxy;
  }

  private _syncOwnerEditHitProxy(): void {
    const proxy = this._ownerEditHitProxy;
    const owner = this._ownerContainer;
    if (!proxy || proxy.destroyed || !owner || owner.destroyed) return;
    proxy.position.set(owner.x, owner.y);
    proxy.hitArea = owner.hitArea;
    proxy.zIndex = ShopScene.OWNER_EDIT_HIT_PROXY_Z;
    proxy.visible = true;
    proxy.eventMode = 'static';
  }

  private _beginOwnerDragFromClient(
    clientX: number,
    clientY: number,
    owner: PIXI.Container,
    pointerId?: number | null,
  ): void {
    // 若上次 pointerup 丢失导致卡住，新按下应能重新开拖，而不是直接 return
    if (this._ownerDragging) {
      this._resetOwnerDragState();
    }
    this._ownerDragging = true;
    if (pointerId != null) this._ownerPointerDownId = pointerId;
    const { x: designX, y: designY } = Game.clientToDesign(clientX, clientY);
    const local = this._roomLocalFromDesign(designX, designY);
    this._ownerDragOffset.x = owner.x - local.x;
    this._ownerDragOffset.y = owner.y - local.y;
    owner.alpha = 0.7;
  }

  private _beginOwnerDrag(e: PIXI.FederatedPointerEvent, owner: PIXI.Container): void {
    const { x, y } = this._clientXYFromFederated(e);
    this._beginOwnerDragFromClient(x, y, owner, e.pointerId);
  }

  private _clearOwnerPressTracking(): void {
    this._ownerPointerDownOwner = null;
    this._ownerPointerDownId = null;
    this._ownerPressStartClient = null;
    if (!this._ownerDragging && this._ownerSprite) {
      this._ownerSprite.tint = 0xffffff;
    }
  }

  /** 非编辑：按下店主，移动超过阈值则开始跟手拖动 */
  private _armOwnerPressForDragOrTap(e: PIXI.FederatedPointerEvent, owner: PIXI.Container): void {
    this._clearOwnerPressTracking();
    const { x: cx, y: cy } = this._clientXYFromFederated(e);
    this._ownerPressStartClient = { x: cx, y: cy };
    this._ownerPointerDownOwner = owner;
    this._ownerPointerDownId = e.pointerId;
  }

  private _ownerFullOpenTexKey(): string {
    const id = DressUpManager.getEquipped()?.id ?? 'outfit_default';
    return id === 'outfit_default' ? 'owner_full_default' : `owner_full_${id}`;
  }

  private _ownerFullBlinkTexKey(): string {
    const id = DressUpManager.getEquipped()?.id ?? 'outfit_default';
    return id === 'outfit_default' ? 'owner_full_default_blink' : `owner_full_${id}_blink`;
  }

  /** 按当前全身贴图尺寸更新点击热区（锚点在脚底；长裙/高冠时固定小圆会点不到上半身） */
  private _syncOwnerHitArea(): void {
    const owner = this._ownerContainer;
    const sp = this._ownerSprite;
    if (!owner || owner.destroyed || !sp || sp.destroyed) return;
    // Pixi Sprite.width/height 已含 scale，勿再乘 scale（否则热区≈视觉面积×scale，极易点空）
    const w = Math.max(Math.abs(sp.width), SHOP_OWNER_HIT_MIN_R * 2);
    const h = Math.max(Math.abs(sp.height), SHOP_OWNER_HIT_MIN_R * 2);
    if (w < 4 || h < 4) return;
    // 编辑态略放大热区，错层/缩放后更容易点到
    const padMul = this._isEditMode ? 1.4 : 1;
    const padX = Math.max(10, w * 0.08) * padMul;
    const padY = Math.max(8, h * 0.05) * padMul;
    owner.hitArea = new PIXI.Rectangle(-w / 2 - padX, -h - padY, w + padX * 2, h + padY * 2);
    this._syncOwnerEditHitProxy();
  }

  /** 按当前换装刷新花店店主全身贴图与缩放（含眨眼所用睁眼/闭眼键） */
  private _refreshShopOwnerOutfitTextures(): void {
    if (!this._ownerSprite) return;
    const openKey = this._ownerFullOpenTexKey();
    const blinkKey = this._ownerFullBlinkTexKey();
    const openTex = TextureCache.get(openKey) ?? TextureCache.get('owner_full_default');
    const blinkTex = TextureCache.get(blinkKey) ?? TextureCache.get('owner_full_default_blink');
    if (!openTex?.width) return;
    const useClosed = this._isBlinking && blinkTex?.width;
    this._ownerSprite.texture = useClosed ? blinkTex! : openTex;
    const outfitId = DressUpManager.getEquipped()?.id ?? 'outfit_default';
    const targetH = SHOP_OWNER_TARGET_H * getOwnerShopDisplayScale(outfitId) * this._effectiveOwnerDisplayScale();
    const scale = targetH / this._ownerSprite.texture.height;
    this._ownerSprite.scale.set(scale);
    this._syncOwnerHitArea();
  }

  /** 绘制店主形象 */
  private _drawShopOwner(cx: number, cy: number): void {
    const owner = new PIXI.Container();
    owner.position.set(cx, cy);
    this._ownerContainer = owner;

    const openKey = this._ownerFullOpenTexKey();
    const tex = TextureCache.get(openKey) ?? TextureCache.get('owner_full_default');
    if (tex) {
      this._ownerSprite = new PIXI.Sprite(tex);
      this._ownerSprite.anchor.set(0.5, 1);
      const outfitId = DressUpManager.getEquipped()?.id ?? 'outfit_default';
      const targetH = SHOP_OWNER_TARGET_H * getOwnerShopDisplayScale(outfitId) * this._effectiveOwnerDisplayScale();
      const scale = targetH / tex.height;
      this._ownerSprite.scale.set(scale);
      owner.addChild(this._ownerSprite);
      this._syncOwnerHitArea();
    }

    owner.zIndex = roomDepthZForOwner(cy);
    owner.eventMode = 'static';
    owner.cursor = 'pointer';
    if (!this._ownerSprite) {
      owner.hitArea = new PIXI.Circle(0, -44, SHOP_OWNER_HIT_MIN_R);
    }

    // 交互：装修模式按下即拖；非装修轻点对话、滑动超过阈值再拖
    if (this._ownerSprite) {
      this._ownerSprite.eventMode = 'none';
    }
    owner.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      this._onOwnerPointerDown(e, owner);
    });

    this._bindOwnerCanvasDrag();
    this._roomContainer.addChild(owner);
    this._ensureOwnerEditHitProxy();
    this._syncOwnerEditHitProxy();
    this._roomContainer.sortChildren();
  }

  /** 点在店主身上：装修中直接拖；平时先按下，滑动再拖，轻点才说话 */
  private _onOwnerPointerDown(e: PIXI.FederatedPointerEvent, owner: PIXI.Container): void {
    e.stopPropagation();
    if (this._isEditMode) {
      FurnitureDragSystem.cancelActiveDrag();
      this._beginOwnerDrag(e, owner);
      return;
    }
    this._armOwnerPressForDragOrTap(e, owner);
    if (this._ownerSprite && !this._ownerSprite.destroyed) {
      this._ownerSprite.tint = 0xe8f2ff;
    }
  }

  // ─────────────────── 装修进度条 ───────────────────

  /** 新手引导「选购家具」：镂空底栏「家具」圆钮（与地图/许愿同排） */
  _getTutorialDecoButtonSpotlightRect(): { x: number; y: number; w: number; h: number; r: number } | null {
    const entry = this._activityBtns.get('deco');
    const btn = entry?.container;
    if (!btn?.parent) return null;
    const iconR = WORLD_MAP_ICON_R;
    const hitR = iconR + 18;
    const pad = 12;
    const btnCX = btn.position.x;
    const btnCY = btn.position.y;
    return {
      x: Math.max(0, btnCX - hitR - pad),
      y: btnCY - hitR - pad,
      w: (hitR + pad) * 2,
      h: (hitR + pad) * 2,
      r: hitR,
    };
  }

  /** 新手引导「装修能升星」：镂空星星 + 进度条 + 右侧礼包预览钮 */
  _getTutorialStarProgressSpotlightRect(): { x: number; y: number; w: number; h: number; r: number } | null {
    if (!this._progressBarRoot?.parent) return null;
    const pad = 10;
    const leftExt = 50;
    const rightExt = 58;
    const topExt = 24;
    const bottomExt = 28;
    return {
      x: Math.round(this._progressBarRoot.x - leftExt - pad),
      y: Math.round(this._progressBarRoot.y - topExt - pad),
      w: Math.round(PROGRESS_BAR_W + leftExt + rightExt + pad * 2),
      h: Math.round(PROGRESS_BAR_H + topExt + bottomExt + pad * 2),
      r: 16,
    };
  }

  /** 新手引导「保存装修」：用托盘打开后的目标位置，不能读滑入动画中的 y。 */
  _getTutorialEditCompleteSpotlightRect(): { x: number; y: number; w: number; h: number; r: number } | null {
    if (!this._editCompletePill?.parent || !this._furnitureTray.visible) return null;
    return {
      ...furnitureTrayEditCompleteSpotlightRect(
        furnitureTrayOpenTopY(Game.logicHeight, Game.safeBottom),
      ),
      r: 28,
    };
  }

  /** 新手引导「回到合成」：始终读取当前返回钮实际位置。 */
  _getTutorialReturnButtonSpotlightRect(): { x: number; y: number; w: number; h: number; r: number } | null {
    if (!this._returnBtn?.parent) return null;
    const hitR = RETURN_BTN_SIZE / 2 + 12;
    const pad = 8;
    return {
      x: this._returnBtn.x - hitR - pad,
      y: this._returnBtn.y - hitR - pad,
      w: (hitR + pad) * 2,
      h: (hitR + pad) * 2,
      r: hitR,
    };
  }

  /**
   * 已经落在后墙上的新手家具，拖动手感像被墙卡住。
   * 引导出现时挪到室内空地，只做一次。
   */
  private _pullTutorialFurnitureOffBackWall(
    placement?: { x: number; y: number } | null,
  ): { x: number; y: number } | null {
    if (this._tutorialBackWallNudgeDone) {
      return RoomLayoutManager.getLayout()[0] ?? placement ?? null;
    }
    if (TutorialManager.currentStep !== TutorialStep.GUIDE_PLACE_FURNITURE) return placement ?? null;
    const layout = RoomLayoutManager.getLayout();
    const item = layout.find(p =>
      placement != null && Math.abs(p.x - placement.x) < 4 && Math.abs(p.y - placement.y) < 4,
    ) ?? layout[0];
    if (!item || item.y >= 760) {
      this._tutorialBackWallNudgeDone = true;
      return item ?? placement ?? null;
    }
    const bounds = RoomLayoutManager.bounds;
    const x = Math.max(bounds.minX + 36, Math.min(bounds.maxX - 36, FURNITURE_TRAY_SPAWN_ROOM_LOCAL.x));
    const y = Math.max(bounds.minY + 72, Math.min(bounds.maxY - 36, FURNITURE_TRAY_SPAWN_ROOM_LOCAL.y));
    RoomLayoutManager.moveFurniture(item.instanceId, x, y);
    const sprite = FurnitureDragSystem.getSpriteByInstanceId(item.instanceId);
    if (sprite) {
      sprite.position.set(item.x, item.y);
      FurnitureDragSystem.sortByDepth();
    }
    this._tutorialBackWallNudgeDone = true;
    return item;
  }

  /** 新手引导「调整家具」：将房间本地 bounds/点转换到场景设计坐标。 */
  _getTutorialFurniturePlacementGuide(
    placement?: { x: number; y: number } | null,
  ): {
    rect: { x: number; y: number; w: number; h: number; r: number };
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
  } {
    const livePlacement = this._pullTutorialFurnitureOffBackWall(placement);
    const bounds = RoomLayoutManager.bounds;
    const corners = [
      this._roomLocalToDesign(bounds.minX, bounds.minY),
      this._roomLocalToDesign(bounds.maxX, bounds.minY),
      this._roomLocalToDesign(bounds.minX, bounds.maxY),
      this._roomLocalToDesign(bounds.maxX, bounds.maxY),
    ];
    const xs = corners.map(p => p.x);
    const ys = corners.map(p => p.y);
    const rect = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
      r: 22,
    };

    const fromLocalX = livePlacement?.x ?? (bounds.minX + (bounds.maxX - bounds.minX) * 0.56);
    const fromLocalY = livePlacement?.y ?? (bounds.minY + (bounds.maxY - bounds.minY) * 0.54);
    const toLocalX = Math.max(bounds.minX + 40, Math.min(bounds.maxX - 40, fromLocalX + 160));
    const toLocalY = Math.max(bounds.minY + 80, Math.min(bounds.maxY - 40, fromLocalY + 20));
    const from = this._roomLocalToDesign(fromLocalX, fromLocalY);
    const to = this._roomLocalToDesign(toLocalX, toLocalY);

    return {
      rect,
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
    };
  }

  private _buildProgressBar(w: number): void {
    const y = Game.safeTop + TOP_BAR_HEIGHT + 16;
    const cx = w / 2;

    const barContainer = new PIXI.Container();
    this._progressBarRoot = barContainer;
    barContainer.position.set(cx - PROGRESS_BAR_W / 2, y);
    barContainer.zIndex = 7000;
    /**
     * 须用 `passive` 而非 `none`：Pixi 7 对 `eventMode==='none'` 会整枝剪掉子树，子节点（礼包热区）永不参与命中。
     * `passive` + interactiveChildren：条身各 Graphics/Text 仍为 none，点击会穿过落到下层；仅礼包等为 static 可点。
     */
    barContainer.eventMode = 'passive';
    barContainer.interactiveChildren = true;

    // 星星图标 + 下方等级文字（level，非累积 star）
    const starGroup = new PIXI.Container();
    starGroup.eventMode = 'none';
    starGroup.position.set(-22, PROGRESS_BAR_H / 2 - 2);
    this._progressStarGroup = starGroup;
    const starTex = TextureCache.get('icon_star');
    if (starTex) {
      const starSp = new PIXI.Sprite(starTex);
      starSp.anchor.set(0.5, 0.5);
      starSp.width = 36;
      starSp.height = 36;
      starSp.eventMode = 'none';
      starGroup.addChild(starSp);
    } else {
      const fb = new PIXI.Text('★', { fontSize: 28, fontFamily: FONT_FAMILY });
      fb.anchor.set(0.5, 0.5);
      fb.eventMode = 'none';
      starGroup.addChild(fb);
    }
    const lv0 = CurrencyManager.state.level;
    this._progressLevelText = new PIXI.Text(`Lv.${lv0}`, {
      fontSize: 16,
      fill: 0x7A4A1E,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0xFFFFFF,
      strokeThickness: 3.5,
    } as any);
    this._progressLevelText.anchor.set(0.5, 0);
    this._progressLevelText.position.set(0, 15);
    this._progressLevelText.eventMode = 'none';
    starGroup.addChild(this._progressLevelText);
    barContainer.addChild(starGroup);

    // 进度条背景
    this._progressBar = new PIXI.Graphics();
    this._progressBar.eventMode = 'none';
    this._progressBar.beginFill(C.PROGRESS_BG);
    this._progressBar.drawRoundedRect(0, 0, PROGRESS_BAR_W, PROGRESS_BAR_H, PROGRESS_BAR_H / 2);
    this._progressBar.endFill();
    this._progressBar.lineStyle(2, C.PROGRESS_BORDER);
    this._progressBar.drawRoundedRect(0, 0, PROGRESS_BAR_W, PROGRESS_BAR_H, PROGRESS_BAR_H / 2);
    barContainer.addChild(this._progressBar);

    // 进度条填充
    this._progressFill = new PIXI.Graphics();
    this._progressFill.eventMode = 'none';
    barContainer.addChild(this._progressFill);
    this._updateProgressBar();

    // 星级进度文字（累积星星 / 下一星级门槛）
    const star = CurrencyManager.state.star;
    const lv = CurrencyManager.state.level;
    const nextReq = getGlobalNextLevelStarRequired(lv);
    const label = `${star}/${nextReq}`;
    this._progressText = new PIXI.Text(label, {
      fontSize: 17, fill: COLORS.TEXT_DARK, fontFamily: FONT_FAMILY, fontWeight: 'bold',
      stroke: 0xFFFFFF, strokeThickness: 2,
    });
    this._progressText.anchor.set(0.5, 0.5);
    this._progressText.position.set(PROGRESS_BAR_W / 2, PROGRESS_BAR_H / 2);
    this._progressText.eventMode = 'none';
    barContainer.addChild(this._progressText);

    // 右端礼盒：点击预览「下一星级」礼包内容
    const giftTap = new PIXI.Container();
    giftTap.position.set(PROGRESS_BAR_W + 30, PROGRESS_BAR_H / 2);
    const giftHit = 54;
    giftTap.hitArea = new PIXI.Rectangle(-giftHit / 2, -giftHit / 2, giftHit, giftHit);
    giftTap.eventMode = 'static';
    giftTap.cursor = 'pointer';
    const giftTex = TextureCache.get('icon_gift');
    if (giftTex) {
      const giftSp = new PIXI.Sprite(giftTex);
      giftSp.anchor.set(0.5, 0.5);
      giftSp.width = 42;
      giftSp.height = 42;
      giftSp.eventMode = 'none';
      giftTap.addChild(giftSp);
    } else {
      const gift = new PIXI.Text('礼', { fontSize: 26, fontFamily: FONT_FAMILY, fill: COLORS.TEXT_DARK });
      gift.anchor.set(0.5, 0.5);
      gift.eventMode = 'none';
      giftTap.addChild(gift);
    }
    // 微信等环境 pointertap 常不触发；按下在礼包热区内再松手（区内或区外）都应打开，与 HTML Pointer 行为一致
    let giftPointerArmed = false;
    giftTap.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      giftPointerArmed = true;
    });
    const tryOpenGiftPreview = (e: PIXI.FederatedPointerEvent): void => {
      e.stopPropagation();
      if (!giftPointerArmed) return;
      giftPointerArmed = false;
      setTimeout(() => {
        if (SceneManager.current?.name !== 'shop') return;
        this._showNextStarGiftPreview();
      }, 40);
    };
    giftTap.on('pointerup', tryOpenGiftPreview);
    giftTap.on('pointerupoutside', tryOpenGiftPreview);
    giftTap.on('pointercancel', () => {
      giftPointerArmed = false;
    });
    barContainer.addChild(giftTap);

    this.container.addChild(barContainer);
  }

  private _updateProgressBar(): void {
    const ratio = LevelManager.starProgress;
    const star = CurrencyManager.state.star;
    const lv = CurrencyManager.state.level;
    const nextReq = getGlobalNextLevelStarRequired(lv);

    const prevStar = this._lastShopProgressStar;
    this._lastShopProgressStar = star;
    const starCountChanged =
      this._progressStarGroup != null && prevStar !== null && prevStar !== star;

    this._progressFill.clear();
    if (ratio > 0) {
      const fillW = Math.max(PROGRESS_BAR_H, PROGRESS_BAR_W * ratio);
      this._progressFill.beginFill(C.PROGRESS_FILL);
      this._progressFill.drawRoundedRect(0, 0, fillW, PROGRESS_BAR_H, PROGRESS_BAR_H / 2);
      this._progressFill.endFill();
    }

    if (this._progressText) {
      this._progressText.text = `${star}/${nextReq}`;
    }
    if (this._progressLevelText) {
      this._progressLevelText.text = `Lv.${lv}`;
    }

    if (starCountChanged) {
      this._flashProgressStarIcon();
    }
  }

  /** 高于 DecorationPanel(5000)，低于同 overlay 内升星弹窗等 */
  private static readonly _HUD_OVER_DECO_Z_PROGRESS = 5600;
  private static readonly _HUD_OVER_DECO_Z_STARFLY = 5610;
  /** 升星奖励：盖住装修面板与抬升的进度条，略低于 GM(9000) */
  private static readonly _LEVEL_UP_OVERLAY_Z = 8800;

  private _liftShopHudOverDecoBackdrop(): void {
    if (this._shopHudLiftedForDeco) return;
    if (!this._progressBarRoot || !this._starFlyLayer) return;
    if (this._progressBarRoot.parent !== this.container || this._starFlyLayer.parent !== this.container) {
      return;
    }

    const pIdx = this.container.getChildIndex(this._progressBarRoot);
    const sIdx = this.container.getChildIndex(this._starFlyLayer);
    this._shopHudSavedIndices = { progress: pIdx, star: sIdx };

    this.container.removeChild(this._progressBarRoot);
    this.container.removeChild(this._starFlyLayer);

    const ov = OverlayManager.container;
    this._progressBarRoot.zIndex = ShopScene._HUD_OVER_DECO_Z_PROGRESS;
    this._starFlyLayer.zIndex = ShopScene._HUD_OVER_DECO_Z_STARFLY;
    ov.addChild(this._progressBarRoot);
    ov.addChild(this._starFlyLayer);
    ov.sortChildren();

    this._shopHudLiftedForDeco = true;
    OverlayManager.bringToFront();
  }

  private _restoreShopHudAfterDecoPanel(): void {
    if (!this._shopHudLiftedForDeco) return;
    this._shopHudLiftedForDeco = false;
    const saved = this._shopHudSavedIndices;
    this._shopHudSavedIndices = null;

    const ov = OverlayManager.container;
    if (this._progressBarRoot.parent === ov) ov.removeChild(this._progressBarRoot);
    if (this._starFlyLayer.parent === ov) ov.removeChild(this._starFlyLayer);

    this._progressBarRoot.zIndex = 7000;
    this._starFlyLayer.zIndex = 8000;
    if (saved) {
      const moves = [
        { c: this._starFlyLayer, i: saved.star },
        { c: this._progressBarRoot, i: saved.progress },
      ].sort((a, b) => b.i - a.i);
      for (const { c, i } of moves) {
        const n = this.container.children.length;
        this.container.addChildAt(c, Math.min(i, n));
      }
    } else {
      this.container.addChild(this._progressBarRoot);
      this.container.addChild(this._starFlyLayer);
    }
    this.container.sortChildren();
  }

  private _setShopHudVisible(visible: boolean): void {
    if (this._topBar) this._topBar.visible = visible;
    if (this._progressBarRoot) this._progressBarRoot.visible = visible;
    if (this._starFlyLayer) this._starFlyLayer.visible = visible;
  }

  /** 点击进度条旁礼包：预览升至下一星级时的礼包（与实际升星发放一致） */
  private _showNextStarGiftPreview(): void {
    const preview = LevelManager.getNextStarLevelRewardPreview();
    if (!preview) {
      ToastMessage.show('暂无下一档礼包预览~');
      return;
    }
    const nextLv = CurrencyManager.state.level + 1;
    const payload = {
      huayuan: 0,
      stamina: preview.stamina,
      diamond: preview.diamond,
      rewardBoxItems: preview.rewardBoxItems,
      flowerSignTickets: preview.flowerSignTickets ?? 0,
    };
    const bannerTitle = `升至 ${nextLv}星 · 礼包预览`;
    if (!this._levelUpPopup) return;
    this._levelUpPopup.show(nextLv, payload, {
      previewOnly: true,
      bannerTitle,
    });
    OverlayManager.bringToFront();
    this._levelUpPopup.parent?.sortChildren();
  }

  /** 家具购买后：星星从全局坐标飞入进度条左侧星标 */
  private _playStarFlyFromGlobal(globalX: number, globalY: number, amount: number): void {
    if (!this._starFlyLayer || !this._progressBarRoot) return;
    playShopDecorationStarFly({
      flyLayer: this._starFlyLayer,
      startGlobalX: globalX,
      startGlobalY: globalY,
      targetLocalX: this._progressBarRoot.x - 22,
      targetLocalY: this._progressBarRoot.y + PROGRESS_BAR_H / 2,
      amount,
      onComplete: () => EventBus.emit('decoration:shopStarFlyComplete'),
    });
  }

  /** 累积星星数值变化时：左侧星标闪动 + 放大回弹（连续触发先取消，避免 scale 叠乘） */
  private _flashProgressStarIcon(): void {
    const g = this._progressStarGroup;
    if (!g) return;
    TweenManager.cancelTarget(g);
    TweenManager.cancelTarget(g.scale);
    const base = 1;
    g.scale.set(base, base);
    g.alpha = 1;
    TweenManager.to({
      target: g.scale,
      props: { x: base * 1.26, y: base * 1.26 },
      duration: 0.11,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: g.scale,
          props: { x: base, y: base },
          duration: 0.26,
          ease: Ease.easeOutBounce,
        });
      },
    });
    TweenManager.to({
      target: g,
      props: { alpha: 0.72 },
      duration: 0.07,
      ease: Ease.easeOutQuad,
      onComplete: () => {
        TweenManager.to({
          target: g,
          props: { alpha: 1 },
          duration: 0.12,
          ease: Ease.easeOutQuad,
        });
      },
    });
  }

  // ─────────────────── 昼夜切换按钮（左上进度条旁，浏览与装修态均可用） ───────────────────

  private _buildDayNightToggleBtn(): void {
    const btn = new PIXI.Container();
    btn.zIndex = 7100;
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-59, -28, 118, 56);

    const bg = new PIXI.Graphics();
    btn.addChild(bg);

    const icon = new PIXI.Graphics();
    icon.position.set(-26, 0);
    btn.addChild(icon);

    const label = new PIXI.Text('白天', {
      fontSize: 18,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      fill: 0x6B4423,
    });
    label.anchor.set(0.5, 0.5);
    label.position.set(16, 0);
    btn.addChild(label);

    this._dayNightBtn = btn;
    this._dayNightBtnBg = bg;
    this._dayNightBtnIcon = icon;
    this._dayNightBtnLabel = label;

    btn.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      TweenManager.cancelTarget(btn.scale);
      btn.scale.set(0.88);
      TweenManager.to({
        target: btn.scale,
        props: { x: 1, y: 1 },
        duration: 0.24,
        ease: Ease.easeOutBack,
      });
      if (!this._dayNight) return;
      const next = this._dayNight.toggle();
      this._refreshDayNightToggleBtnVisual(true);
      if (next === 'night') {
        if (this._dayNight.activeLightCount > 0) {
          ToastMessage.show('已切换为星夜模式 ✨');
        } else {
          ToastMessage.show('已切换为星夜模式，摆放或点亮灯具更温馨哦~');
        }
      } else {
        ToastMessage.show('已切换为白天模式 ☀️');
      }
    });

    this._layoutDayNightToggleBtn();
    this._refreshDayNightToggleBtnVisual();
    this.container.addChild(btn);
  }

  private _layoutDayNightToggleBtn(): void {
    if (!this._dayNightBtn) return;
    const cx = 68;
    const cy = this._isEditMode
      ? Game.safeTop + 56
      : Game.safeTop + TOP_BAR_HEIGHT + 16 + PROGRESS_BAR_H / 2;
    this._dayNightBtn.position.set(cx, cy);
  }

  /** 美术版开关贴图是否全部就绪（主包，启动即有；未就绪时回退程序绘制胶囊） */
  private _ensureDayNightArt(): boolean {
    if (this._dayNightArt) return true;
    const btn = this._dayNightBtn;
    const tDay = TextureCache.get('daynight_track_day');
    const tNight = TextureCache.get('daynight_track_night');
    const kSun = TextureCache.get('daynight_knob_sun');
    const kMoon = TextureCache.get('daynight_knob_moon');
    if (!btn || !tDay?.width || !tNight?.width || !kSun?.width || !kMoon?.width) return false;

    const TW = 108;
    const TH = Math.round((TW * tDay.height) / tDay.width);
    const KS = Math.round(TH * 1.12);
    const root = new PIXI.Container();
    const mkTrack = (tex: PIXI.Texture): PIXI.Sprite => {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = TW;
      sp.height = TH;
      root.addChild(sp);
      return sp;
    };
    const trackDay = mkTrack(tDay);
    const trackNight = mkTrack(tNight);
    const knob = new PIXI.Container();
    root.addChild(knob);
    const mkKnob = (tex: PIXI.Texture): PIXI.Sprite => {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = KS;
      sp.height = KS;
      knob.addChild(sp);
      return sp;
    };
    const sun = mkKnob(kSun);
    const moon = mkKnob(kMoon);
    const inset = TH / 2 - 1;
    this._dayNightArt = {
      root, trackDay, trackNight, knob, sun, moon,
      knobXDay: -TW / 2 + inset,
      knobXNight: TW / 2 - inset,
    };
    btn.addChild(root);
    btn.hitArea = new PIXI.Rectangle(-TW / 2 - 8, -KS / 2 - 6, TW + 16, KS + 12);
    // 美术版不再显示程序绘制胶囊与文字
    if (this._dayNightBtnBg) this._dayNightBtnBg.visible = false;
    if (this._dayNightBtnIcon) this._dayNightBtnIcon.visible = false;
    if (this._dayNightBtnLabel) this._dayNightBtnLabel.visible = false;
    return true;
  }

  private _refreshDayNightToggleBtnVisual(animate = false): void {
    if (this._dayNight && this._ensureDayNightArt()) {
      const art = this._dayNightArt!;
      const isNight = this._dayNight.isNight;
      const toX = isNight ? art.knobXNight : art.knobXDay;
      const targets = [art.knob, art.trackDay, art.trackNight, art.sun, art.moon];
      for (const t of targets) TweenManager.cancelTarget(t);
      if (!animate) {
        art.knob.x = toX;
        art.knob.rotation = 0;
        art.trackDay.alpha = isNight ? 0 : 1;
        art.trackNight.alpha = isNight ? 1 : 0;
        art.sun.alpha = isNight ? 0 : 1;
        art.moon.alpha = isNight ? 1 : 0;
        return;
      }
      const dur = 0.36;
      // 旋钮滚动：平移 + 自转一圈（向右顺时针、向左逆时针）
      art.knob.rotation = 0;
      TweenManager.to({
        target: art.knob,
        props: { x: toX, rotation: isNight ? Math.PI * 2 : -Math.PI * 2 },
        duration: dur,
        ease: Ease.easeOutBack,
        onComplete: () => { art.knob.rotation = 0; },
      });
      TweenManager.to({ target: art.trackDay, props: { alpha: isNight ? 0 : 1 }, duration: dur, ease: Ease.easeInOutQuad });
      TweenManager.to({ target: art.trackNight, props: { alpha: isNight ? 1 : 0 }, duration: dur, ease: Ease.easeInOutQuad });
      TweenManager.to({ target: art.sun, props: { alpha: isNight ? 0 : 1 }, duration: dur * 0.8, ease: Ease.easeInOutQuad });
      TweenManager.to({ target: art.moon, props: { alpha: isNight ? 1 : 0 }, duration: dur * 0.8, ease: Ease.easeInOutQuad });
      return;
    }
    this._refreshDayNightToggleBtnLegacy();
  }

  private _refreshDayNightToggleBtnLegacy(): void {
    const bg = this._dayNightBtnBg;
    const icon = this._dayNightBtnIcon;
    const label = this._dayNightBtnLabel;
    if (!bg || !icon || !label || !this._dayNight) return;

    const isNight = this._dayNight.isNight;
    const w = 102;
    const h = 40;
    const r = h / 2;

    bg.clear();
    // 轻阴影
    bg.beginFill(isNight ? 0x0B102E : 0x7A532E, 0.20);
    bg.drawRoundedRect(-w / 2, -h / 2 + 2.5, w, h, r);
    bg.endFill();
    // 主胶囊底板
    bg.beginFill(isNight ? 0x263166 : 0xFFF8E7, 0.94);
    bg.lineStyle(2.2, isNight ? 0xFFD98A : 0xE5B567, 0.95);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, r);
    bg.endFill();
    // 顶部细高光
    bg.lineStyle(0);
    bg.beginFill(0xFFFFFF, isNight ? 0.14 : 0.45);
    bg.drawRoundedRect(-w / 2 + 8, -h / 2 + 3, w - 16, 10, 5);
    bg.endFill();

    icon.clear();
    if (isNight) {
      // 金色弯月 + 两颗微星
      icon.beginFill(0xFFE58F, 0.25);
      icon.drawCircle(0, 0, 12.5);
      icon.endFill();
      icon.beginFill(0xFFE58F, 1);
      icon.drawCircle(-1, 0, 8.2);
      icon.endFill();
      icon.beginFill(0x263166, 1);
      icon.drawCircle(2.8, -2.2, 6.8);
      icon.endFill();
      // 小星点
      icon.beginFill(0xFFF6D6, 0.95);
      icon.drawCircle(8.5, -5.5, 1.8);
      icon.drawCircle(9.5, 4.5, 1.3);
      icon.endFill();
    } else {
      // 暖阳 + 八道光芒
      icon.beginFill(0xFFD55A, 0.28);
      icon.drawCircle(0, 0, 13);
      icon.endFill();
      icon.lineStyle(2.1, 0xF59E0B, 0.95);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        icon.moveTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
        icon.lineTo(Math.cos(a) * 11.8, Math.sin(a) * 11.8);
      }
      icon.lineStyle(0);
      icon.beginFill(0xFFB72B, 1);
      icon.drawCircle(0, 0, 6.5);
      icon.endFill();
      icon.beginFill(0xFFF3B0, 0.75);
      icon.drawCircle(-1.8, -1.8, 2.3);
      icon.endFill();
    }

    label.text = isNight ? '星夜' : '白天';
    label.style.fill = isNight ? 0xFFF4D2 : 0x6B4423;
  }

  // ─────────────────── 左上角按钮（图鉴） ───────────────────

  private _buildLeftTopButtons(): void {
    const btnW = 84;
    const btnH = 84;
    const gap = 10;
    const startY = Game.safeTop + TOP_BAR_HEIGHT + PROGRESS_BAR_H + 66 + btnH / 2;
    const cx = btnW / 2 + 14;

    for (let i = 0; i < LEFT_TOP_BUTTONS.length; i++) {
      const def = LEFT_TOP_BUTTONS[i];
      const y = startY + i * (btnH + gap);
      const btn = this._createSideButton(def, cx, y, btnW, btnH);
      this.container.addChild(btn.container);
      this._activityBtns.set(def.id, btn);

      // 友谊卡：未达开放星级也展示入口，点击提示开放等级。
      if (def.id === 'affinity_codex') {
        this._syncAffinityCodexButtonVisibility();
      }
      if (def.id === 'game_club') {
        btn.container.visible = GameClubManager.isEntryVisible;
      }
    }
    this._updateRedDots();
  }

  /** 左侧「友谊卡」入口始终显示；未开放时显示锁态并点击提示开放等级。 */
  private _syncAffinityCodexButtonVisibility(): void {
    const entry = this._activityBtns.get('affinity_codex');
    if (!entry) return;
    const unlocked = AffinityManager.isCardSystemUnlocked();
    entry.container.visible = true;
    entry.container.eventMode = 'static';
    entry.container.alpha = 1;
    this._setFeatureLockBadge(entry.container, !unlocked, 'affinity_codex_lock');
  }

  /** 底栏「工坊」：未达开放等级时显示锁标，点击提示等级。 */
  private _syncFurnitureWorkshopButtonVisibility(): void {
    if (!this._activityBtns) return;
    const entry = this._activityBtns.get('workshop');
    if (!entry) return;
    const unlocked = CurrencyManager.state.level >= FURNITURE_WORKSHOP_UNLOCK_LEVEL;
    entry.container.visible = true;
    entry.container.eventMode = 'static';
    entry.container.alpha = 1;
    this._setFeatureLockBadge(entry.container, !unlocked, 'furniture_workshop_lock');
    this._syncFurnitureWorkshopNewLaunchBadge(entry.container);
    entry.redDot.visible = unlocked && FurnitureWorkshopManager.hasAffordableShopSaleBlueprints();
  }

  /** 工坊图标左上角「新上线」横幅（始终显示，未解锁时点击仍提示等级） */
  private _syncFurnitureWorkshopNewLaunchBadge(container: PIXI.Container): void {
    const existing = container.children.find(c => c.name === FURNITURE_WORKSHOP_NEW_LAUNCH_BADGE_NAME) as PIXI.Container | undefined;
    const badge = existing ?? this._createWorkshopNewLaunchBadge(container);
    badge.visible = true;
    if (container.sortableChildren) container.sortChildren();
  }

  private _createWorkshopNewLaunchBadge(container: PIXI.Container): PIXI.Container {
    const iconR = WORLD_MAP_ICON_R;
    const promo = new PIXI.Container();
    promo.name = FURNITURE_WORKSHOP_NEW_LAUNCH_BADGE_NAME;
    promo.eventMode = 'none';
    promo.zIndex = 20;
    promo.position.set(-iconR + 10, -iconR - 2);
    promo.rotation = -0.12;

    const w = 66;
    const h = 26;
    const bg = new PIXI.Graphics();
    bg.lineStyle(2.5, 0xffffff, 0.98);
    bg.beginFill(0xff3d00, 0.98);
    bg.drawRoundedRect(0, -h, w, h, 11);
    bg.endFill();
    bg.lineStyle(1.5, 0xb71c1c, 0.55);
    bg.drawRoundedRect(0, -h, w, h, 11);
    promo.addChild(bg);

    const shine = new PIXI.Graphics();
    shine.beginFill(0xffab91, 0.42);
    shine.drawRoundedRect(3, -h + 3, w - 6, Math.round(h * 0.42), 8);
    shine.endFill();
    promo.addChild(shine);

    const label = new PIXI.Text('新上线', {
      fontSize: 14,
      fill: 0xffffff,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0xc62828,
      strokeThickness: 2.5,
    });
    label.anchor.set(0.5);
    label.position.set(w / 2, -h / 2);
    promo.addChild(label);

    container.sortableChildren = true;
    container.addChild(promo);
    const pulsePromo = (): void => {
      if (!promo.visible || !promo.parent) return;
      TweenManager.cancelTarget(promo.scale);
      promo.scale.set(1, 1);
      TweenManager.to({
        target: promo.scale,
        props: { x: 1.08, y: 1.08 },
        duration: 0.75,
        ease: Ease.easeInOutQuad,
        onComplete: () => {
          TweenManager.to({
            target: promo.scale,
            props: { x: 1, y: 1 },
            duration: 0.75,
            ease: Ease.easeInOutQuad,
            onComplete: pulsePromo,
          });
        },
      });
    };
    pulsePromo();
    return promo;
  }

  private _setFeatureLockBadge(container: PIXI.Container, locked: boolean, badgeName: string): void {
    const existing = container.children.find(child => child.name === badgeName);
    if (!locked) {
      if (existing) {
        container.removeChild(existing);
        existing.destroy({ children: true });
      }
      return;
    }
    if (existing) return;

    const badge = new PIXI.Container();
    badge.name = badgeName;
    badge.eventMode = 'none';
    badge.position.set(28, -26);

    const lock = new PIXI.Text('🔒', {
      fontSize: 22,
      fontFamily: FONT_FAMILY,
      stroke: 0xFFFFFF,
      strokeThickness: 2,
    });
    lock.anchor.set(0.5);
    badge.addChild(lock);

    container.addChild(badge);
  }

  private _refreshActivityButtonTextures(): void {
    for (const def of LEFT_TOP_BUTTONS) {
      const btn = this._activityBtns.get(def.id);
      if (btn) this._refreshSideButtonIcon(btn.container, def, 84, 84);
    }
    for (const def of RIGHT_BUTTONS) {
      const btn = this._activityBtns.get(def.id);
      if (btn) this._refreshSideButtonIcon(btn.container, def, 84, 84);
    }
    for (const def of DECO_PAIR_BUTTONS) {
      const btn = this._activityBtns.get(def.id);
      if (btn) this._refreshBareIconButtonIcon(btn.container, def, WORLD_MAP_ICON_R);
    }
  }

  private _refreshSideButtonIcon(
    container: PIXI.Container,
    def: SideBtnDef,
    btnW: number,
    btnH: number,
  ): void {
    if (!def.texKey) return;
    const tex = TextureCache.get(def.texKey);
    if (!tex?.width) return;
    const old = container.children[1];
    if (old instanceof PIXI.Sprite && old.texture === tex) return;

    const halfH = btnH / 2;
    const iconSize = btnW * 0.72;
    const iconCY = -halfH * 0.15;
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = iconSize;
    sp.height = iconSize;
    sp.position.set(0, iconCY);
    container.addChildAt(sp, 1);
    if (old) {
      container.removeChild(old);
      old.destroy({ children: true });
    }
  }

  private _refreshBareIconButtonIcon(container: PIXI.Container, def: SideBtnDef, iconR: number): void {
    if (!def.texKey) return;
    const tex = TextureCache.get(def.texKey);
    if (!tex?.width) return;
    const old = container.children[0];
    if (old instanceof PIXI.Sprite && old.texture === tex) return;

    const iconSize = iconR * 2;
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = iconSize;
    sp.height = iconSize;
    container.addChildAt(sp, 0);
    if (old) {
      container.removeChild(old);
      old.destroy({ children: true });
    }
  }

  // ─────────────────── 底栏左排：家具 / 工坊 / 装扮 ───────────────────

  private _buildDecoPairBtns(): void {
    if (!this._worldMapBtn) return;

    const iconR = WORLD_MAP_ICON_R;
    const stepX = WISHING_TO_WORLDMAP_GAP_X;
    const rowY = this._worldMapBtn.position.y;
    const startX = iconR + 14;

    for (let i = 0; i < DECO_PAIR_BUTTONS.length; i++) {
      const def = DECO_PAIR_BUTTONS[i];
      const cx = startX + i * stepX;
      const btn = this._createBareIconBtn(def, cx, rowY, iconR);
      this.container.addChild(btn.container);
      this._activityBtns.set(def.id, btn);
    }
    this._syncFurnitureWorkshopButtonVisibility();
  }

  private _buildMiscDrawer(): void {
    if (!ENABLE_SHOP_MISC_DRAWER) return;

    const root = new PIXI.Container();
    const drawerY = Game.logicHeight - MISC_DRAWER_Y_FROM_BOTTOM;

    const tab = new PIXI.Container();
    tab.position.set(18, drawerY);

    const tabShadow = new PIXI.Graphics();
    tabShadow.beginFill(0x7f6755, 0.18);
    tabShadow.drawRoundedRect(2, 3, MISC_DRAWER_TAB_W, MISC_DRAWER_TAB_H, 12);
    tabShadow.endFill();
    tab.addChild(tabShadow);

    const tabBg = new PIXI.Graphics();
    tabBg.beginFill(0xfffbf3, 0.84);
    tabBg.drawRoundedRect(0, 0, MISC_DRAWER_TAB_W, MISC_DRAWER_TAB_H, 12);
    tabBg.endFill();
    tabBg.lineStyle(2, 0xf0d4ab, 0.95);
    tabBg.drawRoundedRect(0, 0, MISC_DRAWER_TAB_W, MISC_DRAWER_TAB_H, 12);
    tab.addChild(tabBg);

    this._miscDrawerArrow = new PIXI.Graphics();
    this._miscDrawerArrow.lineStyle(3.2, 0x9b7653, 0.95, 0.5);
    this._miscDrawerArrow.moveTo(-3, -7);
    this._miscDrawerArrow.lineTo(5, 0);
    this._miscDrawerArrow.lineTo(-3, 7);
    this._miscDrawerArrow.position.set(MISC_DRAWER_TAB_W / 2 + 1, MISC_DRAWER_TAB_H / 2);
    tab.addChild(this._miscDrawerArrow);

    tab.eventMode = 'static';
    tab.cursor = 'pointer';
    tab.hitArea = new PIXI.Rectangle(-6, -6, MISC_DRAWER_TAB_W + 12, MISC_DRAWER_TAB_H + 12);
    tab.on('pointerdown', () => {
      TweenManager.cancelTarget(tab.scale);
      tab.scale.set(0.92);
      TweenManager.to({
        target: tab.scale,
        props: { x: 1, y: 1 },
        duration: 0.2,
        ease: Ease.easeOutBack,
      });
      this._toggleMiscDrawer();
    });

    const panel = new PIXI.Container();
    panel.position.set(54, drawerY - 1);
    panel.visible = false;
    panel.alpha = 0;
    panel.scale.set(0.94, 1);

    const panelW = MISC_DRAWER_PANEL_SIDE_PAD * 2
      + MISC_DRAWER_BUTTONS.length * MISC_DRAWER_ITEM_W
      + Math.max(0, MISC_DRAWER_BUTTONS.length - 1) * MISC_DRAWER_ITEM_GAP;

    const panelShadow = new PIXI.Graphics();
    panelShadow.beginFill(0x7f6755, 0.16);
    panelShadow.drawRoundedRect(2, 3, panelW, MISC_DRAWER_PANEL_H, 22);
    panelShadow.endFill();
    panel.addChild(panelShadow);

    const panelBg = new PIXI.Graphics();
    panelBg.beginFill(0xfffbf3, 0.78);
    panelBg.drawRoundedRect(0, 0, panelW, MISC_DRAWER_PANEL_H, 22);
    panelBg.endFill();
    panelBg.lineStyle(2, 0xf2d6aa, 0.95);
    panelBg.drawRoundedRect(0, 0, panelW, MISC_DRAWER_PANEL_H, 22);
    panel.addChild(panelBg);

    this._miscDrawerButtons.clear();
    for (let i = 0; i < MISC_DRAWER_BUTTONS.length; i++) {
      const def = MISC_DRAWER_BUTTONS[i];
      const cx = MISC_DRAWER_PANEL_SIDE_PAD + i * (MISC_DRAWER_ITEM_W + MISC_DRAWER_ITEM_GAP) + MISC_DRAWER_ITEM_W / 2;
      const btn = this._createMiscDrawerButton(def, cx, MISC_DRAWER_PANEL_H / 2);
      panel.addChild(btn);
      this._miscDrawerButtons.set(def.id, btn);
    }

    root.addChild(panel);
    root.addChild(tab);
    this.container.addChild(root);

    this._miscDrawerRoot = root;
    this._miscDrawerTab = tab;
    this._miscDrawerPanel = panel;
  }

  private _createMiscDrawerButton(def: MiscDrawerBtnDef, cx: number, cy: number): PIXI.Container {
    const btn = new PIXI.Container();
    btn.position.set(cx, cy);

    const cardW = 64;
    const cardH = 58;
    const iconR = 18;

    const hoverBg = new PIXI.Graphics();
    hoverBg.beginFill(0xffffff, 0.12);
    hoverBg.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 18);
    hoverBg.endFill();
    btn.addChild(hoverBg);

    const iconBg = new PIXI.Graphics();
    iconBg.beginFill(def.fill, 1);
    iconBg.drawCircle(0, -7, iconR + 3);
    iconBg.endFill();
    iconBg.lineStyle(2.5, def.stroke, 0.95);
    iconBg.drawCircle(0, -7, iconR + 3);
    iconBg.beginFill(0xffffff, 0.18);
    iconBg.drawCircle(-6, -13, iconR - 6);
    iconBg.endFill();
    btn.addChild(iconBg);

    const icon = new PIXI.Text(def.shortLabel, {
      fontSize: 20,
      fill: 0xffffff,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: def.stroke,
      strokeThickness: 2.5,
    });
    icon.anchor.set(0.5);
    icon.position.set(0, -7);
    btn.addChild(icon);

    const label = new PIXI.Text(def.label, {
      fontSize: 13,
      fill: 0x7b6250,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
    });
    label.anchor.set(0.5);
    label.position.set(0, 18);
    btn.addChild(label);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.RoundedRectangle(-cardW / 2, -cardH / 2, cardW, cardH, 18);
    btn.on('pointerdown', () => {
      TweenManager.cancelTarget(btn.scale);
      btn.scale.set(0.9);
      TweenManager.to({
        target: btn.scale,
        props: { x: 1, y: 1 },
        duration: 0.22,
        ease: Ease.easeOutBack,
      });
      this._handleMiscDrawerButtonTap(def.id);
    });

    return btn;
  }

  private _toggleMiscDrawer(nextExpanded = !this._miscDrawerExpanded): void {
    if (!this._miscDrawerPanel || !this._miscDrawerArrow) return;
    if (nextExpanded === this._miscDrawerExpanded && this._miscDrawerPanel.visible === nextExpanded) return;

    this._miscDrawerExpanded = nextExpanded;
    const panel = this._miscDrawerPanel;
    const arrow = this._miscDrawerArrow;

    TweenManager.cancelTarget(panel);
    TweenManager.cancelTarget(panel.scale);
    TweenManager.cancelTarget(arrow);

    if (nextExpanded) {
      panel.visible = true;
      panel.eventMode = 'passive';
      TweenManager.to({
        target: panel,
        props: { alpha: 1 },
        duration: 0.18,
        ease: Ease.easeOutQuad,
      });
      TweenManager.to({
        target: panel.scale,
        props: { x: 1, y: 1 },
        duration: 0.22,
        ease: Ease.easeOutBack,
        onComplete: () => this._syncGameClubNativeButton(),
      });
    } else {
      this._hideGameClubNativeButton();
      panel.eventMode = 'none';
      TweenManager.to({
        target: panel,
        props: { alpha: 0 },
        duration: 0.16,
        ease: Ease.easeOutQuad,
        onComplete: () => {
          if (!this._miscDrawerExpanded && this._miscDrawerPanel) {
            this._miscDrawerPanel.visible = false;
          }
        },
      });
      TweenManager.to({
        target: panel.scale,
        props: { x: 0.94, y: 1 },
        duration: 0.16,
        ease: Ease.easeOutQuad,
      });
    }

    TweenManager.to({
      target: arrow,
      props: { rotation: nextExpanded ? Math.PI : 0 },
      duration: 0.2,
      ease: Ease.easeOutQuad,
    });
  }

  private _handleMiscDrawerButtonTap(id: string): void {
    if (id === 'invite_friend') {
      SocialManager.shareShop();
      ToastMessage.show('已打开分享邀请');
      return;
    }

    if (id === 'settings') {
      this._toggleMiscDrawer(false);
      this._settingsPanel?.show();
      return;
    }

    if (id !== 'game_club') return;

    if (Platform.isWechat && this._gameClubNativeBtn) {
      return;
    }
    ToastMessage.show(Platform.isWechat ? '当前环境暂不支持打开游戏圈' : '游戏圈仅支持微信小游戏');
  }

  private _syncGameClubCanvasButtonInteractivity(nativeVisible: boolean): void {
    const target = this._miscDrawerButtons.get('game_club');
    if (!target) return;
    // 微信真机上由原生 GameClubButton 接管点击；Canvas 视觉层不能再吞事件。
    target.eventMode = Platform.isWechat && nativeVisible ? 'none' : 'static';
    target.cursor = Platform.isWechat && nativeVisible ? 'default' : 'pointer';
  }

  private _getGameClubNativeRectPx(): { left: number; top: number; width: number; height: number } | null {
    const target = this._miscDrawerButtons.get('game_club');
    if (!target) return null;
    const lb = target.getLocalBounds();
    const topLeft = target.toGlobal(new PIXI.Point(lb.x, lb.y));
    const bottomRight = target.toGlobal(new PIXI.Point(lb.x + lb.width, lb.y + lb.height));
    const left = topLeft.x / Game.dpr;
    const top = topLeft.y / Game.dpr;
    const width = (bottomRight.x - topLeft.x) / Game.dpr;
    const height = (bottomRight.y - topLeft.y) / Game.dpr;
    return {
      left: Math.round(left),
      top: Math.round(top),
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }

  private _ensureGameClubNativeButton(): void {
    if (!ENABLE_SHOP_MISC_DRAWER) return;
    if (this._gameClubNativeBtn || !Platform.isWechat) return;
    const rect = this._getGameClubNativeRectPx();
    if (!rect) return;

    const btn = Platform.createGameClubButton({
      type: 'text',
      text: '',
      style: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        backgroundColor: 'rgba(0,0,0,0.01)',
        color: 'rgba(0,0,0,0)',
        borderColor: 'rgba(0,0,0,0)',
        borderWidth: 0,
        borderRadius: Math.round(rect.height / 2),
        lineHeight: rect.height,
        fontSize: 1,
      },
    });
    if (!btn) return;
    try { btn.hide?.(); } catch (_) {}
    this._gameClubNativeBtn = btn;
  }

  private _hideGameClubNativeButton(): void {
    if (!this._gameClubNativeBtn) return;
    try { this._gameClubNativeBtn.hide?.(); } catch (_) {}
    this._syncGameClubCanvasButtonInteractivity(false);
  }

  private _syncGameClubNativeButton(): void {
    if (!ENABLE_SHOP_MISC_DRAWER) {
      this._hideGameClubNativeButton();
      return;
    }
    if (!Platform.isWechat) return;
    this._ensureGameClubNativeButton();
    if (!this._gameClubNativeBtn) {
      this._syncGameClubCanvasButtonInteractivity(false);
      return;
    }

    const shouldShow = !!this._miscDrawerRoot?.visible
      && this._miscDrawerExpanded
      && !this._isEditMode
      && SceneManager.current?.name === 'shop';
    if (!shouldShow) {
      this._hideGameClubNativeButton();
      return;
    }

    const rect = this._getGameClubNativeRectPx();
    if (!rect) {
      this._hideGameClubNativeButton();
      return;
    }
    try {
      if (this._gameClubNativeBtn.style) {
        Object.assign(this._gameClubNativeBtn.style, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: Math.round(rect.height / 2),
          lineHeight: rect.height,
        });
      }
      this._gameClubNativeBtn.show?.();
      this._syncGameClubCanvasButtonInteractivity(true);
      console.log('[ShopScene] 游戏圈原生按钮 rect=', rect);
    } catch (e) {
      this._syncGameClubCanvasButtonInteractivity(false);
      console.warn('[ShopScene] 游戏圈按钮位置同步失败:', e);
    }
  }

  private _destroyGameClubNativeButton(): void {
    if (!this._gameClubNativeBtn) return;
    try { this._gameClubNativeBtn.destroy?.(); } catch (_) {}
    this._gameClubNativeBtn = null;
    this._syncGameClubCanvasButtonInteractivity(false);
  }

  /** 无遮罩底板的纯图标按钮（用于底栏左排：家具 / 工坊 / 装扮） */
  private _createBareIconBtn(
    def: SideBtnDef, cx: number, cy: number, iconR: number,
  ): { container: PIXI.Container; redDot: PIXI.Graphics } {
    const container = new PIXI.Container();
    container.position.set(cx, cy);

    // 图标（优先纹理，否则 emoji）
    const iconSize = iconR * 2;
    const tex = def.texKey ? TextureCache.get(def.texKey) : null;
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = iconSize;
      sp.height = iconSize;
      container.addChild(sp);
    } else {
      const fb = def.label.charAt(0) || '?';
      const icon = new PIXI.Text(fb, {
        fontSize: iconR * 1.1, fontFamily: FONT_FAMILY, fill: COLORS.TEXT_DARK,
      });
      icon.anchor.set(0.5, 0.5);
      container.addChild(icon);
    }

    // 文案：与右下「许愿 / 地图」一致，压在图标下缘
    const labelY = iconR - 10;
    const label = new PIXI.Text(def.label, {
      fontSize: WORLD_MAP_LABEL_FONT,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x3E2723,
      strokeThickness: 3,
    });
    label.anchor.set(0.5, 0);
    label.y = labelY;
    container.addChild(label);

    // 红点
    const redDot = new PIXI.Graphics();
    redDot.beginFill(0xFF3333);
    redDot.drawCircle(iconR - 4, -iconR + 4, 6);
    redDot.endFill();
    redDot.lineStyle(2, 0xFFFFFF);
    redDot.drawCircle(iconR - 4, -iconR + 4, 6);
    redDot.visible = false;
    container.addChild(redDot);

    container.eventMode = 'static';
    container.cursor = 'pointer';
    container.hitArea = new PIXI.Rectangle(
      -iconR - 12,
      -iconR - 12,
      (iconR + 12) * 2,
      iconR + 12 + labelY + WORLD_MAP_LABEL_H,
    );
    container.on('pointerdown', () => {
      TweenManager.cancelTarget(container.scale);
      container.scale.set(0.85);
      TweenManager.to({
        target: container.scale,
        props: { x: 1, y: 1 },
        duration: 0.25,
        ease: Ease.easeOutBack,
      });
      if (def.id === 'affinity_codex' && !AffinityManager.isCardSystemUnlocked()) {
        ToastMessage.show(`友谊卡将在 ${CARD_SYSTEM_UNLOCK_LEVEL}级 开放`);
        return;
      }
      if (def.id === 'workshop' && CurrencyManager.state.level < FURNITURE_WORKSHOP_UNLOCK_LEVEL) {
        ToastMessage.show(`家具工坊将在 ${FURNITURE_WORKSHOP_UNLOCK_LEVEL}级 开放`);
        return;
      }
      EventBus.emit(def.event);
    });

    return { container, redDot };
  }

  // ─────────────────── 右侧快捷按钮（签到/任务） ───────────────────

  private _buildQuickButtons(): void {
    const btnW = 84;
    const btnH = 84;
    const gap = 10;
    const startY = Game.safeTop + TOP_BAR_HEIGHT + PROGRESS_BAR_H + 66 + btnH / 2;
    const w = DESIGN_WIDTH;

    for (let i = 0; i < RIGHT_BUTTONS.length; i++) {
      const def = RIGHT_BUTTONS[i];
      const y = startY + i * (btnH + gap);
      const btn = this._createSideButton(def, w - btnW / 2 - 14, y, btnW, btnH);
      this.container.addChild(btn.container);
      this._activityBtns.set(def.id, btn);
    }
    this._layoutRightActivityButtons(w - btnW / 2 - 14, startY, btnH, gap);
  }

  private _isRightActivityVisible(id: string): boolean {
    if (id === 'exchange_event') return ExchangeEventManager.isActive();
    if (id === 'mid_autumn') return WheelEventManager.isActive();
    return true;
  }

  /** 右侧活动列按当前可见项从上往下紧排，下线活动不留空位。 */
  private _layoutRightActivityButtons(
    rightX: number,
    startY: number,
    btnH: number,
    gap: number,
  ): void {
    let slot = 0;
    for (const def of RIGHT_BUTTONS) {
      const btn = this._activityBtns.get(def.id);
      if (!btn) continue;
      const visible = this._isRightActivityVisible(def.id);
      btn.container.visible = visible;
      if (!visible) {
        btn.redDot.visible = false;
        continue;
      }
      btn.container.position.set(rightX, startY + slot * (btnH + gap));
      slot += 1;
    }
  }

  private _refreshExchangeButtonVisibility(): void {
    this._relayoutRightActivityButtons();
  }

  private _refreshMidAutumnButtonVisibility(): void {
    this._relayoutRightActivityButtons();
  }

  private _relayoutRightActivityButtons(): void {
    const btnW = 84;
    const btnH = 84;
    const gap = 10;
    const startY = Game.safeTop + TOP_BAR_HEIGHT + PROGRESS_BAR_H + 66 + btnH / 2;
    this._layoutRightActivityButtons(DESIGN_WIDTH - btnW / 2 - 14, startY, btnH, gap);
  }

  /**
   * 创建侧边按钮（半透明底板 + 大图标 + 白色描边标签压底边）
   */
  private _createSideButton(
    def: SideBtnDef, cx: number, cy: number, btnW: number, btnH: number,
  ): { container: PIXI.Container; redDot: PIXI.Graphics } {
    const container = new PIXI.Container();
    container.position.set(cx, cy);

    const halfW = btnW / 2;
    const halfH = btnH / 2;

    // 1. 半透明白色圆角底板
    const bg = new PIXI.Graphics();
    bg.beginFill(0xFFFFFF, 0.40);
    bg.drawRoundedRect(-halfW, -halfH, btnW, btnH, 18);
    bg.endFill();
    container.addChild(bg);

    // 2. 图标（优先纹理，占满大部分区域，中心偏上）
    const iconSize = btnW * 0.72;  // 约60px（84×0.72）
    const iconCY = -halfH * 0.15;  // 图标中心偏上
    const tex = def.texKey ? TextureCache.get(def.texKey) : null;
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = iconSize;
      sp.height = iconSize;
      sp.position.set(0, iconCY);
      container.addChild(sp);
    } else {
      const fb = def.label.charAt(0) || '?';
      const icon = new PIXI.Text(fb, { fontSize: iconSize * 0.7, fontFamily: FONT_FAMILY, fill: 0x333333 });
      icon.anchor.set(0.5, 0.5);
      icon.position.set(0, iconCY);
      container.addChild(icon);
    }

    // 3. 文字标签：白色+描边，压在图标底边（参考 TopBar 星星样式）
    const labelY = iconCY + iconSize / 2 - 2; // 与图标底边重合
    const label = new PIXI.Text(def.label, {
      fontSize: SIDE_BTN_LABEL_FONT,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x00000040,   // 半透明黑色描边增加对比
      strokeThickness: 3.5,
    });
    label.anchor.set(0.5, 0.5);
    label.position.set(0, labelY);
    container.addChild(label);

    // 4. 红点（右上角）
    const redDot = new PIXI.Graphics();
    redDot.beginFill(0xFF3333);
    redDot.drawCircle(halfW - 6, -halfH + 6, 7);
    redDot.endFill();
    redDot.lineStyle(2, 0xFFFFFF);
    redDot.drawCircle(halfW - 6, -halfH + 6, 7);
    redDot.visible = false;
    container.addChild(redDot);

    // 5. 点击交互
    container.eventMode = 'static';
    container.cursor = 'pointer';
    container.hitArea = new PIXI.Rectangle(-halfW - 6, -halfH - 6, btnW + 12, btnH + 12);
    container.on('pointerdown', () => {
      TweenManager.cancelTarget(container.scale);
      container.scale.set(0.88);
      TweenManager.to({
        target: container.scale,
        props: { x: 1, y: 1 },
        duration: 0.25,
        ease: Ease.easeOutBack,
      });
      if (def.id === 'affinity_codex' && !AffinityManager.isCardSystemUnlocked()) {
        ToastMessage.show(`友谊卡将在 ${CARD_SYSTEM_UNLOCK_LEVEL}级 开放`);
        return;
      }
      EventBus.emit(def.event);
    });

    return { container, redDot };
  }

  // ─────────────────── 返回按钮（右下角，醒目大按钮） ───────────────────

  private _buildReturnButton(w: number, h: number): void {
    this._returnBtn = new PIXI.Container();
    const cx = w - 72;
    const cy = h - 90;

    const r = RETURN_BTN_SIZE / 2;

    // 1. 外层阴影
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x2E7D32, 0.3);
    shadow.drawCircle(2, 3, r + 3);
    shadow.endFill();
    this._returnBtn.addChild(shadow);

    // 2. 营业按钮图标
    const backTex = TextureCache.get('icon_operate');
    if (backTex) {
      const sp = new PIXI.Sprite(backTex);
      sp.anchor.set(0.5);
      sp.width = r * 2;
      sp.height = r * 2;
      this._returnBtn.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(C.RETURN_BG);
      bg.drawCircle(0, 0, r);
      bg.endFill();
      bg.beginFill(0x66BB6A, 0.45);
      bg.drawCircle(-6, -6, r - 10);
      bg.endFill();
      bg.lineStyle(2.5, 0xFFFFFF, 0.35);
      bg.drawCircle(0, 0, r);
      this._returnBtn.addChild(bg);

      const arrow = new PIXI.Graphics();
      arrow.lineStyle(6, C.RETURN_ARROW, 1, 0.5);
      arrow.arc(2, -4, 20, -Math.PI * 0.8, Math.PI * 0.25);
      const endX = 2 + 20 * Math.cos(Math.PI * 0.25);
      const endY = -4 + 20 * Math.sin(Math.PI * 0.25);
      arrow.lineStyle(5, C.RETURN_ARROW, 1, 0.5);
      arrow.moveTo(endX, endY);
      arrow.lineTo(endX - 10, endY - 6);
      arrow.moveTo(endX, endY);
      arrow.lineTo(endX + 2, endY - 12);
      this._returnBtn.addChild(arrow);
    }

    this._returnBtn.position.set(cx, cy);
    this._returnBtn.eventMode = 'static';
    this._returnBtn.cursor = 'pointer';
    this._returnBtn.hitArea = new PIXI.Circle(0, 0, r + 12);
    this._returnBtn.on('pointerdown', () => {
      this._playReturnAnim();
    });
    this.container.addChild(this._returnBtn);

    // 呼吸动画
    this._pulseReturnBtn();
  }

  /** 返回按钮呼吸脉冲 */
  private _pulseReturnBtn(): void {
    const pulse = () => {
      TweenManager.to({
        target: this._returnBtn.scale,
        props: { x: 1.08, y: 1.08 },
        duration: 0.8,
        ease: Ease.easeInOutQuad,
        onComplete: () => {
          TweenManager.to({
            target: this._returnBtn.scale,
            props: { x: 1, y: 1 },
            duration: 0.8,
            ease: Ease.easeInOutQuad,
            onComplete: pulse,
          });
        },
      });
    };
    pulse();
  }

  // ─────────────────── 设置按钮（左下角，与右下店铺钮对称） ───────────────────

  private _buildSettingsButton(_w: number, h: number): void {
    this._settingsBtn = new PIXI.Container();
    const cx = 72;
    const cy = h - 90;
    const r = RETURN_BTN_SIZE / 2;

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x5B3F9A, 0.28);
    shadow.drawCircle(2, 3, r + 3);
    shadow.endFill();
    this._settingsBtn.addChild(shadow);

    const iconHost = new PIXI.Container();
    this._settingsBtn.addChild(iconHost);
    const mountIcon = (tex: PIXI.Texture | null): void => {
      iconHost.removeChildren().forEach(ch => ch.destroy({ children: true }));
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = r * 2;
        sp.height = r * 2;
        iconHost.addChild(sp);
        return;
      }
      const bg = new PIXI.Graphics();
      bg.beginFill(C.SETTINGS_BG);
      bg.drawCircle(0, 0, r);
      bg.endFill();
      bg.lineStyle(2.5, C.SETTINGS_STROKE, 0.9);
      bg.drawCircle(0, 0, r - 1);
      iconHost.addChild(bg);
    };
    mountIcon(TextureCache.get('icon_settings'));
    if (!TextureCache.get('icon_settings')) {
      void TextureCache.preloadKeys(['icon_settings']).then(() => {
        mountIcon(TextureCache.get('icon_settings'));
      });
    }

    this._settingsBtn.position.set(cx, cy);
    this._settingsBtn.eventMode = 'static';
    this._settingsBtn.cursor = 'pointer';
    this._settingsBtn.hitArea = new PIXI.Circle(0, 0, r + 12);
    this._settingsBtn.on('pointerdown', () => {
      TweenManager.cancelTarget(this._settingsBtn.scale);
      this._settingsBtn.scale.set(0.9);
      TweenManager.to({
        target: this._settingsBtn.scale,
        props: { x: 1, y: 1 },
        duration: 0.2,
        ease: Ease.easeOutBack,
      });
      this._settingsPanel?.show();
    });
    this.container.addChild(this._settingsBtn);
  }

  // ─────────────────── 大地图入口 ───────────────────

  private _buildWorldMapButton(w: number, h: number): void {
    const btn = new PIXI.Container();
    const r = WORLD_MAP_ICON_R;
    // 与「营业」同列；整体上沿受底部浅绿条顶边限制（见 SHOP_BOTTOM_STRIP_TOP_OFFSET）
    const cx = w - 72;
    const operateCY = h - 90;
    const operateR = RETURN_BTN_SIZE / 2;
    const operateTopY = operateCY - operateR;
    // 文案上提、略压图标下缘：锚点顶对齐，y < r 形成重叠
    const labelY = r - 10;
    const mapExtentBelowCenter = labelY + WORLD_MAP_LABEL_H;
    const stripTopY = h - SHOP_BOTTOM_STRIP_TOP_OFFSET;
    const cyFromOperate =
      operateTopY - WORLD_MAP_ABOVE_OPERATE_GAP - mapExtentBelowCenter;
    const cyMinForStrip = stripTopY + r + 2;
    let cy = Math.max(cyFromOperate, cyMinForStrip) - WORLD_MAP_BTN_LIFT_PX;
    if (cy - r < stripTopY) cy = stripTopY + r + 2;

    const tex = TextureCache.get('icon_worldmap_nav');
    if (tex && tex.width > 1) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = r * 2;
      sp.height = r * 2;
      btn.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0x4DB6AC, 0.85);
      bg.drawCircle(0, 0, r);
      bg.endFill();
      bg.lineStyle(2.5, 0xFFFFFF, 0.6);
      bg.drawCircle(0, 0, r);
      btn.addChild(bg);

      const icon = new PIXI.Text('图', { fontSize: Math.round(r * 0.72), fontFamily: FONT_FAMILY, fill: COLORS.TEXT_DARK });
      icon.anchor.set(0.5);
      btn.addChild(icon);
    }

    const label = new PIXI.Text('地图', {
      fontSize: WORLD_MAP_LABEL_FONT,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x3E2723,
      strokeThickness: 3,
    });
    label.anchor.set(0.5, 0);
    label.y = labelY;
    btn.addChild(label);

    btn.position.set(cx, cy);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(0, 0, r + 22);
    btn.on('pointerdown', () => {
      TweenManager.cancelTarget(btn.scale);
      btn.scale.set(0.85);
      TweenManager.to({
        target: btn.scale, props: { x: 1, y: 1 },
        duration: 0.25, ease: Ease.easeOutBack,
      });
      if (CurrencyManager.state.level < WORLD_MAP_UNLOCK_LEVEL) {
        ToastMessage.show(`大地图将在 ${WORLD_MAP_UNLOCK_LEVEL}级 开放`);
        return;
      }
      EventBus.emit('worldmap:open');
    });

    this._worldMapBtn = btn;
    this._refreshWorldMapBtnVisibility();
    this.container.addChild(btn);
  }

  private _refreshWorldMapBtnVisibility(): void {
    if (this._worldMapBtn) {
      const unlocked = CurrencyManager.state.level >= WORLD_MAP_UNLOCK_LEVEL;
      this._worldMapBtn.visible = true;
      this._worldMapBtn.eventMode = 'static';
      this._worldMapBtn.alpha = 1;
      this._setFeatureLockBadge(this._worldMapBtn, !unlocked, 'world_map_lock');
    }
  }

  // ─────────────────── 许愿入口（与大地图节点共享 panel:openFlowerSignGacha） ───────────────────

  /**
   * 许愿入口：放在大地图按钮左侧、同一 y，外观风格保持一致；
   * 解锁等级 = `WISHING_FOUNTAIN_UNLOCK_LEVEL`（早于大地图开放）。
   * 未解锁时仍显示按钮 + 锁徽，点击仅 Toast 提示；解锁后直接 emit `panel:openFlowerSignGacha`，
   * 与大地图节点 `wishing_fountain` 走同一面板，体验保持一致。
   */
  private _buildWishingButton(): void {
    if (!this._worldMapBtn) return;
    const btn = new PIXI.Container();
    const r = WISHING_ICON_R;

    const tex = TextureCache.get('icon_wishing_nav');
    if (tex && tex.width > 1) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = r * 2;
      sp.height = r * 2;
      btn.addChild(sp);
    } else {
      // 资源未加载完时的回退占位（与大地图按钮风格一致：彩底圆 + 文字）
      const bg = new PIXI.Graphics();
      bg.beginFill(0xB0BEC5, 0.85);
      bg.drawCircle(0, 0, r);
      bg.endFill();
      bg.lineStyle(2.5, 0xFFFFFF, 0.6);
      bg.drawCircle(0, 0, r);
      btn.addChild(bg);

      const icon = new PIXI.Text('愿', {
        fontSize: Math.round(r * 0.72),
        fontFamily: FONT_FAMILY,
        fill: COLORS.TEXT_DARK,
      });
      icon.anchor.set(0.5);
      btn.addChild(icon);
    }

    const promo = new PIXI.Container();
    promo.name = WISHING_FREE_PROMO_BADGE_NAME;
    promo.position.set(0, -r - 12);
    promo.eventMode = 'none';
    const promoBg = new PIXI.Graphics();
    promoBg.lineStyle(2.5, 0xFFFFFF, 0.96);
    promoBg.beginFill(0xFF6B6B, 0.98);
    promoBg.drawRoundedRect(-46, -14, 92, 28, 14);
    promoBg.endFill();
    promoBg.lineStyle(1.5, 0xB84A2F, 0.45);
    promoBg.drawRoundedRect(-46, -14, 92, 28, 14);
    promo.addChild(promoBg);
    const promoText = new PIXI.Text('免费10连', {
      fontSize: 18,
      fill: 0xFFF7CF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x8A2E23,
      strokeThickness: 3,
    });
    promoText.anchor.set(0.5);
    promo.addChild(promoText);
    btn.addChild(promo);

    const labelY = r - 10;
    const label = new PIXI.Text('许愿', {
      fontSize: WORLD_MAP_LABEL_FONT,
      fill: 0xFFFFFF,
      fontFamily: FONT_FAMILY,
      fontWeight: 'bold',
      stroke: 0x3E2723,
      strokeThickness: 3,
    });
    label.anchor.set(0.5, 0);
    label.y = labelY;
    btn.addChild(label);

    // 与大地图按钮等高同列（左移一个图标 + 间距）
    const mapBtn = this._worldMapBtn;
    btn.position.set(mapBtn.position.x - WISHING_TO_WORLDMAP_GAP_X, mapBtn.position.y);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    // 宣传语在图标上方，点击热区也向上扩展，避免玩家点文案无响应。
    btn.hitArea = new PIXI.Rectangle(-r - 26, -r - 36, r * 2 + 52, r * 2 + 78);
    btn.on('pointerdown', () => {
      TweenManager.cancelTarget(btn.scale);
      btn.scale.set(0.85);
      TweenManager.to({
        target: btn.scale, props: { x: 1, y: 1 },
        duration: 0.25, ease: Ease.easeOutBack,
      });
      if (CurrencyManager.state.level < WISHING_FOUNTAIN_UNLOCK_LEVEL) {
        ToastMessage.show(`许愿喷泉将在 ${WISHING_FOUNTAIN_UNLOCK_LEVEL}级 开放`);
        return;
      }
      EventBus.emit('panel:openFlowerSignGacha');
    });

    this._wishingBtn = btn;
    this._refreshWishingBtnVisibility();
    this.container.addChild(btn);
  }

  private _refreshWishingBtnVisibility(): void {
    if (!this._wishingBtn) return;
    const unlocked = CurrencyManager.state.level >= WISHING_FOUNTAIN_UNLOCK_LEVEL;
    this._wishingBtn.visible = true;
    this._wishingBtn.eventMode = 'static';
    this._wishingBtn.alpha = 1;
    this._setFeatureLockBadge(this._wishingBtn, !unlocked, 'wishing_lock');

    const promo = this._wishingBtn.children.find(c => c.name === WISHING_FREE_PROMO_BADGE_NAME);
    if (promo) {
      // 只有当天广告十连次数仍可用、且许愿功能已开放时才显示宣传语；用完或未解锁都隐藏。
      promo.visible = unlocked && AdEntitlementManager.canUseDaily(DailyAdEntitlement.FLOWER_SIGN_DAILY_DRAW);
    }
  }

  // ─────────────────── 事件 ───────────────────

  private _bindEvents(): void {
    // 已废弃事件：清掉热重载/旧包残留的监听器，避免 this 丢失报错
    EventBus.clear('furnitureWorkshop:entryPromoDismissed');

    EventBus.on('decoration:decoPanelBackdrop', this._onDecoPanelBackdrop);
    EventBus.on('decoration:room_style', this._refreshShopBuildingTexture);
    EventBus.on('dressup:equipped', this._onDressUpEquipped);
    EventBus.on('decoration:shopStarFly', this._onDecorationShopStarFly);
    EventBus.on('currency:changed', this._onShopCurrencyForProgress);
    EventBus.on('level:up', this._onShopLevelUp);
    EventBus.on('adEntitlement:changed', this._onAdEntitlementChanged);

    EventBus.on('renovation:sceneChanged', this._onRenovationSceneChanged);
    EventBus.on('worldmap:switchScene', this._onWorldMapSwitchScene);
    EventBus.on('scene:switchToShop', this._onSwitchToShopConsumePendingPlace);

    EventBus.on('roomlayout:changed', this._onRoomLayoutChanged);
    EventBus.on('roomlayout:added', this._onRoomLayoutAdded);
    EventBus.on('roomlayout:removed', this._onRoomLayoutRemoved);
    EventBus.on('roomlayout:updated', this._onRoomLayoutUpdated);
    EventBus.on('furniture:drag_pointer_down', this._onFurnitureDragPointerDown);
    EventBus.on('furniture:tutorialEditCompleteTap', this._onTutorialEditCompleteTap);
    EventBus.on('exchangeEvent:changed', this._onExchangeEventChanged);
    EventBus.on('exchangeEvent:periodChanged', this._onExchangeEventChanged);
    EventBus.on('wheelEvent:changed', this._onMidAutumnChanged);
    EventBus.on('wheelEvent:periodChanged', this._onMidAutumnChanged);
    EventBus.on('gameClub:changed', this._onGameClubChanged);
    EventBus.on('furnitureWorkshop:changed', this._onGameClubChanged);
    EventBus.on('currency:changed', this._onGameClubChanged);
  }

  private readonly _onGameClubChanged = (): void => {
    this._updateRedDots();
  };

  private readonly _onExchangeEventChanged = (): void => {
    this._refreshExchangeButtonVisibility();
    this._updateRedDots();
  };

  private readonly _onMidAutumnChanged = (): void => {
    this._refreshMidAutumnButtonVisibility();
    this._updateRedDots();
  };

  private readonly _onFurnitureDragPointerDown = (): void => {
    if (!this._isEditMode) return;
    this._cleanupRoomPanCanvasListeners();
    this._resetOwnerDragState();
  };

  private readonly _onTutorialEditCompleteTap = (): void => {
    if (!this._isEditMode) return;
    this._exitEditMode();
  };

  private _unbindEvents(): void {
    EventBus.off('decoration:decoPanelBackdrop', this._onDecoPanelBackdrop);
    EventBus.off('decoration:room_style', this._refreshShopBuildingTexture);
    EventBus.off('dressup:equipped', this._onDressUpEquipped);
    EventBus.off('decoration:shopStarFly', this._onDecorationShopStarFly);
    EventBus.off('currency:changed', this._onShopCurrencyForProgress);
    EventBus.off('level:up', this._onShopLevelUp);
    EventBus.off('adEntitlement:changed', this._onAdEntitlementChanged);
    EventBus.off('renovation:sceneChanged', this._onRenovationSceneChanged);
    EventBus.off('worldmap:switchScene', this._onWorldMapSwitchScene);
    EventBus.off('scene:switchToShop', this._onSwitchToShopConsumePendingPlace);
    EventBus.off('roomlayout:changed', this._onRoomLayoutChanged);
    EventBus.off('roomlayout:added', this._onRoomLayoutAdded);
    EventBus.off('roomlayout:removed', this._onRoomLayoutRemoved);
    EventBus.off('roomlayout:updated', this._onRoomLayoutUpdated);
    EventBus.off('furniture:drag_pointer_down', this._onFurnitureDragPointerDown);
    EventBus.off('furniture:tutorialEditCompleteTap', this._onTutorialEditCompleteTap);
    EventBus.off('exchangeEvent:changed', this._onExchangeEventChanged);
    EventBus.off('exchangeEvent:periodChanged', this._onExchangeEventChanged);
    EventBus.off('wheelEvent:changed', this._onMidAutumnChanged);
    EventBus.off('wheelEvent:periodChanged', this._onMidAutumnChanged);
    EventBus.off('gameClub:changed', this._onGameClubChanged);
  }

  /**
   * 装修面板「去放置 / 放入房间」进店后：进编辑模式、托盘切到对应槽位；
   * 若该 deco 尚未摆放则自动在室内地板默认点放入。
   *
   * 注意：面板可在花店场景内打开（current 已是 shop），此时不会走 MainScene 切场景、
   * onEnter 也不会再执行，须由 `scene:switchToShop` 的另一路监听消费 pending。
   * 若用户已处于装修模式，不可因 `_isEditMode` 提前 return，否则无法拉起拖入。
   */
  private _consumePendingPlaceDeco(decoId: string): void {
    if (SceneManager.current?.name !== 'shop') return;
    const deco = DECO_MAP.get(decoId);
    if (!deco) return;
    void TextureCache.preloadKeys(collectFurniturePreloadKeys(deco.id, deco.icon));

    const wasEdit = this._isEditMode;
    const available = RoomLayoutManager.getAvailableCount(decoId);
    const firstPlaced = RoomLayoutManager.getPlacement(decoId);

    if (!wasEdit) {
      this._enterEditMode({ deco });
    } else if (available > 0) {
      this._furnitureTray.open({ deco });
    }

    if (available <= 0 && firstPlaced) {
      this._ensureEditModeFurnitureSprites();
      FurnitureDragSystem.select(firstPlaced.instanceId);
      ToastMessage.show(deco.stackable ? '当前场景已摆满该家具' : '该家具已在房间中，可在装修模式下调整位置');
      return;
    }

    this._startPendingPlaceDragWhenTextureReady(decoId);
  }

  private _startPendingPlaceDragWhenTextureReady(decoId: string): void {
    const deco = DECO_MAP.get(decoId);
    if (!deco) return;

    const startDrag = (): boolean => {
      if (SceneManager.current?.name !== 'shop' || !this._isEditMode) return true;
      if (RoomLayoutManager.getAvailableCount(decoId) <= 0) return true;
      if (!TextureCache.get(deco.icon)) return false;
      const bounds = RoomLayoutManager.bounds;
      const spawnLocalX = Math.max(
        bounds.minX + 36,
        Math.min(bounds.maxX - 36, FURNITURE_TRAY_SPAWN_ROOM_LOCAL.x),
      );
      const spawnLocalY = Math.max(
        bounds.minY + 72,
        Math.min(bounds.maxY - 36, FURNITURE_TRAY_SPAWN_ROOM_LOCAL.y),
      );
      const { x: spawnDesignX, y: spawnDesignY } = this._roomLocalToDesign(
        spawnLocalX,
        spawnLocalY,
      );
      FurnitureDragSystem.placeNewAtDesign(decoId, spawnDesignX, spawnDesignY);
      return true;
    };

    this._pendingPlaceTextureUnsub?.();
    this._pendingPlaceTextureUnsub = null;
    if (startDrag()) return;

    this._pendingPlaceTextureUnsub = TextureCache.onKeysLoaded([deco.icon], () => {
      if (startDrag()) {
        this._pendingPlaceTextureUnsub?.();
        this._pendingPlaceTextureUnsub = null;
      }
    });
  }

  /**
   * 已在花店时从装修面板点「放入房间」：pending 只能在此消费（onEnter 不会触发）。
   */
  private readonly _onSwitchToShopConsumePendingPlace = (): void => {
    if (SceneManager.current?.name !== 'shop') return;
    const pendingPlace = takePendingPlaceDeco();
    if (!pendingPlace) return;
    requestAnimationFrame(() => this._consumePendingPlaceDeco(pendingPlace));
  };

  /** 编辑模式下实时更新家具 Sprite 的缩放/翻转视觉（不重建） */
  private _updateSpriteVisual(placement: FurniturePlacement): void {
    for (const child of this._roomContainer.children) {
      if ((child as any)._instanceId === placement.instanceId && child instanceof PIXI.Sprite) {
        const deco = DECO_MAP.get(placement.decoId);
        if (!deco) return;
        const resolved = resolveFurnitureTexture(deco.id, deco.icon, placement);
        const nextTexture = TextureCache.get(resolved.textureKey);
        if (nextTexture && child.texture !== nextTexture) child.texture = nextTexture;
        const texture = child.texture;
        const baseSize = SHOP_FURNITURE_TEX_BASE_PX;
        const s = Math.min(baseSize / texture.width, baseSize / texture.height)
          * placement.scale
          * this._effectiveFurnitureDisplayScale();
        child.scale.set(
          resolved.flipped ? -s : s,
          s
        );
        this._dayNight?.markLightsDirty();
        break;
      }
    }
  }

  // ─────────────────── 编辑模式 ───────────────────

  /** 创建编辑模式入口按钮（一体式「装修」贴图，文字烘焙在壳内） */
  private _buildEditButton(w: number, h: number): void {
    this._editBtn = new PIXI.Container();

    const btnSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    btnSprite.anchor.set(0.5, 0.5);
    (btnSprite as PIXI.Sprite & { _shopEditBtnSprite?: boolean })._shopEditBtnSprite = true;
    this._editBtn.addChild(btnSprite);

    this._applyShopEditButtonChrome();

    // 底部居中，略上移避免与系统安全区/返回键重叠
    this._editBtn.position.set(w / 2, h - 118);
    this._editBtn.eventMode = 'static';
    this._editBtn.cursor = 'pointer';
    this._editBtn.on('pointerdown', () => {
      TweenManager.cancelTarget(this._editBtn.scale);
      this._editBtn.scale.set(0.92);
      TweenManager.to({
        target: this._editBtn.scale,
        props: { x: 1, y: 1 },
        duration: 0.2,
        ease: Ease.easeOutBack,
      });

      if (this._isEditMode) {
        this._exitEditMode();
      } else {
        this._enterEditMode();
      }
    });

    this.container.addChild(this._editBtn);

    this._buildNewbieGiftEntryButton(w);

    // 编辑按钮微弱脉冲引导注意力
    this._pulseEditBtn();
  }

  /**
   * 刷新底部「装修」一体式按钮贴图。
   * 首帧 build 时 panels 分包可能尚未就绪，会先走白底 fallback；贴图加载后须再调一次。
   */
  private _refreshShopEditButtonChrome(): void {
    if (!this._editBtn) return;
    this._applyShopEditButtonChrome();
  }

  /** 移除加载占位（旧版曾叠 PIXI.Text，须全部清掉避免与烘焙字重叠） */
  private _clearShopEditButtonFallback(): void {
    if (!this._editBtn) return;
    for (const child of [...this._editBtn.children]) {
      if ((child as PIXI.DisplayObject & { _shopEditBtnFallback?: boolean })._shopEditBtnFallback) {
        this._editBtn.removeChild(child);
        child.destroy();
      }
    }
  }

  private _applyShopEditButtonChrome(): void {
    const btn = this._editBtn;
    const btnW = EDIT_MAIN_BTN_W();
    const btnSprite = btn.children.find(
      c => (c as PIXI.DisplayObject & { _shopEditBtnSprite?: boolean })._shopEditBtnSprite,
    ) as PIXI.Sprite | undefined;

    this._clearShopEditButtonFallback();

    let halfW: number;
    let halfH: number;
    const btnTex = TextureCache.get('shop_edit_deco_btn_nb2');
    if (btnSprite && btnTex?.width) {
      let ps = btnW / btnTex.width;
      const scaledH = btnTex.height * ps;
      if (scaledH > EDIT_MAIN_BTN_MAX_H) {
        ps = EDIT_MAIN_BTN_MAX_H / btnTex.height;
      }
      btnSprite.texture = btnTex;
      btnSprite.scale.set(ps);
      btnSprite.visible = true;
      btn.visible = true;
      halfW = (btnTex.width * ps) / 2;
      halfH = (btnTex.height * ps) / 2;
    } else {
      if (btnSprite) btnSprite.visible = false;
      halfW = btnW / 2;
      halfH = EDIT_MAIN_BTN_MAX_H / 2;
      btn.visible = false;
    }

    btn.hitArea = new PIXI.Rectangle(-halfW - 14, -halfH - 14, halfW * 2 + 28, halfH * 2 + 28);
  }

  /** 底栏：「许愿」左侧一格（与许愿-地图同间距） */
  private _buildNewbieGiftEntryButton(w: number): void {
    if (!this._wishingBtn || !this._editBtn) return;

    const entry = new NewbieGiftPackEntryButton(
      () => EventBus.emit('panel:openNewbieGiftPack'),
      { variant: 'shopRow' },
    );

    const cx = this._wishingBtn.position.x - NEWBIE_GIFT_TO_WISHING_GAP_X;
    const cy = this._wishingBtn.position.y;

    entry.position.set(cx, cy);
    this._newbieGiftPackEntry = entry;
    this.container.addChild(entry);

    if (NewbieGiftPackManager.shouldShowEntry) {
      window.setTimeout(() => {
        void TextureCache.preloadNewbieGiftPackPanel().catch(() => undefined);
      }, 1200);
    }
  }

  private _refreshNewbieGiftEntryVisibility(): void {
    if (!this._newbieGiftPackEntry) return;
    this._newbieGiftPackEntry.visible = NewbieGiftPackManager.shouldShowEntry && !this._isEditMode;
  }

  /** 编辑按钮柔和脉冲（吸引玩家注意） */
  private _pulseEditBtn(): void {
    const pulse = () => {
      TweenManager.to({
        target: this._editBtn.scale,
        props: { x: 1.04, y: 1.04 },
        duration: 1.2,
        ease: Ease.easeInOutQuad,
        onComplete: () => {
          TweenManager.to({
            target: this._editBtn.scale,
            props: { x: 1, y: 1 },
            duration: 1.2,
            ease: Ease.easeInOutQuad,
            onComplete: pulse,
          });
        },
      });
    };
    pulse();
  }

  /**
   * 进入编辑模式
   * @param trayArg 不传则托盘默认花房；传 `{ deco }` 时与装修面板「去放置」一致（含家具 Tab）
   */
  private _enterEditMode(trayArg?: DecoSlot | { deco: DecoDef }): void {
    if (this._isEditMode) return;
    this._clearPendingDoubleTapStates();
    this._isEditMode = true;
    this._applyOwnerEditModeInteraction(true);
    this._cleanupRoomPanCanvasListeners();

    // 停止脉冲动画
    TweenManager.cancelTarget(this._editBtn.scale);
    this._editBtn.scale.set(1);

    // 编辑态：隐藏底部「装修花店」主按钮；完成编辑为托盘右下角贴图
    this._editBtn.visible = false;
    this._setShopHudVisible(false);

    const h = Game.logicHeight;
    const trayTopY = furnitureTrayOpenTopY(h, Game.safeBottom);
    this._applySceneEditViewProfile(true, trayTopY);

    // 启用拖拽系统（店主命中优先已在 _applyOwnerEditModeInteraction 注入）
    FurnitureDragSystem.enable(this._roomContainer);
    this._syncOwnerEditHitProxy();

    // 打开家具托盘
    if (trayArg != null && typeof trayArg === 'object' && 'deco' in trayArg) {
      this._furnitureTray.open(trayArg);
    } else {
      this._furnitureTray.open(trayArg as DecoSlot | undefined);
    }

    this._ensureEditCompletePill();
    void this._preloadEditTrayUiTextures();

    // 隐藏返回/设置与侧边按钮（编辑模式下不能退出场景）
    this._returnBtn.visible = false;
    this._settingsBtn.visible = false;
    this._settingsPanel?.close();
    if (this._worldMapBtn) this._worldMapBtn.visible = false;
    if (this._wishingBtn) this._wishingBtn.visible = false;
    if (this._newbieGiftPackEntry) this._newbieGiftPackEntry.visible = false;
    this._toggleMiscDrawer(false);
    if (this._miscDrawerRoot) this._miscDrawerRoot.visible = false;
    for (const { container } of this._activityBtns.values()) {
      container.visible = false;
    }

    // 添加缩放控件 + 双指缩放手势
    this._buildZoomControls();
    this._enablePinchZoom();
    this._enableRoomPanSurface();
    this._layoutDayNightToggleBtn();
    this._dayNight?.markLightsDirty();

    ToastMessage.show(
      getSceneRenovationProfile(CurrencyManager.state.sceneId).browseViewScale <= 0.78
        ? '大房壳模式：默认缩小总览，右侧滑杆可放大精调；放大后可拖底板平移'
        : '装修模式：拖动家具；放大后可拖底板/空白平移；拖右侧圆点缩放，双击圆点恢复默认',
    );
    EventBus.emit('furniture:edit_enabled');
  }

  /** 顶栏「完成装修」圆钮（懒创建，随托盘位移） */
  private _ensureEditCompleteIcon(): void {
    if (this._editCompletePill) {
      const btn = this._editCompletePill;
      btn.visible = true;
      btn.eventMode = 'static';
      this._syncEditCompleteIconLayout(btn);
      this._refreshEditCompleteIconTexture();
      this._pulseEditCompletePill();
      this._ensureEditClearAllPill();
      return;
    }
    const wrap = this._makeEditCompleteIcon();
    this._editCompletePill = wrap;
    this._pulseEditCompletePill();
    this._ensureEditClearAllPill();
  }

  private _makeEditCompleteIconFallback(wrap: PIXI.Container): void {
    const r = 32;
    const g = new PIXI.Graphics();
    g.beginFill(0xbbe68d, 1);
    g.lineStyle(3, 0x5a7a38, 0.95);
    g.drawCircle(0, 0, r);
    g.endFill();
    g.lineStyle(5, 0xffffff, 1);
    g.moveTo(-14, 2);
    g.lineTo(-4, 14);
    g.lineTo(16, -12);
    wrap.addChild(g);
  }

  private _syncEditCompleteIconLayout(wrap: PIXI.Container): void {
    let bw = TRAY_EDIT_CORNER_ICON_TARGET_H;
    let bh = TRAY_EDIT_CORNER_ICON_TARGET_H;
    const bg = wrap.children[0];
    if (bg instanceof PIXI.Sprite && bg.texture?.width) {
      const tex = bg.texture;
      const s = TRAY_EDIT_CORNER_ICON_TARGET_H / Math.max(tex.width, tex.height);
      bg.anchor.set(0.5, 0.5);
      bg.position.set(0, 0);
      bg.scale.set(s);
      bw = tex.width * s;
      bh = tex.height * s;
    }
    wrap.hitArea = new PIXI.Rectangle(-bw / 2 - 8, -bh / 2 - 8, bw + 16, bh + 16);
    this._furnitureTray.mountEditCompleteIcon(wrap);
  }

  private _makeEditCompleteIcon(): PIXI.Container {
    const wrap = new PIXI.Container();
    const tex = TextureCache.get('furniture_edit_complete_icon_nb2');
    if (tex?.width) {
      wrap.addChild(new PIXI.Sprite(tex));
    } else {
      this._makeEditCompleteIconFallback(wrap);
    }
    this._syncEditCompleteIconLayout(wrap);
    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.on('pointertap', () => {
      this._exitEditMode();
    });
    return wrap;
  }

  private _refreshEditCompleteIconTexture(): void {
    const btn = this._editCompletePill;
    const tex = TextureCache.get('furniture_edit_complete_icon_nb2');
    if (!btn || !tex?.width) return;
    for (const ch of [...btn.children]) {
      if (ch instanceof PIXI.Text) {
        btn.removeChild(ch);
        ch.destroy();
      }
    }
    const bg = btn.children[0];
    if (bg instanceof PIXI.Sprite && bg.texture === tex) {
      this._syncEditCompleteIconLayout(btn);
      return;
    }
    if (bg) {
      btn.removeChild(bg);
      bg.destroy({ children: true });
    }
    btn.addChild(new PIXI.Sprite(tex));
    this._syncEditCompleteIconLayout(btn);
  }

  /** 完成装修钮柔和呼吸（吸引注意；退出编辑时取消） */
  private _pulseEditCompletePill(): void {
    const pill = this._editCompletePill;
    if (!pill?.visible) return;
    TweenManager.cancelTarget(pill.scale);
    pill.scale.set(1);
    const step = () => {
      if (!this._isEditMode || !this._editCompletePill?.visible) return;
      TweenManager.to({
        target: pill.scale,
        props: { x: 1.06, y: 1.06 },
        duration: 1.15,
        ease: Ease.easeInOutQuad,
        onComplete: () => {
          if (!this._isEditMode || !this._editCompletePill?.visible) return;
          TweenManager.to({
            target: pill.scale,
            props: { x: 1, y: 1 },
            duration: 1.15,
            ease: Ease.easeInOutQuad,
            onComplete: step,
          });
        },
      });
    };
    step();
  }

  /** 托盘顶右「完成编辑」圆钮（懒创建，随托盘位移） */
  private _ensureEditCompletePill(): void {
    this._ensureEditCompleteIcon();
  }

  private _makeEditClearAllIconFallback(wrap: PIXI.Container): void {
    const r = 32;
    const g = new PIXI.Graphics();
    g.beginFill(0xffb080, 1);
    g.lineStyle(3, 0x8b4513, 0.95);
    g.drawCircle(0, 0, r);
    g.endFill();
    g.beginFill(0xffffff, 1);
    g.lineStyle(2, 0x8b4513, 1);
    g.drawRoundedRect(-14, -10, 28, 22, 4);
    g.endFill();
    wrap.addChild(g);
  }

  private _syncEditClearAllIconLayout(wrap: PIXI.Container): void {
    let bw = TRAY_EDIT_CORNER_ICON_TARGET_H;
    let bh = TRAY_EDIT_CORNER_ICON_TARGET_H;
    const bg = wrap.children[0];
    if (bg instanceof PIXI.Sprite && bg.texture?.width) {
      const tex = bg.texture;
      const s = TRAY_EDIT_CORNER_ICON_TARGET_H / Math.max(tex.width, tex.height);
      bg.anchor.set(0.5, 0.5);
      bg.position.set(0, 0);
      bg.scale.set(s);
      bw = tex.width * s;
      bh = tex.height * s;
    }
    wrap.hitArea = new PIXI.Rectangle(-bw / 2 - 8, -bh / 2 - 8, bw + 16, bh + 16);
    this._furnitureTray.mountEditClearIcon(wrap);
  }

  private _refreshEditClearAllIconTexture(): void {
    const btn = this._editClearAllPill;
    const tex = TextureCache.get('furniture_edit_clear_icon_nb2');
    if (!btn || !tex?.width) return;
    for (const ch of [...btn.children]) {
      if (ch instanceof PIXI.Text) {
        btn.removeChild(ch);
        ch.destroy();
      }
    }
    const bg = btn.children[0];
    if (bg instanceof PIXI.Sprite && bg.texture === tex) {
      this._syncEditClearAllIconLayout(btn);
      return;
    }
    if (bg) {
      btn.removeChild(bg);
      bg.destroy({ children: true });
    }
    btn.addChild(new PIXI.Sprite(tex));
    this._syncEditClearAllIconLayout(btn);
  }

  private _preloadEditTrayUiTextures(): void {
    void TextureCache.preloadKeys([
      'furniture_edit_clear_icon_nb2',
      'furniture_edit_complete_icon_nb2',
      'furniture_edit_save_preset_icon_nb2',
      'furniture_edit_show_preset_icon_nb2',
    ]).then(() => {
      if (!this._isEditMode) return;
      this._refreshEditClearAllIconTexture();
      this._refreshEditCompleteIconTexture();
      this._refreshEditPresetIconTexture('save');
      this._refreshEditPresetIconTexture('show');
      if (this._editClearAllPill?.visible) {
        this._ensureEditClearAllPill();
      }
    });
  }

  private _makeEditClearAllPill(): PIXI.Container {
    const wrap = new PIXI.Container();
    const tex = TextureCache.get('furniture_edit_clear_icon_nb2');
    if (tex?.width) {
      wrap.addChild(new PIXI.Sprite(tex));
    } else {
      this._makeEditClearAllIconFallback(wrap);
    }
    this._syncEditClearAllIconLayout(wrap);
    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      void this._onEditClearAllTap();
    });
    return wrap;
  }

  private _ensureEditClearAllPill(): void {
    if (!this._editClearAllPill) {
      this._editClearAllPill = this._makeEditClearAllPill();
    }
    const btn = this._editClearAllPill;
    btn.visible = true;
    btn.eventMode = 'static';
    this._syncEditClearAllIconLayout(btn);
    this._refreshEditClearAllIconTexture();
    this._ensureEditPresetPills();
  }

  private _hideEditClearAllPill(): void {
    if (this._editClearAllPill) {
      this._editClearAllPill.visible = false;
      this._editClearAllPill.eventMode = 'none';
      if (this._editClearAllPill.parent) {
        this._editClearAllPill.parent.removeChild(this._editClearAllPill);
      }
    }
    this._hideEditPresetPills();
  }

  private _ensureLayoutPresetPanel(): RoomLayoutPresetPanel {
    if (!this._layoutPresetPanel) {
      this._layoutPresetPanel = new RoomLayoutPresetPanel();
      this._layoutPresetPanel.setOnApplied(() => this._refreshRoomAfterPresetApply());
      OverlayManager.container.addChild(this._layoutPresetPanel);
    }
    return this._layoutPresetPanel;
  }

  private _refreshRoomAfterPresetApply(): void {
    if (this._isEditMode) {
      FurnitureDragSystem.clearAllRoomFurnitureSprites();
      this._editToolbar.hide();
      this._ensureEditModeFurnitureSprites();
    } else {
      this._renderFurnitureLayout();
    }
    const owner = this._ownerContainer;
    const pos = RoomLayoutManager.ownerPos;
    if (owner && pos) {
      owner.position.set(pos.x, pos.y);
      owner.zIndex = roomDepthZForOwner(pos.y);
      this._syncOwnerEditHitProxy();
      this._roomContainer?.sortChildren();
    }
    if (this._furnitureTray.isOpen) {
      this._furnitureTray.refresh();
    }
    this._dayNight?.markLightsDirty();
  }

  private _syncEditPresetIconLayout(wrap: PIXI.Container, role: 'save' | 'show'): void {
    let bw = TRAY_EDIT_CORNER_ICON_TARGET_H;
    let bh = TRAY_EDIT_CORNER_ICON_TARGET_H;
    const bg = wrap.children[0];
    if (bg instanceof PIXI.Sprite && bg.texture?.width) {
      const tex = bg.texture;
      const s = TRAY_EDIT_CORNER_ICON_TARGET_H / Math.max(tex.width, tex.height);
      bg.anchor.set(0.5, 0.5);
      bg.position.set(0, 0);
      bg.scale.set(s);
      bw = tex.width * s;
      bh = tex.height * s;
    }
    wrap.hitArea = new PIXI.Rectangle(-bw / 2 - 8, -bh / 2 - 8, bw + 16, bh + 16);
    if (role === 'save') {
      this._furnitureTray.mountEditPresetSaveIcon(wrap);
    } else {
      this._furnitureTray.mountEditPresetShowIcon(wrap);
    }
  }

  private _makeEditPresetIconFallback(wrap: PIXI.Container, role: 'save' | 'show'): void {
    const r = 32;
    const g = new PIXI.Graphics();
    if (role === 'save') {
      g.beginFill(0x8ec8f5, 1);
      g.lineStyle(3, 0x3a6a9a, 0.95);
      g.drawCircle(0, 0, r);
      g.endFill();
      g.beginFill(0xffffff, 1);
      g.drawRoundedRect(-12, -10, 24, 20, 3);
      g.endFill();
      g.beginFill(0x8ec8f5, 1);
      g.drawRect(-6, -14, 12, 6);
      g.endFill();
    } else {
      g.beginFill(0xf5d26a, 1);
      g.lineStyle(3, 0x8a6a20, 0.95);
      g.drawCircle(0, 0, r);
      g.endFill();
      g.beginFill(0xffffff, 1);
      g.drawRoundedRect(-14, -8, 20, 16, 3);
      g.endFill();
      g.beginFill(0xffffff, 0.85);
      g.drawRoundedRect(-8, -4, 20, 16, 3);
      g.endFill();
    }
    wrap.addChild(g);
  }

  private _makeEditPresetPill(role: 'save' | 'show'): PIXI.Container {
    const wrap = new PIXI.Container();
    const key =
      role === 'save'
        ? 'furniture_edit_save_preset_icon_nb2'
        : 'furniture_edit_show_preset_icon_nb2';
    const tex = TextureCache.get(key);
    if (tex?.width) {
      wrap.addChild(new PIXI.Sprite(tex));
    } else {
      this._makeEditPresetIconFallback(wrap, role);
    }
    this._syncEditPresetIconLayout(wrap, role);
    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      if (role === 'save') {
        if (RoomLayoutManager.count <= 0) {
          ToastMessage.show('房间内没有家具');
          return;
        }
        this._ensureLayoutPresetPanel().show('save');
      } else {
        this._ensureLayoutPresetPanel().show('apply');
      }
    });
    return wrap;
  }

  private _refreshEditPresetIconTexture(role: 'save' | 'show'): void {
    const btn = role === 'save' ? this._editSavePresetPill : this._editShowPresetPill;
    const key =
      role === 'save'
        ? 'furniture_edit_save_preset_icon_nb2'
        : 'furniture_edit_show_preset_icon_nb2';
    const tex = TextureCache.get(key);
    if (!btn || !tex?.width) return;
    const bg = btn.children[0];
    if (bg instanceof PIXI.Sprite && bg.texture === tex) {
      this._syncEditPresetIconLayout(btn, role);
      return;
    }
    if (bg) {
      btn.removeChild(bg);
      bg.destroy({ children: true });
    }
    btn.addChildAt(new PIXI.Sprite(tex), 0);
    this._syncEditPresetIconLayout(btn, role);
  }

  private _ensureEditPresetPills(): void {
    if (!this._editSavePresetPill) {
      this._editSavePresetPill = this._makeEditPresetPill('save');
    }
    if (!this._editShowPresetPill) {
      this._editShowPresetPill = this._makeEditPresetPill('show');
    }
    for (const [btn, role] of [
      [this._editSavePresetPill, 'save'],
      [this._editShowPresetPill, 'show'],
    ] as const) {
      btn.visible = true;
      btn.eventMode = 'static';
      this._syncEditPresetIconLayout(btn, role);
      this._refreshEditPresetIconTexture(role);
    }
  }

  private _hideEditPresetPills(): void {
    for (const btn of [this._editSavePresetPill, this._editShowPresetPill]) {
      if (!btn) continue;
      btn.visible = false;
      btn.eventMode = 'none';
      if (btn.parent) btn.parent.removeChild(btn);
    }
    if (this._layoutPresetPanel?.isOpen) {
      this._layoutPresetPanel.close();
    }
  }

  private async _onEditClearAllTap(): Promise<void> {
    if (RoomLayoutManager.count <= 0) {
      ToastMessage.show('房间内没有家具');
      return;
    }
    const confirmed = await ConfirmDialog.show(
      '一键清空',
      '清空本房所有摆放？\n家具仍保留，可从托盘再拖入。',
      '清空',
      '取消',
    );
    if (!confirmed) return;

    this._applyClearAllFurnitureInRoom();
    ToastMessage.show('已清空房间家具');
  }

  /** 清空当前房屋布局并刷新编辑态视图 */
  private _applyClearAllFurnitureInRoom(): void {
    RoomLayoutManager.clearCurrentScenePlacements();
    if (this._isEditMode) {
      FurnitureDragSystem.clearAllRoomFurnitureSprites();
      this._editToolbar.hide();
    } else {
      this._renderFurnitureLayout();
    }
    if (this._furnitureTray.isOpen) {
      this._furnitureTray.refresh();
    }
    this._dayNight?.markLightsDirty();
  }

  private _hideEditCompletePill(): void {
    if (!this._editCompletePill) return;
    TweenManager.cancelTarget(this._editCompletePill.scale);
    this._editCompletePill.scale.set(1);
    this._editCompletePill.visible = false;
    this._editCompletePill.eventMode = 'none';
    if (this._editCompletePill.parent) {
      this._editCompletePill.parent.removeChild(this._editCompletePill);
    }
    this._hideEditClearAllPill();
  }

  /** 退出编辑模式 */
  private _exitEditMode(): void {
    if (!this._isEditMode) return;
    this._isEditMode = false;
    this._applyOwnerEditModeInteraction(false);
    this._resetOwnerDragState();
    this._cleanupRoomPanCanvasListeners();

    this._hideEditCompletePill();

    // 移除绿色完成按钮背景（旧版编辑态兼容）
    const toRemoveBg: PIXI.DisplayObject[] = [];
    for (const child of this._editBtn.children) {
      if ((child as any)._editModeBg) toRemoveBg.push(child);
    }
    toRemoveBg.forEach(c => { this._editBtn.removeChild(c); c.destroy(); });

    // 还原编辑按钮（编辑态仅隐藏主钮，退出后恢复显隐与布局）
    const h = Game.logicHeight;
    this._editBtn.position.set(DESIGN_WIDTH / 2, h - 118);
    this._applyShopEditButtonChrome();

    // 恢复脉冲动画
    this._pulseEditBtn();

    // 禁用拖拽系统（自动保存）
    FurnitureDragSystem.disable();

    // 恢复浏览缩放与可摆放区域（本地坐标边界随 viewScale 换算）
    this._resetViewZoom();

    // 关闭家具托盘和工具栏
    this._furnitureTray.close();
    this._editToolbar.hide();

    // 恢复视图缩放 + 移除缩放控件
    this._disableRoomPanSurface();
    this._removeZoomControls();
    this._disablePinchZoom();

    // 恢复按钮显示
    this._setShopHudVisible(true);
    this._returnBtn.visible = true;
    this._settingsBtn.visible = true;
    this._refreshWorldMapBtnVisibility();
    this._refreshWishingBtnVisibility();
    this._refreshNewbieGiftEntryVisibility();
    if (this._miscDrawerRoot) this._miscDrawerRoot.visible = true;
    this._syncGameClubNativeButton();
    for (const { container } of this._activityBtns.values()) {
      container.visible = true;
    }
    // 友谊卡未达开放等级时保持锁态；上面对全部入口统一 visible=true 后需刷新 alpha/锁标与平台专属可见性。
    this._syncAffinityCodexButtonVisibility();
    this._syncFurnitureWorkshopButtonVisibility();
    this._refreshExchangeButtonVisibility();
    this._refreshMidAutumnButtonVisibility();
    this._updateRedDots();

    // 刷新房间渲染
    this._renderFurnitureLayout();
    this._layoutDayNightToggleBtn();
    this._dayNight?.markLightsDirty();

    ToastMessage.show('布局已保存');
    EventBus.emit('furniture:edit_disabled');
  }

  // ─────────────────── 编辑模式缩放控制 ───────────────────

  /** 按当前场景应用编辑视图缩放区间、默认倍率与可摆放边界 */
  private _applySceneEditViewProfile(resetZoom: boolean, trayTopY?: number): void {
    const profile = getSceneRenovationProfile(CurrencyManager.state.sceneId);
    this._viewScaleMin = profile.editViewScaleMin;
    this._viewScaleMax = profile.editViewScaleMax;
    this._viewScalePanBaseline = profile.editViewScaleDefault;
    const topY = trayTopY ?? furnitureTrayOpenTopY(Game.logicHeight, Game.safeBottom);
    if (resetZoom) {
      this._applyViewZoom(profile.editViewScaleDefault);
    } else {
      this._syncRoomContainerTransform();
    }
    this._applySceneLayoutBounds({ trayTopY: topY });
  }

  /** 相对默认缩放的超出量；大房壳默认 <1 时仍可在放大后平移 */
  private _viewScalePanExcess(): number {
    return Math.max(0, this._viewScale - this._viewScalePanBaseline);
  }

  /** 房屋层的屏幕锚点；标准设备底锚，紧凑屏只保留顶区最小操作间距。 */
  private _roomScreenCenterY(): number {
    return computeShopRoomCenterY(
      Game.logicHeight,
      Game.safeTop,
      Game.safeBottom,
      TOP_BAR_HEIGHT,
      PROGRESS_BAR_H,
    );
  }

  /** 放大后限制平移范围，避免拉出过多留白 */
  private _clampRoomPan(): void {
    const s = this._viewScale;
    const excess = this._viewScalePanExcess();
    if (excess <= 0.001) {
      this._roomPanX = 0;
      this._roomPanY = 0;
      return;
    }
    let maxX = DESIGN_WIDTH * 0.44 * excess;
    let maxY = Game.logicHeight * 0.32 * excess;

    const sp = this._shopBuildingSprite;
    if (sp?.texture?.valid) {
      const bw = sp.texture.width * Math.abs(sp.scale.x) * s;
      const bh = sp.texture.height * Math.abs(sp.scale.y) * s;
      const viewH = this._isEditMode
        ? furnitureTrayOpenTopY(Game.logicHeight, Game.safeBottom)
        : computeShopBrowseMaxY(Game.logicHeight, Game.safeBottom);
      maxX = Math.max(maxX, (bw - DESIGN_WIDTH) * 0.5 + 24);
      maxY = Math.max(maxY, (bh - viewH) * 0.45 + 16);
    }

    this._roomPanX = Math.max(-maxX, Math.min(maxX, this._roomPanX));
    this._roomPanY = Math.max(-maxY, Math.min(maxY, this._roomPanY));
  }

  /** 以房屋母版中心为 pivot，整体平移到当前屏幕的底锚位置。 */
  private _syncRoomContainerTransform(): void {
    this._clampRoomPan();
    const cx = DESIGN_WIDTH / 2;
    const canonicalCY = SHOP_ROOM_CANONICAL_CENTER_Y + SHOP_BUILDING_ANCHOR_OFFSET_Y;
    const screenCY = this._roomScreenCenterY() + SHOP_BUILDING_ANCHOR_OFFSET_Y;
    this._roomContainer.pivot.set(cx, canonicalCY);
    this._roomContainer.position.set(cx + this._roomPanX, screenCY + this._roomPanY);
    this._roomContainer.scale.set(this._viewScale);
  }

  /**
   * 房间内容本地坐标 → 设计坐标（与 FurnitureDragSystem 内 _designToLocal 互逆）。
   * 用于把「房间内本地」默认落点换算到设计坐标；落点取自 FURNITURE_TRAY_SPAWN_ROOM_LOCAL（室内地板）。
   */
  private _roomLocalToDesign(localX: number, localY: number): { x: number; y: number } {
    const c = this._roomContainer;
    const s = c.scale.x || 1;
    return {
      x: c.position.x + s * (localX - c.pivot.x),
      y: c.position.y + s * (localY - c.pivot.y),
    };
  }

  /**
   * 设计坐标 → 房间容器本地坐标（与 _roomLocalToDesign / FurnitureDragSystem 互逆）。
   * 摆放边界存的是本地坐标；viewScale≠1 时须把屏幕 Y 限制换算后再写入。
   */
  private _designToRoomLocal(designX: number, designY: number): { x: number; y: number } {
    const c = this._roomContainer;
    const s = c.scale.x || 1;
    return {
      x: (designX - c.position.x) / s + c.pivot.x,
      y: (designY - c.position.y) / s + c.pivot.y,
    };
  }

  /** 按当前场景 + 当前 roomContainer 变换，写入可摆放边界（本地坐标） */
  private _applySceneLayoutBounds(opts?: { trayTopY?: number; browseMaxScreenY?: number }): void {
    const profile = getSceneRenovationProfile(CurrencyManager.state.sceneId);
    const midX = DESIGN_WIDTH / 2;
    let maxScreenY: number;
    if (opts?.trayTopY != null) {
      maxScreenY = opts.trayTopY - 24;
    } else {
      maxScreenY = opts?.browseMaxScreenY
        ?? computeShopBrowseMaxY(Game.logicHeight, Game.safeBottom);
    }
    const maxLocalY = Math.round(this._designToRoomLocal(midX, maxScreenY).y);

    let minX = profile.layoutBounds?.minX ?? 50;
    let maxX = profile.layoutBounds?.maxX ?? 700;
    const minY = profile.layoutBounds?.minY ?? 280;

    // 大房壳（花园别墅等 buildingScaleMultiplier>1）贴图宽于屏幕：须按房壳实际 footprint 扩 X，
    // 否则左右露台/错层区会被默认 50–700 裁掉。
    const sp = this._shopBuildingSprite;
    const BUILDING_BOUNDS_INSET = 14;
    if (sp?.texture?.valid) {
      const bw = sp.texture.width * Math.abs(sp.scale.x);
      const left = sp.position.x - bw / 2;
      const right = sp.position.x + bw / 2;
      minX = Math.min(minX, Math.round(left + BUILDING_BOUNDS_INSET));
      maxX = Math.max(maxX, Math.round(right - BUILDING_BOUNDS_INSET));
    }

    RoomLayoutManager.updateBounds({ minX, maxX, minY, maxY: maxLocalY });
  }

  private _ensureRoomPanHitLayer(): void {
    if (this._roomPanHitLayer) return;
    const g = new PIXI.Graphics();
    g.eventMode = 'static';
    g.cursor = 'grab';
    g.hitArea = new PIXI.Rectangle(0, 0, DESIGN_WIDTH, Game.logicHeight);
    g.zIndex = -8000;
    this._roomPanHitLayer = g;
    this._roomContainer.addChildAt(g, 0);
  }

  private _refreshShopBuildingPanHitAreaIfNeeded(): void {
    if (!this._isEditMode || !this._shopBuildingSprite) return;
    const sp = this._shopBuildingSprite;
    const bw = sp.width;
    const bh = sp.height;
    sp.hitArea = new PIXI.Rectangle(-bw / 2, -bh / 2, bw, bh);
  }

  private _enableRoomPanSurface(): void {
    this._ensureRoomPanHitLayer();
    const layer = this._roomPanHitLayer!;
    layer.eventMode = 'static';
    layer.cursor = 'grab';
    layer.removeAllListeners('pointerdown');
    layer.on('pointerdown', this._handleRoomPanSurfaceDown);

    const sp = this._shopBuildingSprite;
    if (sp) {
      sp.eventMode = 'static';
      sp.cursor = 'grab';
      this._refreshShopBuildingPanHitAreaIfNeeded();
      sp.removeAllListeners('pointerdown');
      sp.on('pointerdown', this._handleRoomPanSurfaceDown);
    }
  }

  private _disableRoomPanSurface(): void {
    this._cleanupRoomPanCanvasListeners();
    if (this._roomPanHitLayer) {
      this._roomPanHitLayer.eventMode = 'none';
      this._roomPanHitLayer.cursor = 'default';
      this._roomPanHitLayer.removeAllListeners('pointerdown');
    }
    const sp = this._shopBuildingSprite;
    if (sp) {
      sp.off('pointerdown', this._handleRoomPanSurfaceDown);
      sp.eventMode = 'auto';
      sp.cursor = 'default';
      sp.hitArea = null;
    }
  }

  private _cleanupRoomPanCanvasListeners(): void {
    this._detachRoomPanCanvas?.();
    this._detachRoomPanCanvas = null;
    this._onRoomPanCanvasMove = null;
    this._onRoomPanCanvasUp = null;
    this._roomPanDragging = false;
  }

  /** 点在建筑底板或房间底层留白处时平移镜头（需已相对默认缩放放大） */
  private _handleRoomPanSurfaceDown = (e: PIXI.FederatedPointerEvent): void => {
    if (!this._isEditMode || this._viewScalePanExcess() <= 0.001) return;
    if (this._roomPanDragging) return;
    const start = this._clientXYFromFederated(e);
    const pid = eventPointerId(e.nativeEvent ?? e) ?? e.pointerId ?? 0;
    e.stopPropagation();
    this._roomPanDragging = true;
    this._roomPanPointerId = pid;
    this._roomPanDragStartClientX = start.x;
    this._roomPanDragStartClientY = start.y;
    this._roomPanDragStartPanX = this._roomPanX;
    this._roomPanDragStartPanY = this._roomPanY;

    const canvas = Game.app.view as HTMLCanvasElement;
    // 微信真机 setPointerCapture 易导致后续 pointerup 到不了家具拖拽，仅开发者工具使用
    if (!Platform.isWechat && !Platform.isHuawei && canvas.setPointerCapture && typeof e.pointerId === 'number') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) { /* 部分环境不支持 */ }
    }

    this._onRoomPanCanvasMove = (ev: unknown) => {
      const moveId = eventPointerId(ev);
      if (!this._roomPanDragging || (moveId !== undefined && moveId !== this._roomPanPointerId)) return;
      const p = eventClientPoint(ev);
      const dxClient = p.x - this._roomPanDragStartClientX;
      const dyClient = p.y - this._roomPanDragStartClientY;
      this._roomPanX = this._roomPanDragStartPanX + dxClient / Game.contentScale;
      this._roomPanY = this._roomPanDragStartPanY + dyClient / Game.contentScale;
      this._syncRoomContainerTransform();
    };

    this._onRoomPanCanvasUp = (ev: unknown) => {
      const upId = eventPointerId(ev);
      if (upId !== undefined && upId !== this._roomPanPointerId) return;
      this._roomPanDragging = false;
      if (canvas.releasePointerCapture && typeof e.pointerId === 'number') {
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch (_) { /* */ }
      }
      this._detachRoomPanCanvas?.();
      this._detachRoomPanCanvas = null;
      this._onRoomPanCanvasMove = null;
      this._onRoomPanCanvasUp = null;
    };

    this._detachRoomPanCanvas?.();
    this._detachRoomPanCanvas = attachCanvasMoveUp(canvas as unknown as TouchCanvasLike, {
      onMove: this._onRoomPanCanvasMove,
      onUp: this._onRoomPanCanvasUp,
      onCancel: this._onRoomPanCanvasUp,
    });
  };

  /** 应用视图缩放 — 以屏幕中心为基点缩放 roomContainer */
  private _applyViewZoom(newScale: number): void {
    const s = Math.max(this._viewScaleMin, Math.min(this._viewScaleMax, newScale));
    this._viewScale = s;
    if (this._viewScalePanExcess() <= 0.001) {
      this._roomPanX = 0;
      this._roomPanY = 0;
    } else {
      this._clampRoomPan();
    }
    this._syncRoomContainerTransform();
    this._syncZoomSliderThumb();
  }

  /** 退出编辑：回到浏览模式的全景缩放 */
  private _resetViewZoom(): void {
    this._applyBrowseViewScale();
  }

  /**
   * 浏览（非编辑）模式：把整个房间容器缩放到当前场景的 browseViewScale，
   * 以房屋母版中心为基点（与编辑模式同一 pivot），令房壳全景可见、人物与家具等比缩小。
   * 大房壳（花园别墅）<1 全景，普通场景默认 1。
   */
  private _applyBrowseViewScale(): void {
    if (this._isEditMode) return;
    const profile = getSceneRenovationProfile(CurrencyManager.state.sceneId);
    this._viewScale = profile.browseViewScale;
    this._roomPanX = 0;
    this._roomPanY = 0;
    this._syncRoomContainerTransform();
    this._applySceneLayoutBounds({
      browseMaxScreenY: computeShopBrowseMaxY(Game.logicHeight, Game.safeBottom),
    });
  }

  /**
   * 屏幕 clientY → 滑杆轨道局部 y（0~轨道高度）。
   * 场景高度必须用 Game.logicHeight，若误用 designHeight 会导致 y 系统性偏小、始终夹到轨道顶端（最大缩放）。
   */
  private _sliderLocalYFromClientY(clientY: number): number {
    const H = this._zoomSliderTrackH;
    const gh = Game.clientToDesign(0, clientY).y;
    const topY = this._zoomSlider?.position.y ?? (Game.logicHeight - H) / 2;
    return Math.max(0, Math.min(H, gh - topY));
  }

  /** 画布级监听用：部分环境 federated nativeEvent 无 clientY，用 Touch 兜底 */
  private _clientYFromBrowserEvent(ev: Event): number | null {
    const pe = ev as PointerEvent & MouseEvent;
    if (typeof pe.clientY === 'number') return pe.clientY;
    const te = ev as TouchEvent;
    const t = te.changedTouches?.[0] ?? te.touches?.[0];
    return t ? t.clientY : null;
  }

  private _pointerIdFromBrowserEvent(ev: Event): number {
    const pe = ev as PointerEvent;
    if (typeof pe.pointerId === 'number') return pe.pointerId;
    const te = ev as TouchEvent;
    const t = te.changedTouches?.[0] ?? te.touches?.[0];
    return t?.identifier ?? 0;
  }

  /** 构建缩放滑杆：整体靠右减少挡家具；仅圆形滑块可交互，轨道不响应 */
  private _buildZoomControls(): void {
    if (this._zoomSlider) return;

    /** 尽量贴右，竖条少盖住房间画面 */
    const EDGE_INSET = 6;
    const TRACK_W = 16;
    const H = this._zoomSliderTrackH;
    const cy = (Game.logicHeight - H) / 2;

    const root = new PIXI.Container();
    root.position.set(DESIGN_WIDTH - EDGE_INSET, cy);
    /** `none` 会在 Pixi 命中阶段整枝子树，thumb 永远点不到；`passive` 自身不挡点、子节点仍可测 */
    root.eventMode = 'passive';
    root.interactiveChildren = true;
    /** 高于房间与飞星，低于升星弹窗(8500) */
    root.zIndex = 8300;

    const track = new PIXI.Graphics();
    track.eventMode = 'none';
    track.beginFill(0xFFFFFF, 0.38);
    track.drawRoundedRect(-TRACK_W, 0, TRACK_W, H, Math.min(8, TRACK_W / 2));
    track.endFill();
    track.lineStyle(2, 0x2C1810, 0.18);
    track.drawRoundedRect(-TRACK_W, 0, TRACK_W, H, Math.min(8, TRACK_W / 2));
    root.addChild(track);

    const thumb = new PIXI.Graphics();
    thumb.eventMode = 'static';
    thumb.cursor = 'pointer';
    root.addChild(thumb);
    this._zoomSliderThumb = thumb;

    this._zoomSlider = root;
    this.container.addChild(root);
    this._syncZoomSliderThumb();

    thumb.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      const native = e.nativeEvent as Event | undefined;
      if (!native) return;
      const startY = this._clientYFromBrowserEvent(native);
      if (startY == null) return;

      const now = Date.now();
      if (now - this._zoomSliderLastTap < 280) {
        this._applyViewZoom(getSceneRenovationProfile(CurrencyManager.state.sceneId).editViewScaleDefault);
        this._zoomSliderLastTap = 0;
        return;
      }
      this._zoomSliderLastTap = now;

      if (this._zoomSliderDragging) return;
      this._zoomSliderDragging = true;
      this._zoomSliderDragActive = true;
      const pid = this._pointerIdFromBrowserEvent(native);
      this._zoomSliderPointerId = pid;

      const canvas = Game.app.view as HTMLCanvasElement;
      if (canvas.setPointerCapture && typeof (native as PointerEvent).pointerId === 'number') {
        try {
          canvas.setPointerCapture((native as PointerEvent).pointerId);
        } catch (_) { /* */ }
      }

      const ly0 = this._sliderLocalYFromClientY(startY);
      this._applyViewZoom(this._scaleFromTrackY(ly0));

      this._onZoomSliderCanvasMove = (ev: unknown) => {
        if (!this._zoomSliderDragging || !this._zoomSlider) return;
        const movePid = eventPointerId(ev) ?? this._pointerIdFromBrowserEvent(ev as Event);
        if (this._zoomSliderPointerId && movePid !== this._zoomSliderPointerId) return;
        const cy = eventClientPoint(ev).y || this._clientYFromBrowserEvent(ev as Event);
        if (cy == null) return;
        const ly2 = this._sliderLocalYFromClientY(cy);
        this._applyViewZoom(this._scaleFromTrackY(ly2));
      };

      this._onZoomSliderCanvasUp = (ev: unknown) => {
        const upPid = eventPointerId(ev) ?? this._pointerIdFromBrowserEvent(ev as Event);
        if (this._zoomSliderPointerId && upPid !== this._zoomSliderPointerId) return;
        this._zoomSliderDragging = false;
        this._zoomSliderDragActive = false;
        this._zoomSliderPointerId = 0;
        const pe = ev as PointerEvent;
        if (canvas.releasePointerCapture && typeof pe.pointerId === 'number') {
          try {
            canvas.releasePointerCapture(pe.pointerId);
          } catch (_) { /* */ }
        }
        this._detachZoomSliderCanvas?.();
        this._detachZoomSliderCanvas = null;
        this._onZoomSliderCanvasMove = null;
        this._onZoomSliderCanvasUp = null;
      };

      this._detachZoomSliderCanvas?.();
      this._detachZoomSliderCanvas = attachCanvasMoveUp(canvas as unknown as TouchCanvasLike, {
        onMove: this._onZoomSliderCanvasMove,
        onUp: this._onZoomSliderCanvasUp,
        onCancel: this._onZoomSliderCanvasUp,
      });
    });
  }

  /** 滑杆 y（0=顶）→ 缩放值 */
  private _scaleFromTrackY(y: number): number {
    const t = 1 - y / this._zoomSliderTrackH;
    return this._viewScaleMin + t * (this._viewScaleMax - this._viewScaleMin);
  }

  private _syncZoomSliderThumb(): void {
    if (!this._zoomSliderThumb || !this._zoomSlider) return;
    const H = this._zoomSliderTrackH;
    const t = (this._viewScale - this._viewScaleMin) / (this._viewScaleMax - this._viewScaleMin);
    const y = H * (1 - Math.max(0, Math.min(1, t)));
    const cx = -8;
    const r = 22;
    const g = this._zoomSliderThumb;
    g.clear();
    g.beginFill(0xFFFDF8, 0.92);
    g.lineStyle(2.5, 0x5D4037, 0.35);
    g.drawCircle(cx, y, r);
    g.endFill();
    g.beginFill(0xFFFFFF, 0.45);
    g.drawCircle(cx - 5, y - 5, r * 0.35);
    g.endFill();
    const hitR = 28;
    g.hitArea = new PIXI.Circle(cx, y, hitR);
  }

  /** 移除缩放滑杆 */
  private _removeZoomControls(): void {
    this._zoomSliderDragging = false;
    this._zoomSliderDragActive = false;
    this._detachZoomSliderCanvas?.();
    this._detachZoomSliderCanvas = null;
    this._onZoomSliderCanvasMove = null;
    this._onZoomSliderCanvasUp = null;
    if (this._zoomSlider) {
      this._zoomSlider.parent?.removeChild(this._zoomSlider);
      this._zoomSlider.destroy({ children: true });
      this._zoomSlider = null;
    }
    this._zoomSliderThumb = null;
  }

  /** 启用双指捏合缩放手势 */
  private _enablePinchZoom(): void {
    const canvas = Game.app.view as TouchCanvasLike | undefined;
    if (!canvas?.addEventListener) return;

    this._onPinchDown = (e: unknown) => {
      if (!this._isEditMode) return;
      const pts = eventTouchPoints(e);
      if (pts.length >= 2) {
        this._pinchPointers.clear();
        for (const p of pts) this._pinchPointers.set(p.id, { x: p.x, y: p.y });
        return;
      }
      if (pts.length === 1) {
        this._pinchPointers.set(pts[0].id, { x: pts[0].x, y: pts[0].y });
      }
    };

    this._onPinchMove = (e: unknown) => {
      if (!this._isEditMode) return;
      const pts = eventTouchPoints(e);
      if (pts.length >= 2) {
        this._pinchPointers.clear();
        for (const p of pts) this._pinchPointers.set(p.id, { x: p.x, y: p.y });
      } else if (pts.length === 1) {
        this._pinchPointers.set(pts[0].id, { x: pts[0].x, y: pts[0].y });
      }

      if (this._pinchPointers.size === 2) {
        const pair = Array.from(this._pinchPointers.values());
        const dx = pair[0].x - pair[1].x;
        const dy = pair[0].y - pair[1].y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (this._pinchStartDist === 0) {
          this._pinchStartDist = dist;
          this._pinchStartScale = this._viewScale;
        } else {
          const ratio = dist / this._pinchStartDist;
          this._applyViewZoom(this._pinchStartScale * ratio);
        }
      }
    };

    this._onPinchUp = (e: unknown) => {
      const ev = e as { touches?: ArrayLike<unknown> };
      if (ev.touches) {
        this._pinchPointers.clear();
        for (const p of eventTouchPoints(e)) this._pinchPointers.set(p.id, { x: p.x, y: p.y });
      } else {
        const id = eventPointerId(e);
        if (id !== undefined) this._pinchPointers.delete(id);
      }
      if (this._pinchPointers.size < 2) {
        this._pinchStartDist = 0;
      }
    };

    this._detachPinchCanvas?.();
    this._detachPinchCanvas = attachCanvasMoveUp(canvas, {
      onDown: this._onPinchDown,
      onMove: this._onPinchMove,
      onUp: this._onPinchUp,
      onCancel: this._onPinchUp,
    });
  }

  /** 禁用双指缩放手势 */
  private _disablePinchZoom(): void {
    this._detachPinchCanvas?.();
    this._detachPinchCanvas = null;
    this._onPinchDown = null;
    this._onPinchMove = null;
    this._onPinchUp = null;
    this._pinchPointers.clear();
    this._pinchStartDist = 0;
  }

  // ─────────────────── 动画 ───────────────────

  /** 进入花店场景的过渡动画 */
  private _playEnterAnim(instant = false): void {
    if (instant) {
      this.container.alpha = 1;
      if (this._roomContainer) {
        TweenManager.cancelTarget(this._roomContainer);
      }
      return;
    }

    this.container.alpha = 0;
    TweenManager.to({
      target: this.container,
      props: { alpha: 1 },
      duration: 0.28,
      ease: Ease.easeOutQuad,
    });

    if (this._roomContainer) {
      const origY = this._roomContainer.y;
      this._roomContainer.y = origY + 40;
      TweenManager.to({
        target: this._roomContainer,
        props: { y: origY },
        duration: 0.35,
        delay: 0.05,
        ease: Ease.easeOutBack,
      });
    }
  }

  /** 返回棋盘的过渡动画 */
  private _playReturnAnim(): void {
    // 按钮弹跳
    TweenManager.cancelTarget(this._returnBtn.scale);
    this._returnBtn.scale.set(0.8);
    TweenManager.to({
      target: this._returnBtn.scale,
      props: { x: 1, y: 1 },
      duration: 0.2,
      ease: Ease.easeOutBack,
    });

    // 整体淡出 → 切换场景
    TweenManager.to({
      target: this.container,
      props: { alpha: 0 },
      duration: 0.3,
      delay: 0.1,
      ease: Ease.easeInQuad,
      onComplete: () => {
        SceneManager.switchTo('main');
      },
    });
  }

  /** 花店场景：货币飞当前 TopBar；棋盘类奖励飞回合成入口并入收纳盒 */
  private _createShopRewardFlyBindings(): RewardFlyBindings {
    const topBar = this._topBar;
    const returnBtn = this._returnBtn;
    return {
      getCurrencyTarget(type: string) {
        const posMap: Record<string, { pos: { x: number; y: number }; flash: () => void }> = {
          gold: { pos: topBar.getHuayuanIconPos(), flash: () => topBar.flashHuayuan() },
          huayuan: { pos: topBar.getHuayuanIconPos(), flash: () => topBar.flashHuayuan() },
          diamond: { pos: topBar.getDiamondIconPos(), flash: () => topBar.flashDiamond() },
          stamina: { pos: topBar.getStaminaIconPos(), flash: () => topBar.flashStamina() },
          flowerSignTicket: { pos: topBar.getDiamondIconPos(), flash: () => topBar.flashDiamond() },
        };
        const info = posMap[type];
        if (!info) return null;
        const endGlobal = topBar.toGlobal(new PIXI.Point(info.pos.x, info.pos.y));
        return { endGlobal, onArrived: info.flash };
      },
      planBoardPieces(pieces) {
        const endGlobal = returnBtn.toGlobal(new PIXI.Point(0, 0));
        const plans = pieces.map(p => ({
          textureKey: p.textureKey,
          endGlobal,
          onLand: () => { RewardBoxManager.addItem(p.itemId, 1); },
        }));
        return { plans, overflowCount: 0 };
      },
      getRewardBoxFlyTarget() {
        const endGlobal = returnBtn.toGlobal(new PIXI.Point(0, 0));
        return { endGlobal };
      },
    };
  }

  // ─────────────────── 更新 ───────────────────

  private _update = (): void => {
    const dt = Game.ticker.deltaMS / 1000;
    CurrencyManager.update(dt);
    WarehouseManager.updateWarehouseCooldowns(dt);
    SaveManager.update(dt);
    this._topBar.updateTimer();
    EventBus.emit('staminaPanel:updateTimer');
    this._updateRedDots();
    this._updateOwnerBlink(dt);
    this._newbieGiftPackEntry?.tickBreath();
    this._dayNight?.update(dt);
  };

  /** 店主眨眼动画：每隔一段时间闭眼 0.15 秒 */
  private _updateOwnerBlink(dt: number): void {
    if (!this._ownerSprite) return;

    this._blinkTimer += dt;

    if (this._isBlinking) {
      if (this._blinkTimer >= 0.15) {
        this._isBlinking = false;
        this._blinkTimer = 0;
        this._blinkInterval = 2.5 + Math.random() * 3;
        const openTex = TextureCache.get(this._ownerFullOpenTexKey())
          ?? TextureCache.get('owner_full_default');
        if (openTex) this._ownerSprite.texture = openTex;
      }
    } else {
      if (this._blinkTimer >= this._blinkInterval) {
        this._isBlinking = true;
        this._blinkTimer = 0;
        const closedTex = TextureCache.get(this._ownerFullBlinkTexKey())
          ?? TextureCache.get('owner_full_default_blink');
        if (closedTex) this._ownerSprite.texture = closedTex;
      }
    }
  }

  private _updateRedDots(): void {
    // 签到红点
    const checkinBtn = this._activityBtns.get('checkin');
    if (checkinBtn) checkinBtn.redDot.visible = CheckInManager.canCheckIn;

    // 任务红点
    const questBtn = this._activityBtns.get('quest');
    if (questBtn) questBtn.redDot.visible = QuestManager.hasClaimableQuest;

    // 成长之路红点（有可领任务或章节大奖）
    const growthBtn = this._activityBtns.get('growth');
    if (growthBtn) growthBtn.redDot.visible = GrowthQuestManager.hasClaimable();

    // 游戏圈福利红点
    const gameClubBtn = this._activityBtns.get('game_club');
    if (gameClubBtn) {
      if (!this._isEditMode) {
        gameClubBtn.container.visible = GameClubManager.isEntryVisible;
      }
      gameClubBtn.redDot.visible = gameClubBtn.container.visible && GameClubManager.hasRedDot;
    }

    // 兑换活动红点
    const exchangeBtn = this._activityBtns.get('exchange_event');
    if (exchangeBtn) {
      exchangeBtn.redDot.visible = exchangeBtn.container.visible
        && ExchangeEventManager.hasRedDot;
    }

    const midAutumnBtn = this._activityBtns.get('mid_autumn');
    if (midAutumnBtn) {
      midAutumnBtn.redDot.visible = midAutumnBtn.container.visible
        && WheelEventManager.hasRedDot;
    }

    // 装修红点（有可购买的新装饰）
    const decoBtn = this._activityBtns.get('deco');
    if (decoBtn) decoBtn.redDot.visible = DecorationManager.hasAffordableNew();

    this._refreshWorldMapBtnVisibility();
    this._refreshWishingBtnVisibility();
    this._syncFurnitureWorkshopButtonVisibility();
  }

  /**
   * 截取当前装修房间（建筑底板 + 家具 + 店主）供大地图「花花妙屋」节点展示。
   * 仅在花店场景内调用；返回的 RenderTexture 由调用方（WorldMapPanel）负责 destroy。
   *
   * 微信等环境下 `generateTexture` 偶发空图/失败，故优先用 **world getBounds + render(transform)**。
   */
  captureRoomThumbnailForMap(maxSide: number = LIVE_HOUSE_THUMB_CAPTURE_MAX): PIXI.RenderTexture | null {
    const room = this._roomContainer;
    if (!room || room.destroyed || !this._shopBuildingSprite) return null;
    const renderer = Game.app.renderer as PIXI.Renderer;
    try {
      // 勿对 Game.stage 链式调用 updateTransform：stage.parent 为 null 时 Pixi Container 会读 parent.transform 崩溃。
      // 变换已由每帧 render(stage) 更新；getBounds/getLocalBounds 会自根向上 _recursivePostUpdateTransform。

      const manual = this._captureRoomToRtViaWorldBounds(renderer, room, maxSide);
      if (manual) return manual;

      const lb = room.getLocalBounds();
      if (lb.width < 4 || lb.height < 4) {
        console.warn('[ShopScene] captureRoomThumbnailForMap: empty local bounds', lb.x, lb.y, lb.width, lb.height);
        return null;
      }

      let fullRt: PIXI.RenderTexture | null = null;
      try {
        fullRt = renderer.generateTexture(room, { resolution: 1 });
      } catch (e) {
        console.warn('[ShopScene] generateTexture failed', e);
        return null;
      }
      if (!fullRt || fullRt.destroyed || fullRt.width < 2 || fullRt.height < 2) {
        fullRt?.destroy(true);
        return null;
      }
      return this._downscaleRenderTextureToMaxSide(renderer, fullRt, maxSide);
    } catch (e) {
      console.warn('[ShopScene] captureRoomThumbnailForMap failed', e);
      return null;
    }
  }

  /**
   * 用世界轴对齐包围盒截图（与 generateTexture 内部 tempTransform 路径解耦）。
   */
  private _captureRoomToRtViaWorldBounds(
    renderer: PIXI.Renderer,
    room: PIXI.Container,
    maxSide: number,
  ): PIXI.RenderTexture | null {
    try {
      const b = room.getBounds(false);
      if (!b || b.width < 4 || b.height < 4) {
        console.warn('[ShopScene] world bounds too small for thumb', b?.width, b?.height);
        return null;
      }
      const rw = Math.min(2048, Math.max(2, Math.ceil(b.width)));
      const rh = Math.min(2048, Math.max(2, Math.ceil(b.height)));
      const cap = PIXI.RenderTexture.create({ width: rw, height: rh });
      const m = new PIXI.Matrix();
      m.translate(-b.x, -b.y);
      renderer.render(room, { renderTexture: cap, clear: true, transform: m });
      return this._downscaleRenderTextureToMaxSide(renderer, cap, maxSide);
    } catch (e) {
      console.warn('[ShopScene] _captureRoomToRtViaWorldBounds failed', e);
      return null;
    }
  }

  /** 将已生成的 RT 最长边压到 maxSide；若已足够小则原样返回 */
  private _downscaleRenderTextureToMaxSide(
    renderer: PIXI.Renderer,
    src: PIXI.RenderTexture,
    maxSide: number,
  ): PIXI.RenderTexture {
    const fw = src.width;
    const fh = src.height;
    const maxD = Math.max(fw, fh);
    if (maxD <= maxSide) return src;

    const scale = maxSide / maxD;
    const outW = Math.max(2, Math.round(fw * scale));
    const outH = Math.max(2, Math.round(fh * scale));
    const outRt = PIXI.RenderTexture.create({ width: outW, height: outH });
    const spr = new PIXI.Sprite(src);
    spr.position.set(0, 0);
    spr.scale.set(scale, scale);
    renderer.render(spr, { renderTexture: outRt, clear: true });
    spr.texture = PIXI.Texture.EMPTY;
    spr.destroy({ children: true });
    src.destroy(true);
    return outRt;
  }

}
