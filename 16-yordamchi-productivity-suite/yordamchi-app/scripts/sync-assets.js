#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const appDir = path.resolve(__dirname, '..');
const siteDir = path.resolve(appDir, '..', 'yordamchi-sayt');
const wwwDest = path.join(appDir, 'www');
const dataDest = path.join(appDir, 'data');

const ROOT_FILES = ['index.html', 'version.json', 'manifest.webmanifest', 'favicon.ico', 'service-worker.js'];
const ASSET_DIRS = ['css', 'icons', 'img', 'js', 'md_books', 'video'];

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === '.DS_Store' || entry === 'Thumbs.db') continue;
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function main() {
  if (!fs.existsSync(path.join(siteDir, 'index.html'))) {
    console.error(`Sayt papkasi topilmadi: ${siteDir}`);
    process.exit(1);
  }

  fs.rmSync(wwwDest, { recursive: true, force: true });
  fs.mkdirSync(path.join(wwwDest, 'assets'), { recursive: true });
  fs.mkdirSync(dataDest, { recursive: true });

  for (const f of ROOT_FILES) {
    const src = path.join(siteDir, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(wwwDest, f));
  }

  for (const dir of ASSET_DIRS) {
    const src = path.join(siteDir, 'assets', dir);
    if (fs.existsSync(src)) copyRecursive(src, path.join(wwwDest, 'assets', dir));
  }

  const snapSrc = path.join(siteDir, 'assets', 'data', 'snapshot.json');
  if (fs.existsSync(snapSrc)) {
    fs.copyFileSync(snapSrc, path.join(dataDest, 'snapshot.json'));
  }

  const iconSrc = path.join(siteDir, 'assets', 'icons', 'custom-app-icon-512.png');
  if (fs.existsSync(iconSrc)) {
    fs.mkdirSync(path.join(appDir, 'assets', 'icons'), { recursive: true });
    fs.copyFileSync(iconSrc, path.join(appDir, 'assets', 'icons', 'app-icon.png'));
  }

  console.log('Desktop web assets synced cleanly to www/ & data/');
}

main();

