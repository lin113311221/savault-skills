# Runtime and account setup

Run paths relative to this installed skill directory. The bundled helper scripts require **Node.js 18+**; the downloaded runtime itself bundles Electron and does not need Node. Supported hosts: **Windows x64** and **macOS 13+ (Apple Silicon / Intel)**. Initial platform login needs the user's local graphical desktop, so a Linux or cloud-only session is not supported.

GUI and CLI on the same computer share **one device seat**, while keeping their own separate login sessions and configuration profiles (`SavaultCLI` vs `SavaultNotion`).

## Agent-first install flow

The host Agent checks for an existing runtime first, installs only if missing, and then runs `doctor`, `schema`, and `status` before continuing the user's request:

```sh
node scripts/savault.cjs --version
node scripts/install.cjs
node scripts/savault.cjs doctor
node scripts/savault.cjs schema
node scripts/savault.cjs status
```

`scripts/install.cjs` pins unified runtime **`0.1.10-seat.20261103`** and tries download sources in order from `references/runtime.json`:

1. Official CN mirror: `https://product.aiprice.store/savault/downloads/<file>`
2. GitHub Release fallback: `https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.10-seat.20261103/<file>`

Every downloaded archive is verified against the pinned SHA-256 in `references/runtime.json` before extraction (fail-closed; TLS verification is never disabled). Bad temporary downloads are deleted immediately. The runtime extracts into `%LOCALAPPDATA%/SavaultCLI/0.1.10-seat.20261103/收藏搭子-win32-x64` on Windows or `~/Applications/SavaultCLI/0.1.10-seat.20261103/Savault-darwin-<arch>` on macOS, and refuses to overwrite an existing destination. No PATH, system proxy, browser configuration, or GUI data is changed.

For an existing manually downloaded package, set `SAVAULT_CLI_DIR` to the extracted directory containing `收藏搭子.exe` / `Savault.exe` and `savault.cmd` (Windows), or `收藏搭子.app` / `Savault.app` and `savault` (macOS). `node scripts/install.cjs --archive FILE --dir DIRECTORY` verifies the pinned SHA-256 and installs a local archive into a chosen directory; point `SAVAULT_CLI_DIR` to the returned `directory` afterward.

macOS packages use ad-hoc signing and are not Apple-notarized. If Gatekeeper blocks the first launch, let the user review and allow the app in **System Settings → Privacy & Security**. Do not disable Gatekeeper or remove quarantine automatically. Any first Keychain prompt also belongs to the user.

## Default destination: Local Markdown folder

Local Markdown is the default destination for a new CLI profile and requires **no note-taking app or extra account**:

```sh
node scripts/savault.cjs local setup --folder "ABSOLUTE_FOLDER_PATH"
node scripts/savault.cjs local check
```

Choose a folder inside the user's authorized workspace so the host Agent can read exported `.md` files and relative images directly after syncing. Any standard Markdown editor or reader can also open the same folder later.

## Configure Notion securely (optional)

Use Notion only when the user asks for it, reusing an existing integration and destination when provided. Do not create a new integration or database solely because the CLI profile is unconfigured.

The CLI does not provide a Notion OAuth/login browser. It needs an integration token plus the intended page/database ID. The token must be entered locally on the user's machine; the target ID is not a secret and may be passed as an argument.

Prefer launching the bundled hidden-input prompt in a **visible local terminal**:

```sh
node scripts/configure-notion.cjs --parent-id REPLACE_WITH_TARGET_ID --parent-type database
```

The helper hides token input and passes it to the runtime over stdin. An Agent may open this terminal for the user, but must never type, capture, print, or request the token in chat. If the target ID is unknown, ask for the intended Notion page/database link or ID first.

PowerShell manual alternative:

```powershell
$secret = Read-Host 'Notion token' -AsSecureString
$token = [System.Net.NetworkCredential]::new('', $secret).Password
@{ notion = @{ token = $token; parentId = 'REPLACE_WITH_TARGET_ID'; parentType = 'database' } } | ConvertTo-Json -Compress | node scripts/savault.cjs config set --stdin
Remove-Variable token,secret
```

`parentType` accepts `database`, `data_source`, or `page`. Credentials are encrypted by the runtime's OS storage. `status` returns only `hasKey` flags. Run `notion check` after configuration succeeds; run `notion setup` only when preparing/creating the destination is part of the request. A configured Savault desktop GUI is not evidence that this CLI profile is configured.

## Profiles and login

Every command accepts `--profile NAME` (default `default`). Keep the same profile across config, login, and sync. CLI profiles live under `%APPDATA%/SavaultCLI/profiles/NAME` (Windows) or `~/Library/Application Support/SavaultCLI/profiles/NAME` (macOS). They do not share the GUI's `SavaultNotion` profile.

```sh
node scripts/savault.cjs auth status --platform xiaohongshu
node scripts/savault.cjs auth login --platform xiaohongshu
node scripts/savault.cjs collections list --platform xiaohongshu
```

Wait for the user to complete QR login and any platform checks in the opened desktop window. Replace `xiaohongshu` with `bilibili` for Bilibili. Automatic confirmation hides the login window; `auth confirm --platform xiaohongshu` retries identity validation. Never export cookies from another browser/profile to bypass login.

If the command reports `loginWindowOpened: true` but the user sees no window, inspect `daemon status` before retrying. A stale `busy: true` state with no active sync job may require stopping and restarting only that CLI profile. Do not claim a window was visible from JSON alone.

## License activation, service cards, and paid AI

See the Free & Paid Disclosure section in [SKILL.md](../SKILL.md) for current free limits (50 cumulative newly added items) and paid tiers (`SAVAULT_TRIAL_7D` ¥19.9 / `SAVAULT_BUYOUT` ¥98 / `SAVAULT_UPGRADE_FROM_TRIAL` ¥78.1). Official product & purchase page: <https://product.aiprice.store/savault/>.

When the user already has a license code or service card, keep credentials local and pass plain text (not JSON) on stdin:

```sh
# License code (offline buyout or 7-day license)
node scripts/savault.cjs license activate --stdin

# Service card (SVC_... for AI credits)
node scripts/savault.cjs license redeem --stdin
```

Verify activation with redacted `status` or `balance`. Never ask for license codes, service cards, or API keys in chat or pass them in command arguments.

`config set --stdin` accepts `notion`, `licenseKey`, and `asr`/`vision`/`ai` objects. All Savault AI enhancements (ASR, vision, summary, built-in Q&A) and BYOK require an active paid license. For each enhancement, `source` is `gift` (Savault service credits) or `own` (user's own provider key; provider bills separately). Do not redeem cards or invoke paid enhancement merely to test connectivity.

If the user has explicitly authorized reusing a credential already stored by another local CLI, pipe it directly from that local secret store into `config set --stdin`. Never print it, place it in command arguments, or save an intermediate plaintext file.

After redemption, `balance` reports the account's remaining AI credit/cost allowance — it does **not** report free basic-sync allowance, the hosted service's global spend cap, or upstream provider balance. When a real canary logs `PRICE_REVIEW_REQUIRED` or `SERVICE_BUDGET_EXHAUSTED`, do not issue another card as a repair; preserve the job ID and route maintainers to [backend-diagnostics.md](backend-diagnostics.md).
