import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Where the app keeps its data (tests point LUMORA_DATA_DIR elsewhere). */
const dataDirEnv = process.env.LUMORA_DATA_DIR || process.env.INTERA_DATA_DIR;
export const dataDir = dataDirEnv ? path.resolve(dataDirEnv) : path.resolve(here, '../../database');

export const slidesDir = path.join(dataDir, 'slides');
const storeFile = path.join(dataDir, 'sessions.json');

/** Read the saved rooms, or null when nothing is saved yet. */
export function readStore() {
  try {
    return JSON.parse(fs.readFileSync(storeFile, 'utf8'));
  } catch {
    return null;
  }
}

/** Write the rooms atomically, so a crash cannot leave a half file. */
export function writeStore(data) {
  fs.mkdirSync(dataDir, { recursive: true });
  const temp = `${storeFile}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data));
  fs.renameSync(temp, storeFile);
}
