# TeTher 软件分析与 HarmonyOS → Android 移植报告

**分析日期：** 2026-12-29（v4 修订）　　**性质：** 非官方技术验证（未取得开发者授权，不可商用/公开分发）

**分析对象：**

| 对象 | 来源 | 版本/标识 |
|---|---|---|
| Windows 电脑端 `tether-pc.exe` | 用户上传（官网下载） | v1.0，84 MB，PE32+ x86-64 |
| 官网与网页版 | https://www.tetherai.top/ 、`/app.html` | 官网日志称 v1.6.1 已提交审核 |
| 鸿蒙版 TeTher | 华为应用市场，包名 `com.tether.ai` | 在架 1.5.2（versionCode 1502000，hmosApiVersion 60100） |

**交付物：**

- `dist/tether-android-1.6.4-android.4.apk` —— 可安装的 Android 移植版 v4（146 KB，测试签名）
- `tether-android-port/` —— 完整源码、构建脚本、回归脚本、截图
- 本文档（Markdown + PDF，v4 已补充 HAP 排查、华为设备码登录与隐藏 `/status` 接口章节）

---

## 一、结论先行

1. **TeTher 的定位**：手机端的「AI 编程遥控器」。手机发自然语言指令，电脑上的
   `opencode` / `Codex CLI`（电脑端还兼容 `zcode`）实际执行读写文件、跑命令，手机实时看思考过程、
   工具调用和代码结果。
2. **电脑端 `tether-pc.exe` 本质**：一个用 **Bun 编译的单文件 Node 程序**，内嵌完整可读的
   `tether-pc.js`。它不提供界面，只做三件事：拉起/守护本地 `opencode serve`（127.0.0.1:4096）
   与 `zcode` 桥（4097）；通过 UDP 30140 接受手机配对；用自研 NDJSON 隧道协议连
   `tetherai.top:3014`，把手机的 HTTP/SSE 流量转发到本机 4096。
3. **官网网页版**：零依赖单文件 SPA（`app.html` + 62 KB `app.js` + 24 KB `app.css`），已经完整实现了
   核心协议：连接（IP/隧道码）、会话创建、`prompt_async`、1.2 秒轮询、Markdown/代码高亮、
   思考与工具调用折叠、中止、演示模式、账号登录/云同步。**它天然就是最好的 Android 移植蓝本。**
4. **鸿蒙版**：ArkTS 原生应用，公开渠道拿不到 HAP 安装包，也未见完整 ArkTS 源码仓库；
   HarmonyOS NEXT 的 HAP 不能直接转成 APK 安装。因此本次没有走「反编译 HAP」的路线，而是
   **官网网页端原样作为 UI/协议层 + Android 原生桥补齐系统能力**。
5. **移植结果**：已产出可安装 APK，并在移动视口 Chromium + 假 opencode 服务上完成端到端验证：
   连接 → 发送 → 轮询 → 思考/工具/代码渲染 → 完成通知/震动 → 中止不误报 → 6 位隧道码。
   局域网发现、语音输入、通知、前台保活、SAF 导入导出、剪贴板、返回键均已接到原生实现。
6. **主要差距**：v3 已在 WebView 层补齐鸿蒙版的主要界面与开关（工具卡片首页、编辑工具、
   设置/四主题/沉浸光感/后台运行、穿透地址管理、对话顶栏增强），但沉浸光感与非局域网连接仍是
   App 内模拟/说明项；没有真正的一键隧道配对（需云端 token）；应用被杀后没有系统级推送；
   `.tether` 备份格式为移植版自定义，与鸿蒙版兼容性未验证。
7. **v2 隐藏接口逆向**：网页端只用了云端接口的少数展示字段。实测 `GET /api/app/config`
   还下发 `minVersion`、`forceUpdate`、`maintenanceMode`、`toolCards[]`、`texts{}`、
   `chat{welcome,presets,placeholder}` 等 **App 专用字段**；`/api/tether/health` 暴露用户/记录/VIP
   统计；`/api/tether/model/apply`、`/api/tether/vip/apply`、`/api/tether/query` 均可直接调用；
   opencode 侧 `/doc`、`/project/current`、`/agent`、`/config`、`/session/:id/todo`、`/diff`、
   `/share` 等接口网页端从未调用。上述能力已做进 Android 版「实验室」（v2，详见 3.4）。
8. **v3 鸿蒙功能补齐与兑换 VIP**：新增 `harmony.js` / `harmony.css`，把鸿蒙版公开功能全部接入
   Android：工具卡片首页（在线探测/左滑删除）、编辑工具（认证信息显隐/HTTP/WebSocket/图标）、
   设置（四主题/沉浸光感/非局域网连接说明/后台运行/性能/版本号）、穿透地址管理（免费 2 条、Pro 不限）、
   对话顶栏（搜索/编辑/清空/工具耗时/结果表格）。同时逆向确认鸿蒙专属兑换接口
   `POST /api/tether/vip/redeem`（空/无效码探测，不提交真实码），做进「设置 → 兑换 VIP」，
   成功后解锁 PRO / SYNC 徽章与穿透地址不限条数。详见 3.5。
9. **v4 继续排查与升级**：官网、应用市场、官方 Gitee 发布仓库与公开搜索均未找到可下载的
   TeTher 鸿蒙 HAP；官方 Gitee `tether-download` 仅发布 Windows 端 `tether-pc.exe` v1.0，
   应用市场只对 HarmonyOS 5+ 设备提供安装。基于公开信道继续探测后，新增鸿蒙同源「华为账号
   设备码登录」（`/api/tether/auth/huawei/device` + `/poll`）、兑换页云端统计（`/health`）与
   隐藏状态接口 `GET /api/tether/status`（返回 `{"success":false,"count":0}`）。详见 3.6。

![架构与数据流](architecture.png)

---

## 二、电脑端 `tether-pc.exe` 分析

### 2.1 文件与运行时

| 项目 | 结果 |
|---|---|
| 格式 | PE32+，x86-64 控制台程序，84 MB，编译时间戳 2026-07-28 23:14 UTC |
| 运行时 | **Bun 编译的单文件**（内嵌 JS 运行时 + wasm + Node 兼容层） |
| 源码形态 | 内嵌 `tether-pc.js` 为**明文 JS**，`strings` 可直接还原，无混淆/加密 |
| 主要依赖 | `net` / `http` / `dgram` / `crypto` / `child_process` / `fs`；未见 Electron、WebView2 或原生 GUI |
| 配置 | `%LOCALAPPDATA%\TeTher\config.json`（token / server / agent） |
| 自启 | `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\TeTherTunnel` |
| CLI | `--server`、`--token`、`--agent`、`--zcode-path`、`--cwd`、`--no-autostart`、`--version`；对应环境变量 `CLIENT_SERVER`、`CLIENT_TOKEN`、`CLIENT_AGENT`、`TETHER_NO_AUTOSTART` |

### 2.2 启动流程（还原自内嵌 JS）

1. 解析参数，读取/合并 `config.json`；无 token 时仅进入「等待手机配对」状态。
2. 探测 `127.0.0.1:4096` 是否已有 opencode；没有则执行
   `opencode serve --port 4096 --hostname 127.0.0.1`（Windows 通过 `cmd /c` 解析 `.cmd` 入口），
   以 `detached + windowsHide + stdio:ignore` 方式拉起并 `unref()`。**只绑定回环地址**。
3. 探测 `127.0.0.1:4097` 的 zcode 桥；没有则用 `node` 启动
   `zcode.cjs app-server --stdio`（JSON-RPC），再以 HTTP 桥（4097）把它包装成 opencode 兼容 API：
   `/api/session`、`/session/:id/prompt_async`、`/session/:id/message`、`/session/:id/abort`，
   含 SSE 分支。说明电脑端支持 **opencode 与 GLM ZCode 两种 agent**，手机端通过 `agent` 字段选择。
4. 有 token 时连接隧道 broker；断线按 3s → 60s 指数退避重连。

### 2.3 公网隧道协议（broker）

