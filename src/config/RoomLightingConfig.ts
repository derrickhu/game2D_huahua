/**
 * 房屋昼夜光照系统 — 发光家具光源配置
 *
 * 约定：
 * - 家具 Sprite 锚点为 `(0.5, 0.8)`（水平居中，纵向下部脚点附近）。
 * - `offsetX` / `offsetY` 为相对家具显示宽高 `(w, h)` 的归一化偏移：
 *   - `offsetX = 0` 表示居中；若家具水平翻转 (`scale.x < 0`)，系统会自动镜像 `offsetX`。
 *   - `offsetY = -0.55` 约在灯罩/顶部位置；`-0.22` 约在壁炉火膛位置。
 * - `radius` 为房间本地坐标下的照亮半径（像素），会随家具摆放缩放 `placement.scale` 温和联动。
 * - `stateOverrides` 可按交互家具的不同状态（如开/关灯、旺火/余烬、烟花/飘雪）动态切换或熄灭光源（`null` 表示不发光）。
 */

import { DECO_MAP } from '@/config/DecorationConfig';
import { FURNITURE_RENDER_MAP } from '@/config/FurnitureRenderConfig';

export interface FurnitureLightStateOverride {
  intensity: number;
  radius?: number;
  color?: number;
  flicker?: boolean;
  offsetX?: number;
  offsetY?: number;
}

export interface FurnitureLightEmitSpec {
  /** 相对家具宽度的 X 偏移（默认 0） */
  offsetX?: number;
  /** 相对家具高度的 Y 偏移（锚点在 0.8，灯罩一般在 -0.45 ~ -0.60） */
  offsetY?: number;
  /** 房间本地坐标照亮半径（px） */
  radius: number;
  /** 主光色（Hex） */
  color: number;
  /** 光强 0.25 ~ 1.15 */
  intensity: number;
  /** 是否带有柔和烛火/炉火摇曳呼吸 */
  flicker?: boolean;
  /** 顶部光晕额外倍率（默认 1，灯笼/水晶灯/壁炉可略增强） */
  haloScale?: number;
  /** 按交互状态覆盖或熄灭（`null` 表示该状态不发光） */
  stateOverrides?: Record<string, FurnitureLightStateOverride | null>;
}

export interface ResolvedFurnitureLight {
  offsetX: number;
  offsetY: number;
  radius: number;
  color: number;
  intensity: number;
  flicker: boolean;
  haloScale: number;
}

