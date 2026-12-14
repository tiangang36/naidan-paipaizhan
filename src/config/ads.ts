export type RewardScene =
  | 'undo'
  | 'shuffle'
  | 'extra_capacity'
  | 'remove_color'
  | 'speed_up'
  | 'endgame_offer';

export type ShareBoosterId = 'undo' | 'shuffle';
export type BoosterObtainMethod = 'share' | 'ad';
export type BoosterId = 'undo' | 'shuffle' | 'extra_capacity' | 'remove_color';

export interface BoosterMeta {
  id: BoosterId;
  name: string;
  shortName: string;
  unlockLevel: number;
  initialCount: number;
  bundleCount: number;
  obtainMethod: BoosterObtainMethod;
  description: string;
}

export interface EndGameOfferTier {
  failAttempt: number;
  bonusHolder: number;
  bonusCapacity: number;
  title: string;
  subtitle: string;
}

export const AD_UNIT_IDS = {
  REWARDED_VIDEO_UNIT_ID: 'adunit-rewarded-placeholder',
  INTERSTITIAL_UNIT_ID: 'adunit-interstitial-placeholder',
  BANNER_UNIT_ID: 'adunit-banner-placeholder',
} as const;

export const BOOSTERS_CONFIG: BoosterMeta[] = [
  {
    id: 'undo',
    name: '撤销 Undo',
    shortName: '撤销',
    unlockLevel: 9,
    initialCount: 0,
    bundleCount: 3,
    obtainMethod: 'ad',
    description: '撤回上一次发出的奶蛋，奶蛋飞回原蛋窝',
  },
  {
    id: 'shuffle',
    name: '洗牌 Shuffle',
    shortName: '洗牌',
    unlockLevel: 12,
    initialCount: 0,
    bundleCount: 3,
    obtainMethod: 'ad',
    description: '点选任意蛋窝，将最利好颜色调至前排',
  },
  {
    id: 'extra_capacity',
    name: '扩容 +2',
    shortName: '扩容',
    unlockLevel: 15,
    initialCount: 0,
    bundleCount: 2,
    obtainMethod: 'ad',
    description: '本局传送带最大容量永久 +2',
  },
  {
    id: 'remove_color',
    name: '一键归纳',
    shortName: '归纳',
    unlockLevel: 18,
    initialCount: 0,
    bundleCount: 1,
    obtainMethod: 'ad',
    description: '自动选出最优色，一键归纳该色所有奶蛋',
  },
];

/**
 * 逆向提取的失败后 5 档“复活 + 蛋窝”阶梯方案
 */
export const END_GAME_OFFERS: EndGameOfferTier[] = [
  {
    failAttempt: 1,
    bonusHolder: 4,
    bonusCapacity: 0,
    title: '开启 +4 临时蛋窝继续挑战',
    subtitle: '自动激活额外蛋窝（4格）接住拥堵奶蛋',
  },
  {
    failAttempt: 2,
    bonusHolder: 2,
    bonusCapacity: 2,
    title: '扩容 +2 蛋窝 并增加 +2 传送带容量',
    subtitle: '临时蛋窝扩至 6 格 + 传送带永久容量 +2',
  },
  {
    failAttempt: 3,
    bonusHolder: 2,
    bonusCapacity: 2,
    title: '扩容 +2 蛋窝 并增加 +2 传送带容量',
    subtitle: '临时蛋窝扩至上限 8 格 + 传送带永久容量 +2',
  },
  {
    failAttempt: 4,
    bonusHolder: 0,
    bonusCapacity: 2,
    title: '增加 +2 传送带容量继续挑战',
    subtitle: '传送带永久容量 +2，立即腾出通行空间',
  },
  {
    failAttempt: 5,
    bonusHolder: 0,
    bonusCapacity: 2,
    title: '增加 +2 传送带容量继续挑战',
    subtitle: '传送带永久容量 +2，立即腾出通行空间',
  },
];

export const IAA_STRATEGY = {
  INTERSTITIAL_MIN_LEVEL: 3,
  INTERSTITIAL_EVERY_N_LEVELS: 2,
  INTERSTITIAL_COOLDOWN_MS: 60_000,
  BANNER_SAFE_HEIGHT: 60,
} as const;

export const REWARD_SCENE_LABELS: Record<RewardScene, string> = {
  undo: '看视频免费获得 1 次撤销',
  shuffle: '看视频免费获得 1 次洗牌',
  extra_capacity: '看视频免费获得 1 次传送带容量 +2',
  remove_color: '看视频免费获得 1 次一键归纳',
  speed_up: '看视频激活 3 分钟 1.8x 极速分拣',
  endgame_offer: '看视频领取复活方案（蛋窝/传送带扩容）',
};

export const SHARE_SCENE_LABELS: Record<
  ShareBoosterId,
  { shareTitle: string; overlayText: string }
> = {
  undo: {
    shareTitle: '《奶蛋排排站》奶蛋堵在传送带上啦，点一下领「撤销」救救我！',
    overlayText: '分享给微信好友，立即免费获得 1 次「撤销」道具',
  },
  shuffle: {
    shareTitle: '《奶蛋排排站》这些奶蛋挤成一锅粥啦，分享领「洗牌」神操作！',
    overlayText: '分享给微信好友，立即免费获得 1 次「洗牌」道具',
  },
};
