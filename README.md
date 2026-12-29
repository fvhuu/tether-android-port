# TeTher 安卓移植版 v4（非官方技术验证）

把鸿蒙版 TeTher（`com.tether.ai`）的界面与功能搬到 Android 的一次可运行尝试：
**鸿蒙风工具卡片首页 / 编辑工具 / 设置 / 华为账号设备码登录 / 兑换 VIP / 穿透地址管理 + 官网网页端协议层 + Android 原生桥 + 实验室隐藏 API**。

- 包名：`top.tetherai.android`（避开官方包名，安装不会覆盖鸿蒙版/官方包）
- 版本：`1.6.4-android.4`（versionCode 1624）
- 最低系统：Android 7.0（API 24），targetSdk 34
- 安装包：`dist/tether-android-1.6.4-android.4.apk`（约 146 KB，测试签名）

> 这是非官方移植，网页端静态资源来自 `https://www.tetherai.top/app.html`，版权归
> 南昌小门同学科技有限责任公司 / TeTher 开发者所有。当前 APK 使用自签测试证书，
> 仅用于技术验证，**请勿商用或公开分发**；正式发布需取得开发者授权并更换正式签名。

---

## 1. 已实现能力（v1 + v2 + v3 + v4）

### 1.1 鸿蒙版功能移植（v3 / v4）

| 鸿蒙版能力 | Android 实现 | 状态 |
|---|---|---|
| 首页工具卡片（OpenCode / deveco-code） | 全屏鸿蒙风首页，卡片显示图标、名称、描述、连接方式、在线状态；默认预置两张卡片 | ✅ 见 `screenshots/16-harmony-home.png` |
| 在线探测 | 卡片自动对 `http(s)://` 地址做 `no-cors` 探活（2.6 秒超时），绿「在线」/灰「离线」/金「隧道码」 | ✅ 假 opencode 实测「在线」 |
| 左滑删除 | 卡片支持触摸左滑露出「删除」按钮；编辑页也有二次确认删除 | ✅ 结构 + 编辑删除回归 |
| 新增 / 编辑工具 | 工具名称（系统识别）、显示名称、工具地址（IP:端口 / 6 位隧道码 / ws(s)://）、认证信息 Token/API Key（眼睛显隐）、连接方式 HTTP / WebSocket、描述、8 种图标 | ✅ `screenshots/17-harmony-edit.png` |
| 工具认证头 | 对当前工具同源请求自动注入 `Authorization: Bearer <token>` + `X-API-Key`；已带 `Bearer/Basic` 前缀或 `user:pass` 时自动适配 | ✅ 假 opencode 收到 `Bearer sk-harmony-123` |
| 点击卡片直连 | 复用网页端 `connect()`：归一化地址（含隧道码、ws→http）→ 隐藏首页 → 自动连接 → 进入对话 | ✅ 端到端验证 |
| 设置：主题 | 自动 / 深色 / 极简 / 浅色 四套主题，作用于鸿蒙壳与网页端界面 | ✅ `18-harmony-settings-dark.png` |
| 设置：沉浸光感 | CSS 毛玻璃 + 渐变光晕材质（App 内模拟 HarmonyOS 视觉材质，非系统级模糊） | ✅ 可开关 |
| 设置：非局域网连接 | Tailscale / ZeroTier 组网说明与提示项（不内置 VPN 客户端） | ⚠️ 说明项，需系统已装组网工具 |
| 设置：后台运行 | 开关直接调用原生桥 `TetherAndroid.setBackgroundRun()` → 前台服务常驻，**切换应用保持连接**（无任务时也保活） | ✅ 编译 + 桩验证桥调用；`WorkService` 通知文案已更新 |
| 设置：性能 | 流畅 / 省电两档；省电关闭沉浸光感、毛玻璃与动画 | ✅ |
| **华为账号设备码登录（v4）** | 「设置 → 华为账号登录」或「华为账号」行进入：`GET /api/tether/auth/huawei/device` 取设备码与授权页，展示 `E28Y-QPZ3` 样式设备码，支持复制、`B.openUrl` 打开华为授权页、每 3 秒轮询 `/auth/huawei/device/poll?sid=`，成功后写入 `tether-web-token` 并显示已登录，可退出 | ✅ 页面桩验证 pending → token；未使用真实华为账号 |
| **兑换页云端统计（v4）** | 进入兑换 VIP 页时读取 `GET /api/tether/health`，展示「云端统计：兑换码 8 · 已使用 4 · 今日领取 1」 | ✅ 桩验证 |
| **隐藏 `/status` 接口（v4）** | 实验室云端接口新增「隐藏状态接口」卡片，展示 `GET /api/tether/status` 原始返回 `{success:false,count:0}`；接口清单同步补充 | ✅ 桩验证；真实接口已实测 |
| 设置：版本号 | 读取安装包 `getVersion()`（`1.6.4-android.4`）与设备型号 / Android 版本 | ✅ |
| 对话顶栏 | 连接后显示：菜单（侧栏）、返回首页、工具名、PRO 徽章、搜索、编辑当前工具、新会话/清空；原网页端顶部栏在对话时隐藏 | ✅ `22-harmony-chat-table.png` |
| 对话搜索 | 搜索当前会话全部消息，高亮关键词，点击结果滚动定位并闪烁提示 | ✅ 3 条命中（用户消息 + 助手回复） |
| 工具耗时 | 从 `/message` 的 `tool` part（`state.time.start/end` 或 `duration`）提取毫秒/秒数，追加到工具行右侧，状态对象显示「完成」 | ✅ 显示 `236ms` |
| 结果表格 | 网页端 `mdToHtml` 不支持表格，v3 在 DOM 后处理中把 Markdown 表格转为 `<table>` | ✅ 表头 + 2 行数据正常渲染 |
| 内网穿透地址管理 | 保存/编辑/删除/一键使用公网地址；免费版最多 2 条，超出提示开通 Pro；Pro 不限条数；附 Cloudflare Tunnel / frp / ngrok 教程入口 | ✅ `20-harmony-tunnels-*.png` |
| **兑换 VIP（鸿蒙专属接口）** | 「设置 → 兑换 VIP」调用 `POST /api/tether/vip/redeem`，body `{code, deviceId}`；空码/无效码/成功三态中文提示；成功后本机保存 `hm-vip`，展示 PRO / SYNC 徽章并解锁穿透地址不限条数 | ✅ 页面桩验证三态；**未提交任何真实兑换码** |
| 局域网发现 UI | 在首页内显示发现的主机与端口，点击直接连接 | ✅ 继承 v1 `LanDiscovery` |
| 返回键 | 先关搜索/子页 → 首页 → 对话；对话中按系统返回进入首页，再按可回对话 | ✅ 回归验证 |

