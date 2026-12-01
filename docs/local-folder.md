# Local Markdown Folder & Notion / 本地 Markdown 文件夹与 Notion

- **Pinned unified runtime**: `0.1.10-seat.20261103` ([Official product & downloads](https://product.aiprice.store/savault/) · [Pinned SHA-256 manifest](../skills/savault/references/runtime.json))
- **Default destination**: Local Markdown folder — **no note-taking app required**. Any standard Markdown editor, reader, or local AI Agent can read the exported files directly.

Every Windows or Mac package includes both GUI and CLI. Extract the entire archive and keep the app and launcher together:
- **Windows x64**: open `收藏搭子.exe` (GUI) or run `savault.cmd` (CLI).
- **macOS 13+ Apple Silicon / Intel**: open `收藏搭子.app` (GUI) or run `./savault` (CLI).

No separate Node.js installation is needed for manual CLI use; the Agent Skill helper scripts require Node.js 18+.

## What an Exported Local Note Looks Like

Notes are written under `<folder>/savault/<platform>/<collection>/` with relative local image paths and the original source link preserved in frontmatter/body:

```markdown
---
title: 口播录完有底噪怎么补救
platform: xiaohongshu
source_id: "67123456000000001a000001"
source_url: "https://www.xiaohongshu.com/explore/67123456000000001a000001"
collection: 剪辑
---

![cover](./assets/67123456000000001a000001-cover.jpg)

正文内容保留在本地 Markdown 文件中，你的 AI 助手可直接读取并附上原帖链接 `source_url` 供你点回核对。
```

## Manual CLI Quick Start

In most cases, delegate this to your AI Agent via the `savault` Skill. If you prefer running the CLI manually:

Windows PowerShell:

```powershell
.\savault.cmd local setup --folder "D:\MyKnowledge"
.\savault.cmd local check
.\savault.cmd auth login --platform xiaohongshu
.\savault.cmd collections list --platform xiaohongshu
.\savault.cmd sync start --platform xiaohongshu --collection YOUR_ID --limit 3 --wait
```

macOS Terminal:

```sh
./savault local setup --folder "$HOME/Documents/MyKnowledge"
./savault local check
./savault auth login --platform xiaohongshu
./savault collections list --platform xiaohongshu
./savault sync start --platform xiaohongshu --collection YOUR_ID --limit 3 --wait
```

## Notes & Boundaries

- **macOS Gatekeeper**: Mac packages use ad-hoc signing and are not Apple-notarized. If blocked on first launch, review and allow the app in **System Settings → Privacy & Security**. Handle any Keychain prompt yourself.
- **Separate profiles, shared seat**: GUI (`SavaultNotion`) and CLI (`SavaultCLI`) keep separate encrypted configuration and login profiles while sharing one device seat on the same computer. Do not run both against the same target simultaneously.
- **Deduplication**: Sync deduplicates by source ID; updating already-synced notes requires `--update-existing`.
- **AI & Notion**: Grant your local AI host access to the chosen folder to organize and ask questions with source citations. Notion readback requires a separate authorized Notion connector. Syncing does not train a model or automatically install notes as Skills.
- **Free & paid limits**: See [Free Tier, Pricing & Paid AI Disclosure](../skills/savault/SKILL.md#free-tier-pricing--paid-ai-disclosure-read-before-sync).
