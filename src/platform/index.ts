import type { PlatformAdapter } from './types';
import { WebPlatformAdapter } from './webAdapter';
import { WxPlatformAdapter } from './wxAdapter';

let cachedAdapter: PlatformAdapter | null = null;

export function getPlatform(): PlatformAdapter {
  if (cachedAdapter) return cachedAdapter;

  const isWxRuntime =
    typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';

  cachedAdapter = isWxRuntime ? new WxPlatformAdapter() : new WebPlatformAdapter();
  return cachedAdapter;
}

export * from './types';
export type { WebAdSimMode } from './webAdapter';
