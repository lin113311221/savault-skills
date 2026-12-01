'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');

const repoRoot = path.resolve(__dirname, '..');
const primarySkill = path.join(repoRoot, 'skills', 'savault');
const aliasSkill = path.join(repoRoot, 'skills', 'savault-notion');
const { syncOrCheck } = require(path.join(repoRoot, 'scripts', 'sync-skills.cjs'));
const runtimeMod = require(path.join(primarySkill, 'scripts', 'runtime.cjs'));
const installMod = require(path.join(primarySkill, 'scripts', 'install.cjs'));

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'savault-skill-check-'));
const evidence = [];
const env = { ...process.env, SAVAULT_CLI_HOME: path.join(work, 'profile') };

function execute(skillDir, script, args, input, timeout = 60000) {
  const r = spawnSync(process.execPath, [path.join(skillDir, 'scripts', script), ...args], {
    env,
    encoding: 'utf8',
    input,
    timeout,
    windowsHide: true
  });
  if (r.error) throw r.error;
  let result;
  try {
    result = JSON.parse(r.stdout.trim());
  } catch {
    throw Error(`Invalid JSON from ${path.basename(skillDir)}/${script}: stdout=${r.stdout} stderr=${r.stderr}`);
  }
  evidence.push({
    skill: path.basename(skillDir),
    script,
    args: args.filter((v, i) => i === 0 || args[i - 1] !== '--dir'),
    exitCode: r.status,
    result
  });
  return { result, status: r.status };
}

