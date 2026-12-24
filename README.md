<p><img src="apps/web/public/pwa-icon.svg" alt="" width="72" height="72"></p>

# ApexCoach

[![开源许可证 AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-2563eb)](LICENSE)

**看今天练什么，逐组记下完成情况，过几周回看自己练得怎么样。**

ApexCoach 是一款装在手机主屏幕上的健身 App。可以先跳过介绍、浏览首页和活动，准备好再建立训练档案。日常使用无需注册账号。

## 从今天开始练

- **摘要** · 查看今天的安排和本周进度，记录晨起体重、睡眠和状态，也能回看之前的晨起记录。
- **训练** · 逐组记录重量、次数和体感，完成一组后接着用组间休息倒计时。需要换动作时可以看平替和示范。
- **规划** · 查看当前启用的训练方案和饮食参考。训练计划会根据目标、器械和每周能练的时间生成，可以先预览再启用。训练日和历史方案在个人中心的「训练档案」里管理。
- **复盘** · 通过训练足迹、阶段复盘和体重趋势，回看自己练了多少、哪些动作有进步。

### 年前减脂大作战

把 40 天挑战的有氧加进现有训练安排。默认每周六次爬楼，可以改成快走、慢跑等方式，自选日期和时长。力量和有氧排在同一天时，先练力量，再做有氧。已有力量方案可以继续用，也可以在专题里加一套居家或健身房三分化。

首页横幅可以关闭，之后从个人中心重新打开专题。

个人中心还可以查看动作百科和专题手册，设置应用锁和跟随系统的外观主题。

## 安装与备份

- **iPhone** · 用 Safari 打开，选择「添加到主屏幕」，打开「作为网页 App 打开」。[Apple 安装指引](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)
- **Android** · 用 Chrome 打开，在菜单里选择安装网页应用。[Chrome 安装指引](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=zh-Hans)

首次加载后，训练记录和计划可以离线使用。记录默认存放在当前设备。换机或清理浏览器数据前，可以在「个人中心 → 备份与同步」导出文件，或在已配置的站点上手动备份到 Google Drive。恢复前可以预览备份内容，确认后替换当前数据。

## 本地运行

准备 Node.js 22 或更新版本及 pnpm。

```bash
pnpm install
pnpm dev
```

<details>
<summary>部署和 Google Drive 配置</summary>

运行 `pnpm build` 后，将 `apps/web/dist` 部署到 HTTPS 静态站点。使用 Cloudflare Workers 时，可以使用仓库自带的 `wrangler.jsonc`。

如需启用 Google Drive 备份，在 Google Cloud 启用 Drive API，创建网页应用 OAuth 客户端，将部署站点加入获授权的 JavaScript 来源。把公开的客户端 ID 配置为构建变量 `VITE_GOOGLE_DRIVE_CLIENT_ID`，再重新构建。

</details>

## 开源许可

ApexCoach 的原创程序代码以 **GNU Affero General Public License v3.0（AGPL-3.0-only）** 授权，全文见 [LICENSE](LICENSE)。这是 [OSI 批准的开源许可证](https://opensource.org/license/agpl-3.0)。

允许商用。分发程序须遵守 AGPL 的授权与源码提供条款。修改后通过网络向用户提供服务时，须按第 13 节向这些用户免费提供获取对应源代码的途径。

第三方依赖、视频、字幕、文章和其他引用资料保留各自的权利，按各自适用的许可使用。
