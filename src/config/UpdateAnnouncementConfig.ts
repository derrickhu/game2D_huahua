/**
 * 更新公告 — 当前生效文案
 *
 * 发版流程见 `docs/announcements/README.md`：
 * 1. bump package.json version
 * 2. npm run announce:draft
 * 3. 人工确认/改写 docs/announcements/draft_*.md
 * 4. npm run announce:apply
 *
 * `id` 与发版 version 对齐；玩家 Persist 的 seenId === id 后不再弹出。
 * 本文件由 scripts/apply_update_announcement.mjs 生成/覆盖 ACTIVE 段。
 */

export type UpdateAnnouncementSectionId = 'new' | 'improve' | 'fix' | 'event';

export interface UpdateAnnouncementSection {
  id: UpdateAnnouncementSectionId;
  /** 展示用标题，如【新增】 */
  title: string;
  items: string[];
}

export interface UpdateAnnouncementDef {
  /** 与 package.json version / 发版号对齐 */
  id: string;
  /** 面板副标题展示，通常同 id */
  version: string;
  title: string;
  greeting: string;
  sections: UpdateAnnouncementSection[];
  footer?: string;
}

export const UPDATE_ANNOUNCEMENT_STORAGE_KEY = 'huahua_update_announcement';

/** 分段标题（apply 脚本与面板共用） */
export const UPDATE_ANNOUNCEMENT_SECTION_META: Record<
  UpdateAnnouncementSectionId,
  { title: string; order: number }
> = {
  new: { title: '【新增】', order: 0 },
  improve: { title: '【优化】', order: 1 },
  fix: { title: '【修复】', order: 2 },
  event: { title: '【活动】', order: 3 },
};

/**
 * 当前生效公告。无内容或 `enabled: false` 时不弹。
 */
export const UPDATE_ANNOUNCEMENT_ACTIVE: UpdateAnnouncementDef & { enabled: boolean } = {
  enabled: true,
  id: '1.6.38',
  version: '1.6.38',
  title: '更新公告',
  greeting: '星夜亮灯，家具工坊也上新啦～',
  sections: [
    {
      id: 'new',
      title: '【新增】',
      items: [
        '花店房间新增「白天 / 星夜」昼夜切换！点击左上角按钮即可在浏览与装修时随时切换，夜晚屋外繁星弯月相伴，房间内的灯具、壁炉、蜡烛、灯笼与夜景窗都会散发出柔和暖光',
        '家具工坊上架 7 款奇想匠心新家具图纸：「郁金香沙发」（支持四面旋转）、「热气球落地灯」（可点击亮灯）、「花信扭蛋机」（可点击扭出花种扭蛋）、「铃兰吊椅」「蜂巢书柜」「玫瑰梳妆台」「玫瑰竖琴」',
      ],
    },
    {
      id: 'improve',
      title: '【优化】',
      items: [
        '家具工坊图纸商店新增红点提醒：当持有钻石足够购买未拥有图纸时，工坊入口与图纸商店将自动亮起红点提示',
      ],
    },
  ],
  footer: '感谢一直陪伴花花妙屋，祝你游戏愉快！',
};