### 1.2 Android 原生桥与网页端能力（v1 / v2 保留）

| 能力 | 实现方式 | 状态 |
|---|---|---|
| 连接电脑 `IP:4096` | 网页端原逻辑（WebView 允许 file→http、明文 HTTP） | ✅ 假 opencode 端到端验证 |
| 6 位隧道码 | 网页端原逻辑 → `https://tetherai.top/nwct/opencode/<code>` | ✅ 路由拦截验证 |
| 局域网发现 | 原生 `LanDiscovery`：UDP 30140 发 `TETHER_PAIR_PING`，收 `TETHER_PAIR_PONG`，再探测 4096/4097 | ✅ 代码/协议核对（真机同 Wi-Fi 待复测） |
| 对话 / 思考 / 工具 / 代码高亮 | 网页端 app.js 原样 + 原生剪贴板接管代码块复制 | ✅ |
| 停止生成 | 网页端 `abort` + 中止时不发完成通知 | ✅ |
| 语音输入 | 原生 `SpeechRecognizer`（zh-CN），结果插入输入框 | ✅ 模拟回调验证 |
| 任务完成通知 / 震动 | DOM 监听 `.waiting` 消失 → 原生通知 + 震动 | ✅ 模拟桥调用记录验证 |
| 任务期间后台保活 | `WorkService` 前台服务 + Partial WakeLock（最长 15 分钟） | ✅ 编译/清单校验 |
| 账号登录 / 验证码 / 云同步 | 网页端原逻辑 + 种子 `tether-web-api=https://tetherai.top/api/tether`；工具卡与快捷指令继续存 `tether-web-tools`，可随账号同步 | ✅ 验证码接口可达；真实账号待测 |
| `.tether` 本机备份 | 导出 localStorage 中 `tether-*` 为 JSON 包装文件；SAF 选择保存/读取 | ✅ 桥调用 + 导入回放验证 |
| 华为账号授权 | `window.open` 接管 → 系统浏览器打开授权页，网页端继续轮询设备码 | ⚠️ 依赖官方服务端，未用真实账号验证 |
| **实验室 · 隐藏 API**（v2） | 首页「Android 实验室」/ 对话顶栏 🧪 / 侧栏「实验室」进入；三标签：云端接口、设备 API、接口清单 | ✅ `10–15` 截图 |
| 云端配置下发（v2） | `GET /api/app/config`：更新/强更横幅、维护公告、推荐工具卡、欢迎语、快捷指令、占位符、连接页文案 | ✅ 启动静默拉取；桩验证全部字段 |
| 后端运行状态（v2） | `GET /api/tether/health` | ✅ 实测返回真实数据 |
| 启明模型申请（v2） | `POST /api/tether/model/apply` | ✅ 桩验证 |
| 每日 VIP 兑换码（v2） | `POST /api/tether/vip/apply`，成功显示 code 并可复制，新增「去设置 → 兑换 VIP」按钮 | ✅ 桩验证 |
| 账号云数据只读（v2） | `GET /api/tether/query`（Bearer），敏感字段脱敏 | ✅ 桩验证 |
| 设备 API 探测（v2） | opencode `/doc` 自动发现、9 个快捷探测、自定义请求、响应脱敏、导出会话 JSON | ✅ 假 opencode 回归 |
| **兑换 VIP 接口（v3 逆向）** | `POST /api/tether/vip/redeem`；接口清单已补充说明 | ✅ 见第 7 节 |

