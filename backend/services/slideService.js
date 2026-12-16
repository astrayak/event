import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { slidesDir } from './storeService.js';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const exportScript = path.resolve(here, '../scripts/export-ppt.ps1');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function numberOf(name) {
  const match = name.match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

/**
 * Turn an uploaded file into slide images.
 *  - PNG / JPG / WebP: used as one slide.
 *  - PPTX / PPT: PowerPoint opens the file and exports every slide as PNG.
 */
export async function importSlides(sessionId, { buffer, filename }) {
  if (!buffer?.length) throw new Error('File kosong.');
  const ext = path.extname(String(filename || '')).toLowerCase();
  const assetId = crypto.randomBytes(5).toString('hex');
  const dir = path.join(slidesDir, sessionId, assetId);
  fs.mkdirSync(dir, { recursive: true });

  if (IMAGE_EXT.has(ext)) {
    const name = `slide-001${ext === '.jpeg' ? '.jpg' : ext}`;
    fs.writeFileSync(path.join(dir, name), buffer);
    return {
      assetId,
      total: 1,
      urls: [`/slides/${sessionId}/${assetId}/${name}`],
      kind: 'image'
    };
  }

  if (ext === '.pptx' || ext === '.ppt') {
    const source = path.join(dir, `deck${ext}`);
    fs.writeFileSync(source, buffer);
    try {
      await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', exportScript, source, dir], {
        windowsHide: true,
        timeout: 180000,
        maxBuffer: 10_000_000
      });
    } catch (error) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw new Error(
        `PowerPoint tidak bisa membuka file ini. Pastikan file .pptx tidak rusak dan PowerPoint terpasang. (${String(
          error.stderr || error.message
        )
          .trim()
          .slice(0, 160)})`
      );
    }
    fs.rmSync(source, { force: true });

    const images = fs
      .readdirSync(dir)
      .filter((name) => /^slide.*\.png$/i.test(name) || /\.png$/i.test(name))
      .sort((a, b) => numberOf(a) - numberOf(b));
    if (!images.length) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw new Error('File ini tidak berisi slide yang bisa ditampilkan.');
    }

    const urls = [];
    images.forEach((name, index) => {
      const target = `slide-${String(index + 1).padStart(3, '0')}.png`;
      if (name !== target) fs.renameSync(path.join(dir, name), path.join(dir, target));
      urls.push(`/slides/${sessionId}/${assetId}/${target}`);
    });
    return { assetId, total: urls.length, urls, kind: 'pptx' };
  }

  fs.rmSync(dir, { recursive: true, force: true });
  throw new Error('Format belum didukung. Pakai .pptx, .png, .jpg, atau .webp.');
}

/** Delete every slide file of one deck. */
export function removeDeck(sessionId, assetId) {
  if (!sessionId || !assetId) return;
  fs.rmSync(path.join(slidesDir, sessionId, assetId), { recursive: true, force: true });
}
