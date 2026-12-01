'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const manifest = require('../references/runtime.json');

const WIN_EXECUTABLES = ['收藏搭子.exe', 'Savault.exe', 'Savault CLI.exe'];
const MAC_BUNDLES = ['收藏搭子.app', 'Savault.app', 'Savault CLI.app'];

function platform(hostPlatform = process.platform, hostArch = process.arch) {
  const key = hostPlatform + '-' + hostArch;
  const entry = manifest.platforms[key];
  if (!entry) throw Error('Supported runtimes: Windows x64 and macOS arm64/x64');
  return entry;
}

function base() {
  const selected = platform();
  return path.join(
    process.platform === 'win32'
      ? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData/Local')
      : path.join(os.homedir(), 'Applications'),
    'SavaultCLI',
    selected.version || manifest.version
  );
}

function directory() {
  return path.resolve(process.env.SAVAULT_CLI_DIR || path.join(base(), platform().directory));
}

function readBundleExecutableName(bundleDir) {
  const plistPath = path.join(bundleDir, 'Contents', 'Info.plist');
  try {
    const raw = fs.readFileSync(plistPath, 'utf8');
    const match = raw.match(/<key>\s*CFBundleExecutable\s*<\/key>\s*<string>\s*([^<]+?)\s*<\/string>/);
    if (match && match[1]) return match[1].trim();
  } catch {
    // Fall through to filesystem probing below.
  }
  return null;
}

function resolveMacExecutable(bundleDir, bundleFileName) {
  const macOsDir = path.join(bundleDir, 'Contents', 'MacOS');
  const fromPlist = readBundleExecutableName(bundleDir);
  const bundleBase = bundleFileName.replace(/\.app$/i, '');
  const candidates = [fromPlist, 'Savault', bundleBase, 'Savault CLI'].filter(Boolean);
  for (const name of candidates) {
    const candidate = path.join(macOsDir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(macOsDir, fromPlist || 'Savault');
}

function entry(dir = directory(), hostPlatform = process.platform) {
  if (hostPlatform === 'win32') {
    const found = WIN_EXECUTABLES.find(name => fs.existsSync(path.join(dir, name))) || WIN_EXECUTABLES[0];
    const asar = path.join(dir, 'resources', 'app.asar');
    return {
      executable: path.join(dir, found),
      launcher: path.join(asar, 'launcher.cjs'),
      asar
    };
  }
  const bundleName = MAC_BUNDLES.find(name => fs.existsSync(path.join(dir, name))) || MAC_BUNDLES[0];
  const bundle = path.join(dir, bundleName);
  const asar = path.join(bundle, 'Contents', 'Resources', 'app.asar');
  return {
    executable: resolveMacExecutable(bundle, bundleName),
    launcher: path.join(asar, 'launcher.cjs'),
    asar,
    bundle
  };
}

module.exports = {
  manifest,
  platform,
  base,
  directory,
  entry,
  WIN_EXECUTABLES,
  MAC_BUNDLES,
  readBundleExecutableName,
  resolveMacExecutable
};