- 传输：TCP `tetherai.top:3014`，换行分隔 JSON（NDJSON）。
- 认证：客户端 → `{"type":"auth","token":"…"}`；服务端 → `auth_ok` / `auth_fail`。
- 保活：`ping` / `pong`。
- 转发：服务端下发 `{"type":"open","streamId":"…","target":"…"}` → 客户端 TCP 连接目标
  （默认 `127.0.0.1:4096`）→ 回 `{"type":"stream","streamId":"…","data":"<base64>"}`，
  结束时 `stream_end`。**本质是 TCP 级透明隧道**，因此 HTTP、轮询、SSE 甚至 WebSocket 都能跑。
- 手机端访问 `https://tetherai.top/nwct/opencode/<6位码>`，由服务端按码找到对应电脑的隧道连接。

### 2.4 局域网配对协议（UDP 30140）

- 绑定 `0.0.0.0:30140`，收到 `TETHER_PAIR_PING` 回 `TETHER_PAIR_PONG:tether-pc-v1`。
- 收到 `TETHER_PAIR_TOKEN:<token>[:<agent>]` 时写入 `config.json`，回 `TETHER_PAIR_OK`，
  断开旧 broker 连接并用新 token 重连。
- **结论**：鸿蒙版「同一 Wi-Fi 一键连接」= App 已登录 → 云端签发 token → UDP 把 token 交给电脑端
  → 电脑端连上 broker → App 用 6 位码走隧道。token 生成依赖 TeTher 云端账号体系，
  移植版没有伪造 token，只做「发现主机 + 探测端口 + 直连 opencode」。

### 2.5 安全与隐私观察

- 隧道流量在 TeTher 服务端解密中转，属于「信任服务端」模型，不是端到端加密；token 明文存本地 JSON。
- 电脑端主动把 opencode 绑在 `127.0.0.1` 是合理的安全默认；想局域网直连必须显式
  `--hostname 0.0.0.0 --cors *`，此时务必确保 Wi-Fi 可信并配置防火墙。
- 应用市场「数据收集类别」列出：标识符、用户内容、文件（可通过安全访问机制收集）；权限列出
  麦克风、剪贴板。移植版只新增了「麦克风（语音输入）」与「通知」两项按需权限，未引入统计/上报 SDK。

---

## 三、官网与网页版分析

### 3.1 站点结构

| 路径 | 内容 |
|---|---|
| `/` | 官网首页：宣传、八项功能、四步上手、下载、更新日志、友链、备案信息 |
| `/app.html` | 网页版应用（单页） |
| `/assets/app.js`、`app.css` | 网页版全部逻辑与样式（零第三方依赖） |
| `/assets/site.css`、`site.js` | 官网导航、滚动动效、动态背景、FAQ 折叠 |
| `/privacy.html`、`terms.html`、`vip.html`、`downloads/tether-pc.exe` | 协议与下载 |
| `gitee.com/xiaomenTX/tether-download` | 官网称「开源免费」，实际可访问到的是下载/发布仓库；本次未检索到完整 ArkTS 源码仓库 |

官网宣称的功能矩阵：远程连接、实时对话、**SSH 终端**、**内网穿透**、**多人协作**、**工具市场**、
云同步、为鸿蒙而生；更新日志从 1.0.0 到 1.6.1（官网注明 v1.6.1 **仍在审核中**，
而截至 2026-12-29 华为应用市场在架版本仍是 **1.5.2**）。

### 3.2 网页版 `app.html` 功能与实现

- **视图**：`连接页`（已保存连接、地址/隧道码输入、演示模式、三种连接方式说明）→
  `欢迎页`（连接成功后显示提示词模板）→ `对话页`（消息流 + 输入框）。侧栏按「今天 / 7 天内 /
  30 天内 / 更早」分组会话，可重命名、删除、新建。
- **消息渲染**：自写 Markdown 渲染器 + 轻量代码高亮；思考过程放 `<details>`（“思考 · 0.7s”）；
  工具调用渲染成一行（`bash ls -la` … 完成）；代码块带语言标签与「复制」按钮。
- **请求流程**（opencode HTTP API）：
  1. `GET /` 探活（`mode:'no-cors'`）；
  2. `POST /api/session` 创建会话（失败回退 `POST /session`）；
  3. `POST /session/:id/prompt_async` 发送 `{parts:[{type:'text',text}]}`；
  4. 每 **1.2 秒** `GET /session/:id/message` 拉取消息，直到最后一条 assistant 消息
     `time.end > 0` 或出现错误；
  5. 停止生成：`POST /session/:id/abort`。
- **地址归一化 `normalizeAddr()`**：完整 `http(s)://` URL、`IP:端口`、`主机名:端口` 原样使用；
  4–10 位字母数字识别为隧道码 → `https://tetherai.top/nwct/opencode/<code>`。
- **混合内容保护**：网页在 HTTPS 下会拒绝 HTTP 地址（`mixedContentWarn`），但本移植页面是
  `file://`，该限制不触发，因此局域网 `http://电脑IP:4096` 可以直连。
- **演示模式**：内置假 opencode，不连网即可展示思考、工具调用、代码块、表格，适合验收 UI。
- **本地存储键**：`tether-web-addr`（上次连接地址）、`tether-web-sessions`（会话缓存）、
  `tether-web-api`（云端 API 根）、`tether-web-token`（登录 token）、`tether-web-tools`
  （云同步工具列表）、`tether-web-templates`（快捷指令）、`tether-theme`（主题）。
- **账号与云同步**（`/api/tether`）：`GET /health`、`GET /auth/captcha`、`POST /auth/email-code`、
  `POST /auth/register`、`POST /auth/login`、`GET /auth/me`、`POST /auth/logout`、
  `POST /auth/huawei/device` → `GET /auth/huawei/device/poll?sid=`（设备码轮询）、`POST /sync`。
  实测 `/health` 返回 `{"ok":true,"users":36,"total":47,…}`，CORS 为 `Access-Control-Allow-Origin: *`，
  页面种子 `tether-web-api=https://tetherai.top/api/tether` 后验证码 SVG 可正常加载。

### 3.3 网页版 vs 鸿蒙版（来自应用市场公开截图）

![鸿蒙版官方应用市场截图](harmony-official-screens.jpg)

| 维度 | 鸿蒙版（ArkTS 原生） | 网页版 |
|---|---|---|
| 首页 | 工具卡片列表（OpenCode / deveco-code，在线状态，＋新增，设置） | 直接进入连接页 |
| 工具配置 | 独立「编辑工具」页：工具名称、显示名称、工具地址、认证信息（Token/API Key，可隐藏）、连接方式 HTTP / WebSocket | 已保存连接（名称+地址）、地址/6 位码输入；无 Token/API Key、无 WebSocket 选项 |
| 设置 | 主题（自动/深色/极简/浅色）、沉浸光感、非局域网连接（Tailscale/ZeroTier）、后台运行、性能 | 无独立设置页 |
| 对话 | 思考耗时、每个工具调用及毫秒耗时、结果表格；顶部搜索/新会话/清空 | 类似的消息流渲染，工具行无逐条耗时数字 |
| 配对 | 同 Wi-Fi 一键连接 + 6 位隧道码 | 手动填 IP:4096 或 6 位码 |
| 账号 | 原生华为账号登录 | 邮箱/密码 + 图形验证码 + 华为设备码授权 |
| 通知 | 任务完成推送（后台运行开关） | 无（本移植用原生通知补齐） |
| 形态适配 | 手机 / 平板 / 电脑（2in1），折叠屏 | 响应式网页 |

> 结论：**核心「对话 + 工具调用」协议两边一致**，差距主要在外围管理界面与系统级能力。
> 这也决定了本移植可以复用网页端协议层，而把精力放在原生桥和差距说明上。
>
> **v3 更新**：上表中除「原生华为账号登录 / 后台推送 / 桌面卡片 / 折叠屏 2in1」外，
> 首页工具卡片、编辑工具、设置页、四主题、沉浸光感（CSS 模拟）、非局域网连接（说明项）、
> 后台运行（Android 前台服务）、对话顶栏（搜索/编辑/清空）、工具耗时、结果表格均已落地，
> 并新增「设置 → 兑换 VIP」接入鸿蒙专属接口（见 3.5 与 5.3）。