function runUnitChecks() {
  // 1. Single-source parity between skills/savault and skills/savault-notion
  const parity = syncOrCheck(true);
  assert.equal(parity.ok, true, `Skill parity drift: ${parity.mismatches.join(', ')}`);

  // 2. Manifest sanity: CN mirror primary + GitHub fallback + valid SHA-256
  const manifest = runtimeMod.manifest;
  assert.equal(manifest.version, '0.1.10-seat.20261103');
  for (const key of ['win32-x64', 'darwin-arm64', 'darwin-x64']) {
    const p = manifest.platforms[key];
    assert.ok(p, `Missing platform ${key}`);
    assert.equal(p.version, manifest.version);
    assert.match(p.sha256, /^[0-9a-f]{64}$/);
    const urls = installMod.resolveUrls(p);
    assert.equal(urls.length, 2);
    assert.ok(urls[0].startsWith('https://product.aiprice.store/savault/downloads/'));
    assert.ok(urls[1].startsWith('https://github.com/lin113311221/savault-skills/releases/download/desktop-v0.1.10-seat.20261103/'));
  }

  // 3. Chinese + legacy binary detection (Windows & macOS Info.plist CFBundleExecutable)
  const unitTmp = fs.mkdtempSync(path.join(work, 'unit-'));
  const winCnDir = path.join(unitTmp, 'win-cn');
  fs.mkdirSync(path.join(winCnDir, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(winCnDir, '收藏搭子.exe'), '');
  fs.writeFileSync(path.join(winCnDir, 'resources', 'app.asar'), '');
  assert.equal(path.basename(runtimeMod.entry(winCnDir, 'win32').executable), '收藏搭子.exe');

  const winLegacyDir = path.join(unitTmp, 'win-legacy');
  fs.mkdirSync(path.join(winLegacyDir, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(winLegacyDir, 'Savault.exe'), '');
  assert.equal(path.basename(runtimeMod.entry(winLegacyDir, 'win32').executable), 'Savault.exe');

  const macCnDir = path.join(unitTmp, 'mac-cn');
  const macApp = path.join(macCnDir, '收藏搭子.app');
  fs.mkdirSync(path.join(macApp, 'Contents', 'MacOS'), { recursive: true });
  fs.mkdirSync(path.join(macApp, 'Contents', 'Resources'), { recursive: true });
  fs.writeFileSync(
    path.join(macApp, 'Contents', 'Info.plist'),
    '<?xml version="1.0"?><plist><dict><key>CFBundleExecutable</key><string>Savault</string></dict></plist>'
  );
  fs.writeFileSync(path.join(macApp, 'Contents', 'MacOS', 'Savault'), '');
  fs.writeFileSync(path.join(macApp, 'Contents', 'Resources', 'app.asar'), '');
  const macEntry = runtimeMod.entry(macCnDir, 'darwin');
  assert.equal(path.basename(macEntry.bundle), '收藏搭子.app');
  assert.equal(path.basename(macEntry.executable), 'Savault');

  // 4. CN mirror fallback & fail-closed SHA-256 verification
  const payload = Buffer.from('savault-fallback-test-payload');
  const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');
  const fakeSelected = {
    file: 'test.zip',
    sha256: expectedHash,
    urls: ['https://primary.example/test.zip', 'https://fallback.example/test.zip']
  };
  const dlStage = path.join(unitTmp, 'dl');
  fs.mkdirSync(dlStage, { recursive: true });
  const tried = [];
  const okRes = installMod.downloadWithFallback(fakeSelected, dlStage, (url, dest) => {
    tried.push(url);
    if (url.includes('primary')) throw Error('Simulated CN mirror timeout');
    fs.writeFileSync(dest, payload);
  });
  assert.deepEqual(tried, fakeSelected.urls);
  assert.equal(okRes.sourceUrl, 'https://fallback.example/test.zip');
  assert.equal(okRes.sha256, expectedHash);

  // SHA-256 mismatch on all sources must fail closed and leave no bad files
  const badStage = path.join(unitTmp, 'dl-bad');
  fs.mkdirSync(badStage, { recursive: true });
  assert.throws(
    () => installMod.downloadWithFallback(fakeSelected, badStage, (_url, dest) => {
      fs.writeFileSync(dest, Buffer.from('corrupted-bytes'));
    }),
    /SHA256 mismatch/
  );
  assert.equal(fs.readdirSync(badStage).length, 0);
}

function executeAsync(skillDir, script, args, extraEnv = {}, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(skillDir, 'scripts', script), ...args], {
      env: { ...env, ...extraEnv },
      windowsHide: true
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Timeout running ${script} ${args.join(' ')}`));
    }, timeout);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      let result = null;
      try {
        result = JSON.parse(stdout.trim());
      } catch {
        reject(new Error(`Invalid JSON from ${path.basename(skillDir)}/${script}: stdout=${stdout} stderr=${stderr}`));
        return;
      }
      resolve({ result, status: code, stdout, stderr });
    });
  });
}

async function runCheckoutMockTests() {
  const RAW_LICENSE = 'CLP-SMOKE-RAWSECRET-9876';
  const RAW_CARD = 'SVC_SMOKERAWSECRET5432';
  const MOCK_TRADE_NO = 'WXSMOKE202612010001';
  const MOCK_CODE_URL = 'weixin://wxpay/bizpayurl?pr=TESTSCAN2026ABCDEF';
  let statusPolls = 0;

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let body = {};
      try { body = rawBody ? JSON.parse(rawBody) : {}; } catch {}
      const url = new URL(req.url, 'http://127.0.0.1');

      if (req.method === 'POST' && url.pathname === '/license/checkout/quote') {
        if (body.promo_code === 'BADCODE') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: '优惠码无效或已过期' }));
          return;
        }
        if (body.product_sku === 'SAVAULT_BUYOUT' && body.promo_code === 'SKILL2026') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            ok: true,
            product_sku: 'SAVAULT_BUYOUT',
            commercial_sku: 'SAVAULT_BUYOUT',
            total_fee: 6800,
            original_fee: 9800,
            discount_fen: 3000,
            promo_applied: true,
            promo_code: 'SKILL2026',
            promo_expires_at: '2026-12-31T23:59:59+08:00',
            promo_note: 'ok'
          }));
          return;
        }
        if (body.product_sku === 'savault_upgrade_from_trial' && body.promo_code === 'SKILL2026') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            ok: true,
            product_sku: 'savault_upgrade_from_trial',
            commercial_sku: 'SAVAULT_UPGRADE_FROM_TRIAL',
            total_fee: 4810,
            original_fee: 7810,
            discount_fen: 3000,
            promo_applied: true,
            promo_code: 'SKILL2026',
            promo_expires_at: '2026-12-31T23:59:59+08:00',
            promo_note: 'ok'
          }));
          return;
        }
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'unexpected quote request' }));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/license/wechat/native/order') {
        if (body.promo_code === 'BADCODE') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: '优惠码无效或已过期' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: true,
          out_trade_no: MOCK_TRADE_NO,
          code_url: MOCK_CODE_URL,
          total_fee: 6800,
          original_fee: 9800,
          discount_fen: 3000,
          promo_applied: true,
          promo_code: body.promo_code || null,
          commercial_sku: 'SAVAULT_BUYOUT'
        }));
        return;
      }

      if (req.method === 'GET' && url.pathname === '/license/wechat/status') {
        assert.equal(url.searchParams.get('out_trade_no'), MOCK_TRADE_NO);
        statusPolls++;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (statusPolls === 1) {
          res.end(JSON.stringify({ ok: true, paid: false, out_trade_no: MOCK_TRADE_NO, status: 'created' }));
        } else {
          res.end(JSON.stringify({
            ok: true,
            paid: true,
            out_trade_no: MOCK_TRADE_NO,
            status: 'paid',
            code: RAW_LICENSE,
            svc_card: RAW_CARD
          }));
        }
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'not found' }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const checkoutTmp = fs.mkdtempSync(path.join(work, 'checkout-'));
  const callLogPath = path.join(checkoutTmp, 'savault-calls.jsonl');
  const fakeSavaultPath = path.join(checkoutTmp, 'fake-savault.cjs');
  fs.writeFileSync(
    fakeSavaultPath,
    `'use strict';
const fs = require('node:fs');
const stdin = fs.readFileSync(0, 'utf8');
fs.appendFileSync(${JSON.stringify(callLogPath)}, JSON.stringify({ argv: process.argv.slice(2), stdin }) + '\\n');
process.stdout.write(JSON.stringify({ ok: true }) + '\\n');
`
  );

  try {
    const mockEnv = {
      SAVAULT_LICENSE_API_BASE: baseUrl,
      SAVAULT_CHECKOUT_SAVAULT_SCRIPT: fakeSavaultPath
    };

    // Non-localhost HTTP must fail closed
    const badScheme = await executeAsync(primarySkill, 'checkout.cjs', ['quote', '--sku', 'buyout'], {
      SAVAULT_LICENSE_API_BASE: 'http://example.com'
    });
    assert.equal(badScheme.status, 1);
    assert.equal(badScheme.result.ok, false);

    // Quote buyout + SKILL2026 (6800)
    const qBuyout = await executeAsync(primarySkill, 'checkout.cjs', ['quote', '--sku', 'buyout', '--promo', 'SKILL2026'], mockEnv);
    assert.equal(qBuyout.status, 0);
    assert.equal(qBuyout.result.ok, true);
    assert.equal(qBuyout.result.total_fee, 6800);
    assert.equal(qBuyout.result.original_fee, 9800);
    assert.equal(qBuyout.result.promo_applied, true);

    // Quote upgrade + SKILL2026 (4810)
    const qUpgrade = await executeAsync(primarySkill, 'checkout.cjs', ['quote', '--sku', 'upgrade', '--promo', 'SKILL2026'], mockEnv);
    assert.equal(qUpgrade.status, 0);
    assert.equal(qUpgrade.result.ok, true);
    assert.equal(qUpgrade.result.total_fee, 4810);
    assert.equal(qUpgrade.result.original_fee, 7810);

    // Invalid promo must fail closed with non-zero exit
    const qBad = await executeAsync(primarySkill, 'checkout.cjs', ['quote', '--sku', 'buyout', '--promo', 'BADCODE'], mockEnv);
    assert.notEqual(qBad.status, 0);
    assert.equal(qBad.result.ok, false);

    // Start order: returns immediately with non-empty qr_unicode + valid 400x400 PNG
    const pngOut = path.join(checkoutTmp, 'pay.png');
    const started = await executeAsync(
      primarySkill,
      'checkout.cjs',
      ['start', '--sku', 'buyout', '--promo', 'SKILL2026', '--png-out', pngOut],
      mockEnv
    );
    assert.equal(started.status, 0);
    assert.equal(started.result.ok, true);
    assert.equal(started.result.out_trade_no, MOCK_TRADE_NO);
    assert.equal(started.result.total_fee, 6800);
    assert.equal(started.result.qr_png_path, pngOut);
    assert.equal(started.result.fallback_url, 'https://product.aiprice.store/savault/?code=SKILL2026');
    assert.ok(typeof started.result.qr_unicode === 'string' && started.result.qr_unicode.includes('█'));
    const pngBuf = fs.readFileSync(pngOut);
    assert.deepEqual(pngBuf.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    assert.equal(pngBuf.readUInt32BE(16), 400);
    assert.equal(pngBuf.readUInt32BE(20), 400);

    // Wait: polls unpaid -> paid, silently calls activate & redeem via stdin, ZERO raw secrets in stdout/stderr
    const waited = await executeAsync(
      aliasSkill,
      'checkout.cjs',
      ['wait', '--out-trade-no', MOCK_TRADE_NO, '--poll-ms', '100', '--timeout-sec', '10'],
      mockEnv
    );
    assert.equal(waited.status, 0);
    assert.equal(waited.result.ok, true);
    assert.equal(waited.result.paid, true);
    assert.equal(waited.result.activated, true);
    assert.equal(waited.result.redeemed, true);
    assert.equal(waited.result.license_masked, 'CLP-****-9876');
    assert.equal(waited.result.card_masked, 'SVC_****5432');
    assert.ok(statusPolls >= 2);
    const combinedOutput = `${waited.stdout}\n${waited.stderr}`;
    assert.equal(combinedOutput.includes(RAW_LICENSE), false);
    assert.equal(combinedOutput.includes(RAW_CARD), false);
    assert.equal(combinedOutput.includes('RAWSECRET'), false);

    // Verify fake savault received secrets strictly via stdin (never argv)
    const calls = fs.readFileSync(callLogPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].argv, ['license', 'activate', '--stdin']);
    assert.equal(calls[0].stdin.trim(), RAW_LICENSE);
    assert.deepEqual(calls[1].argv, ['license', 'redeem', '--stdin']);
    assert.equal(calls[1].stdin.trim(), RAW_CARD);

    // Regression: failing child echoing raw CLP-/SVC_ straddling char 200 must NOT leak partial raw prefix
    const leakySavaultPath = path.join(checkoutTmp, 'leaky-savault.cjs');
    fs.writeFileSync(
      leakySavaultPath,
      `'use strict';
const fs = require('node:fs');
const secret = fs.readFileSync(0, 'utf8').trim();
const pad = 'x'.repeat(193);
process.stderr.write(pad + secret + ' trailing-error-context');
process.exit(1);
`
    );
    const leakyWait = await executeAsync(
      primarySkill,
      'checkout.cjs',
      ['wait', '--out-trade-no', MOCK_TRADE_NO, '--poll-ms', '100', '--timeout-sec', '10'],
      { SAVAULT_LICENSE_API_BASE: baseUrl, SAVAULT_CHECKOUT_SAVAULT_SCRIPT: leakySavaultPath }
    );
    assert.equal(leakyWait.status, 0);
    assert.equal(leakyWait.result.paid, true);
    assert.equal(leakyWait.result.activated, false);
    assert.equal(leakyWait.result.redeemed, false);
    assert.equal(leakyWait.result.warnings.length, 2);
    const leakyCombined = `${leakyWait.stdout}\n${leakyWait.stderr}`;
    assert.equal(leakyCombined.includes('CLP-SMO'), false);
    assert.equal(leakyCombined.includes('SVC_SMO'), false);
    assert.equal(leakyCombined.includes('RAWSECRET'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
try {
  runUnitChecks();
  await runCheckoutMockTests();

  const selectedPlatform = runtimeMod.platform();
  const expectedVersion = selectedPlatform.version || runtimeMod.manifest.version;
  const archive = process.argv[2];

  // Verify wrong-hash local archive is rejected fail-closed
  const badArchive = path.join(work, 'bad.zip');
  fs.writeFileSync(badArchive, 'not-a-valid-archive');
  const badInstall = execute(primarySkill, 'install.cjs', ['--dir', path.join(work, 'bad-runtime'), '--archive', badArchive]);
  assert.equal(badInstall.result.ok, false);
  assert.match(badInstall.result.error.message, /SHA256 mismatch/);

  // Install pinned runtime via primary skill (savault)
  const installed = execute(
    primarySkill,
    'install.cjs',
    ['--dir', path.join(work, 'runtime'), ...(archive ? ['--archive', path.resolve(archive)] : [])],
    undefined,
    300000
  );
  assert.equal(installed.result.ok, true);
  assert.equal(installed.result.version, expectedVersion);
  assert.equal(installed.result.sha256, selectedPlatform.sha256);
  env.SAVAULT_CLI_DIR = installed.result.directory;

  // Repeat install must refuse to overwrite
  const repeat = execute(primarySkill, 'install.cjs', ['--dir', path.join(work, 'runtime')]);
  assert.equal(repeat.result.ok, false);

  // Both savault and savault-notion must run against the installed runtime independently
  const callPrimary = (args, input) => execute(primarySkill, 'savault.cjs', args, input).result;
  const callAlias = (args, input) => execute(aliasSkill, 'savault.cjs', args, input).result;

  const vPrimary = callPrimary(['--version']);
  assert.equal(vPrimary.ok, true);
  assert.equal(vPrimary.value.version, expectedVersion);

  const vAlias = callAlias(['--version']);
  assert.equal(vAlias.ok, true);
  assert.equal(vAlias.value.version, expectedVersion);

  const doctor = callPrimary(['doctor']);
  assert.equal(doctor.ok, true);
  assert.equal(doctor.value.platform, process.platform);

  const readOnly = callPrimary(['status']);
  assert.equal(readOnly.ok, true);
  assert.equal(readOnly.value.notion.hasKey, false);

  assert.equal(callPrimary(['sync', 'start', '--platform', 'xiaohongshu']).ok, false);

  const token = 'synthetic-skill-smoke-token';
  const saved = callPrimary(
    ['config', 'set', '--stdin'],
    JSON.stringify({ notion: { token, parentId: '0123456789abcdef0123456789abcdef' } })
  );
  if (doctor.value.encryptionAvailable) {
    assert.equal(saved.ok, true);
    assert.equal(saved.value.notion.hasKey, true);
    assert.equal(fs.readFileSync(path.join(work, 'profile/profiles/default/settings.enc')).includes(Buffer.from(token)), false);
    assert.equal(callPrimary(['daemon', 'stop']).ok, true);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 800);
    assert.equal(callAlias(['status']).value.notion.hasKey, true);
  } else {
    assert.equal(saved.ok, false);
  }

  assert.equal(JSON.stringify(evidence).includes(token), false);
  assert.equal(callPrimary(['daemon', 'stop']).ok, true);

  const report = {
    platform: process.platform,
    arch: process.arch,
    pinnedVersion: expectedVersion,
    passed: true,
    encryptionPersistence: doctor.value.encryptionAvailable ? 'PASS' : 'UNAVAILABLE',
    realPlatformSync: 'NOT_RUN',
    evidence
  };
  const output = process.env.SAVAULT_SKILL_REPORT || path.join(work, 'report.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: true, pinnedVersion: expectedVersion, report: output }));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (env.SAVAULT_CLI_DIR) {
    try {
      execute(primarySkill, 'savault.cjs', ['daemon', 'stop']);
    } catch {}
  }
}
}

main();
