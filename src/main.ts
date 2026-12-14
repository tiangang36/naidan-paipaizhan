import { installWeChatPolyfills } from './platform/wxPolyfill';

installWeChatPolyfills();

import { AssetManager } from './assets/assetManager';
import { SoundManager } from './audio/soundManager';
import { StorageManager } from './core/storage';
import { attachWebDebugBridge } from './game/debugBridge';
import { GameEngine } from './game/gameEngine';
import { AdManager } from './monetization/adManager';
import { getPlatform } from './platform';

function bootstrap(): void {
  const platform = getPlatform();
  const storage = new StorageManager(platform);
  const ads = new AdManager(platform, storage);
  const sound = new SoundManager(platform);
  const assets = new AssetManager(platform);

  const engine = new GameEngine(platform, storage, ads, sound, assets);

  if (!platform.isWeChat) {
    attachWebDebugBridge(engine);
  }

  engine.start();
}

bootstrap();