### 3.4 网页端隐藏/未暴露接口逆向（v2 新增）

对官网公开静态文件（`site.js`、`app.js`、`vip.html`、`index.html`）与 opencode 公开文档做逐接口比对，
并用无鉴权 GET/OPTIONS/错误参数探测（不提交真实手机号/邮箱、不碰管理后台、不绕鉴权），结论如下：

| 接口 | 方法 | 网页端使用情况 | 实际用途/返回 | 在 v2 中的用法 |
|---|---|---|---|---|
| `/api/app/config` | GET | `site.js:341` 只取 `version`/`updateMessage` 渲染更新日志 | 还返回 `minVersion`、`forceUpdate`、`updateUrl`、`maintenanceMode`、`maintenanceMessage`、`toolCards[]`、`texts{}`、`chat{welcome,presets,placeholder}` | 启动静默拉取；更新/强更横幅、维护公告、推荐工具卡、欢迎语、快捷指令、输入框与连接页文案 |
| `/api/tether/health` | GET | 只判断 `r.ok` | `ok, uptime, users, total, vipCodes, vipUsed, vipToday, savedAt`（实测 2026-12-29：users 37、total 48、VIP 3/8） | 「后端运行状态」面板 |
| `/api/tether/model/apply` | POST | 官网首页申请表 | body `{name, contact, note}`；错误码 `name_invalid` / `contact_invalid` / `already_applied` / `too_frequent` | 「启明模型申请」表单，错误码映射中文提示 |
| `/api/tether/vip/apply` | POST | `vip.html` 领兑换码 | body `{name, contact, source}`；成功 `{success:true, code}`；错误码含 `already_today` / `daily_limit` 等 | 「每日 VIP 兑换码」表单，成功展示 code 并复制 |
| `/api/tether/query` | GET | 登录后同步用，只做合并，不展示原始 JSON | Bearer token；返回 `{success, tools, customTemplates}` | 「账号云数据（只读）」脱敏展示 + 原始 JSON 预览 |
| `/api/tether/sync`、`/api/tether/auth/*` | 多种 | 登录/注册/验证码/华为设备码/同步；网页端已使用 | 网页端既有的账号体系（`cloud-sync-server-v2.js`，端口 3012） | 沿用网页端逻辑，未另做入口 |

**设备侧（opencode）网页端只用到了 4 类接口**：`/api/session`（回落 `/session`）、
`/session/:id/prompt_async`（回落 `/message`）、`/session/:id/message`、`/session/:id/abort`。
实测/文档确认存在但网页端未调用的接口：

| 接口 | 方法 | 返回/作用 | v2 中的用法 |
|---|---|---|---|
| `/doc`（回退 `/openapi.json`） | GET | OpenAPI 文档，列出全部 paths/methods | 读取并解析生成可筛选接口列表，GET 一键调用，其他方法填入自定义请求 |
| `/project/current` | GET | 当前项目 `worktree` 等 | 快捷探测 |
| `/agent` | GET | Agent 列表 | 快捷探测 |
| `/session` | GET | 会话列表（区别于创建会话的 `POST`） | 快捷探测 |
| `/config` | GET | 服务端配置（含模型/供应商密钥） | 快捷探测，响应敏感字段脱敏 |
| `/session/:id` | GET | 会话详情（标题、时间、消息数等） | 当前会话详情 + 导出 JSON |
| `/session/:id/todo` | GET | 当前会话 Todo 列表 | 快捷探测 |
| `/session/:id/diff` | GET | 当前工作区 diff | 快捷探测 |
| `/session/:id/share` / `unshare` | POST | 分享/取消分享会话（返回链接） | 快捷探测 |
| `/session/:id/summarize` | POST | 触发会话摘要（可能调用模型） | 快捷探测，按钮标注提示 |

**实现要点（v2）：**

- **原生 HTTP 桥**：浏览器直接 `fetch('/api/app/config')` 会被 CORS 拦住（响应头仅允许
  `https://tetherai.top`，即使无 Origin 也会被浏览器按跨域拦截）。`MainActivity` 新增
  `nativeHttpRequest(reqId, method, url, headersJson, body)`，后台线程 `HttpURLConnection`，
  8 秒连接 / 15 秒读取超时、1 MB 截断、仅允许 http/https，回调返回
  `{ok,status,statusText,body,headers,ms,error}`；`lab.js` 的 `nf()` 统一走该桥（20 秒兜底），
  失败时回退页面 fetch。
- **实验室入口**：侧栏底部「实验室 · 隐藏 API NEW」+ 顶部「ANDROID 移植版」徽标；弹层三标签
  「云端接口 / 设备 API / 接口清单」；返回键优先关闭实验室（`__tetherAndroidBack`）。
- **远端配置应用**：`applyRemoteConfig()` 把 `toolCards` 渲染为连接页推荐卡（点击回填并连接）、
  `chat.welcome` 作为欢迎横幅、`chat.presets` 作为快捷指令胶囊、`chat.placeholder` 写入输入框
  （因输入框在连接后才挂载，使用 `MutationObserver` 在 `#promptIn` 出现时补写，避免时序丢失）、
  `texts` 改连接页标题/占位符、`maintenanceMode` 顶部维护横幅、版本/强更横幅。
- **设备 API 探测**：可手动覆盖 base 与 sessionId；快捷探测 9 个接口；`/doc` 自动发现；
  自定义方法 GET/POST/PUT/DELETE + JSON 校验 + `{id}` 替换；响应敏感键脱敏；会话 JSON 通过 SAF
  导出 `tether-session-<id>.json`。
- **PATCH 限制**：Android `HttpURLConnection` 的 `setRequestMethod` 不接受 PATCH，
  若 `/doc` 中是 PATCH 接口，实验室改用 POST 填入并 toast 提示手动调整。

![v2 实验室界面：远端欢迎语/快捷指令、云端运行状态与接口清单](android-v2-screens.jpg)

### 3.5 鸿蒙功能补齐与隐藏兑换接口（v3 新增）

**（1）鸿蒙版功能清单落地**

v3 在 `harmony.js` 中实现一套全屏鸿蒙风壳（默认首屏为工具卡片首页），不改动官方 `app.js`，
复用 `tether-web-tools`（`SyncTool` 数组）存储与账号云同步：

