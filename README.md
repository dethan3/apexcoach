# ApexCoach

一款**本地优先（Local-First）、离线可用**的科学健身规划与训练记录 PWA。无需注册账号，无需后端服务器，所有训练档案、逐组记录、晨起体重与周期复盘数据全部安全存储在你的设备本地（IndexedDB），支持 iOS / Android 添加到主屏幕作为原生 App 使用。

---

## 核心特性

- **摘要首页（Summary）**：每日状态总览、常驻晨起体重/睡眠记录、本周 7 天执行节奏、训练日/休息日日常饮食参考，以及 10 天 / 4 周周期复盘入口。
- **专注训练执行台（Workout）**：单组递进记录、草稿自动防丢、后台安全组间计时器、动作平替一键切换、关节痛感实时排障与 Bilibili 示范视频；休息日支持自由选练与随时退出。
- **科学课表与饮食规划（Plan）**：
  - 4 步私人档案评估，自动适配商业健身房 / 小区简配 / 居家哑铃弹力带器械条件；
  - 支持自定义每周训练日、3 练二分/三分自主选择、4/5 练滚动循环说明与实时周排期调整；
  - 饮食默认提供轻松可执行的「日常估算」份量，按需开启「专业营养学推荐食谱（精确克重）」。
- **个人中心与训练足迹**：内置近 15 周 GitHub 风格训练热力图、232 张动作康复知识卡与 8 本专题手册离线检索。
- **隐私与本机安全**：支持 WebAuthn 生物识别锁（Face ID / Touch ID / 指纹 + PIN 备用）以及全量 JSON 数据导出与迁移恢复。

---

## 分支说明

| 分支 | 说明 |
| :--- | :--- |
| `main`（默认） | **纯前端 Local-First Static PWA**，零后端依赖，可直接部署到 Cloudflare Pages / 静态托管。 |
| `fullstack-server` | 完整全栈后端归档版（Hono API + SQLite + 多用户认证 + CLI 管理），留作未来接入云端多端同步与 Agent 私教时使用。 |

---

## 本地开发

环境要求：**Node.js >= 22**、**pnpm**。

```bash
# 安装依赖
pnpm install

# 启动本地开发服务器（自动导出静态知识包）
pnpm dev

# 生产构建（输出到 apps/web/dist）
pnpm build
```

---

## 部署到 Cloudflare（Workers Static Assets / Pages）

项目根目录已内置 `wrangler.jsonc`，可直接通过新版 Cloudflare **Workers & Pages** 导入 Git 仓库一键部署（免费、全球 CDN、自带 HTTPS）：

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → 导入本仓库（`main` 分支）。
2. 填写构建配置：
   - **Build command**：`pnpm install && pnpm build`
   - **Deploy command**：保持默认 `npx wrangler deploy`
   - **API Token**：保持默认自动生成的即可
3. 在 **Environment variables** 中添加：
   - `NODE_VERSION` = `22`
4. 点击 **Save and Deploy**。部署完成后即可获得自带 HTTPS 的访问域名，在 iPhone Safari / Android Chrome 中点击「添加到主屏幕」即可作为离线 PWA 使用。

---

## 项目结构

```text
apexcoach/
├── apps/web/                  # React + Vite + Tailwind CSS + PWA 前端应用
│   └── src/
│       ├── local/             # IndexedDB 存储、本地规划/营养/进度/知识库引擎、生物识别锁
│       ├── views/             # 摘要、训练、规划、复盘、我的、档案、百科、产品介绍页
│       └── components/        # 热力图、安全锁、账号备份弹窗、视频演示等组件
├── packages/shared/           # 训练/营养/进度共享类型与工具
├── scripts/                   # 静态知识包导出脚本（export-static-knowledge.mjs）
└── data/knowledge_pack/       # 结构化动作康复知识卡片与专题手册源文件
```
