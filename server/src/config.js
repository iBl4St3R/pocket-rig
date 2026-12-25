import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const version = JSON.parse(fs.readFileSync(path.join(serverDir, 'package.json'), 'utf8')).version;
const configFile = path.join(serverDir, 'config.json');
export const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));

// Certyfikat, tokeny i stan rozmowy leżą poza folderem projektu, żeby nie trafiły do repo.
export const dataDir = process.env.POCKET_RIG_DATA || path.join(process.env.LOCALAPPDATA, 'pocket-rig');
fs.mkdirSync(dataDir, { recursive: true });

export function readData(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8')); } catch { return fallback; }
}
export function writeData(name, value) {
  const file = path.join(dataDir, name);
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2));
  fs.renameSync(file + '.tmp', file);
}
export function saveSite(name, url, aliases) {
  config.sites[name] = { url, aliases };
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
}
