# Car Sort 3D 美术与工程交接文档

> 适用工程：`<project-root>`（《奶蛋排排站》微信小游戏双端项目）

---

## 一、美术方面详细资料

### 1. 整体视觉基调与 3D 渲染管线
- **渲染引擎**：Three.js WebGL 3D 主棋盘（[boardRenderer3D.ts](../src/render/three/boardRenderer3D.ts)）+ 2D Canvas 极简角标与 HUD 叠层（[boardOverlays2D.ts](../src/render/boardOverlays2D.ts)、[uiRenderer.ts](../src/render/uiRenderer.ts)），并保留 2D 兜底渲染器（[boardRenderer.ts](../src/render/boardRenderer.ts)）。
- **相机与坐标系**：
  - 采用 **62° 等距正交微斜俯视相机（`OrthographicCamera`）**，消除“上小下大”透视畸变并保留 3D 立体纵深；世界坐标映射为 `Three.X = wx, Three.Z = -wy`。
  - 色彩空间：`SRGBColorSpace`，阴影：`PCFSoftShadowMap`（`1024×1024`）。
- **场景配色与光照**（明快晴朗软陶风，高饱和去灰）：
  - 背景草坪 `#B9E88D`，大地面 `#AEE37E`，棋盘浅草地坪 `#C8F09C`，棋盘外围点缀圆润小树（[meshFactory.ts](../src/render/three/meshFactory.ts)）。
  - 光照组合：环境光 `#FFFFFF`（`0.58`）+ 半球光 `#FFFFFF / #B8D4E8`（`0.86`）+ 暖白主方向光 `#FFFDF5`（`1.22`，投射阴影）+ 冷白补光 `#E8F5FF`（`0.32`）。
- **公路与传送带外观**：
  - 公路主路面 `#5B6380`、路肩 `#B2BCD8`、接驳口 `#7C85A4`；危急红警（占用 `>= 85%` 或余格 `<= 4`）时路面脉冲泛红（`#882834` / 红光路肩）。
  - **路面静止、仅蛋仔移动**：路面中心白色虚线（`dashItems`）与 2D 兜底 `lineDashOffset` 均已固定静止，不再滚动。
  - 开放式传送带两端配有绿/橙色 3D 传送门石拱（`create3DPortalGate`）。

---

### 2. 蛋形 3D 角色建模体系（[eggModel.ts](../src/render/three/eggModel.ts)、[eggCatalog.ts](../src/render/three/eggCatalog.ts)）
- **核心建模参数**（`createEggCharacter` / `createEggCharacterForGame`）：
  - **参数化蛋形主体**：上窄下圆、贴地稳重，正面直接雕刻浅眼窝凹陷、上唇微凸与微笑唇线槽；顶部高光 + 底部柔和暖过渡 + 眼窝/唇下软 AO；材质为 `MeshPhysicalMaterial` + 程序生成 512×512 哑光软陶粗糙度贴图与丝绒 `sheen`。游戏内共享轻量网格细分 `28×22`（独立预览页 `96×72`）。
  - **双眼与微笑嘴**：正面无极点畸变 UV 眼球 + 程序生成虹膜/瞳孔贴图；沿微笑弧线构建变半径圆管贴合蛋面；内置呼吸形变与自然眨眼（`updateIdle`）。
  - **3D 卡通反转法线描边（Inverted-Hull Outline）**：
    - 独立缓存 `createEggOutlineGeometry`（`THREE.BackSide`，沿未雕刻平滑法线外扩，底部钳制 `y >= 0.004`，`raycast = () => {}`）。
    - 游戏内厚度 `0.068`（预览页 `0.048`）；彩色蛋自动计算深色协调墨线，黑色盲盒蛋用 `#64708F`，珠光神秘蛋用 `#4C1D95`；线框模式自动隐藏描边。
  - **蛋体尺寸与排列**：车位内直径最大 `2.02`，传送带上直径 `~2.24`（配合 `TARGET_SLOT_SPACING = 2.15` 实现紧贴相连的蛋龙效果），行进中附带轻快摇摆跳跃（`waddlePhase`），候发延迟期（`animDelay > 0`）静稳不晃。
