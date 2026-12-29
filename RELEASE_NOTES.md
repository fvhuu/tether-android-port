# TeTher 安卓移植版 v1.6.4-android.4（非官方技术验证）

把鸿蒙版 TeTher（`com.tether.ai`）的界面与功能搬到 Android 的非官方移植版：官网网页端协议层 + 鸿蒙功能层 + Android 原生桥 + 实验室隐藏 API。

## 下载

- `tether-android-1.6.4-android.4.apk` — 可安装 APK（146 KB，测试签名，包名 `top.tetherai.android`，versionCode 1624，targetSdk 34，最低 Android 7.0）
- `tether-android-port-src.zip` — 完整源码包（含官方网页端静态资源、移植层、构建与回归脚本、截图、报告与测试签名证书）
- `TeTher_.Android.pdf` — 24 页分析报告（v4）；仓库内原文件为 `docs/TeTher_软件分析与Android移植报告.pdf`

## v4 更新

- HAP 排查：官网、华为应用市场、官方 Gitee 发布仓库与公开搜索均未找到可公开下载的 TeTher 鸿蒙 HAP；官方 Gitee 仅有 Windows `tether-pc.exe` v1.0。
- 新增「华为账号设备码登录」：`GET /api/tether/auth/huawei/device` + `/auth/huawei/device/poll?sid=`，支持显示/复制设备码、打开华为授权页、自动轮询登录与退出登录；回归使用页面桩，未使用真实华为账号。
- 兑换 VIP 页新增云端统计：`GET /api/tether/health` 显示兑换码 / 已使用 / 今日领取。
- 新发现隐藏接口 `GET /api/tether/status` 返回 `{"success":false,"count":0}`，实验室新增原始 JSON 展示卡片；接口清单补充 `/auth/huawei/url`。
- 版本：`1.6.4-android.4`（versionCode 1624）；APK SHA-256 `04d60b0a5528bce9431a58f3b4aebb29f2db0c54002e87dce9e61daaddc15f37`。
- 回归：`test_harmony.py` 24 项断言 PASS，`test_lab.py` / `test_ui.py` / `test_protocol.py` 通过。

## 说明

- 非官方移植，网页端静态资源与商标版权归 TeTher 开发者所有；APK 使用自签测试证书，仅用于技术验证，请勿商用或公开分发。
- 本仓库源码由构建时的源码包导入；构建与使用说明见 `README.md`。