## 2. 鸿蒙功能覆盖边界（如实说明）

- **已覆盖**：工具卡片首页、在线状态、左滑删除、编辑工具（认证信息/HTTP/WebSocket）、四主题、
  沉浸光感（CSS 模拟）、非局域网连接说明、后台运行保活开关、性能档位、穿透地址管理（免费 2 条 /
  Pro 不限）、兑换 VIP、对话顶栏（搜索/编辑/清空/菜单）、工具耗时、结果表格、返回键层级。
- **部分覆盖**：
  - 「沉浸光感」是 WebView 内的毛玻璃/渐变视觉模拟，不是 HarmonyOS 系统级材质 API；
  - 「非局域网连接」只提供设置项与 Tailscale/ZeroTier 使用引导，不内置 VPN 组网；
  - 「后台运行」用 Android 前台服务保活，通知/省电策略因厂商而异，需真机把 App 加入电池白名单；
  - 兑换接口成功响应的字段结构官方未公开，本移植对 `success:true` 及 `plan/expiresAt/sync` 等字段做宽容解析，
    未用真实兑换码验证；`deviceId` 为本机随机生成 `and-xxxxxxxx`，仅用于同设备绑定尝试。
- **未覆盖（缺少公开接口或需系统级实现）**：
  - 鸿蒙桌面卡片 / 服务卡片、折叠屏与 2in1 原生分栏；
  - 远程终端、多人协作、工具市场（官网更新日志提到，但未发现公开协议/接口）；
  - 真正的云端一键配对 token 签发、应用被杀后的系统级推送（华为 Push 等价物）、机器码级微信登录；
  - 官方 `.tether` 文件格式兼容（本移植为自定义 JSON 包装）。
- 实验室只调用官网公开接口与前端可见接口，不探测管理后台、不绕鉴权、不做越权；
  所有会写入官方数据/消耗名额的接口（模型申请、VIP 领码、VIP 兑换）在回归里均使用页面桩模拟。

## 3. 目录结构

