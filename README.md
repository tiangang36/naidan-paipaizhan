<div align="center">
  <img src="./assets/store/game-icon-144.png" width="96" height="96" alt="奶蛋排排站 Icon" />
  <h1>奶蛋排排站 · Pet Car Sort</h1>
  <p><strong>Q弹奶蛋 · 同色归窝</strong> —— 基于 Three.js + TypeScript 构建的 3D 环形传送带分拣益智微信小游戏</p>

  <p>
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Three.js-0.187-000000?logo=threedotjs&logoColor=white" alt="Three.js" />
    <img src="https://img.shields.io/badge/WeChat_MiniGame-2.19_MB%2F4_MB-07C160?logo=wechat&logoColor=white" alt="WeChat MiniGame" />
    <img src="https://img.shields.io/badge/Tests-18%2F18_Passed-22C55E" alt="Tests" />
    <img src="https://img.shields.io/badge/VibeCoding-76_Turns-FF8A3D" alt="VibeCoding" />
  </p>
</div>

---

## 🎮 动态玩法预览

<div align="center">
  <img src="./docs/screenshots/gameplay-demo.gif" width="300" alt="奶蛋排排站实机玩法动态演示" />
  <br />
  <sub>实机录制（第 3 关）：点击蛋窝发车 → 奶蛋列队驶上环形传送带 → 智能识别优先归入同色窝 → 凑满 8 枚锁定完成</sub>
</div>

---

## 📸 游戏实机截图与展示

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/screenshots/01-home.png" alt="卡通主界面" />
      <br /><sub><b>1. 卡通主界面</b><br />《奶蛋排排站》立体字标、进度徽章与适龄合规提示</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/screenshots/02-gameplay-level1.png" alt="第1关新手引导" />
      <br /><sub><b>2. 新手引导与闭环传送带</b><br />62° 等距正交 3D 棋盘、实时 LED 容量看板与底部四道具</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/screenshots/03-gameplay-action.png" alt="多色列队分拣中" />
      <br /><sub><b>3. 环形传送带动态分拣</b><br />恒定线速度行驶、零重叠占格与多蛋窝智能分流归位</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/screenshots/04-gameplay-advanced.png" alt="进阶多机制关卡" />
      <br /><sub><b>4. 进阶关卡与问号盲盒蛋</b><br />盲盒未知蛋揭晓、多向蛋窝排布与高密度路容挑战</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/screenshots/05-showcase-mechanics.png" alt="19种3D机制展示关" />
      <br /><sub><b>5. 19 种 3D 机关全机制展示关</b><br />水晶冰冻、锁链挂锁、玻璃罩、卷帘门、秘密地库与道闸</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/screenshots/06-egg-3d-preview.png" alt="17款3D奶蛋全家福" />
      <br /><sub><b>6. 17 款 3D 软陶奶蛋全家福</b><br />程序化软陶建模 + 反转法线描边 + 16 色专属头饰与盲盒蛋</sub>
    </td>
  </tr>
</table>

---

## 🧩 核心玩法与机制亮点

### 1. 核心循环（点击发车 · 环形分拣 · 8 格归窝）
- **单步派车**：点击任意未锁定蛋窝，队首连续同色奶蛋列队驶上环形传送带主干道（`0.16s` 快节奏离位与入库，支持连发零卡顿）。
- **4 档智能入库优先级**：奶蛋沿闭合样条路行驶，经过路口时依次判断：
  `限定色专属窝` → `特殊状态窝` → `已有同色奶蛋等待的窝` → `任意空窝`；支持堵门车龙礼让插队。
- **归位锁定与通关**：任意 8 格蛋窝被同色奶蛋填满且无阻碍时触发 **Match 归位锁定**，并同步解锁对应色锁/计数锁；场内全部奶蛋归位即通关（后期自动开启 `FastGame` 终局加速）。
- **路容红警与 5 档复活**：道路占用达到 `85%` 或余格 `<= 4` 时路面闪烁红警；失败后支持阶梯式复活扩容（VIP 窝 `4 → 6 → 8` 格 + 路容 `+2`）。

### 2. 17 款 3D 软陶奶蛋与 19 种 3D 机关
- **参数化 3D 软陶奶蛋**（[eggModel.ts](./src/render/three/eggModel.ts)、[eggCatalog.ts](./src/render/three/eggCatalog.ts)）：
  - 网格直接雕刻眼窝凹陷与微笑唇线，搭配 512×512 程序生成哑光软陶材质、丝绒 `sheen` 与 3D 反转法线卡通描边（`Inverted-Hull Outline`），内置呼吸形变与眨眼动画。
  - 包含 **16 种高饱和主题色奶蛋**（云朵、熊耳、嫩芽、橘叶、水滴、贝雷帽、草莓帽、皇冠、蝴蝶结、恶魔角、蜂蜜、毛线帽、天使光环、星夜发带、兔耳等）及 **问号盲盒蛋 / 珠光神秘蛋**。
