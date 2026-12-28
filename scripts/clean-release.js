#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const releaseDir = path.join(process.cwd(), 'release');
const dryRun = process.argv.includes('--dry-run');
const keepCount = 2;

if (!fs.existsSync(releaseDir)) {
  console.log('No release/ directory found.');
  process.exit(0);
}

const exeFiles = fs
  .readdirSync(releaseDir)
  .filter((name) => name.toLowerCase().endsWith('.exe'))
  .map((name) => {
    const full = path.join(releaseDir, name);
    return { name, full, stat: fs.statSync(full) };
  })
  .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

const toRemove = exeFiles.slice(keepCount);
if (toRemove.length === 0) {
  console.log(`Nothing to prune (${exeFiles.length} installer(s) kept).`);
  process.exit(0);
}

let reclaimed = 0;
for (const item of toRemove) {
  const blockmap = `${item.full}.blockmap`;
  for (const target of [item.full, blockmap]) {
    if (!fs.existsSync(target)) continue;
    reclaimed += fs.statSync(target).size;
    if (dryRun) {
      console.log(`[dry-run] Would delete ${path.basename(target)}`);
    } else {
      fs.unlinkSync(target);
      console.log(`Deleted ${path.basename(target)}`);
    }
  }
}

console.log(
  `${dryRun ? 'Would reclaim' : 'Reclaimed'} ${(reclaimed / (1024 * 1024)).toFixed(1)} MB across ${toRemove.length} old release(s).`
);