/** 显式配置的发光家具表（按主题与光源质感精细调校，整体保持柔和微光不刺眼） */
export const FURNITURE_LIGHT_EMIT_MAP: Record<string, FurnitureLightEmitSpec> = {
  // ---- 工坊 · 可交互光源家具 ----
  workshop_balloon_lamp: {
    offsetY: -0.50,
    radius: 190,
    color: 0xffd078,
    intensity: 0.72,
    flicker: false,
    haloScale: 0.85,
    stateOverrides: {
      off: null,
      on: { intensity: 0.72, radius: 190, color: 0xffd078 },
    },
  },
  workshop_winter_fireplace: {
    offsetY: -0.22,
    radius: 205,
    color: 0xff8c3a,
    intensity: 0.78,
    flicker: true,
    haloScale: 0.95,
    stateOverrides: {
      lit: { intensity: 0.78, radius: 205, color: 0xff8c3a, flicker: true },
      ember: { intensity: 0.36, radius: 120, color: 0xff692b, flicker: true },
    },
  },
  workshop_winter_fireplace_honey: {
    offsetY: -0.22,
    radius: 205,
    color: 0xff9242,
    intensity: 0.78,
    flicker: true,
    haloScale: 0.95,
    stateOverrides: {
      lit: { intensity: 0.78, radius: 205, color: 0xff9242, flicker: true },
      ember: { intensity: 0.36, radius: 120, color: 0xff692b, flicker: true },
    },
  },
  workshop_newyear_firework_window: {
    offsetY: -0.44,
    radius: 195,
    color: 0xffcf7a,
    intensity: 0.72,
    flicker: true,
    haloScale: 0.92,
    stateOverrides: {
      snow: { intensity: 0.40, radius: 150, color: 0xa6cbff, flicker: false },
      firework: { intensity: 0.76, radius: 205, color: 0xffcf7a, flicker: true },
    },
  },
  workshop_moon_sheer_window: {
    offsetY: -0.44,
    radius: 185,
    color: 0xcde2ff,
    intensity: 0.62,
    flicker: false,
    haloScale: 0.88,
    stateOverrides: {
      sheer: { intensity: 0.38, radius: 145, color: 0xb5d0ff },
      open: { intensity: 0.68, radius: 195, color: 0xd8ebff },
    },
  },
  workshop_seed_gacha: {
    offsetY: -0.44,
    radius: 125,
    color: 0xffc6e3,
    intensity: 0.56,
    flicker: false,
    haloScale: 0.82,
    stateOverrides: {
      idle: null,
      prize: { intensity: 0.58, radius: 125, color: 0xffc6e3 },
    },
  },

  // ---- 工坊 · 常亮灯饰 / 节庆挂饰 ----
  workshop_arc_floor_lamp: {
    offsetY: -0.56,
    radius: 185,
    color: 0xffda8c,
    intensity: 0.70,
    haloScale: 0.88,
  },
  workshop_arc_floor_lamp_mint: {
    offsetY: -0.56,
    radius: 185,
    color: 0xffe09c,
    intensity: 0.70,
    haloScale: 0.88,
  },
  workshop_winter_red_lantern: {
    offsetY: -0.42,
    radius: 175,
    color: 0xff8247,
    intensity: 0.74,
    flicker: true,
    haloScale: 0.92,
  },
  workshop_winter_pine_tree: {
    offsetY: -0.44,
    radius: 155,
    color: 0xffe18f,
    intensity: 0.58,
    flicker: true,
    haloScale: 0.85,
  },
  workshop_winter_pine_tree_blue: {
    offsetY: -0.44,
    radius: 155,
    color: 0xaee6ff,
    intensity: 0.58,
    flicker: true,
    haloScale: 0.85,
  },
  workshop_winter_pine_tree_sakura: {
    offsetY: -0.44,
    radius: 155,
    color: 0xffc2dd,
    intensity: 0.58,
    flicker: true,
    haloScale: 0.85,
  },

  // ---- 基础花坊灯具与壁炉 ----
  light_desk: { offsetY: -0.46, radius: 145, color: 0xffdb8f, intensity: 0.66, haloScale: 0.82 },
  light_floor: { offsetY: -0.56, radius: 175, color: 0xffe09a, intensity: 0.68, haloScale: 0.82 },
  light_pendant: { offsetY: -0.54, radius: 175, color: 0xffd98a, intensity: 0.68, haloScale: 0.84 },
  light_crystal: { offsetY: -0.48, radius: 195, color: 0xfff0c8, intensity: 0.74, haloScale: 0.88 },
  light_plant_strip: { offsetY: -0.48, radius: 155, color: 0xffd2ee, intensity: 0.62, haloScale: 0.82 },
  orn_candle: { offsetY: -0.48, radius: 120, color: 0xffaa52, intensity: 0.62, flicker: true, haloScale: 0.82 },
  orn_fireplace: { offsetY: -0.24, radius: 195, color: 0xff8f3f, intensity: 0.76, flicker: true, haloScale: 0.92 },

  // ---- 节庆 / 活动灯具 ----
  event_golden_autumn_maple_floor_lamp: { offsetY: -0.56, radius: 180, color: 0xffb35c, intensity: 0.72, haloScale: 0.88 },
  season_summer_light: { offsetY: -0.52, radius: 170, color: 0xffda6e, intensity: 0.68, haloScale: 0.85 },
  season_autumn_orn: { offsetY: -0.36, radius: 150, color: 0xff9238, intensity: 0.68, flicker: true, haloScale: 0.85 },
  season_winter_orn: { offsetY: -0.24, radius: 200, color: 0xff8c3a, intensity: 0.76, flicker: true, haloScale: 0.92 },
  affinity_season_s1_signlight: { offsetY: -0.42, radius: 165, color: 0xffc6df, intensity: 0.68, haloScale: 0.86 },
  affinity_celebrity_dressing_mirror: { offsetY: -0.46, radius: 155, color: 0xffe8b8, intensity: 0.58, haloScale: 0.82 },

  // ---- 花园别墅 / 进阶等级灯具 ----
  villa_salon_floor_lamp: { offsetY: -0.56, radius: 185, color: 0xffd39a, intensity: 0.70, haloScale: 0.88 },
  villa_salon_crystal_chandelier: { offsetY: -0.54, radius: 195, color: 0xffedc4, intensity: 0.74, haloScale: 0.90 },
  villa_moon_bedside_lamp: { offsetY: -0.48, radius: 160, color: 0xd8e8ff, intensity: 0.68, haloScale: 0.86 },
  villa_moon_vanity: { offsetY: -0.54, radius: 160, color: 0xffe9bd, intensity: 0.60, haloScale: 0.82 },
  deco_late_lv8_light_01: { offsetY: -0.44, radius: 155, color: 0xffc56e, intensity: 0.68, flicker: true, haloScale: 0.85 },
  deco_lv14_light_blossom_sconce: { offsetY: -0.44, radius: 155, color: 0xffd3df, intensity: 0.66, haloScale: 0.85 },
  deco_lv18_light_firefly_lamp: { offsetY: -0.52, radius: 175, color: 0xc2ffae, intensity: 0.70, flicker: true, haloScale: 0.88 },
  light_cream_globe_sconce: { offsetY: -0.44, radius: 155, color: 0xffe4ad, intensity: 0.66, haloScale: 0.84 },
  light_cottage_cream_floor_lamp: { offsetY: -0.56, radius: 180, color: 0xffdc92, intensity: 0.70, haloScale: 0.86 },
  deco_lv19_light_aurora_floor_lantern: { offsetY: -0.56, radius: 190, color: 0x9deeff, intensity: 0.72, haloScale: 0.90 },
  deco_lv15_light_terrarium_lamp: { offsetY: -0.48, radius: 165, color: 0xcbf7b5, intensity: 0.68, haloScale: 0.85 },
  deco_lv19_table_stardust_aroma: { offsetY: -0.45, radius: 135, color: 0xdcc8ff, intensity: 0.56, flicker: true, haloScale: 0.82 },

  // ---- 现代 / 串灯 / 主题房灯饰 ----
  modern_wall_fairy_lights: { offsetY: -0.44, radius: 185, color: 0xffe49e, intensity: 0.68, flicker: true, haloScale: 0.88 },
  modern_plant_grow_light_shelf: { offsetY: -0.48, radius: 160, color: 0xffd8f0, intensity: 0.58, haloScale: 0.82 },
  azure_lazy_star_lantern_string: { offsetY: -0.44, radius: 180, color: 0xa8e0ff, intensity: 0.68, flicker: true, haloScale: 0.88 },
  tea_paper_lantern: { offsetY: -0.44, radius: 165, color: 0xffcf7d, intensity: 0.70, flicker: true, haloScale: 0.85 },
  tree_star_lamp: { offsetY: -0.5, radius: 175, color: 0xffe48f, intensity: 0.70, flicker: true, haloScale: 0.88 },
  tree_moon_window: { offsetY: -0.44, radius: 175, color: 0xbed8ff, intensity: 0.60, haloScale: 0.85 },
  dream_cloud_floor_lamp: { offsetY: -0.56, radius: 185, color: 0xffd6f0, intensity: 0.70, haloScale: 0.88 },
  dream_cloud_moon_nightstand: { offsetY: -0.48, radius: 145, color: 0xffe4a8, intensity: 0.60, haloScale: 0.82 },
  folk_pole_lantern: { offsetY: -0.56, radius: 180, color: 0xffae5c, intensity: 0.70, flicker: true, haloScale: 0.88 },
  ancient_stone_lantern: { offsetY: -0.48, radius: 155, color: 0xffbd6b, intensity: 0.66, flicker: true, haloScale: 0.85 },
  cake_light_pendant_macaron: { offsetY: -0.52, radius: 170, color: 0xffcfe2, intensity: 0.68, haloScale: 0.85 },
  checkin_m1_butterfly_wall_lamp: { offsetY: -0.44, radius: 165, color: 0xcce8ff, intensity: 0.66, flicker: true, haloScale: 0.85 },
  qinglian_lotus_lamp: { offsetY: -0.54, radius: 175, color: 0xffc9dc, intensity: 0.70, haloScale: 0.88 },
  qinglian_lantern_frame: { offsetY: -0.52, radius: 170, color: 0xffbe70, intensity: 0.68, flicker: true, haloScale: 0.86 },
  qingfeng_lily_trio_lamp: { offsetY: -0.56, radius: 185, color: 0xfff0b8, intensity: 0.70, haloScale: 0.88 },
  wildloft_pebble_lamp: { offsetY: -0.5, radius: 165, color: 0xffdc9a, intensity: 0.68, haloScale: 0.85 },
  wildloft_seaglass_lamp: { offsetY: -0.5, radius: 170, color: 0x9cf0e2, intensity: 0.70, haloScale: 0.86 },
  wildloft_salt_lamp: { offsetY: -0.42, radius: 140, color: 0xff9f68, intensity: 0.68, flicker: true, haloScale: 0.85 },
  duskshore_dusk_lamp: { offsetY: -0.54, radius: 180, color: 0xffb88c, intensity: 0.70, haloScale: 0.88 },
  duskshore_float_table: { offsetY: -0.36, radius: 140, color: 0xffd394, intensity: 0.58, haloScale: 0.82 },
  duskshore_firefly_lamp: { offsetY: -0.48, radius: 160, color: 0xbaffb3, intensity: 0.70, flicker: true, haloScale: 0.88 },
  tideloft_nest_lamp: { offsetY: -0.52, radius: 170, color: 0xffe09c, intensity: 0.68, haloScale: 0.86 },
  brook_rose_garland_wall: { offsetY: -0.44, radius: 165, color: 0xffd0de, intensity: 0.64, flicker: true, haloScale: 0.85 },
  tidecons_jasmine_chandelier_lamp: { offsetY: -0.56, radius: 190, color: 0xfff2c2, intensity: 0.72, haloScale: 0.88 },
  sakurapav_petal_palace_lamp: { offsetY: -0.54, radius: 180, color: 0xffc2d9, intensity: 0.70, flicker: true, haloScale: 0.88 },
  sakurapav_moon_window_wall: { offsetY: -0.44, radius: 175, color: 0xffd8d2, intensity: 0.60, haloScale: 0.85 },
  sakurapav_mirror_lotus_basin: { offsetY: -0.42, radius: 145, color: 0xffcf8f, intensity: 0.58, flicker: true, haloScale: 0.82 },
};