- **全套 3D 物理机关**（[mechanicVisuals3D.ts](./src/render/three/mechanicVisuals3D.ts)）：
  - **蛋窝机关**：计数锁、颜色锁、黄金挂锁、冰蓝玻璃罩、路障/彩障、联动晶石源与锁、隧道机械栅栏、卷帘门、秘密装甲顶盖、彩色收费站道闸。
  - **奶蛋机关**：三向盒状水晶冰块、旋转骨骼钥匙、十字螺丝、蝴蝶结礼盒、软泥粘连、双翼速消、彩锤与晶脉碎石、双色变色徽章、四轮母舰蛋。

### 3. IAA 商业化与微信小游戏工程规范
- **无金币化纯 IAA 结构**：局内配备 4 款实用道具（`撤销`、`洗牌`、`路容 +2`、`归纳 +`），Web 端内置模拟激励视频/分享/Banner 安全区预览。
- **双端严格隔离与 4 MB 主包控制**：`src/core/` 零 DOM 依赖，离线生成 Canvas 纹理兼容 `wx.createCanvas()`；微信小游戏 `dist/wx/` 构建总包 **`2.19 MB`**（仅占 4 MB 主包限额的 **54.79%**）。

---

## 🤖 VibeCoding 全流程对话记录

本项目通过人机协同 **VibeCoding（共 76 轮对话）** 从架构设计、物理防重叠推演、3D 程序化建模到卡通 UI 重构迭代完成。全部脱敏对话记录归档于 [docs/vibecoding/](./docs/vibecoding/README.md)：

| 阶段 | 时间跨度 | 轮次 | 核心内容 |
| :--- | :--- | :---: | :--- |
| [阶段一：核心架构设计、传送带物理防重叠与 3D 机关实装](./docs/vibecoding/01-core-engine-and-3d-mechanics.md) | 2026-12-02 ~ 2026-12-06 | 47 轮 | 双端框架、闭合样条物理、4 档优先级、礼让插队、19 种 3D 机关与 18 项单元测试 |
| [阶段二：Three.js 软陶蛋形角色建模与 17 款角色预览台](./docs/vibecoding/02-threejs-egg-character-modeling.md) | 2026-12-03 | 7 轮 | 参数化软陶蛋建模、五官雕刻、3D 描边与 `/egg-preview.html` 预览工作台 |
| [阶段三：《奶蛋排排站》品牌命名、卡通 UI 重构与细节打磨](./docs/vibecoding/03-branding-cartoon-ui-and-polish.md) | 2026-12-05 ~ 2026-12-07 | 22 轮 | 品牌命名定稿、卡通风 UI 重构、Q 版五官精修、冰冻水晶重绘与微信包体瘦身 |

---

## 🛠️ 目录结构与本地运行

```text
.
├── src/
│   ├── core/          # 无 DOM 纯逻辑仿真引擎（样条物理、300 关仓库、展示关、存档）
│   ├── render/        # Three.js 3D 棋盘/奶蛋/机关渲染 + 2D Canvas HUD 与卡通弹窗
│   ├── preview/       # 17 款 3D 奶蛋独立预览台 (/egg-preview.html)
│   ├── game/          # 游戏主循环与 Web 调试桥 (?showcase=1 / ?level=N)
│   ├── platform/      # Web / 微信小游戏双端适配器
│   └── data/          # 紧凑关卡数据包 (levelsAll.json)
├── assets/            # 2D 精灵兜底图、合规角标与商店图标
├── wx-template/       # 微信小游戏工程模板 (game.json / project.config.json)
├── tests/             # 18 项核心玩法、物理反重叠与数值一致性自动化测试
└── docs/
    ├── screenshots/   # 游戏实机截图与 GIF 动态演示
    ├── vibecoding/    # 76 轮 VibeCoding 脱敏对话归档
    └── handoff-art-and-summary.md
```

### 快速启动

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发与调试预览（含主游戏、?showcase=1 与 /egg-preview.html）
npm run dev

# 3. 类型检查与 18 项自动化测试
npm run typecheck
npm test

# 4. 分别构建 Web 版与微信小游戏版（dist/web 与 dist/wx）
npm run build:web
npm run build:wx
```