| 模块 | 实现内容 |
|---|---|
| 首页 | 预置 `OpenCode`（OpenCode 编程工具）与 `deveco-code`（HarmonyOS CLI 工具）；卡片显示图标/名称/描述/连接方式/地址/在线状态；右上角「＋」新增与齿轮设置；卡片触摸左滑露出删除；快捷入口：局域网发现、手动连接/隧道码、穿透地址、兑换 VIP、Android 实验室 |
| 在线探测 | 对非空、非隧道码地址做 `fetch(base+'/', {mode:'no-cors'})`，2.6 秒超时；在线绿 / 离线灰 / 隧道码金 / 未配置灰 |
| 编辑工具 | 工具名称（系统识别）、显示名称、工具地址（IP:端口 / 6 位码 / http(s) / ws(s)）、认证信息 Token / API Key（眼睛显隐）、连接方式 HTTP / WebSocket、描述、8 种图标；保存写入 `tether-web-tools`，删除需二次确认 |
| 认证头 | `android.js` 在 fetch 包装中调用 `window.__tetherAuthHeadersFor(url)`：按当前工具或地址匹配工具，自动附加 `Authorization: Bearer <token>` 与 `X-API-Key`；若 token 已带 `Bearer/Basic` 或 `user:pass` 自动适配；`no-cors` 探活不加头 |
| 设置 | 主题：自动/深色/极简/浅色（同时覆盖鸿蒙壳与网页端硬编码白色表面）；沉浸光感：CSS 毛玻璃 + 渐变光晕；非局域网连接：Tailscale/ZeroTier 说明项；后台运行：调原生桥；性能：流畅/省电；账号与会员；版本号读 `getVersion()`；设备型号/Android 版本读 `getDeviceInfo()` |
| 后台运行 | `MainActivity` 新增 `backgroundKeepAlive`，`setBackgroundRun(boolean)` 与 `isBackgroundRun()` 桥方法；`WorkService` 前台服务在「任务中或后台运行开启」时保持，通知文案改为「TeTher 正在后台保持连接 / 切换应用时保持会话；任务完成后会通知你」；首次静默同步不主动弹通知权限框，任务开始或手动切换时申请 |
| 穿透地址管理 | 保存/编辑/删除/一键使用公网地址；免费版最多 2 条，满 2 条隐藏新增按钮并显示升级卡；Pro 不限条数；附 Cloudflare Tunnel / frp / ngrok 教程外链 |
| 兑换 VIP | 调用 `POST /api/tether/vip/redeem`，body `{code, deviceId}`；空码提示「请输入兑换码」，无效码映射「兑换码无效，请核对后重试」，成功显示「兑换成功，PRO 会员已开通！」；`hm-vip` 记录并展示 PRO / SYNC 徽章（首页、设置、对话顶栏、侧栏账号旁） |
| 对话顶栏 | 连接成功（欢迎页或对话页）且首页关闭时显示；菜单按钮触发侧栏、返回首页、工具名、PRO、🧪 实验室、搜索、编辑当前工具、清空/新会话；原 `.ds-top` 在对话时隐藏，避免双顶栏 |
| 对话增强 | 搜索：遍历 `#chatLog .msg`，高亮 `<mark>`，点击滚动定位并闪烁；工具耗时：包装 fetch 记录 `/message` 里 `tool` part 的 `state.time.start/end` 或 `duration`，DOM 后处理为工具行追加 `236ms` / `1.3s`，并把对象状态显示为「完成」；表格：检测含 `|` 与 `|---|` 的段落并转为 `<table class="hm-table">` |
| 返回键 | `__tetherAndroidBack()` 顺序：实验室 → 弹窗 → 侧栏 → 语音 → 搜索 → 首页子页/关闭首页（首页由对话打开时返回对话）→ 对话进入首页 |

**（2）鸿蒙专属兑换接口探测**

在官网静态资源、鸿蒙更新日志（v1.6.1「Pro 会员开售 / 兑换码 / 穿透地址管理」）与应用市场
截图基础上，对 `/api/tether/*` 做空请求/无效码探测（不提交真实兑换码、不碰管理后台）：

| 探测项 | 结果 |
|---|---|
| `POST /api/tether/vip/redeem` body `{}` 或 `{"vipCode":"x"}` | `400 {"success":false,"error":"empty"}` |
| body `{"code":"不存在的码"}` | `200 {"success":false,"error":"invalid"}` |
| 额外带 `Authorization: Bearer fake-token`、`deviceId/token/platform` | 仍 `invalid`（校验 code 前不强制登录） |
| `GET` / `DELETE /api/tether/vip/redeem` | `404 {"error":"not found"}` |
| `OPTIONS` | `204`，`access-control-allow-origin:*`，methods `GET,POST,OPTIONS,DELETE`，headers `Content-Type,Authorization` |
| `vip/redeem-code`、`vip/use`、`vip/code`、`vip/status`、`vip/me`、`pro/status`、`pro/redeem`、`user/vip`、`account/vip`、`redeem`、`tunnel/addresses`、`tunnel/list`、`tunnels`、`device/register`、`device/status` | 全部 `404` |

官方 Pro 权益（官网 `vip.html` 与日志）：内网穿透地址不限条数（免费 2 条）、云同步订阅、
PRO / SYNC 徽章。本移植按 `{code, deviceId}` 发送并对成功响应做宽容解析（`success` 必须为真；
读取 `plan/type/vipPlan`、`permanent`、`expiresAt/expireAt/vipExpireAt`、`sync/syncSubscription/subscription/hasSync`），
`deviceId` 为本机随机 `and-<16 hex>` 并持久化在 `hm-device-id`。**成功响应真实结构未知，未用真实码验证。**

**（3）v3 本地存储与兼容**

| 键 | 说明 |
|---|---|
| `tether-web-tools` | 工具卡数组，字段与网页端 `SyncTool` 对齐：`id, toolType, toolName, displayName, address, authToken, connectionMode, description, directory, meta`；现有账号弹窗云同步会一并同步 |
| `hm-settings` | `{theme, immersive, nonLan, backgroundRun, performance}` |
| `hm-vip` | `{active, at, codeTail, plan, permanent, expiresAt, sync, raw}` |
| `hm-tunnels` | `[{id, name, url}]` |
| `hm-device-id` | 本机随机兑换设备号 |
| `hm-current-tool` | 当前连接工具 id（认证头匹配、对话标题、编辑回填） |

**（4）边界**：沉浸光感是 WebView 内 CSS 效果，不是 HarmonyOS 原生材质；非局域网连接不内置
Tailscale/ZeroTier 组网；桌面卡片、折叠屏/2in1 原生分栏、远程终端、多人协作、工具市场未实现
（未发现公开接口）；后台保活受 Android 厂商省电策略影响。

![v3 鸿蒙功能界面：首页 PRO/在线、编辑工具、深色设置、兑换 VIP、穿透地址、对话表格与耗时](android-v3-screens.jpg)

### 3.6 v4 更新：HAP 排查、华为设备码登录与隐藏 `/status`（2026-12-29）

**（1）HAP 获取复查**

| 渠道 | 核查结果 |
|---|---|
| 官网 `tetherai.top`（首页 / app.html / vip.html / 静态 JS） | 首页仍显示 `v1.6.1（审核中）`；云端 `/api/app/config` 返回 `version: "1.6.1"`；`assets/app.js` 最后修改 2026-10-10，无新版本/新接口；下载区只链接 Windows `tether-pc.exe` |
| 华为应用市场详情页 `com.tether.ai` | 页面提示「此应用只在 HarmonyOS 5 及以上设备提供」，不提供 HAP 直链；公开页面脚本返回的是应用市场自身下载入口 |
| 官方 Gitee 发布仓库 `xiaomenTX/tether-download`（API 查询 releases） | 仅 1 个 release：`v1.0`，assets 为 `tether-pc.exe`、`v1.0.zip`、`v1.0.tar.gz`，无 HAP |
| 公开搜索 / Gitee 仓库搜索 / GitHub 关键词 | 未发现 TeTher HAP、源码仓库或第三方 HAP 下载；仅找到华为官方 HAP 安装说明（应用市场或 `hdc install`）与第三方 HAP 模拟器「鸿易通 HOA」等无关结果 |

结论：**本轮仍拿不到可反编译的官方 HAP**，因此 v4 继续在网页端公开协议与真实云端接口上做增量移植，
不声称已从 HAP 提取原生实现。

**（2）新发现隐藏接口 `GET /api/tether/status`**

- 无鉴权 `GET https://tetherai.top/api/tether/status` 返回 `200 {"success":false,"count":0}`；
- 追加 `code / sid / id / token / user / email / platform / deviceId` 等查询参数返回值不变；
  `POST`（空 JSON 或 `{"code":"test"}`）返回 `404 {"error":"not found"}`；
- `OPTIONS` 返回 204，CORS 为 `allow-origin: *`、`methods: GET,POST,OPTIONS,DELETE`、
  `headers: Content-Type,Authorization`，与其它 `/api/tether/*` 一致；
- 业务含义尚未确认（可能是任务/设备状态计数），v4 在实验室「隐藏状态接口」卡片中只展示原始 JSON。

**（3）鸿蒙同源华为账号设备码登录**

- 实测 `GET /api/tether/auth/huawei/device` 返回：
  `{"success":true,"sid":"…","userCode":"E28YQPZ3","verifyUrl":"https://oauth-login1.cloud.huawei.com/oauth2/v3/device?user_code=E28YQPZ3","interval":3,"expiresIn":1800,"scanExpiresIn":120}`；