```
tether-android-port/
├── app/src/main/
│   ├── AndroidManifest.xml
│   ├── assets/www/                  # 官网网页端（原样）+ 移植层
│   │   ├── index.html               # 原 app.html，改了标题并追加移植资源
│   │   └── assets/
│   │       ├── app.js / app.css     # 官方网页端，未改动
│   │       ├── harmony.js           # v3/v4 鸿蒙功能层：首页/编辑/设置/华为账号/兑换/穿透/对话增强
│   │       ├── harmony.css
│   │       ├── android.js           # v1/v2 移植增强层：桥接、探针、原生 HTTP、认证头注入
│   │       ├── android.css
│   │       ├── lab.js / lab.css     # 实验室：云端隐藏接口 + 设备 API + 接口清单
│   ├── java/top/tetherai/android/
│   │   ├── MainActivity.java        # WebView 壳 + JS Bridge + 原生 HTTP + 语音 + 通知 + SAF + 后台保活
│   │   ├── LanDiscovery.java        # UDP 30140 局域网发现 + 端口探测
│   │   └── WorkService.java         # 后台连接前台服务
│   └── res/                         # 图标、主题、网络安全配置
├── build.sh                         # 无 Gradle 的 aapt2/javac/d8/apksigner 构建脚本
├── dist/tether-android-1.6.4-android.4.apk
├── docs/                            # 架构图、分析与移植报告、鸿蒙参考图、v2/v3 截图拼图
├── screenshots/                     # 移动视口回归截图（01–24）
├── tools/                           # Playwright 回归脚本（UI + 协议 + 实验室 + 鸿蒙层）
└── keystore/release.keystore        # 测试签名证书（口令 tether123456，勿用于正式发布）
```

## 4. 构建

依赖：

- JDK 17（`JAVA_HOME`，仅 javac 使用，字节码目标 Java 11）
- Android SDK：`platforms/android-36`、`build-tools/36.0.0`
  （默认在 `~/android-sdk`，可用 `ANDROID_HOME` / `BUILD_TOOLS_VERSION` / `PLATFORM_VERSION` 覆盖）

```bash
./build.sh
# 产物：dist/tether-android-1.6.4-android.4.apk
```

脚本流程：`aapt2 compile` → `aapt2 link` → `javac --release 11` → `d8` → 合并 `classes.dex`
→ `zipalign` → `apksigner sign`（首次自动生成测试证书）。

## 5. 回归测试

```bash
# 1) 界面 + JS 桥（模拟 TetherAndroid 对象，覆盖局域网结果、语音、完成通知、导出导入、返回键）
python3 tools/test_ui.py

# 2) 协议端到端（本地假 opencode:4096 + 拦截隧道码域名）
python3 tools/test_protocol.py

# 3) 实验室 v2（云端隐藏接口桩 + 本地假 opencode，含截图 10–15）
python3 tools/test_lab.py

# 4) 鸿蒙功能层 v4（本地假 opencode:4097 + 原生桥桩，含截图 16–24，24 项断言失败会退出码 1）
python3 tools/test_harmony.py
```

需要 `playwright`（Python）与 Chromium，默认路径 `/usr/local/bin/chromium`，
可用环境变量 `CHROMIUM_PATH` 指定。截图输出到 `screenshots/`。
旧测试启动时会自动点首页「手动连接 / 隧道码」关闭鸿蒙首页，以继续验证底层网页端流程。

## 6. 使用提示

- **首次打开**：显示鸿蒙风工具卡片首页。默认有 `OpenCode` 与 `deveco-code` 两张卡片，点右侧铅笔编辑，
  或右上角「＋」新增；填好地址后点卡片直接连接。
- **工具地址**：`192.168.1.5:4096`、`http://...`、`https://...`、6 位隧道码、`ws://` / `wss://` 都可；
  WebSocket 模式会在连接时自动转为 `http(s)://` 走 opencode 兼容接口（当前网页端只实现了 HTTP 轮询）。
- **认证信息**：填写 Token / API Key 后，访问该工具地址的请求会自动带 `Authorization: Bearer ...`
  与 `X-API-Key`；点右侧眼睛可显示/隐藏。
- **设置**：右上角齿轮；主题、沉浸光感、非局域网连接、后台运行、性能、账号与会员、兑换 VIP、
  穿透地址管理都在这里。设置页底部显示安装包版本号。
