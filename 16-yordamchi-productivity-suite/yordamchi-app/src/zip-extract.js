'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

function isSafeRelativePath(name) {
  if (!name || typeof name !== 'string') return false;
  const clean = name.replace(/\\/g, '/');
  if (clean.startsWith('/') || clean.includes(':')) return false;
  const parts = clean.split('/');
  for (const seg of parts) {
    if (seg === '..' || seg === '.') return false;
  }
  return true;
}

/**
 * Standart ZIP arxivini (`STORE` va `DEFLATE`) sof Node.js (`node:zlib`)
 * yordamida Zip-Slip himoyasi bilan xavfsiz ochadi.
 */
function extractZipBuffer(buf, destDir) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error('Noto\'g\'ri ZIP arxiv');
  }

  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIP End-Of-Central-Directory topilmadi');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  let pos = cdOffset;
  let extracted = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== CD_SIG) {
      throw new Error('ZIP markaziy katalog yozuvi buzilgan');
    }
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const lfhOffset = buf.readUInt32LE(pos + 42);

    const rawName = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    if (!isSafeRelativePath(rawName)) continue;

    if (lfhOffset + 30 > buf.length || buf.readUInt32LE(lfhOffset) !== LFH_SIG) {
      throw new Error('ZIP lokal sarlavha buzilgan');
    }
    const lNameLen = buf.readUInt16LE(lfhOffset + 26);
    const lExtraLen = buf.readUInt16LE(lfhOffset + 28);
    const dataStart = lfhOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) {
      throw new Error('ZIP fayl ma\'lumoti kesilib qolgan');
    }

    const compressed = buf.subarray(dataStart, dataEnd);
    let content;
    if (method === 0) {
      content = compressed;
    } else if (method === 8) {
      content = zlib.inflateRawSync(compressed);
    } else {
      throw new Error(`Qo'llab-quvvatlanmagan ZIP usuli: ${method}`);
    }

    if (content.length !== uncompSize) {
      throw new Error(`ZIP o'lchami mos kelmadi: ${rawName}`);
    }

    const targetPath = path.resolve(resolvedDest, rawName);
    if (!targetPath.startsWith(resolvedDest + path.sep)) {
      continue;
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content);
    extracted++;
  }

  return extracted;
}

module.exports = { extractZipBuffer, isSafeRelativePath };