- 轮询 `GET /api/tether/auth/huawei/device/poll?sid=…`：未确认时返回 `{pending:true}`，
  成功返回 `{success:true, token, email?}`；该链路是网页端登录弹窗中「华为账号登录」的实现方式；
- `GET /api/tether/auth/huawei/url?state=…` 返回华为 OAuth authorize 地址：
  `client_id=6917611075001168390`（与应用市场 appId 相同）、
  `redirect_uri=https://tetherai.top/api/tether/auth/huawei/callback`、`scope=openid profile email`；
  网页端实际未调用该接口；
- v4 在「设置 → 华为账号登录」做独立授权页：获取设备码 → 显示 `E28Y-QPZ3` 样式大号设备码 →
  「复制设备码」走原生剪贴板 → 「打开华为授权页」走 `TetherAndroid.openUrl`（系统浏览器）→
  每 `interval` 秒轮询直到 token → 以 `{token, email, huawei:true}` 写入 `tether-web-token`
  （与网页端账号/云同步共用）→ 支持退出登录；回归使用页面桩，未用真实华为账号授权。

**（4）兑换页云端统计**：进入「兑换 VIP」时调用 `GET /api/tether/health`，展示
「云端统计：兑换码 N · 已使用 M · 今日领取 K」（实测 2026-12-29 为 8 / 4 / 1）。
实验室同步新增 `/api/tether/status` 卡片与接口清单条目（并补充 `/auth/huawei/url` 说明）。

![v4 更新界面：华为设备码登录、兑换页云端统计、实验室隐藏 /status 接口](android-v4-screens.jpg)

---

## 四、鸿蒙版 `com.tether.ai` 公开信息与可获取性

- 华为应用市场页面显示：**此应用只在 HarmonyOS 5 及以上设备的应用市场中提供**，网页仅作预览，
  不提供 HAP 下载；评分 5.0（25 个评分），年龄 3+，分类「工具」，设备「手机、平板、电脑」。
- 当前版本 **1.5.2**（`versionCode=1502000`，`hmosApiVersion=60100`）。
- **2026-12-29 v4 复查**：应用市场页面仍只对 HarmonyOS 5+ 设备开放安装；官网更新日志仍停留在
  `v1.6.1（审核中）`；官方 Gitee `tether-download` releases API 仅返回 Windows 端 v1.0 资源；
  公开搜索与 Gitee 仓库搜索没有 TeTher HAP/源码；华为开发者文档说明 HAP 常规分发方式是应用市场，
  调试包用 `hdc install`，无法像 APK 一样从网页直接下载安装。
- 开发者：**南昌小门同学科技有限责任公司**；数据收集类别：标识符、用户内容、文件；
  权限：麦克风、剪贴板。
- 用户评论里提到「每次都要自己组网太麻烦，希望增加内置内网穿透」——与官网 1.6.x
  「内网穿透 / 一人一个隧道码」的更新方向对得上。
- **为什么没有直接反编译 HAP**：① 公开渠道下载不到 HAP；② HarmonyOS NEXT 的 `.hap/.app`
  采用 ArkTS 字节码 + 华为签名校验，既不能当 APK 装，也不能重签名成 APK；③ 没有 ArkTS 源码仓库。
  如果后续拿到源码或 HAP，正确路径是参考其 ArkUI 页面与状态管理，用 Kotlin/Jetpack Compose 重写，
  而不是字节码转译。

---

## 五、Android 移植方案与实现

### 5.1 路线选择

| 方案 | 评估 |
|---|---|
| A. 反编译 HAP → 重写 ArkUI | 无 HAP、无源码、成本最高，放弃 |
| B. 从零写 Kotlin/Compose 原生界面 | UI 复刻与协议重写工作量大，短期无法验证端到端，放弃（可作为二期） |
| **C. 官网网页端 + WebView + 原生桥（采用）** | 协议/界面/云端能力立即复用；原生补齐鸿蒙系统特性；APK 仅 98 KB；可跟随官网升级 |
| D. 纯网页快捷方式（PWA） | 没有局域网发现、语音、通知、保活、SAF，不能算移植，放弃 |

### 5.2 工程结构

```
tether-android-port/
├── app/src/main/
│   ├── AndroidManifest.xml              # 权限、明文 HTTP、前台服务 specialUse
│   ├── assets/www/
│   │   ├── index.html                   # 官方 app.html（仅改标题 + 引入移植文件）
│   │   └── assets/
│   │       ├── app.js / app.css         # 官方原版，一行未改
│   │       ├── android.js               # 移植增强层：桥接 / 探针 / 原生 HTTP / 认证头注入
│   │       ├── android.css
│   │       ├── harmony.js               # v3/v4 鸿蒙功能层：首页/编辑/设置/华为账号/兑换 VIP/穿透地址/对话增强
│   │       ├── harmony.css
│   │       ├── lab.js                   # 实验室：隐藏 API + 设备探测 + 接口清单
│   │       └── lab.css
│   ├── java/top/tetherai/android/
│   │   ├── MainActivity.java            # WebView 壳 / JS Bridge / 原生 HTTP / 语音 / 通知 / SAF / 返回键
│   │   ├── LanDiscovery.java            # UDP 30140 发现 + 4096/4097 探测
│   │   └── WorkService.java             # 任务期间前台服务 + WakeLock
│   └── res/                             # 自适应图标、主题、network_security_config
├── build.sh                             # aapt2 + javac + d8 + zipalign + apksigner
├── tools/test_ui.py                     # 界面与桥接回归（Playwright）
├── tools/test_protocol.py               # 假 opencode 端到端回归
├── tools/test_lab.py                    # v2 实验室回归（云端桩 + 假 opencode）
├── tools/test_harmony.py                # v4 鸿蒙功能层回归（原生桥桩 + 假 opencode:4097，24 项断言）
├── screenshots/                         # 回归截图（01–24）
└── docs/                                # 本报告、架构图、鸿蒙参考图
```

### 5.3 功能映射与实现状态

