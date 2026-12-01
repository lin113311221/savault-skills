'use strict';
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');
const SOURCE_DIR = path.join(REPO_ROOT, 'skills', 'savault');
const ALIAS_DIR = path.join(REPO_ROOT, 'skills', 'savault-notion');
const SYNC_SUBDIRS = ['references', 'scripts'];

function normalizeNewlines(text) {
  return text.replace(/\r\n/g, '\n');
}

function buildAliasSkillMd(primarySkillMd) {
  const normalized = normalizeNewlines(primarySkillMd);
  if (!/^---\nname: savault\n/m.test(normalized)) {
    throw Error('Primary skills/savault/SKILL.md must start with frontmatter "name: savault"');
  }
  const withAliasName = normalized.replace(/^---\nname: savault\n/, '---\nname: savault-notion\n');
  const heading = '# 「收藏搭子」Skill (Savault)\n';
  if (!withAliasName.includes(heading)) {
    throw Error('Primary skills/savault/SKILL.md is missing expected title heading');
  }
  const aliasNote = '> Compatibility alias for `savault` — generated from `skills/savault/` with identical runtime, pricing disclosure, and local-Markdown / Notion workflow.\n';
  return withAliasName.replace(heading, `${heading}\n${aliasNote}`);
}

function listFilesRecursive(dir, relBase = '') {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = relBase ? path.posix.join(relBase, entry.name) : entry.name;
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

function expectedAliasFiles() {
  const files = new Map();
  const primarySkillMd = fs.readFileSync(path.join(SOURCE_DIR, 'SKILL.md'), 'utf8');
  files.set('SKILL.md', Buffer.from(buildAliasSkillMd(primarySkillMd), 'utf8'));
  for (const subdir of SYNC_SUBDIRS) {
    const relFiles = listFilesRecursive(path.join(SOURCE_DIR, subdir));
    for (const rel of relFiles) {
      const key = path.posix.join(subdir, rel);
      const raw = fs.readFileSync(path.join(SOURCE_DIR, subdir, rel));
      files.set(key, raw);
    }
  }
  return files;
}

function syncOrCheck(checkOnly) {
  const expected = expectedAliasFiles();
  const actualRelList = listFilesRecursive(ALIAS_DIR);
  const mismatches = [];

  for (const [rel, expectedBuf] of expected.entries()) {
    const targetPath = path.join(ALIAS_DIR, ...rel.split('/'));
    const exists = fs.existsSync(targetPath);
    const currentBuf = exists ? fs.readFileSync(targetPath) : null;
    const same = currentBuf && (
      rel.endsWith('.md') || rel.endsWith('.cjs') || rel.endsWith('.json') || rel.endsWith('.txt')
        ? normalizeNewlines(currentBuf.toString('utf8')) === normalizeNewlines(expectedBuf.toString('utf8'))
        : currentBuf.equals(expectedBuf)
    );
    if (!same) {
      if (checkOnly) {
        mismatches.push(exists ? `drift: skills/savault-notion/${rel}` : `missing: skills/savault-notion/${rel}`);
      } else {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, expectedBuf);
      }
    }
  }

  for (const rel of actualRelList) {
    if (!expected.has(rel)) {
      if (checkOnly) {
        mismatches.push(`extra: skills/savault-notion/${rel}`);
      } else {
        fs.rmSync(path.join(ALIAS_DIR, ...rel.split('/')), { force: true });
      }
    }
  }

  return { ok: mismatches.length === 0, mismatches, fileCount: expected.size };
}

if (require.main === module) {
  const checkOnly = process.argv.includes('--check');
  const result = syncOrCheck(checkOnly);
  console.log(JSON.stringify({ mode: checkOnly ? 'check' : 'sync', ...result }));
  if (!result.ok) process.exitCode = 1;
}

module.exports = { syncOrCheck, buildAliasSkillMd };
