[English](README.md) | [简体中文](README.zh-CN.md)

# 「收藏搭子」Skill（Savault）

一句话把整理收藏的活交给电脑上的 AI 助手：把小红书或 B 站选定收藏夹存到**普通本地 Markdown 文件夹**（默认，无需安装任何笔记软件，任意 Markdown 工具都可读）或 **Notion**，随后直接让助手读笔记、按用途整理，并带着原帖出处回答追问。

- **主技能名**：`savault`（`skills/savault/`）
- **兼容旧名**：`savault-notion`（`skills/savault-notion/`，与主技能同源构建，老用户无需改名）
- **固定运行包**：Windows x64 / macOS 13+（Apple 芯片 / Intel）统一版 **`0.1.12`** · [官网与下载](https://product.aiprice.store/savault/) · [本地文件夹说明](docs/local-folder.md)

在支持的本机 Windows 或 macOS 环境用 Node.js 18+ [安装 Skill](#安装-skill)。Skill 安装器（`scripts/install.cjs`）、[GitHub Release `desktop-v0.1.12`](https://github.com/lin113311221/savault-skills/releases/tag/desktop-v0.1.12) 与[官网下载](https://product.aiprice.store/savault/)现已全部统一为 **`0.1.12`**（免费 50 条基础同步 + 手机号登录送 10 次满血 AI 体验）。

![收藏搭子 v0.1.12 8 秒真机演示：选本地 Markdown/Obsidian 文件夹、同步小红书/B站收藏、导出带原链笔记与 AI 问收藏](docs/savault-demo-8s.gif)

8 秒真机实拍工作流（`0.1.12`）：选定本地 Markdown / Obsidian 文件夹（或 Notion）→ 勾选小红书 / B 站收藏夹同步 → 落盘标准 `.md` 笔记与本地配图 → 直接用 Claude Code / Cursor / Codex 或内置「问收藏」带原链检索问答。

## 一句话委托给你的 AI 助手（直接复制）

在装有本机 AI 助手（**Claude Code、Codex、Cursor、OpenClaw 或 WorkBuddy**）的 Windows / Mac 电脑上，直接发送：

> 请从 lin113311221/savault-skills 安装收藏搭子技能 savault，帮我看看我的小红书收藏夹，列出目录后让我选一个来整理。

接下来会发生什么：
1. 助手自动读取 Skill，检查并按需安装本机运行包（优先走官网国内镜像，失败自动回退 GitHub Release，严格校验 SHA-256）。
2. **首次连接某平台**时，弹出本机桌面窗口由**你本人扫一下码**；登录完成后全程由助手接手。
3. 助手导出正文和相对路径配图到普通文件夹，直接读取 `.md` 文件按用途归类、去重，并在原对话里带着原帖出处回答你的追问。

## 安装 Skill

```sh
# 推荐主名
npx skills add lin113311221/savault-skills --skill savault

# 兼容旧名（功能、运行包与规则完全一致）
npx skills add lin113311221/savault-skills --skill savault-notion
```

也可以下载本仓库，将 `skills/savault`（或 `skills/savault-notion`）放入你使用的 Agent 技能目录。仓内辅助脚本需要 **Node.js 18+**；宿主需能执行本机命令并在首次登录时弹出桌面窗口（纯云端对话或 Linux 环境暂不支持）。

## 固定运行包（`0.1.12`）

技能自带的 `scripts/install.cjs` 会优先从官网国内源下载，不可用时自动尝试 GitHub Release，并严格核对 SHA-256 后解包。如需手动下载：

| 系统 | 官网国内源（主源） | GitHub Release（备用） |
|---|---|---|
| Windows x64 | [下载 ZIP](https://product.aiprice.store/savault/downloads/Savault-0.1.12-win32-x64.zip) | [下载 ZIP](https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.12/Savault-0.1.12-win32-x64.zip) |
| macOS 13+ Apple 芯片 | [下载 ZIP](https://product.aiprice.store/savault/downloads/Savault-0.1.12-mac-arm64.zip) | [下载 ZIP](https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.12/Savault-0.1.12-mac-arm64.zip) |
| macOS 13+ Intel | [下载 ZIP](https://product.aiprice.store/savault/downloads/Savault-0.1.12-mac-x64.zip) | [下载 ZIP](https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.12/Savault-0.1.12-mac-x64.zip) |

完整解压后，将 `SAVAULT_CLI_DIR` 指向包含 `收藏搭子.exe` / `savault.cmd`（Windows）或 `收藏搭子.app` / `savault`（Mac）的目录。同机 GUI 与 CLI 共用 1 台设备席位，登录会话和配置分开保存（`SavaultCLI` 与 `SavaultNotion`）。Mac 包采用 ad-hoc 签名，首次若被系统拦截，请在 **系统设置 → 隐私与安全性** 中核对放行。

## 更多委托示例

> 把我小红书“录音”夹里的三条存到本地 Markdown 文件夹，再告诉我：口播已经录好了，哪篇里的降噪办法现在还能用？把原帖放在建议旁边。

> 把我的小红书“科技”收藏夹同步到已配置的 Notion，先处理 1 条，完成后告诉我任务结果。

> 查看上次 Savault 同步是否完成，有哪些失败；不要重复启动任务。

## 免费额度、收费说明与边界

- **Skill 内透明告知**：基础同步可**累计新增 50 条**零门槛体验；付费方案含 7 天体验 **¥19.9**（原价 ¥30，2026-12-31 前限时特惠，含 500 AI 积分）、永久买断原价 **¥98** → Skill 专属优惠码 **`SKILL2026`** 限时 **¥68**（截止 **2026-12-31**，立省 ¥30，含 3,000 AI 积分与 2 台设备席位）、以及 7 天体验补差价升级买断原 ¥78.1 → 凭码 **¥48.1**（`¥19.9 + ¥48.1 = ¥68`，再赠 2,500 AI 积分）。完整规则见 `SKILL.md` 的 [免费额度与收费说明](skills/savault/SKILL.md#free-tier-pricing--paid-ai-disclosure-read-before-sync)，自动带码直达：<https://product.aiprice.store/savault/?code=SKILL2026>。
- **对话内微信扫码与静默激活**：仅在用户明确提出购买或升级时，助手可调用 `scripts/checkout.cjs start` 本地零依赖生成微信支付二维码（PNG 与等宽 Unicode 码，附官网备用链接），再用 `scripts/checkout.cjs wait` 轮询到账并通过 `--stdin` 静默完成授权码激活与积分卡兑换，全程零复制、聊天不出现明文密钥。
- **本地阅读与问答**：本 Skill 负责同步与任务管理，并指导宿主 Agent 直接读取已导出的本地 Markdown 文件（或通过已授权的 Notion 连接器读取）。不提供 Savault 问答 MCP，不训练模型，也不会把笔记自动变成已安装 Skill。
- **凭据安全**：授权码、服务卡、Notion Token 和 API 密钥只在你本机通过 stdin 或 `scripts/configure-notion.cjs` 输入，绝不发到聊天中。

## 文档

- [主 Skill 入口（`savault`）](skills/savault/SKILL.md)
- [兼容旧名入口（`savault-notion`）](skills/savault-notion/SKILL.md)
- [运行包与账号配置](skills/savault/references/setup.md)
- [固定版本运行包地址与 SHA-256](skills/savault/references/runtime.json)
- [本地 Markdown 文件夹说明](docs/local-folder.md)
- [AI 知识使用与连接指南](docs/ai-knowledge-workflow.md)
- [Agent 文档索引（`llms.txt`）](llms.txt)
- [收藏搭子官网与支持](https://product.aiprice.store/savault/)

本仓库中的 Skill 和辅助脚本采用 MIT 许可。Savault 运行包和可选外部服务保留各自的条款；本仓库的 MIT 许可不会改变这些条款。这是独立的 Savault 集成，并非 Notion、小红书或 B 站的官方产品。

## 相关入口

- [Dream Bridge Lab](https://github.com/dreambridgelab)
- [Savault Global](https://yourdreamlab.net/apps/savault/)

## 反馈与支持

- **邮箱**：[202511672@qq.com](mailto:202511672@qq.com)
- **GitHub Issues**：[提交 Issue](https://github.com/lin113311221/savault-skills/issues)（请附版本、复现步骤与脱敏错误信息，请勿贴账号凭证）
- **中文官网**：<https://product.aiprice.store/savault/>
- **微信支持**：微信人工支持请见中文官网底部联系方式。

## 协作者与 Agent 接手

阅读 [agentconversation.md](agentconversation.md)，了解本仓职责、版本边界与接手步骤。英文 README 与本文同步维护。修改 `skills/savault/` 后运行 `node scripts/sync-skills.cjs`，保持 `skills/savault-notion/` 同源一致。

使用独立分支提交 PR，说明目的和实际验证。默认分支要求 PR 与至少 1 人审核，禁止强推和删除，保留管理员例外。普通访客可以 Fork 和提议修改；写权限另行授予。

公开示例、Issue 和 Agent 接手记录不包含凭据、私人笔记或内部客户资料。