| 鸿蒙版能力 | Android 实现 | 状态 |
|---|---|---|
| 同 Wi-Fi 发现电脑 | `LanDiscovery`：UDP 广播 `TETHER_PAIR_PING` 到 30140，收 `PONG`，再 TCP 探测 4096/4097 | ✅ 协议与 PC 端 exe 对齐；跨路由器/AP 隔离会失败 |
| 手动 `IP:4096` / 6 位隧道码 | `app.js` 原逻辑；WebView 开启 file→http、明文 HTTP | ✅ 端到端测试通过 |
| 实时对话、思考、工具调用、代码高亮 | `app.js` 原版 | ✅ |
| 停止生成 | `POST /session/:id/abort`；中止不触发完成通知 | ✅ |
| 任务完成通知 / 震动 | `MutationObserver` 监听 `.waiting` 出现/消失 → `TetherAndroid.setWorking/notify/vibrate` | ✅ 前台与保活期间有效；杀进程无效 |
| 后台运行 | `WorkService`（`foregroundServiceType=specialUse`，常驻通知）+ 15 分钟 Partial WakeLock；`onPause` 故意不暂停 WebView；v3 增加设置开关 `backgroundKeepAlive`，无任务时也保持连接 | ✅ 任务期间 + 开关保活；真机厂商省电策略待测 |
| 语音输入 | `SpeechRecognizer`（zh-CN），动态申请 `RECORD_AUDIO`，结果写回输入框 | ✅ 依赖系统语音服务；无服务时给出提示 |
| 代码块复制 | 捕获阶段拦截 `.code-copy` → 原生 ClipboardManager | ✅ 绕开 `file://` 下 `navigator.clipboard` 不可用 |
| `.tether` 导出/导入 | 登录/账号弹窗内按钮；导出 `tether-*` 键为 JSON 包装；SAF `CREATE_DOCUMENT` / `OPEN_DOCUMENT` | ✅ 本移植自定义格式，与鸿蒙 `.tether` 兼容性未验证 |
| 账号登录 / 验证码 / 云同步 | 种子 `tether-web-api` 指向官网；`window.open` 接管到系统浏览器（华为设备码授权） | ✅ 验证码接口实测；真实账号登录待测 |
| 返回键 | 先关弹窗 → 关侧栏 → 停止语音 → 退出；v2 优先关闭实验室 | ✅ |
| **实验室 · 隐藏 API**（v2） | 原生 HTTP 桥 + 三标签弹层（云端接口 / 设备 API / 接口清单） | ✅ `test_lab.py` 全通过 |
| 云端配置下发（v2） | `/api/app/config` 启动静默拉取 + 更新/维护横幅 + 推荐工具卡 + 欢迎语/快捷指令/占位符 | ✅ 桩配置全字段验证；线上当前仅版本字段 |
| 后端状态 / 模型申请 / VIP 兑换码 / 云数据只读（v2） | `/api/tether/health`、`/model/apply`、`/vip/apply`、`/query` | ✅ 桩验证三态/错误码/脱敏 |
| 设备 API 探测（v2） | `/doc` 发现、9 个快捷探测、自定义请求、响应脱敏、SAF 导出会话 JSON | ✅ 假 opencode 验证 |
| **工具卡片首页 / 在线探测 / 左滑删除**（v3） | `harmony.js` 全屏首页 + 预置 OpenCode/deveco-code + `no-cors` 探活 + 触摸滑动 | ✅ `16-harmony-home.png`、`16b-harmony-home-pro.png` |
| **编辑工具 / 认证头 / HTTP-WebSocket**（v3） | 表单保存到 `tether-web-tools`；眼睛显隐；`__tetherAuthHeadersFor` 注入 Bearer + X-API-Key；ws→http 归一化 | ✅ 假 opencode 收到 `Bearer sk-harmony-123`（`17-harmony-edit.png`） |
| **主题 / 沉浸光感 / 非局域网 / 性能**（v3） | 四主题 CSS 变量 + 深色覆盖网页端；CSS 毛玻璃模拟光感；Tailscale/ZeroTier 说明项；流畅/省电 | ✅ 桩验证（`18-harmony-settings-dark.png`）；非局域网仅说明 |
| **穿透地址管理**（v3） | `hm-tunnels` 增删改/一键使用；免费 2 条上限、Pro 不限；Cloudflare/frp/ngrok 教程外链 | ✅ 免费 2 条 → 升级卡 → PRO 后 3 条（`20-harmony-tunnels-*.png`） |
| **兑换 VIP（鸿蒙专属接口）**（v3） | `POST /api/tether/vip/redeem` + `{code, deviceId}`；三态提示；`hm-vip` 保存；PRO/SYNC 徽章 | ✅ 页面桩三态通过（`19-harmony-redeem*.png`）；真实码未测 |
| **华为账号设备码登录**（v4） | `GET /auth/huawei/device` 取 `sid/userCode/verifyUrl/interval`；设置页展示设备码、复制、`openUrl` 打开授权页、轮询 `/auth/huawei/device/poll?sid=`、成功写 `tether-web-token` 并支持退出 | ✅ 页面桩 pending → token（`24-harmony-huawei-code.png`、`24b-harmony-huawei-login.png`）；真实华为账号未测 |
| **兑换页云端统计 / 隐藏 `/status`**（v4） | 兑换页调用 `/health` 展示兑换码/已使用/今日领取；实验室新增 `/status` 卡片与接口清单 | ✅ 桩验证（`19-harmony-redeem.png`、`11-lab-cloud.png`）；真实 `/status` 实测为 `{success:false,count:0}` |
| **对话顶栏 / 搜索 / 工具耗时 / 结果表格**（v3） | 顶栏搜索/编辑/清空/菜单/实验室；消息搜索高亮定位；tool part 耗时；Markdown 表格转 `<table>` | ✅ 搜索 3 条命中、`236ms`、2 行表格（`22-harmony-chat-table.png`、`23-harmony-search.png`） |
| 桌面卡片 / 折叠屏原生分栏 / 2in1 / 工具市场 / SSH / 远程终端 / 多人协作 | 未实现（无公开接口或需系统级能力） | ❌ 差距 |

### 5.4 关键实现细节

1. **`file://` 页面与云端 API**：网页端在官网上用相对路径 `/api/tether`；装入 APK 后页面是
   `file:///android_asset/www/index.html`，相对路径会失效。`android.js` 启动时若
   `tether-web-api` 为空则写入 `https://tetherai.top/api/tether`，登录/验证码/同步即可工作。
2. **`file://` 页面的跨域请求**：`WebSettings.setAllowUniversalAccessFromFileURLs(true)` +
   `setAllowFileAccessFromFileURLs(true)` + `setMixedContentMode(ALWAYS_ALLOW)` +
   `android:usesCleartextTraffic="true"`，使页面可以直接 `fetch('http://192.168.x.x:4096/...')`。
   网页端 `mixedContentWarn()` 只在 `https:` 页面拦截 HTTP，`file:` 页面不触发。
3. **`window.open` 接管**：WebView 无法弹新窗口，`android.js` 重写 `window.open` → 原生
   `openUrl()` 打开系统浏览器，并返回伪窗口对象；网页端华为设备码轮询逻辑可继续运行。
4. **完成通知的判定**：`.waiting` 出现即 `setWorking(true)`；消失时若未点过 `#abortBtn` 且
   最后一条 `.sysline` 不含「失败/中断/错误」，才发「任务完成」通知并震动。
5. **局域网发现与电脑端的坑**：`tether-pc.exe` 拉起的 opencode 只绑 `127.0.0.1`，UDP 会发现
   电脑端但 4096 探测失败。界面会显示「已发现电脑端 · 未开放 4096」并提示改用 6 位隧道码，
   或让电脑端以 `opencode serve --hostname 0.0.0.0 --cors *` 重启。
6. **后台轮询**：`onPause()` 不调用 `webView.onPause()`；任务期间前台服务 + WakeLock 保持
   WebView 定时器和网络请求，任务结束后由 JS 调 `setWorking(false)` 停服务。
7. **权限按需**：`POST_NOTIFICATIONS` 在第一次开始任务时申请（而不是启动即弹框）；
   `RECORD_AUDIO` 在第一次点麦克风时申请。
8. **`zcode` 兼容**：`LanDiscovery` 同时探测 4096/4097；电脑端 zcode 桥对外模拟 opencode
   HTTP API，因此网页端协议层无需改动即可连接 4097。

### 5.5 构建与签名

- 工具链：JDK 17（`javac --release 11`）、Android SDK `platforms/android-36`、`build-tools/36.0.0`。
- 无 Gradle：`build.sh` 顺序执行 `aapt2 compile` → `aapt2 link`（含 `-A assets`）→ `javac`
  → `d8` → 合并 `classes.dex` → `zipalign -f 4` → `apksigner sign` → `apksigner verify`。
- 清单：`top.tetherai.android`，versionCode 1624，versionName `1.6.4-android.4`，
  minSdk 24，targetSdk 34；权限：INTERNET、ACCESS_NETWORK_STATE、ACCESS_WIFI_STATE、
  CHANGE_WIFI_MULTICAST_STATE、POST_NOTIFICATIONS、RECORD_AUDIO、VIBRATE、WAKE_LOCK、
  FOREGROUND_SERVICE、FOREGROUND_SERVICE_SPECIAL_USE。
- 签名：自签测试证书（RSA 2048，别名 `tether`，口令 `tether123456`），APK Signature Scheme
  v2 + v3 校验通过；证书 SHA-256：`ed05f765afb4c880ba2b007193cb85d19092cd1ff47c9b8723ace2f021ce197f`。
  **正式发布必须换成开发者自己的发布证书。**
- APK：`dist/tether-android-1.6.4-android.4.apk`，146 KB（149,309 字节），
  SHA-256：`04d60b0a5528bce9431a58f3b4aebb29f2db0c54002e87dce9e61daaddc15f37`；
  v2/v3 签名校验通过。

### 5.6 验证记录

