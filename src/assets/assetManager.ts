import { getAllCarColors } from '../config/colors';
import type { PlatformAdapter } from '../platform/types';

export type SpriteKey =
  | `car_color_${number}`
  | 'unit_hidden'
  | 'holder_default'
  | 'holder_tunnel'
  | 'holder_extra'
  | 'icon_undo'
  | 'icon_shuffle'
  | 'icon_capacity'
  | 'icon_remove_color'
  | 'icon_speedup'
  | 'cadpa_12plus';

interface SpriteEntry {
  key: SpriteKey;
  status: 'loading' | 'ready' | 'missing';
  image: HTMLImageElement | null;
}

export class AssetManager {
  private entries = new Map<SpriteKey, SpriteEntry>();

  constructor(private readonly platform: PlatformAdapter) {}

  preloadAll(): void {
    const keys: SpriteKey[] = [
      ...getAllCarColors().map((c) => `car_color_${c.id}` as SpriteKey),
      'unit_hidden',
      'holder_default',
      'holder_tunnel',
      'holder_extra',
      'icon_undo',
      'icon_shuffle',
      'icon_capacity',
      'icon_remove_color',
      'icon_speedup',
      'cadpa_12plus',
    ];
    for (const key of keys) {
      this.ensureLoad(key);
    }
  }

  getSprite(key: SpriteKey): HTMLImageElement | null {
    const existing = this.entries.get(key);
    if (!existing) {
      this.ensureLoad(key);
      return null;
    }
    return existing.status === 'ready' ? existing.image : null;
  }

  private ensureLoad(key: SpriteKey): void {
    if (this.entries.has(key)) return;
    const entry: SpriteEntry = { key, status: 'loading', image: null };
    this.entries.set(key, entry);

    const available = typeof __AVAILABLE_SPRITES__ !== 'undefined' ? __AVAILABLE_SPRITES__ : [];
    const isDirectUiAsset = key === 'cadpa_12plus';
    if (!isDirectUiAsset && !available.includes(key)) {
      entry.status = 'missing';
      return;
    }

    const img = this.createPlatformImage();
    if (!img) {
      entry.status = 'missing';
      return;
    }

    img.onload = () => {
      entry.image = img;
      entry.status = 'ready';
    };
    img.onerror = () => {
      entry.image = null;
      entry.status = 'missing';
    };
    img.src = isDirectUiAsset ? 'assets/ui/cadpa_12plus.png' : `assets/sprites/${key}.png`;
  }

  private createPlatformImage(): HTMLImageElement | null {
    if (this.platform.isWeChat && typeof wx !== 'undefined' && wx.createImage) {
      try {
        return wx.createImage();
      } catch {
        return null;
      }
    }
    if (typeof Image !== 'undefined') {
      return new Image();
    }
    return null;
  }
}