- **全套 16 种高饱和彩色蛋 + 2 种问号蛋**（[eggCatalog.ts](../src/render/three/eggCatalog.ts)）：
  - 16 色独立配色、表情与专属 3D 头饰：`1` 天蓝云朵、`2` 焦糖棕熊耳、`3` 翠绿嫩芽、`4` 活力橙橘叶、`5` 青碧水滴、`7` 森林绿贝雷帽、`8` 柠檬黄原蛋、`9` 草莓粉草莓帽、`10` 宝石红皇冠、`12` 薄荷绿蝴蝶结、`13` 葡萄紫恶魔角、`14` 暖琥珀蜂蜜、`15` 酒红毛线帽、`16` 薰衣草天使光环、`17` 深靛蓝星夜发带、`18` 樱花粉兔耳。
  - **未知颜色盲盒蛋（`HiddenUnit = 1`，`MYSTERY_EGG_PRESET`）**：通体漆黑（`#191C24`）+ 始终正面朝向相机的超大白边金黄 `?` 精灵（`onBeforeRender` 沿相机方向前移防穿模）。
  - **炫彩神秘蛋（`MysteryUnit = 19`，`MYSTERY_RAINBOW_PRESET`）**：还原原版 `MAT_Mystery`，珠光薰衣草紫（`#B58DF7` / 丝绒 `#EDE9FE`）+ 深靛蓝描边（`#242671`）金黄 `?` 精灵，与黑蛋显著区分。
- **独立 3D 预览页**：[eggPreview.ts](../src/preview/eggPreview.ts) / `http://127.0.0.1:5173/egg-preview.html`（`RoomEnvironment` 棚拍柔光、`OrbitControls`、多视角、全 16+1 配色预设、呼吸/眨眼/线框开关）。

---

### 3. 原版风格停车位与 3D 容量看板
- **普通车位与 6 种 `HolderType` 外观**（[boardRenderer3D.ts](../src/render/three/boardRenderer3D.ts)）：
  - **普通车位（`Default = 0`）**：还原原版 `MAT_Holder_1..4` 中性浅银灰底板 `#D4DCEB` + 柔蓝灰围栏 `#7C819A`（避免误导为棕色专属位），四角增加圆柱护角柱柔化方盒边缘。
  - **封闭隧道（`Tunnel = 1`）**：还原原版 `MAT_Feature_Tunnel_2U`，半圆柱圆拱石壳 `#BCBFD0` + 深色内壁暗影 `#2F364B` + 门框圆环 `#9BA5C2` + 结构拱肋 `#7D87A4` + 后端封板。
  - **VIP 预留位（`ExtraHolder = 2`）**：还原 `Mat_Golden_Holder_Shine`，明黄底板 `#FEF08A` + 金属金围栏顶条与四角金球柱头 `#FACC15`。
  - **扩容车位（`ExpandableHolder = 3`）**：浅天蓝底 `#E0F2FE` + 伸缩蓝滑轨 `#0284C7` + 四角倒角金角标。
  - **开放箭头隧道（`OpenTunnel = 4`）**：还原 `Open_Tunnel_Arrow`，深靛基座 `#1D2138` + 钴蓝圆轨 `#327BCA` + 地面流动亮青人字箭头带。
  - **秘密地下车库（`SecretPark = 5`）**：淡紫底 `#EDE9FE` + 装甲银紫对开地库门（详见下方机关表）。
- **3D 传送带最大容量看板**（[capacityBoard3D.ts](../src/render/three/capacityBoard3D.ts)）：
  - 精准安放在原版配表 `capacityTextPosition` 对应世界坐标处，512×256 动态 LED 纹理显示 `已用/上限` + 底部圆角进度条 + 顶置双信号灯（绿/琥珀/红警脉冲），面板向 62° 相机倾斜 `-50°`，容量变化与扩容具备 Q 弹缩放动效。

---

### 4. 全机制 3D 机关美术实装（[mechanicVisuals3D.ts](../src/render/three/mechanicVisuals3D.ts)）
> 所有程序化 `CanvasTexture` 均经 `createOffscreenCanvas`（兼容 `document` / `wx.createCanvas()`）模块级缓存；所有横跨蛋仔上方的顶盖/道闸/玻璃罩均抬高至 `y >= 2.38` 避免与 2.2 高蛋仔穿模。

