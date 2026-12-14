import { BOOSTERS_CONFIG, type BoosterId, type RewardScene } from '../config/ads';
import type { PlatformAdapter } from '../platform/types';

export interface PlayerSaveData {
  version: number;
  level: number;
  maxUnlockedLevel: number;
  streak: number;
  boosters: Record<BoosterId, number>;
  speedBoostRemainingSec: number;
  settings: {
    sfx: boolean;
    bgm: boolean;
    vibrate: boolean;
  };
  privacyAccepted: boolean;
  stats: {
    levelsCleared: number;
    rewardedAdsWatched: number;
    sharesCompleted: number;
    interstitialsShown: number;
    adByScene: Partial<Record<RewardScene, number>>;
  };
}

const STORAGE_KEY = 'carsort_replica_save_v1';

export function createDefaultSave(): PlayerSaveData {
  const boosters = {} as Record<BoosterId, number>;
  for (const b of BOOSTERS_CONFIG) {
    boosters[b.id] = b.initialCount;
  }

  return {
    version: 1,
    level: 1,
    maxUnlockedLevel: 1,
    streak: 0,
    boosters,
    speedBoostRemainingSec: 0,
    settings: {
      sfx: true,
      bgm: true,
      vibrate: true,
    },
    privacyAccepted: false,
    stats: {
      levelsCleared: 0,
      rewardedAdsWatched: 0,
      sharesCompleted: 0,
      interstitialsShown: 0,
      adByScene: {},
    },
  };
}

export class StorageManager {
  private data: PlayerSaveData;

  constructor(private readonly platform: PlatformAdapter) {
    this.data = this.load();
  }

  private load(): PlayerSaveData {
    const raw = this.platform.getStorage(STORAGE_KEY);
    const defaults = createDefaultSave();
    if (!raw) return defaults;
    try {
      const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
      return {
        version: typeof parsed.version === 'number' ? parsed.version : defaults.version,
        level: typeof parsed.level === 'number' ? parsed.level : defaults.level,
        maxUnlockedLevel:
          typeof parsed.maxUnlockedLevel === 'number'
            ? parsed.maxUnlockedLevel
            : defaults.maxUnlockedLevel,
        streak: typeof parsed.streak === 'number' ? parsed.streak : defaults.streak,
        boosters: { ...defaults.boosters, ...(parsed.boosters ?? {}) },
        speedBoostRemainingSec:
          typeof parsed.speedBoostRemainingSec === 'number'
            ? parsed.speedBoostRemainingSec
            : defaults.speedBoostRemainingSec,
        settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
        privacyAccepted:
          typeof parsed.privacyAccepted === 'boolean'
            ? parsed.privacyAccepted
            : defaults.privacyAccepted,
        stats: {
          levelsCleared: parsed.stats?.levelsCleared ?? defaults.stats.levelsCleared,
          rewardedAdsWatched:
            parsed.stats?.rewardedAdsWatched ?? defaults.stats.rewardedAdsWatched,
          sharesCompleted: parsed.stats?.sharesCompleted ?? defaults.stats.sharesCompleted,
          interstitialsShown:
            parsed.stats?.interstitialsShown ?? defaults.stats.interstitialsShown,
          adByScene: { ...(parsed.stats?.adByScene ?? {}) },
        },
      };
    } catch {
      return defaults;
    }
  }

  getData(): PlayerSaveData {
    return this.data;
  }

  save(): void {
    this.platform.setStorage(STORAGE_KEY, JSON.stringify(this.data));
  }

  reset(): PlayerSaveData {
    this.platform.removeStorage(STORAGE_KEY);
    this.data = createDefaultSave();
    this.save();
    return this.data;
  }
}
