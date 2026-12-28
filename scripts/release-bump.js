#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const nextVersion = (process.argv[2] || '').trim().replace(/^v/i, '');
if (!/^\d+\.\d+\.\d+$/.test(nextVersion)) {
  console.error('Usage: node scripts/release-bump.js <major.minor.patch>');
  process.exit(1);
}

const pkgPath = path.join(process.cwd(), 'package.json');
const lockPath = path.join(process.cwd(), 'package-lock.json');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  lock.version = nextVersion;
  if (lock.packages && lock.packages['']) {
    lock.packages[''].version = nextVersion;
  }
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
}

console.log(`Updated package.json and package-lock.json to ${nextVersion}.`);
console.log('Reminder: add release notes in CHANGELOG.md before tagging.');