- **兑换 VIP**：设置 → 兑换 VIP（或首页快捷按钮），输入官网领取的兑换码；成功后 PRO / SYNC 徽章
  显示在首页、设置页、对话顶栏，穿透地址上限从 2 条变为不限。
- **穿透地址**：设置 → 内网穿透地址管理；可保存 Cloudflare Tunnel / frp / ngrok 等自建地址，
  点「使用」直接填入连接；免费 2 条，Pro 不限。
- **局域网直连**：电脑上需让 opencode 监听所有网卡并放开 CORS：
  ```bash
  opencode serve --port 4096 --hostname 0.0.0.0 --cors *
  ```
  手机与电脑同一 Wi-Fi，首页点「局域网发现」或直接填 `电脑IP:4096`。
  注意：`tether-pc.exe` 拉起的 opencode 默认只监听 `127.0.0.1`，这种情况下请用 6 位隧道码。
- **后台运行**：默认开启，走 Android 前台服务常驻通知；若系统清理后台，请在系统设置中允许
  自启动/忽略电池优化。Android 13+ 首次开始任务或手动切换开关时申请通知权限。
- **账号登录**：走 `https://tetherai.top/api/tether`；v4 在「设置 → 华为账号登录」提供鸿蒙同源设备码授权页：点「获取设备码并登录」→「打开华为授权页」→ 在华为页确认，App 自动轮询并登录；也可继续使用网页端账号弹窗。
  账号弹窗里的「同步到云端 / 从云端取回」会同步 `tether-web-tools`，因此鸿蒙首页的工具卡也能一起同步。

## 7. v3 新增：鸿蒙功能层与兑换 VIP 接口

### 7.1 鸿蒙专属接口：`POST /api/tether/vip/redeem`

对官网静态资源、鸿蒙端功能说明与应用市场日志做比对后，确认存在兑换码开通接口：

- `POST https://tetherai.top/api/tether/vip/redeem`
- 请求体需要 `code`；空白 body 或 `{vipCode:...}` 返回 `400 {"success":false,"error":"empty"}`；
- 任意不存在的 code 返回 `200 {"success":false,"error":"invalid"}`；带伪造 `Authorization` 或额外
  `deviceId/token/platform` 仍返回 `invalid`，说明校验 code 前不强制登录；
- `GET/DELETE` 返回 404；`OPTIONS` 204 且允许 `GET,POST,OPTIONS,DELETE`、`Content-Type,Authorization`；
- 其他猜测路径（`vip/redeem-code`、`vip/use`、`vip/code`、`vip/status`、`pro/redeem`、`tunnel/addresses`、
  `device/register` 等）均 404。

本移植按 `{code, deviceId}` 发送，宽容解析 `success/plan/permanent/expiresAt/sync` 等字段；
成功后本机 `hm-vip` 记录会员状态（尾号、plan、是否永久、是否含 SYNC），并驱动徽章与穿透地址上限。
**回归只用页面桩模拟成功，不提交任何真实兑换码；官方成功响应结构未知，真实兑换请以官网为准。**

### 7.2 本地存储键

| 键 | 内容 |
|---|---|
| `tether-web-tools` | 工具卡数组（与网页端/鸿蒙云同步同一结构：`id, toolType, toolName, displayName, address, authToken, connectionMode, description, directory, meta`） |
| `tether-web-templates` / `tether-web-addr` / `tether-web-token` / `tether-web-sessions` | 网页端原有数据，继续兼容 |
| `hm-settings` | `{theme, immersive, nonLan, backgroundRun, performance}` |
| `hm-vip` | `{active, at, codeTail, plan, permanent, expiresAt, sync, raw}` |
| `hm-tunnels` | 穿透地址数组 `[{id, name, url}]` |
| `hm-device-id` | 本机随机生成的兑换 deviceId（`and-xxxxxxxx`） |
| `hm-current-tool` | 当前连接工具 id，用于认证头与对话顶栏标题 |

### 7.3 网页端隐藏接口与「实验室」（v2 保留）

- **入口**：首页「Android 实验室 · 隐藏接口与设备 API」、对话顶栏 🧪、侧栏底部「实验室」。
- **云端接口**：后端运行状态、远端 App 配置、启明模型申请、每日 VIP 兑换码、账号云数据只读；
  通过 Android 原生 `HttpURLConnection` 桥 `TetherAndroid.httpRequest` 绕开浏览器 CORS。
