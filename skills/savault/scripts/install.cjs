'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { execFileSync } = require('node:child_process'), { parseArgs } = require('node:util');
const { manifest, platform, base, entry } = require('./runtime.cjs');

function run(executable, args, timeout = 300000) {
  return execFileSync(executable, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    timeout,
    maxBuffer: 2 * 1024 * 1024
  });
}

function resolveUrls(selected) {
  const list = Array.isArray(selected.urls) && selected.urls.length > 0
    ? selected.urls
    : (selected.url ? [selected.url] : []);
  return list.filter(u => typeof u === 'string' && u.startsWith('https://'));
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function downloadWithCurl(url, targetFile) {
  const curlBin = process.platform === 'win32' ? 'curl.exe' : '/usr/bin/curl';
  run(curlBin, [
    '--fail',
    '--silent',
    '--show-error',
    '--location',
    '--proto', '=https',
    '--proto-redir', '=https',
    '--connect-timeout', '20',
    '--retry', '1',
    '--max-time', '240',
    '--output', targetFile,
    url
  ], 270000);
}

function downloadWithFallback(selected, stagingDir, downloader = downloadWithCurl) {
  const urls = resolveUrls(selected);
  if (urls.length === 0) throw Error('No HTTPS download URLs configured in runtime.json');
  const failures = [];
  for (let i = 0; i < urls.length; i++) {
    const candidateUrl = urls[i];
    const attemptArchive = path.join(stagingDir, `attempt-${i}-${selected.file}`);
    try {
      downloader(candidateUrl, attemptArchive);
      const actualHash = sha256File(attemptArchive);
      if (actualHash !== selected.sha256) {
        try { fs.rmSync(attemptArchive, { force: true }); } catch {}
        failures.push(`${candidateUrl}: SHA256 mismatch`);
        continue;
      }
      return { archive: attemptArchive, sha256: actualHash, sourceUrl: candidateUrl, failures };
    } catch (error) {
      try { fs.rmSync(attemptArchive, { force: true }); } catch {}
      const detail = error && error.stderr ? String(error.stderr).trim().split(/\r?\n/)[0] : (error.message || 'download failed');
      failures.push(`${candidateUrl}: ${detail}`);
    }
  }
  throw Error(`All download sources failed (${failures.join(' | ')}); nothing was installed`);
}

function main() {
  let staging, installRoot;
  try {
    const { values } = parseArgs({
      options: {
        archive: { type: 'string' },
        dir: { type: 'string' },
        help: { type: 'boolean' }
      },
      strict: true
    });
    if (values.help) {
      const selected = platform();
      console.log(JSON.stringify({
        options: {
          '--dir PATH': 'Version installation base directory',
          '--archive FILE': 'Use a local archive, still verify pinned SHA256'
        },
        version: selected.version || manifest.version,
        urls: resolveUrls(selected)
      }));
      process.exit(0);
    }
    const selected = platform();
    const root = path.resolve(values.dir || base());
    const destination = path.join(root, selected.directory);
    installRoot = root;
    if (fs.existsSync(destination)) {
      throw Error('Destination already exists; use the existing runtime or choose another --dir. No files were replaced.');
    }
    fs.mkdirSync(root, { recursive: true });
    staging = fs.mkdtempSync(path.join(root, '.install-'));

    let archive, hash, sourceLabel;
    if (values.archive) {
      archive = path.resolve(values.archive);
      hash = sha256File(archive);
      if (hash !== selected.sha256) {
        throw Error('Archive SHA256 mismatch; nothing was installed');
      }
      sourceLabel = 'archive';
    } else {
      const downloaded = downloadWithFallback(selected, staging);
      archive = downloaded.archive;
      hash = downloaded.sha256;
      sourceLabel = downloaded.sourceUrl;
    }

    const extracted = path.join(staging, 'extracted');
    if (process.platform === 'win32') {
      const script = path.join(staging, 'extract.ps1');
      fs.writeFileSync(script, 'param([string]$Archive,[string]$Destination)\n$ErrorActionPreference = "Stop"\nExpand-Archive -LiteralPath $Archive -DestinationPath $Destination\n');
      run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', script, archive, extracted]);
    } else {
      run('/usr/bin/ditto', ['-x', '-k', archive, extracted]);
      run('/usr/bin/codesign', ['--verify', '--deep', '--strict', entry(path.join(extracted, selected.directory)).bundle]);
    }

    const source = path.join(extracted, selected.directory);
    const resolved = entry(source);
    if (!fs.existsSync(resolved.executable) || (resolved.asar && !fs.existsSync(resolved.asar))) {
      throw Error('Archive does not contain the expected CLI runtime');
    }
    fs.renameSync(source, destination);
    console.log(JSON.stringify({
      ok: true,
      version: selected.version || manifest.version,
      directory: destination,
      sha256: hash,
      source: sourceLabel,
      next: values.dir
        ? 'Set SAVAULT_CLI_DIR to directory, then run scripts/savault.cjs doctor'
        : 'Run scripts/savault.cjs doctor'
    }));
  } catch (error) {
    console.log(JSON.stringify({
      ok: false,
      error: {
        code: 'INSTALL_FAILED',
        message: error.status !== undefined
          ? 'Download, extraction or signature verification failed; inspect network/system permissions and retry in a new directory'
          : error.message
      }
    }));
    process.exitCode = 1;
  } finally {
    // Only this invocation's staging is removed; an external --archive is retained.
    if (staging && path.dirname(staging) === installRoot && path.basename(staging).startsWith('.install-')) {
      try {
        fs.rmSync(staging, { recursive: true, force: true });
      } catch {
        process.stderr.write('Temporary install files could not be cleaned; remove the .install-* directory in the chosen install root after closing dependent processes.\n');
      }
    }
  }
}

if (require.main === module) {
  main();
}

module.exports = { resolveUrls, sha256File, downloadWithFallback };