#### A. 车位类机关（Holder States）
| 机制 (`StateType`) | 原版对标资产 | 实装 3D 美术形式 |
| :--- | :--- | :--- |
| **计数锁 / 色锁 (`2`/`3`)** | 链条锁牌 | 入口双钢立柱 + 双层交叉垂坠金属锁链 + 倒角锁牌盾（色锁染对应色） |
| **挂锁车位 (`6`)** | `FBX_Feature_Padlock` / `Chains` / `Poles` | 双金顶立柱 + 金银交叉锁链 + 轻晃圆角立体挂锁（金腰带 + 镀铬锁梁 + 深色锁孔） |
| **玻璃罩 (`9`)** | `FBX_Feature_Vault_Glass` / `MAT_Glass_Blocker` | 四细钢角柱 + 铆钉银白顶框 + 斜向高光半透冰蓝天窗玻璃（清晰透视内部蛋仔） |
| **路障 / 彩障 (`12`/`25`)** | `Sorting_Door_Vault` / `ConveyorPassage` | 入口立体闸门拱墩 + 青蓝玻璃观察窗顶梁 + 黄黑/彩白 45° 斜纹警示闸栏 |
| **联动源 / 联动锁 (`16`/`17`)** | `Linked_Blocker_Center` / `End` | 联动源：底座 + 旋转发光菱晶 + 光晕；联动锁：重型钛金钳夹横梁 + 中央电紫能量球 |
| **隧道锁 / 隧道源 (`20`/`21`)** | `FBX_Feature_Tunnel_Gate_1..4` | 隧道口暗钢门框 + 5 根红光机械栅栏 + 横栓 + 红警灯；解锁源为翡翠旋转晶座 |
| **卷帘门 (`23`)** | `rolling-park-shutter` | 后端圆柱滚筒仓 + 侧边导轨 + 金属波纹横条帘片（`getShutterTexture`）+ 前端黄黑斜纹把手梁 |
| **秘密顶盖 (`26`/`27`)** | `secret-park-box` / `lid` | 暗靛四角保险杠 + 银紫铆钉装甲对开门（`getSecretDoorTexture`）+ 发光紫中缝 + 金星锁扣 |
| **彩色道闸 (`28`)** | `barrier-base` / `lid-side` | 彩色圆角收费站机箱 + 顶置黄灯 + 对侧卡扣立柱 + 彩白斜纹圆柱栏杆（悬空 `y=2.38`） |

#### B. 蛋仔类机关（Unit States）
| 机制 (`StateType`) | 实装 3D 美术形式 |
| :--- | :--- |
| **冰冻蛋 (`7`，已重绘)** | 三向 box-UV 归一化圆角透明水晶冰块（`createNormalizedIceCubeGeometry` + `getIceCrystalTexture`）：中央高透不遮挡蛋色与五官、四周厚实亮白霜框与顶棱条、底部凝霜雪裙、后方双斜出冰棱、左上闪烁四芒星辉（`ice_sparkle`）、右上冰蓝徽章（1 层显示雪花 + 冰裂纹，≥2 层显示剩余数字） |
| **钥匙蛋 (`5`)** | 头顶旋转卡通立体骨骼钥匙 + 对应色 `Key_Glow` 叠加辉光精灵 |
| **螺丝蛋 (`8`)** | 头顶镀铬垫圈 + 径向拉丝大平头十字螺丝（`getScrewHeadTexture` + 立体深槽十字） |
| **惊喜礼盒 (`10`)** | 缎面包装腰带 + 金边装饰环 + 纵向十字束带 + 头顶四环立体蝴蝶结 |
| **粘连蛋 (`11`)** | 高光粉紫软泥拉丝黏液束 + 黏着水滴（按 `stickyDir` 朝向相邻蛋） |
| **速消蛋 (`13`)** | 底部金光环 + 两侧流线小翼鳍 + 头顶旋转四芒星 |
| **彩色锤 (`14`)** | 镀铬撞击环八角彩色锤头 + 暖木柄铁匠槌，伴随敲击摇摆动画 |
| **彩色石 (`15`)** | 裂纹晶脉十二面体岩块（`getStoneCrackTexture`）+ 碎石块 + 头顶旋转彩色石锤锁盾徽 |
| **变色蛋 (`18`)** | 圆形双色循环切换箭头徽章币（`getSwapArrowTexture`）+ 亮白外圈旋转 |
| **母舰蛋 (`22`)** | 底部四轮银色平板小车托盘 + 头顶两只带 Q 版眼部点缀的迷你蛋仔 |

---

