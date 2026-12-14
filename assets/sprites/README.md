# 2D 可替换美术素材目录规范

将自备 PNG 图片放入本目录（`assets/sprites/`），打包与热更新会自动同步到 Web 端和微信小游戏 `dist/wx/assets/sprites/`。
**未放置对应 PNG 时，引擎自动降级为内置极简清晰 2D 几何占位绘制，不会报错。**

## 1. 车辆素材（建议尺寸：128×72 px，透明背景，车头统一朝向右侧 `+X`）
程序在车辆沿环形公路转弯时会自动按样条切线旋转朝向：
- `car_color_1.png` ~ `car_color_18.png`（对应关卡中的 16 个颜色 ID：`1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18`）
- `unit_hidden.png`：问号隐藏车蒙版/箱罩（建议 `128×72 px`）

> 完整的素材清单、用途、规格与优先级见 `docs/art-assets-spec.md`。新增或删除 PNG 后需要重启 `npm run dev`。

## 2. 停车位与机关素材（建议尺寸：160×320 px；注意：当前整图拉伸到车位矩形、不旋转，建议先用简洁纯色款）
- `holder_default.png`：标准停车位底座
- `holder_tunnel.png`：隧道出车口罩（`HolderType = 1`）
- `holder_extra.png`：复活/额外临时停车位底座（`HolderType = 2`）

## 3. 局内道具与功能图标（建议尺寸：96×96 px）
- `icon_undo.png`：撤销（Undo）
- `icon_shuffle.png`：局部洗牌（Shuffle）
- `icon_capacity.png`：+2 道路容量（ExtraCapacity）
- `icon_remove_color.png`：消色（RemoveColor+）
- `icon_speedup.png`：加速按钮图标（SpeedUp）