- **设备 API**：在已连接的 opencode 地址上探测 `/doc` 自动发现、项目/Agent/配置/会话详情/Todo/Diff/Share 等，
  响应里的 token/apiKey/secret 自动打码。
- **接口清单**：逆向结论只读说明，已补充 `/api/tether/vip/redeem`、`/api/tether/status`、`/api/tether/auth/huawei/device`、`/api/tether/auth/huawei/url` 条目；VIP 领码成功卡片新增「去设置 → 兑换 VIP」直达按钮。

### 7.4 v4 更新（2026-12-29）：HAP 排查与鸿蒙登录/隐藏状态接口

- **HAP 排查结论**：官网、华为应用市场详情页、官方 Gitee 发布仓库 `xiaomenTX/tether-download` 以及公开搜索均未找到 TeTher 的可下载 HAP。Gitee 发布仓库只有 `v1.0` 的 `tether-pc.exe`（Windows 端，约 87 MB）；应用市场页面只对 HarmonyOS 5 及以上设备提供安装，未暴露 HAP 直链；公开文章也说明 HAP 通常只能通过应用市场或 `hdc install` 安装。因此本轮没有可反编译的官方 HAP，v4 继续基于公开官网/网页端/应用市场信息与真实接口探测升级。
- **新发现隐藏接口 `GET /api/tether/status`**：无鉴权返回 `200 {"success":false,"count":0}`；对 `code/sid/id/token/user/email/platform/deviceId` 等参数无变化，`POST` 返回 404，`OPTIONS` 204 且 CORS 与其它云端接口一致；业务含义尚未确认，实验室只展示原始 JSON。
- **鸿蒙账号设备码登录**：实测 `GET /api/tether/auth/huawei/device` 返回 `{success:true,sid,userCode,verifyUrl,interval,expiresIn,scanExpiresIn}`，`verifyUrl` 指向 `oauth-login1.cloud.huawei.com/oauth2/v3/device?user_code=…`；轮询 `/auth/huawei/device/poll?sid=`，`{pending:true}` 继续、成功返回 `token`。v4 已做成独立授权页，支持复制设备码、打开系统浏览器授权、自动轮询登录与退出登录；成功令牌以 `{token,email,huawei:true}` 写入 `tether-web-token`，与网页端账号/云同步共用。
- **`GET /api/tether/auth/huawei/url?state=`**：返回华为 OAuth authorize 地址（`client_id=6917611075001168390`，与应用市场 appId 相同；`redirect_uri` 指向 `/api/tether/auth/huawei/callback`；`scope=openid profile email`）；网页端实际走设备码流程，未使用该接口。
- **兑换页云端统计**：每次进入「兑换 VIP」读取 `/api/tether/health`，展示兑换码总数、已使用数、今日领取数（实测 2026-12-29：8 / 4 / 1）。
- **官网状态核对**：官网首页仍标注 `v1.6.1（审核中）`，云端 `/api/app/config` 返回 `version: 1.6.1`，网页端 `assets/app.js` 最后修改时间为 2026-10-10，本次抓取未发现新版本或新增前端接口。
- **v4 回归**：`test_harmony.py` 增加华为设备码登录（pending → token、复制、打开授权页、退出）与兑换页云端统计断言，共 24 项全部 PASS，0 JS 错误；`test_lab.py` 增加 `/status` 面板验证；`test_ui.py`、`test_protocol.py` 保持通过。APK 包名仍为 `top.tetherai.android`，versionCode 1624 / versionName `1.6.4-android.4`，签名证书 SHA-256 与前版一致。

## 8. 更多

详细分析（PC 端 exe、官网网页端、鸿蒙版公开信息、隐藏接口逆向、协议、v3/v4 鸿蒙功能补齐、差距与后续建议）见
`docs/TeTher_软件分析与Android移植报告.md`（同内容 PDF）。截图拼图：v2 实验室见
`docs/android-v2-screens.jpg`，v3 鸿蒙功能见 `docs/android-v3-screens.jpg`，v4 更新见 `docs/android-v4-screens.jpg`。