const AUTO_LAMP_NAME_RE = /灯|烛|壁炉|暖炉|萤火|灯笼|宫灯|吊灯|台灯|落地灯|壁灯|串灯|灯箱/;
const NON_LIGHT_APPLIANCE_RE = /冰箱|冰柜|烤箱|电扇|风扇|加湿器|收音机|留声机|咖啡|电视|空调|洗衣机|扫地机|烘衣|饮料|烤肠|冰淇淋|搅拌机|喷泉机|热水壶/;

/**
 * 根据家具 ID 与当前交互状态解析最终光源参数；不发光则返回 null。
 * 未来新增任何名称含「灯 / 烛 / 壁炉 / 灯笼」的家具都会自动获得默认暖光，也可在上方表里精细调校。
 */
export function resolveFurnitureLightEmit(
  decoId: string,
  interactionState?: string,
): ResolvedFurnitureLight | null {
  let spec = FURNITURE_LIGHT_EMIT_MAP[decoId];

  if (!spec) {
    const deco = DECO_MAP.get(decoId);
    if (!deco) return null;
    if (!AUTO_LAMP_NAME_RE.test(deco.name) || NON_LIGHT_APPLIANCE_RE.test(deco.name)) {
      return null;
    }
    const isWarmFlame = /烛|壁炉|暖炉|灯笼/.test(deco.name);
    spec = {
      offsetY: /壁炉|暖炉/.test(deco.name) ? -0.24 : -0.48,
      radius: 165,
      color: isWarmFlame ? 0xffa654 : 0xffdc92,
      intensity: 0.68,
      flicker: isWarmFlame,
      haloScale: 0.85,
    };
  }

  let effectiveState = interactionState;
  if (!effectiveState) {
    const renderDef = FURNITURE_RENDER_MAP.get(decoId);
    if (renderDef?.interaction) {
      effectiveState = renderDef.interaction.defaultState;
    }
  }

  if (spec.stateOverrides && effectiveState && effectiveState in spec.stateOverrides) {
    const ov = spec.stateOverrides[effectiveState];
    if (!ov) return null;
    return {
      offsetX: ov.offsetX ?? spec.offsetX ?? 0,
      offsetY: ov.offsetY ?? spec.offsetY ?? -0.46,
      radius: ov.radius ?? spec.radius,
      color: ov.color ?? spec.color,
      intensity: ov.intensity,
      flicker: ov.flicker ?? spec.flicker ?? false,
      haloScale: spec.haloScale ?? 1,
    };
  }

  return {
    offsetX: spec.offsetX ?? 0,
    offsetY: spec.offsetY ?? -0.46,
    radius: spec.radius,
    color: spec.color,
    intensity: spec.intensity,
    flicker: spec.flicker ?? false,
    haloScale: spec.haloScale ?? 1,
  };
}