![Android 移植版实机形态回归截图（连接页 / 局域网发现 / 对话完成 / 登录与备份）](android-port-screens.jpg)

**静态校验（aapt2 / apksigner）**

- `aapt2 dump badging`：包名、版本、10 项权限、launcher activity、minSdk 24 / targetSdk 34 均正确。
- `apksigner verify -v`：v2、v3 签名通过；`unzip -l` 确认 `classes.dex`、`assets/www/*`、资源齐全。

**界面与桥接回归**（`tools/test_ui.py`，Chromium 390×844 移动视口 + 注入 `TetherAndroid` 桩）

| 检查项 | 结果 |
|---|---|
| 连接页渲染、LAN 按钮、提示文案替换 | ✅ 见 `screenshots/01-connect.png`、`02-lan-found.png` |
| 发现主机结果回填并触发连接 | ✅ 回调 `TetherAndroid.startLanScan`，列表出现 `192.168.1.23:4096` |
| 演示模式 → 语音按钮 → 发送 → 完成 | ✅ 输入框写入语音文本；截图 `03-welcome.png`、`04-working.png`、`05-done.png` |
| 任务状态机 | ✅ 调用序列 `working:true → working:false → notify:TeTher 任务完成 → vibrate` |
| 代码块复制走原生 | ✅ 点击 `.code-copy` 产生 `copy:<n>` |
| 侧栏与返回键 | ✅ `__tetherAndroidBack()` 关闭侧栏返回 `true`；截图 `06-sidebar.png` |
| 登录弹窗：验证码 + 备份工具 | ✅ 验证码 SVG 从 `tetherai.top` 加载（866 字符）；见 `07-account-modal.png` |
| `.tether` 导出/导入 | ✅ 导出调用 `saveTextFile`；模拟 `__tetherAndroidFileContent` 后 `tether-web-addr`、`tether-web-templates` 写入成功 |

**协议端到端**（`tools/test_protocol.py`：本地假 opencode:4096 + 隧道域名路由拦截）

- 输入 `127.0.0.1:4096` 连接成功，状态「已连接 · test01」；
- 发送 prompt 后按 1.2s 轮询，渲染出「思考 · 0.7s」、`bash ls -la` 工具行、Markdown 列表、
  `console.log("hello tether");` 代码块（见 `08-real-connect-working.png`、`09-real-connect-done.png`）；
- 完成时调用 `working:true → working:false → notify → vibrate`；
- 第二次任务立即点停止：`working:true → working:false`，**没有**重复通知；
- 6 位码 `ab12cd` 归一化为 `https://tetherai.top/nwct/opencode/ab12cd`，请求命中
  `/nwct/opencode/ab12cd/`、`/api/session`、`/session/ses_tunnel/message`，连接成功。

**未做的验证（环境限制）**

- 当前云主机无 `/dev/kvm`，未跑 Android 模拟器/真机 instrumentation 测试；
  真机上的系统语音服务、通知权限弹框、不同路由器下的 UDP 广播、厂商后台策略需实机复测。
- 未用真实 TeTher 账号完成登录/华为授权/云同步全流程；仅验证了接口可达与 CORS。
- 未与真实 `opencode serve` 或 `tether-pc.exe` 联调（协议按网页端与 exe 内嵌 JS 实现，
  并用等价假服务验证）。

**v2 实验室回归**（`tools/test_lab.py`：页面内 `httpRequest` 桩模拟原生桥 + 本地假 opencode:4096）

| 检查项 | 结果 |
|---|---|
| 启动远端配置 | ✅ 推荐工具卡可见、地址 placeholder 换为云端文案、更新横幅显示 v1.6.5 模拟版本说明（`10-lab-remote-config.png`） |
| 云端状态与配置 | ✅ health `users=37`、VIP `3/8`；配置版本 1.6.5 与 1 张推荐卡渲染；新增 `/api/tether/status` 卡片显示 `{success:false,count:0}`（`11-lab-cloud.png`） |
| 模型申请三态 | ✅ 空提交「请填写称呼」→ 成功提示 → 已申请提示（`12-lab-cloud-result.png`） |
| VIP 兑换码 | ✅ 成功显示 `TETHER-VIP-8888`；`daily_limit` 显示「今日名额已发完」（`12b-lab-cloud-bottom.png`） |
| 账号云数据只读 | ✅ 工具 2 个 / 快捷指令 2 条；token 脱敏为 `sec••••123`，原始 JSON 默认折叠 |
| 远端欢迎语/快捷指令 | ✅ 欢迎栏文案、2 个胶囊、placeholder 云端文案；点击胶囊回填输入框（`13-lab-remote-welcome.png`） |
| 快捷探测 + `/doc` | ✅ `/project/current`、`/config`（apiKey 打码）、`/todo`、`/share` 返回正确；`/doc` 解析 10 个接口，筛选命中 1 个 |
| 自定义请求与校验 | ✅ 非 GET 一键填入、POST share 成功、非法 JSON 被拦截并有中文提示 |
| 导出会话 | ✅ 保存 `tether-session-ses_lab01.json`，内容为会话详情 JSON（`14-lab-device.png`） |
| 接口清单 + 返回键 | ✅ 清单含 `/api/app/config`、「网页端未使用」、`/doc`；返回键先关实验室（`15-lab-notes.png`） |
| 控制台错误 | ✅ 0 条 JS 错误 |

**v3 鸿蒙功能层回归**（`tools/test_harmony.py`：页面内 `TetherAndroid` 桩 + 本地假 opencode:4097）

| 检查项 | 结果 |
|---|---|
| 首页 | ✅ 首屏工具卡片 2 张（OpenCode / deveco-code），标题 `> TeTher`（`16-harmony-home.png`） |
| 编辑工具 | ✅ 显示名称、地址、Token 写入 `tether-web-tools`；眼睛 password→text；WebSocket 提示与 HTTP 切换；图标选中（`17-harmony-edit.png`） |
| 在线探测 | ✅ 假 opencode 探活后卡片状态变「在线」；PRO 后首页显示 PRO / SYNC 徽章（`16b-harmony-home-pro.png`） |
| 新增 / 删除工具 | ✅ 新增后 3 张卡；二次确认文案「再点一次确认删除」，删除后回到 2 张 |
| 局域网发现 | ✅ 回调结果 `192.168.1.23:4096 · opencode · 点此连接` 显示在首页 |
| 设置 | ✅ 版本号 1.6.4-android.4；切深色生效；后台运行开关调用原生桥 `false → true`；非局域网提示含 Tailscale/ZeroTier；沉浸光感/省电类切换正确（`18-harmony-settings-dark.png`） |
| 穿透地址（免费） | ✅ 空态 → 保存 2 条 → 显示「免费版最多保存 2 条」升级卡，新增按钮隐藏（`20-harmony-tunnels-free.png`） |
| 兑换 VIP | ✅ 空码「请输入兑换码」→ 无效码「兑换码无效，请核对后重试」→ `TETHER-VIP-8888` 成功；请求 body 含 `code` 与 `and-` 开头 `deviceId`；`hm-vip` 落盘 + PRO 徽章显示（`19-harmony-redeem*.png`） |
| 穿透地址（PRO） | ✅ 提示「PRO 会员不限条数」，升级卡消失，可保存第 3 条；教程外链调用 `openUrl`（`20-harmony-tunnels-pro.png`） |
| 卡片连接 + 认证头 | ✅ 点卡片隐藏首页并连接 `http://127.0.0.1:4097`；假 opencode 收到 `Bearer sk-harmony-123`；对话顶栏显示工具名与 PRO；原顶栏隐藏（`21-harmony-welcome.png`） |
| 对话增强 | ✅ 表格 2 行数据；工具行 `完成` + `236ms`；思考摘要 `思考 · 1.3s`（`22-harmony-chat-table.png`） |
| 搜索 | ✅ 搜索「结果」命中 3 条、关键词高亮、点击结果关闭搜索面板（`23-harmony-search.png`） |
| 华为账号设备码（v4） | ✅ 进入「华为账号」→ 获取设备码显示 `E28Y-QPZ3` → 复制调用 `copy:E28YQPZ3` → 打开授权页 URL 命中 `oauth-login1.cloud.huawei.com` → 第 2 次轮询返回 token 并写入 `{token:'hw-token-123',huawei:true}` → 退出后清除（`24-harmony-huawei-code.png`、`24b-harmony-huawei-login.png`） |
| 兑换页云端统计（v4） | ✅ 显示「云端统计：兑换码 8 · 已使用 4 · 今日领取 1」（`19-harmony-redeem.png`） |
| 返回键 / 编辑回填 | ✅ 对话返回 → 首页；再返回 → 对话；对话顶栏编辑回填工具名/地址/Token；编辑返回对话；清空后回到欢迎页 |
| 控制台错误 | ✅ 0 条 JS 错误；24 项断言全部 PASS（v4 新增华为登录、兑换统计 2 项） |

