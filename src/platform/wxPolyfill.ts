/**
 * 微信小游戏环境 Three.js / DOM 轻量适配垫片
 * - 仅在检测到 wx 全局对象且缺失 DOM API 时生效；Web 浏览器与 Node 测试环境下为空操作。
 */
const noop = (): void => {};

let primaryWxCanvas: WxCanvas | null = null;

/**
 * 获取微信小游戏首次创建的上屏主画布（确保不会被任何离屏纹理抢占首屏句柄）
 */
export function getPrimaryWxCanvas(): WxCanvas | null {
  if (typeof wx === 'undefined' || typeof wx.createCanvas !== 'function') {
    return null;
  }
  if (!primaryWxCanvas) {
    primaryWxCanvas = patchWxCanvas(wx.createCanvas());
  }
  return primaryWxCanvas;
}

function createDummyNode(): Record<string, unknown> {
  return {
    style: {},
    addEventListener: noop,
    removeEventListener: noop,
    setAttribute: noop,
    getAttribute: () => null,
    appendChild: <T>(child: T): T => child,
    removeChild: <T>(child: T): T => child,
  };
}

/**
 * 为微信小游戏 wx.createCanvas() 实例补齐 Three.js 所需的 DOM/事件方法
 */
export function patchWxCanvas(canvas: WxCanvas): WxCanvas {
  const c = canvas as unknown as Record<string, unknown>;
  if (typeof c.addEventListener !== 'function') {
    c.addEventListener = noop;
  }
  if (typeof c.removeEventListener !== 'function') {
    c.removeEventListener = noop;
  }
  if (!c.style || typeof c.style !== 'object') {
    c.style = {};
  }
  if (typeof c.clientWidth !== 'number') {
    Object.defineProperty(c, 'clientWidth', {
      get: () => Number(c.width) || 375,
      configurable: true,
    });
  }
  if (typeof c.clientHeight !== 'number') {
    Object.defineProperty(c, 'clientHeight', {
      get: () => Number(c.height) || 667,
      configurable: true,
    });
  }
  if (typeof c.getBoundingClientRect !== 'function') {
    c.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: Number(c.clientWidth) || 375,
      bottom: Number(c.clientHeight) || 667,
      width: Number(c.clientWidth) || 375,
      height: Number(c.clientHeight) || 667,
      x: 0,
      y: 0,
    });
  }
  return canvas;
}

/**
 * 安装微信小游戏运行 Three.js 与游戏循环所需的最小全局垫片
 */
export function installWeChatPolyfills(): void {
  if (typeof wx === 'undefined') return;
  if (typeof wx.createCanvas === 'function' && !primaryWxCanvas) {
    primaryWxCanvas = patchWxCanvas(wx.createCanvas());
  }
  const g = globalThis as unknown as Record<string, unknown>;

  let winWidth = 375;
  let winHeight = 667;
  let dpr = 2;
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    winWidth = info.windowWidth || winWidth;
    winHeight = info.windowHeight || winHeight;
    dpr = info.pixelRatio || dpr;
  } catch {
    // Fallback to defaults
  }

  if (typeof g.window === 'undefined') g.window = g;
  if (typeof g.innerWidth !== 'number') g.innerWidth = winWidth;
  if (typeof g.innerHeight !== 'number') g.innerHeight = winHeight;
  if (typeof g.devicePixelRatio !== 'number') g.devicePixelRatio = dpr;
  if (typeof g.addEventListener !== 'function') g.addEventListener = noop;
  if (typeof g.removeEventListener !== 'function') g.removeEventListener = noop;

  if (typeof g.performance === 'undefined') {
    g.performance = { now: () => Date.now() };
  }

  if (typeof g.HTMLCanvasElement === 'undefined') {
    class HTMLCanvasElementStub {
      static [Symbol.hasInstance](inst: unknown): boolean {
        return Boolean(
          inst &&
            typeof inst === 'object' &&
            typeof (inst as { getContext?: unknown }).getContext === 'function'
        );
      }
    }
    g.HTMLCanvasElement = HTMLCanvasElementStub;
  }

  if (typeof g.HTMLImageElement === 'undefined') {
    class HTMLImageElementStub {
      static [Symbol.hasInstance](inst: unknown): boolean {
        return Boolean(
          inst &&
            typeof inst === 'object' &&
            typeof (inst as { src?: unknown }).src === 'string' &&
            typeof (inst as { getContext?: unknown }).getContext !== 'function'
        );
      }
    }
    g.HTMLImageElement = HTMLImageElementStub;
  }

  if (typeof g.HTMLVideoElement === 'undefined') {
    class HTMLVideoElementStub {}
    g.HTMLVideoElement = HTMLVideoElementStub;
  }

  if (typeof g.document === 'undefined') {
    const createEl = (tag: string): unknown => {
      const lower = String(tag).toLowerCase();
      if (lower === 'canvas' && wx?.createCanvas) {
        return patchWxCanvas(wx.createCanvas());
      }
      if (lower === 'img' && wx?.createImage) {
        return wx.createImage();
      }
      return createDummyNode();
    };

    g.document = {
      createElement: createEl,
      createElementNS: (_ns: string, tag: string) => createEl(tag),
      getElementById: () => null,
      querySelector: () => null,
      body: createDummyNode(),
      documentElement: {
        style: {},
        clientWidth: winWidth,
        clientHeight: winHeight,
      },
      addEventListener: noop,
      removeEventListener: noop,
      hidden: false,
      visibilityState: 'visible',
    };
  }
}

installWeChatPolyfills();