### 5. 2D 极简角标与美术审查工具
- **2D 叠层克制原则**（[boardOverlays2D.ts](../src/render/boardOverlays2D.ts)）：已移除遮挡 3D 道具的冗余中文胶囊，仅保留必要数字与状态标识（未激活 `VIP +`、隧道余量数字、限色 `#N`、完成 `✓`、以及带耐久计数的 `×N`/圆形数字角标）。
- **全机制美术展示关**（[showcaseLevel.ts](../src/core/showcaseLevel.ts)）：`playLevel = 0`，浏览器访问 `http://127.0.0.1:5173/?showcase=1` 或点击调试台「🎨 机制展示关」，单屏 19 座无重叠车位一次性展示全部机制。
- **新窗口美术精修建议方向**：
  - 按需微调各 3D 机关质感/比例/动画反馈（如破冰、开锁、碎石、道闸抬杆、卷帘收卷、秘密门展开的 3D 过渡与粒子特效）。
  - 蛋仔与道具描边/阴影层次、UI 弹窗与底部道具栏视觉精修。

---

## 二、其他方面简要资料

### 1. 工程结构与双端构建
- **技术栈**：TypeScript + Three.js + 2D Canvas + esbuild；`src/core/` 严格无 DOM，支持 Web 调试与微信小游戏双目标编译。
- **关键目录**：
  - `src/core/`：仿真引擎（[simulation.ts](../src/core/simulation.ts)）、样条路径（[splinePath.ts](../src/core/splinePath.ts)）、关卡仓库（[levelRepository.ts](../src/core/levelRepository.ts)）、展示关（[showcaseLevel.ts](../src/core/showcaseLevel.ts)）、类型定义（[types.ts](../src/core/types.ts)）。
  - `src/config/`：手感速度配置（[feel.ts](../src/config/feel.ts)）、16 色板（[colors.ts](../src/config/colors.ts)）、广告与复活配置（[ads.ts](../src/config/ads.ts)）。
  - `src/game/`：主循环与状态管理（[gameEngine.ts](../src/game/gameEngine.ts)）、Web 调试桥（[debugBridge.ts](../src/game/debugBridge.ts)）。
  - `src/data/levelsAll.json`：全量 1,147 关紧凑元组关卡数据（`1.07 MB`）。
- **包体状态（满足微信小游戏 4 MB 主包限制）**：
  - `dist/wx/` 总包 **`2.19 MB`**（占 4 MB 预算 **54.79%**，入口 `1.74 MB`）；`dist/web/` 入口 `2.97 MB`。

### 2. 已验证的核心玩法与速度参数
- **关卡上限**：[levelRepository.ts](../src/core/levelRepository.ts) 当前设置 `MAX_VISIBLE_PLAY_LEVEL = 300`（暂时隐藏 300 关之后关卡，旧存档自动钳制回 300；原始 1,147 关数据完整保留在 `levelsAll.json`，后续调大常数即可立即恢复）。
- **原版发车、插队与速度机制**（[simulation.ts](../src/core/simulation.ts)、[feel.ts](../src/config/feel.ts)）：
  - 点击判定、4 档入库优先级（`3` 限色 > `2.5` 纯色 > `2` 混色同队首 > `1` 空位）、`TransferringUnits` 拦截、门口唯一格阻塞等待与 `aabbcc` 车龙礼让插队均已按原版逆向实装。
  - **恒定世界线速度**：对标原版 `conveyorSpeed = 11.0 u/s`（`SpeedUp 1.8x`、`FastGame 2.8x`），所有关卡完全等速。
  - **紧密槽位与快节奏连发**：物理槽位 `checkPoints` 与容量上限 `maxConveyorCapacity` 已解耦（`TARGET_SLOT_SPACING = 2.15`，全关卡步长 `~0.195s`），蛋仔离位（`exiting_holder`）与入库（`entering_holder`）对称统一为 **`0.16s`** 快节奏且零卡顿。
- **IAA 商业化与道具**：无金币化；4 款局内道具（撤销/洗牌走微信分享，路容+2/消色+走激励视频）+ 失败 5 档“复活 + 临时车位扩容（4→6→8 + 路容+2）”。

### 3. 常用命令与环境约束
- **环境约束**：Windows PowerShell 5.1（禁 `&&`/`||`，用 `; if ($LASTEXITCODE -eq 0) { ... }`）；Node `22.14.0`（勿升级）；所有纹理/Canvas 需兼容 `wx.createCanvas()`。
- **常用命令**：
  - 开发预览：`npm run dev`（游戏 `http://127.0.0.1:5173`，展示关 `/?showcase=1`，蛋预览 `/egg-preview.html`；当前已在后台运行）
  - 类型检查与测试：`npm run typecheck`、`npm test`（当前 **17/17 全部通过**，覆盖前 300 关完整性、防重叠、堵门插队、连发零卡顿、展示关与跨关卡恒定等速/快离位）
  - 双端构建：`npm run build:web`、`npm run build:wx`