旧回归同步保持通过：`test_ui.py`（界面与桥，控制台仅预期 CORS 报错）、`test_protocol.py`（0 错误）、
`test_lab.py`（新增 `/status` 卡片验证，0 错误）。

---

## 六、已知限制与差距（按优先级）

1. **原生系统能力仍是模拟/部分**：v3 已在 WebView 层补齐鸿蒙风工具卡片首页、编辑工具、
   设置页、四主题、穿透地址与兑换 VIP；但「沉浸光感」是 CSS 毛玻璃而非 HarmonyOS 系统材质，
   「非局域网连接」只是 Tailscale/ZeroTier 说明项，「后台运行」依赖 Android 前台服务与厂商
   省电策略。桌面卡片、折叠屏/2in1 原生分栏、远程终端、多人协作、工具市场未实现。若要求
   系统级体验，需要 Jetpack Compose 重写并申请系统权限（协议层可复用现有 JS/迁 Kotlin）。
2. **没有一键配对**：局域网发现只发现主机；真正配对要云端 token。若要完整复刻，可在
   Android 端登录后调用官方接口取 token（需确认接口与授权），再 UDP 发 `TETHER_PAIR_TOKEN`。
3. **没有杀进程后的推送**：前台服务只能覆盖“任务执行中”；Android 上没有华为 Push 等价通道，
   除非接入 FCM/厂商推送并在电脑端上报完成事件。
4. **`.tether` 备份格式未对齐**：本移植导出的是 `{format:'tether-backup', data:{tether-*}}`；
   鸿蒙版的 `.tether` 结构未知，导入导出文件不能互通。给用户的提示已避免声称兼容。
5. **WebView 方案固有约束**：依赖网页端 API 形态；若官网大改版（DOM/接口），`android.js`
   的选择器需同步调整；`file://` + 通用文件访问是已弃用开关，长期建议改用
   `WebViewAssetLoader` 自定义 https 域名并给 `app.js` 打补丁放开局域网 http 限制。
6. **安全**：测试签名、明文 HTTP 默认允许、无证书固定；仅适合自用/验收，正式分发前需加固。
7. **v2 隐藏接口的边界**：`/api/app/config` 的 `toolCards/texts/chat` 当前线上为空，因此默认启动
   只显示版本对齐，不会凭空出现推荐卡/欢迎语；这些字段需云端后台配置后才生效。实验室里的
   `model/apply`、`vip/apply` 会写入官方真实记录/消耗每日名额，回归全部用页面桩，未对线上提交。
   原生 HTTP 不支持 PATCH；设备 API 能否使用取决于电脑端 opencode 版本与 agent 类型。
8. **v4 的边界**：仍未拿到官方 HAP，远程终端/多人协作/工具市场/桌面卡片无法从 HAP 反编译补全；
   华为设备码登录依赖服务端已配置华为账号（实测接口可用），但真实账号授权/邮箱返回字段未验证；
   `/api/tether/status` 业务含义未知，仅展示原始 JSON；兑换页云端统计每次进入实时请求 `/health`，
   离线时显示「云端统计暂不可用」。
9. **v3 兑换 VIP 的边界**：`POST /api/tether/vip/redeem` 的成功响应结构未验证（未提交真实兑换码），
   代码按 `success:true` 与常见 `plan/permanent/expiresAt/sync` 字段宽容解析；`deviceId` 是
   本机随机值而非官方设备指纹，若服务端要求登录账号或真实设备绑定，可能需要在设置页先登录
   后再兑换；失败时的提示按 `error` 字段映射，未知错误显示原文。

---

## 七、后续建议

- **若目标只是“能在安卓上用”**：当前 APK 已可用；先真机验证局域网、语音、通知、后台保活与
  「设置 → 兑换 VIP」真实兑换码流程（兑换前确认官网账号与设备限制）。
- **若要继续补齐 v4 之后的剩余能力**：远程终端/多人协作/工具市场需先拿到官方协议或 HAP/源码；
  桌面卡片可用 Android AppWidget 实现最近工具与快捷连接；折叠屏可用响应式双栏（v3 已做
  720px 以上双列工具卡）；一键配对需与开发者确认云端 token 签发接口。
- **若要 1:1 复刻鸿蒙界面**：用 Jetpack Compose 实现 工具列表、编辑工具、对话、设置 四个页面，
  网络层直接移植 `app.js` 的请求/轮询逻辑；预计 2–3 人周可做到高保真。
- **若要补齐一键连接**：需要与开发者确认云端 `/api/tether` 是否允许第三方客户端签发配对 token；
  拿到 token 后 `LanDiscovery` 增加发送 `TETHER_PAIR_TOKEN:<token>` 即可。
- **工程化**：补 `build.gradle`（本环境无 Gradle 缓存，未提供未经验证的 Gradle 配置）、
  正式签名、Android 13 通知引导、崩溃日志页、应用内检查官网版本。
- **合规**：联系开发者（南昌小门同学科技有限责任公司）取得网页端资源再分发与商标授权；
  否则仅限个人技术研究，不公开分发 APK。

---

## 八、附录

### 8.1 产物清单

| 路径 | 说明 |
|---|---|
| `dist/tether-android-1.6.4-android.4.apk` | 可安装 APK v4（146 KB，测试签名，SHA-256 `04d60b0a…15f37`） |
| `dist/tether-android-port-src.zip` | 完整源码包（v4） |
| `app/src/main/**` | Android 源码与资源（含官方网页端静态文件、android.js、harmony.js、lab.js） |
| `build.sh` | 一键构建脚本 |
| `tools/test_ui.py`、`tools/test_protocol.py`、`tools/test_lab.py`、`tools/test_harmony.py` | 回归脚本（界面/协议/实验室/鸿蒙层） |
| `screenshots/01…24-*.png` | 移动视口回归截图（v4 新增 24 华为设备码） |
| `docs/architecture.png` | 架构与数据流图 |
| `docs/android-v2-screens.jpg`、`docs/android-v3-screens.jpg`、`docs/android-v4-screens.jpg` | v2/v3/v4 功能截图拼图 |
| `docs/harmony-official-screens.jpg`、`harmony-icon.jpg` | 鸿蒙版应用市场官方参考图 |
| `README.md` | 工程使用说明 |

### 8.2 复现命令

```bash
cd tether-android-port
./build.sh
python3 tools/test_ui.py
python3 tools/test_protocol.py
python3 tools/test_lab.py
python3 tools/test_harmony.py

# 报告 PDF（本环境使用）
pandoc docs/TeTher_软件分析与Android移植报告.md -o /tmp/report.html --standalone --embed-resources \
  --css=docs/report.css --metadata title="TeTher 分析与 Android 移植报告"
# Chromium headless --print-to-pdf=/tmp/report.pdf file:///tmp/report.html
```

### 8.3 参考链接

- 官网：https://www.tetherai.top/ ｜ 网页版：https://www.tetherai.top/app.html
- 华为应用市场：https://appgallery.huawei.com/app/detail?id=com.tether.ai
- 官网下载发布仓库：https://gitee.com/xiaomenTX/tether-download

> 说明：应用市场版本、评分、审核状态会随时间变化；本文数据为 2026-12-29 抓取结果。