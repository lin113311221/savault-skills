[English](README.md) | [简体中文](README.zh-CN.md)

# 「收藏搭子」Skill (Savault)

Tell your local AI Agent in one sentence to organize your Xiaohongshu or Bilibili collections into a **local Markdown folder** (default — no note-taking app required, readable by any Markdown tool) or **Notion**, then ask follow-up questions and jump straight back to the original post.

- **Primary Skill**: `savault` (`skills/savault/`)
- **Backward-compatible alias**: `savault-notion` (`skills/savault-notion/`, generated from the same source)
- **Pinned runtime**: Windows x64 & macOS 13+ (Apple Silicon / Intel) unified **`0.1.12`** · [Official product & downloads](https://product.aiprice.store/savault/) · [Local folder guide](docs/local-folder.md)

[Install the Skill](#install-the-skill) with Node.js 18+ on a supported local Windows or macOS computer. Both the Skill installer (`scripts/install.cjs`) and [GitHub Release `desktop-v0.1.12`](https://github.com/lin113311221/savault-skills/releases/tag/desktop-v0.1.12) now ship unified **`0.1.12`** (50 free basic syncs + phone login grants 10 full AI experience runs).

![Savault v0.1.12 8-second real workflow: local Markdown destination, Xiaohongshu/Bilibili collection sync, exported notes with source links, and AI search](docs/savault-demo-8s.gif)

8-second real Savault `0.1.12` workflow: pick a local Markdown / Obsidian folder (or Notion) → sync selected Xiaohongshu / Bilibili collections → keep plain `.md` files with local assets & source links → ask with Claude Code, Cursor, Codex, or built-in AI.

## One-Sentence Delegation (Copy to Your AI Agent)

Paste this into **Claude Code, Codex, Cursor, OpenClaw, or WorkBuddy** on a local Windows or macOS machine:

> Install the savault skill from lin113311221/savault-skills, list my Xiaohongshu collections, and let me pick one to organize into a local Markdown folder with original source links.

What happens next:
1. Your Agent installs the Skill and checks/installs the pinned local Savault runtime (official CN mirror first, GitHub Release fallback, strict SHA-256 verification).
2. On the **first login** for a platform, a local desktop window opens so **you** scan the QR code yourself.
3. Your Agent exports the selected posts (text + relative local images), reads the `.md` files directly, groups and deduplicates them, and answers follow-up questions with original source links.

## Install the Skill

```sh
# Recommended primary name
npx skills add lin113311221/savault-skills --skill savault

# Backward-compatible alias (identical runtime & workflow)
npx skills add lin113311221/savault-skills --skill savault-notion
```

You can also clone or download this repository and copy `skills/savault` (or `skills/savault-notion`) into your Agent's skills directory. The bundled helper scripts require **Node.js 18+**; the host must be able to run local commands and open a desktop window for initial QR login (pure cloud-only or Linux sessions are not supported).

## Pinned Runtime (`0.1.12`)

The Agent's install helper (`scripts/install.cjs`) automatically tries the official CN mirror first and falls back to GitHub Releases, verifying the exact SHA-256 before extracting. Manual downloads:

| Platform | Official CN Mirror (Primary) | GitHub Release (Fallback) |
|---|---|---|
| Windows x64 | [Download ZIP](https://product.aiprice.store/savault/downloads/Savault-0.1.12-win32-x64.zip) | [Download ZIP](https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.12/Savault-0.1.12-win32-x64.zip) |
| macOS 13+ Apple Silicon | [Download ZIP](https://product.aiprice.store/savault/downloads/Savault-0.1.12-mac-arm64.zip) | [Download ZIP](https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.12/Savault-0.1.12-mac-arm64.zip) |
| macOS 13+ Intel | [Download ZIP](https://product.aiprice.store/savault/downloads/Savault-0.1.12-mac-x64.zip) | [Download ZIP](https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.12/Savault-0.1.12-mac-x64.zip) |

Extract the full archive and set `SAVAULT_CLI_DIR` to the directory containing `收藏搭子.exe` / `savault.cmd` (Windows) or `收藏搭子.app` / `savault` (macOS). GUI and CLI on the same computer share one device seat while keeping separate encrypted profiles (`SavaultCLI` vs `SavaultNotion`). macOS packages use ad-hoc signing; if blocked on first launch, review and allow the app in **System Settings → Privacy & Security**.

## More Examples

> Sync 3 items from my Xiaohongshu "Audio" collection into a local Markdown folder, then tell me which saved tip can still fix already-recorded background noise — with original links.

> Sync my Xiaohongshu "Tech" collection to my already-configured Notion destination. Process 1 item first and report the result.

> Check whether my last Savault sync finished and which items failed. Do not start a duplicate job.

## Free Allowance, Licensing & Boundaries

- **Transparent in-Skill disclosure**: Basic sync starts free for up to **50 cumulative newly added items**. Optional paid plans (limited-time through **2026-12-31**): 7-day trial **¥19.9** (original ¥30, +500 AI credits); permanent buyout original **¥98** → **¥68** with Skill-exclusive code **`SKILL2026`** (saves ¥30, +3,000 AI credits, up to 2 devices); trial-to-buyout upgrade original **¥78.1** → **¥48.1** with `SKILL2026` (`¥19.9 + ¥48.1 = ¥68`, +2,500 AI credits). See [Free Tier, Pricing & Paid AI Disclosure](skills/savault/SKILL.md#free-tier-pricing--paid-ai-disclosure-read-before-sync) in `SKILL.md`, or open the auto-applied checkout link: <https://product.aiprice.store/savault/?code=SKILL2026>.
- **In-chat WeChat Pay QR & silent activation**: Only when explicitly requested by the user, the Agent can run `scripts/checkout.cjs start` to locally render a WeChat Pay QR code (PNG + monospace Unicode QR + fallback link) with zero external dependencies, then `scripts/checkout.cjs wait` to poll payment and silently activate/redeem via `--stdin` — zero copy-paste and zero raw keys in chat.
- **Local reading & Q&A**: This Skill manages collection sync and guides your host Agent to read exported local Markdown files (or use a separate authorized Notion connector). It does not expose a Savault Q&A MCP server, train models, or automatically install notes as Skills.
- **Credential safety**: Never send Notion tokens, license codes, service cards, or API keys in chat. Enter them locally via stdin or `scripts/configure-notion.cjs`.

## Documentation

- [Primary Skill entrypoint (`savault`)](skills/savault/SKILL.md)
- [Backward-compatible alias (`savault-notion`)](skills/savault-notion/SKILL.md)
- [Runtime and account setup](skills/savault/references/setup.md)
- [Pinned runtime URLs & SHA-256](skills/savault/references/runtime.json)
- [Local Markdown folder guide](docs/local-folder.md)
- [AI knowledge workflow & boundaries](docs/ai-knowledge-workflow.md)
- [Agent documentation index (`llms.txt`)](llms.txt)
- [Savault product and support](https://product.aiprice.store/savault/)

The Skill and helper scripts in this repository are MIT licensed. Savault runtime distributions and optional external services retain their respective terms; this repository's MIT license does not change those terms. This is an independent Savault integration, not an official Notion, Xiaohongshu, or Bilibili product.

## Related Links

- [Dream Bridge Lab](https://github.com/dreambridgelab)
- [Savault Global](https://yourdreamlab.net/apps/savault/)

## Support & Feedback

- **Email**: [202511672@qq.com](mailto:202511672@qq.com)
- **GitHub Issues**: [Open an issue](https://github.com/lin113311221/savault-skills/issues) (include version, reproduction steps, and redacted errors; never post credentials)
- **Chinese Official Website**: <https://product.aiprice.store/savault/>
- **WeChat Support**: For WeChat human support, see the contact section at the bottom of the Chinese website.

## Contributor and Agent handoff

Read [agentconversation.md](agentconversation.md) (Chinese) for repository responsibilities, source/version boundaries and a repeatable handoff. Keep this README and [README.zh-CN.md](README.zh-CN.md) aligned. When editing `skills/savault/`, run `node scripts/sync-skills.cjs` so `skills/savault-notion/` stays in sync.

Use a separate branch and submit a PR with the purpose and checks performed. The default branch requires a PR and one approving review, blocks force pushes and deletion, and retains the administrator exception. Public visitors can fork and propose changes; repository write access is granted separately.

Do not include credentials, private notes or internal customer material in public examples, Issues or Agent handoffs.
